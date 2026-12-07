"""Buyer inquiries: creation, scoped listing, detail and validated transitions."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.models.commerce import Inquiry
from app.models.enums import InquiryStatus, ListingStatus
from app.models.identity import Organisation
from app.models.inventory import InventoryItem
from app.models.requirements import MaterialMatch
from app.repositories.exchanges import ExchangeRepository
from app.repositories.listings import ListingRepository
from app.repositories.requirements import RequirementRepository
from app.schemas.commerce import InquiryCreate, InquiryStatusUpdate
from app.services import audit
from app.services.authorisation import TenantContext
from app.services.listings import visible_listing

INQUIRY_SORTABLE = {
    "created_at": Inquiry.created_at,
    "updated_at": Inquiry.updated_at,
    "responded_at": Inquiry.responded_at,
}

# (status, actor side) -> allowed targets. Supplier = listing owner.
INQUIRY_TRANSITIONS: dict[InquiryStatus, dict[str, set[InquiryStatus]]] = {
    InquiryStatus.PENDING: {
        "supplier": {InquiryStatus.REVIEWED, InquiryStatus.ACCEPTED, InquiryStatus.DECLINED},
        "buyer": {InquiryStatus.WITHDRAWN},
    },
    InquiryStatus.REVIEWED: {
        "supplier": {InquiryStatus.ACCEPTED, InquiryStatus.DECLINED},
        "buyer": {InquiryStatus.WITHDRAWN},
    },
    InquiryStatus.ACCEPTED: {"supplier": set(), "buyer": set()},
    InquiryStatus.DECLINED: {"supplier": set(), "buyer": set()},
    InquiryStatus.WITHDRAWN: {"supplier": set(), "buyer": set()},
}

DUPLICATE_WINDOW = timedelta(hours=24)


def _now() -> datetime:
    return datetime.now(UTC)


def _scope(db: Session, ctx: TenantContext, inquiry_id: uuid.UUID) -> Inquiry:
    inquiry = db.scalar(
        select(Inquiry).where(
            Inquiry.id == inquiry_id,
            (Inquiry.buyer_organisation_id == ctx.organisation_id)
            | (Inquiry.supplier_organisation_id == ctx.organisation_id),
        )
    )
    if inquiry is None:
        raise NotFoundError("Inquiry not found.")
    return inquiry


def _listing_for_inquiry(db: Session, ctx: TenantContext, payload: InquiryCreate):
    req_repo = RequirementRepository(db)
    match: MaterialMatch | None = None
    if payload.match_id is not None:
        match = req_repo.get_match(payload.match_id)
        if match is None:
            raise NotFoundError("Match not found.")
        if req_repo.get_own(match.requirement_id, ctx.organisation_id) is None:
            raise NotFoundError("Match not found.")
        listing = visible_listing(db, ctx, match.listing_id)
    else:
        listing = visible_listing(db, ctx, payload.listing_id)
    return listing, match


def create_inquiry(db: Session, ctx: TenantContext, payload: InquiryCreate) -> Inquiry:
    listing, match = _listing_for_inquiry(db, ctx, payload)
    if listing.organisation_id == ctx.organisation_id:
        raise BadRequestError("You cannot inquire about your own listing.", code="OWN_LISTING")
    if listing.status not in (ListingStatus.ACTIVE, ListingStatus.MATCHED):
        raise ConflictError(
            "This listing is not accepting inquiries.", code="LISTING_NOT_ACCEPTING"
        )

    item = db.get(InventoryItem, listing.inventory_item_id)
    if item is None:  # pragma: no cover - listings always reference an item
        raise ConflictError("The listing has no inventory item.", code="LISTING_INCOMPLETE")
    resolved_unit = payload.unit_code or item.unit_code
    if resolved_unit != item.unit_code:
        raise BadRequestError(
            "Inquiry unit must match the inventory unit.",
            code="UNIT_MISMATCH",
            details=[{"field": "unit_code", "reason": f"must be {item.unit_code.value}"}],
        )

    available = Decimal(item.quantity) - Decimal(item.quantity_reserved)
    if payload.requested_quantity > available:
        raise ConflictError(
            "Requested quantity exceeds available inventory.",
            code="INSUFFICIENT_QUANTITY",
            context={"available": str(available), "unit": item.unit_code.value},
        )

    duplicate = db.scalar(
        select(Inquiry.id).where(
            Inquiry.listing_id == listing.id,
            Inquiry.buyer_organisation_id == ctx.organisation_id,
            Inquiry.status.in_((InquiryStatus.PENDING, InquiryStatus.REVIEWED)),
            Inquiry.created_at >= _now() - DUPLICATE_WINDOW,
        )
    )
    if duplicate is not None:
        raise ConflictError(
            "An open inquiry already exists for this listing.",
            code="DUPLICATE_INQUIRY",
            context={"inquiry_id": str(duplicate)},
        )

    inquiry = Inquiry(
        listing_id=listing.id,
        buyer_organisation_id=ctx.organisation_id,
        supplier_organisation_id=listing.organisation_id,
        created_by_user_id=ctx.user.id,
        match_id=match.id if match else None,
        requested_quantity=payload.requested_quantity,
        unit_code=resolved_unit,
        message=payload.message.strip(),
        status=InquiryStatus.PENDING,
    )
    db.add(inquiry)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="inquiry.created",
        entity_type="inquiry",
        entity_id=inquiry.id,
        to_state=inquiry.status.value,
        metadata={
            "listing_id": str(listing.id),
            "match_id": str(match.id) if match else None,
            "requested_quantity": str(inquiry.requested_quantity),
        },
    )
    return inquiry


def list_inquiries(
    db: Session,
    ctx: TenantContext,
    *,
    role: str | None = None,
    status: InquiryStatus | None = None,
    listing_id: uuid.UUID | None = None,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Inquiry], int]:
    pairs = (
        (Inquiry.buyer_organisation_id, "buyer"),
        (Inquiry.supplier_organisation_id, "supplier"),
    )
    conditions = []
    for column, side in pairs:
        if role and role != side:
            continue
        conditions.append(column == ctx.organisation_id)
    if not conditions:
        raise BadRequestError(
            "role must be 'buyer' or 'supplier'.",
            code="VALIDATION_ERROR",
            details=[{"field": "role", "reason": "must be buyer or supplier"}],
        )

    from sqlalchemy import func, or_

    filters = [or_(*conditions)]
    if status is not None:
        filters.append(Inquiry.status == status)
    if listing_id is not None:
        filters.append(Inquiry.listing_id == listing_id)

    stmt = select(Inquiry).where(*filters)
    for expression in sort or [Inquiry.created_at.desc()]:
        stmt = stmt.order_by(expression)
    items = list(db.scalars(stmt.limit(limit).offset(offset)))
    total = int(
        db.scalar(select(func.count()).select_from(select(Inquiry).where(*filters).subquery())) or 0
    )
    return items, total


def get_inquiry(db: Session, ctx: TenantContext, inquiry_id: uuid.UUID) -> Inquiry:
    return _scope(db, ctx, inquiry_id)


def inquiry_history(db: Session, ctx: TenantContext, inquiry_id: uuid.UUID):
    _scope(db, ctx, inquiry_id)
    return audit.history(
        db,
        entity_type="inquiry",
        entity_id=inquiry_id,
        organisation_id=ctx.organisation_id,
    )


def transition_inquiry(
    db: Session,
    ctx: TenantContext,
    inquiry_id: uuid.UUID,
    payload: InquiryStatusUpdate,
) -> Inquiry:
    inquiry = _scope(db, ctx, inquiry_id)
    if ctx.organisation_id == inquiry.supplier_organisation_id:
        side = "supplier"
    elif ctx.organisation_id == inquiry.buyer_organisation_id:
        side = "buyer"
    else:  # pragma: no cover - _scope guarantees membership
        raise NotFoundError("Inquiry not found.")

    if payload.status == inquiry.status:
        return inquiry

    allowed = INQUIRY_TRANSITIONS[inquiry.status][side]
    if payload.status not in allowed:
        raise ConflictError(
            "Invalid inquiry status transition.",
            code="INVALID_STATUS_TRANSITION",
            context={
                "current": inquiry.status.value,
                "target": payload.status.value,
                "allowed": sorted(s.value for s in allowed),
                "actor": side,
            },
        )

    previous = inquiry.status
    inquiry.status = payload.status
    if payload.status in (InquiryStatus.REVIEWED, InquiryStatus.ACCEPTED, InquiryStatus.DECLINED):
        inquiry.responded_at = _now()
        inquiry.reviewed_by_user_id = ctx.user.id
    db.flush()

    audit.record_for_tenant(
        db,
        ctx,
        action="inquiry.status_changed",
        entity_type="inquiry",
        entity_id=inquiry.id,
        from_state=previous.value,
        to_state=payload.status.value,
        reason=payload.reason,
    )
    if payload.status == InquiryStatus.ACCEPTED:
        from app.services.matching import mark_match_status

        if inquiry.match_id is not None:
            mark_match_status(db, ctx, inquiry.match_id, "accepted")
    return inquiry


def inquiry_detail(db: Session, ctx: TenantContext, inquiry_id: uuid.UUID):
    inquiry = _scope(db, ctx, inquiry_id)
    listing = ListingRepository(db).get(inquiry.listing_id)
    buyer = db.get(Organisation, inquiry.buyer_organisation_id)
    supplier = db.get(Organisation, inquiry.supplier_organisation_id)
    exchange = ExchangeRepository(db).get_by_inquiry(inquiry.id)
    return {
        "inquiry": inquiry,
        "listing_title": listing.title if listing else None,
        "buyer_organisation_name": buyer.name if buyer else None,
        "supplier_organisation_name": supplier.name if supplier else None,
        "exchange_id": exchange.id if exchange else None,
        "history": audit.history(
            db,
            entity_type="inquiry",
            entity_id=inquiry.id,
            organisation_id=ctx.organisation_id,
        ),
    }


__all__ = [
    "INQUIRY_SORTABLE",
    "create_inquiry",
    "get_inquiry",
    "inquiry_detail",
    "inquiry_history",
    "list_inquiries",
    "transition_inquiry",
]
