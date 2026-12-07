"""Exchange lifecycle: requested -> accepted -> confirmed -> in_transit ->
delivered -> completed, plus rejected/cancelled.

All multi-record changes (exchange + reservation + listing + event + audit) run
inside the caller's transaction. Exchange and inventory rows are locked for the
duration so two concurrent requests cannot over-allocate the same stock.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.models.commerce import Exchange, Inquiry
from app.models.enums import ExchangeStatus, InquiryStatus, ListingStatus
from app.models.identity import Organisation
from app.models.inventory import InventoryItem, Listing
from app.repositories.exchanges import ExchangeRepository
from app.repositories.inventory import InventoryRepository
from app.schemas.commerce import ExchangeCreate, ExchangeTransition, ShipmentCreate
from app.services import audit
from app.services.authorisation import TenantContext
from app.services.traceability import append_event, create_shipment

# target -> actors permitted to perform it
EXCHANGE_TRANSITIONS: dict[ExchangeStatus, dict[ExchangeStatus, set[str]]] = {
    ExchangeStatus.REQUESTED: {
        ExchangeStatus.ACCEPTED: {"supplier"},
        ExchangeStatus.REJECTED: {"supplier"},
        ExchangeStatus.CANCELLED: {"supplier", "receiver"},
    },
    ExchangeStatus.ACCEPTED: {
        ExchangeStatus.CONFIRMED: {"supplier", "receiver"},
        ExchangeStatus.REJECTED: {"supplier"},
        ExchangeStatus.CANCELLED: {"supplier", "receiver"},
    },
    ExchangeStatus.CONFIRMED: {
        ExchangeStatus.IN_TRANSIT: {"supplier"},
        ExchangeStatus.CANCELLED: {"supplier", "receiver"},
    },
    ExchangeStatus.IN_TRANSIT: {
        ExchangeStatus.DELIVERED: {"supplier", "receiver"},
    },
    ExchangeStatus.DELIVERED: {
        ExchangeStatus.COMPLETED: {"supplier", "receiver"},
    },
    ExchangeStatus.COMPLETED: {},
    ExchangeStatus.REJECTED: {},
    ExchangeStatus.CANCELLED: {},
}

TERMINAL = {ExchangeStatus.COMPLETED, ExchangeStatus.REJECTED, ExchangeStatus.CANCELLED}
REASON_REQUIRED = {ExchangeStatus.REJECTED, ExchangeStatus.CANCELLED}

EXCHANGE_SORTABLE = {
    "requested_at": Exchange.requested_at,
    "created_at": Exchange.created_at,
    "updated_at": Exchange.updated_at,
    "status": Exchange.status,
}


def _now() -> datetime:
    return datetime.now(UTC)


def _actor_side(ctx: TenantContext, exchange: Exchange) -> str:
    if ctx.organisation_id == exchange.supplier_organisation_id:
        return "supplier"
    if ctx.organisation_id == exchange.receiver_organisation_id:
        return "receiver"
    raise NotFoundError("Exchange not found.")


def allowed_targets(exchange: Exchange, actor: str) -> list[ExchangeStatus]:
    return sorted(
        (
            target
            for target, actors in EXCHANGE_TRANSITIONS[exchange.status].items()
            if actor in actors
        ),
        key=lambda status: status.value,
    )


def get_exchange(db: Session, ctx: TenantContext, exchange_id: uuid.UUID) -> Exchange:
    exchange = ExchangeRepository(db).get_for_organisation(exchange_id, ctx.organisation_id)
    if exchange is None:
        raise NotFoundError("Exchange not found.")
    return exchange


def list_exchanges(
    db: Session,
    ctx: TenantContext,
    *,
    status: ExchangeStatus | None = None,
    role: str | None = None,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Exchange], int]:
    if role not in (None, "supplier", "receiver"):
        raise BadRequestError(
            "role must be 'supplier' or 'receiver'.",
            code="VALIDATION_ERROR",
            details=[{"field": "role", "reason": "must be supplier or receiver"}],
        )
    repo = ExchangeRepository(db)
    items = repo.list_filtered(
        organisation_id=ctx.organisation_id,
        status=status,
        role=role,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    total = repo.count_filtered(organisation_id=ctx.organisation_id, status=status, role=role)
    return items, total


def create_exchange(db: Session, ctx: TenantContext, payload: ExchangeCreate) -> Exchange:
    repo = InventoryRepository(db)
    listing = repo.get_listing_for_update(payload.listing_id)
    if listing is None:
        raise NotFoundError("Listing not found.")
    if listing.organisation_id != ctx.organisation_id:
        raise ForbiddenError(
            "Only the listing owner can initiate an exchange.",
            code="NOT_LISTING_OWNER",
        )
    if listing.status not in (ListingStatus.ACTIVE, ListingStatus.MATCHED):
        raise ConflictError(
            "Only published listings can be exchanged.",
            code="LISTING_NOT_EXCHANGEABLE",
            context={"status": listing.status.value},
        )

    receiver = db.scalar(
        select(Organisation).where(
            Organisation.id == payload.receiver_organisation_id,
            Organisation.deleted_at.is_(None),
        )
    )
    if receiver is None:
        raise BadRequestError(
            "Receiver organisation does not exist.",
            code="UNKNOWN_RECEIVER",
            details=[{"field": "receiver_organisation_id", "reason": "does not exist"}],
        )
    if receiver.id == listing.organisation_id:
        raise BadRequestError(
            "Supplier and receiver must be different organisations.",
            code="SAME_PARTIES",
            details=[{"field": "receiver_organisation_id", "reason": "must differ from supplier"}],
        )

    inquiry: Inquiry | None = None
    if payload.inquiry_id is not None:
        inquiry = db.scalar(select(Inquiry).where(Inquiry.id == payload.inquiry_id))
        if inquiry is None:
            raise NotFoundError("Inquiry not found.")
        if (
            inquiry.listing_id != listing.id
            or inquiry.supplier_organisation_id != listing.organisation_id
        ):
            raise BadRequestError(
                "The inquiry does not belong to this listing.",
                code="INQUIRY_LISTING_MISMATCH",
            )
        if inquiry.buyer_organisation_id != receiver.id:
            raise BadRequestError(
                "The exchange receiver must be the inquiring organisation.",
                code="INQUIRY_RECEIVER_MISMATCH",
            )
        if inquiry.status != InquiryStatus.ACCEPTED:
            raise ConflictError(
                "Only an accepted inquiry can become an exchange.",
                code="INQUIRY_NOT_ACCEPTED",
                context={"status": inquiry.status.value},
            )
        existing = ExchangeRepository(db).get_by_inquiry(inquiry.id)
        if existing is not None:
            raise ConflictError(
                "An exchange already exists for this inquiry.",
                code="DUPLICATE_EXCHANGE",
                context={"exchange_id": str(existing.id)},
            )

    item = repo.get_for_update(listing.inventory_item_id, listing.organisation_id)
    if item is None:
        raise ConflictError("The listing has no inventory item.", code="LISTING_INCOMPLETE")

    resolved_unit = payload.unit_code or item.unit_code
    if resolved_unit != item.unit_code:
        raise BadRequestError(
            "Exchange unit must match the inventory unit.",
            code="UNIT_MISMATCH",
            details=[{"field": "unit_code", "reason": f"must be {item.unit_code.value}"}],
            context={"inventory_unit": item.unit_code.value},
        )

    available = Decimal(item.quantity) - Decimal(item.quantity_reserved)
    if payload.quantity > available:
        raise ConflictError(
            "Requested quantity exceeds available inventory.",
            code="INSUFFICIENT_QUANTITY",
            context={"available": str(available), "unit": item.unit_code.value},
        )

    exchange = Exchange(
        listing_id=listing.id,
        inquiry_id=inquiry.id if inquiry else None,
        supplier_organisation_id=listing.organisation_id,
        receiver_organisation_id=receiver.id,
        created_by_user_id=ctx.user.id,
        quantity=payload.quantity,
        unit_code=resolved_unit,
        terms=payload.terms,
        status=ExchangeStatus.REQUESTED,
        requested_at=_now(),
    )
    db.add(exchange)
    db.flush()

    item.quantity_reserved = Decimal(item.quantity_reserved) + payload.quantity
    listing.status = ListingStatus.MATCHED

    append_event(
        db,
        exchange_id=exchange.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type="exchange.requested",
        title="Exchange requested",
        detail=f"{payload.quantity} {resolved_unit.value} requested by {receiver.name}.",
        payload={"quantity": str(payload.quantity), "unit": resolved_unit.value},
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="exchange.created",
        entity_type="exchange",
        entity_id=exchange.id,
        to_state=exchange.status.value,
        metadata={"listing_id": str(listing.id), "quantity": str(payload.quantity)},
    )

    if payload.shipment is not None:
        create_shipment(db, ctx, exchange, payload.shipment)
    return exchange


def _release_reservation(db: Session, exchange: Exchange) -> None:
    if exchange.listing_id is None:
        return
    listing = db.scalar(select(Listing).where(Listing.id == exchange.listing_id).with_for_update())
    if listing is None:
        return
    item = db.scalar(
        select(InventoryItem).where(InventoryItem.id == listing.inventory_item_id).with_for_update()
    )
    if item is not None:
        item.quantity_reserved = max(
            Decimal("0"), Decimal(item.quantity_reserved) - Decimal(exchange.quantity)
        )
    if listing.status == ListingStatus.MATCHED and listing.archived_at is None:
        listing.status = ListingStatus.ACTIVE


def _consume_reservation(db: Session, exchange: Exchange) -> None:
    if exchange.listing_id is None:
        return
    listing = db.scalar(select(Listing).where(Listing.id == exchange.listing_id).with_for_update())
    if listing is None:
        return
    item = db.scalar(
        select(InventoryItem).where(InventoryItem.id == listing.inventory_item_id).with_for_update()
    )
    if item is None:
        return
    quantity = Decimal(exchange.quantity)
    item.quantity_reserved = max(Decimal("0"), Decimal(item.quantity_reserved) - quantity)
    item.quantity = max(Decimal("0"), Decimal(item.quantity) - quantity)
    if Decimal(item.quantity) - Decimal(item.quantity_reserved) <= 0:
        listing.status = ListingStatus.ARCHIVED
        listing.archived_at = _now()


def transition_exchange(
    db: Session,
    ctx: TenantContext,
    exchange_id: uuid.UUID,
    payload: ExchangeTransition,
) -> Exchange:
    exchange = ExchangeRepository(db).get_for_update(exchange_id, ctx.organisation_id)
    if exchange is None:
        raise NotFoundError("Exchange not found.")
    actor = _actor_side(ctx, exchange)
    target = payload.to_status

    if target == exchange.status:
        return exchange
    allowed = EXCHANGE_TRANSITIONS[exchange.status]
    if target not in allowed or actor not in allowed[target]:
        raise ConflictError(
            "Invalid exchange status transition.",
            code="INVALID_STATUS_TRANSITION",
            context={
                "current": exchange.status.value,
                "target": target.value,
                "allowed": [s.value for s in allowed_targets(exchange, actor)],
                "actor": actor,
            },
        )
    if target in REASON_REQUIRED and not (payload.reason and payload.reason.strip()):
        raise BadRequestError(
            "A reason is required to reject or cancel an exchange.",
            code="REASON_REQUIRED",
            details=[{"field": "reason", "reason": "is required for this transition"}],
        )

    previous = exchange.status
    exchange.status = target
    timestamp = _now()
    if target == ExchangeStatus.ACCEPTED:
        exchange.accepted_at = timestamp
    elif target == ExchangeStatus.CONFIRMED:
        exchange.confirmed_at = timestamp
    elif target == ExchangeStatus.REJECTED:
        exchange.rejected_at = timestamp
        _release_reservation(db, exchange)
    elif target == ExchangeStatus.CANCELLED:
        exchange.cancelled_at = timestamp
        _release_reservation(db, exchange)
    elif target == ExchangeStatus.COMPLETED:
        exchange.completed_at = timestamp
        if exchange.status == ExchangeStatus.COMPLETED:
            _consume_reservation(db, exchange)
        from app.services.impact import record_exchange_impact

        record_exchange_impact(db, exchange)

    append_event(
        db,
        exchange_id=exchange.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type=f"exchange.{target.value}",
        title=f"Exchange {target.value.replace('_', ' ')}",
        detail=f"Exchange marked {target.value} by {ctx.organisation.name}.",
        reason=payload.reason,
        payload={"from": previous.value, "to": target.value},
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="exchange.status_changed",
        entity_type="exchange",
        entity_id=exchange.id,
        from_state=previous.value,
        to_state=target.value,
        reason=payload.reason,
    )
    db.flush()
    return exchange


def exchange_detail(db: Session, ctx: TenantContext, exchange_id: uuid.UUID) -> dict:
    exchange = get_exchange(db, ctx, exchange_id)
    listing = db.get(Listing, exchange.listing_id) if exchange.listing_id else None
    supplier = db.get(Organisation, exchange.supplier_organisation_id)
    receiver = db.get(Organisation, exchange.receiver_organisation_id)
    exchange_repo = ExchangeRepository(db)
    return {
        "exchange": exchange,
        "listing_title": listing.title if listing else None,
        "supplier_organisation_name": supplier.name if supplier else None,
        "receiver_organisation_name": receiver.name if receiver else None,
        "shipments": exchange_repo.shipments_for_exchange(exchange.id, ctx.organisation_id),
        "history": audit.history(
            db,
            entity_type="exchange",
            entity_id=exchange.id,
            organisation_id=None if _is_party(ctx, exchange) else ctx.organisation_id,
        ),
        "allowed_transitions": [
            s.value for s in allowed_targets(exchange, _actor_side(ctx, exchange))
        ],
    }


def _is_party(ctx: TenantContext, exchange: Exchange) -> bool:
    return ctx.organisation_id in (
        exchange.supplier_organisation_id,
        exchange.receiver_organisation_id,
    )


__all__ = [
    "EXCHANGE_SORTABLE",
    "EXCHANGE_TRANSITIONS",
    "TERMINAL",
    "allowed_targets",
    "create_exchange",
    "exchange_detail",
    "get_exchange",
    "list_exchanges",
    "select",
    "InventoryItem",
    "ShipmentCreate",
]
