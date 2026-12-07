"""Shipments, chain-of-custody events and corrections.

Traceability rows are append-only. A correction is a new event that references
the corrected event; nothing is rewritten. Visibility is limited to the two
exchange parties (plus events the organisation itself recorded).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.models.commerce import Exchange, Shipment
from app.models.documents import MaterialDocument
from app.models.enums import ExchangeStatus, ShipmentStatus
from app.models.traceability import TraceabilityEvent
from app.repositories.exchanges import ExchangeRepository
from app.schemas.commerce import (
    ShipmentCreate,
    ShipmentTransition,
    ShipmentUpdate,
    TraceabilityCorrection,
)
from app.services import audit
from app.services.authorisation import TenantContext

SHIPMENT_SORTABLE = {
    "created_at": Shipment.created_at,
    "eta_at": Shipment.eta_at,
    "dispatch_at": Shipment.dispatch_at,
    "status": Shipment.status,
}

SHIPMENT_TRANSITIONS: dict[ShipmentStatus, set[ShipmentStatus]] = {
    ShipmentStatus.SCHEDULED: {ShipmentStatus.IN_TRANSIT, ShipmentStatus.CANCELLED},
    ShipmentStatus.IN_TRANSIT: {ShipmentStatus.DELIVERED, ShipmentStatus.FAILED},
    ShipmentStatus.DELIVERED: set(),
    ShipmentStatus.CANCELLED: set(),
    ShipmentStatus.FAILED: set(),
}

# Shipments may only be created while the exchange is commercially live.
# A shipment may be planned as soon as an exchange is requested, and updated
# while the exchange is commercially live.
SHIPMENT_ALLOWED_EXCHANGE_STATES = {
    ExchangeStatus.REQUESTED,
    ExchangeStatus.ACCEPTED,
    ExchangeStatus.CONFIRMED,
    ExchangeStatus.IN_TRANSIT,
}

REASON_REQUIRED = {ShipmentStatus.CANCELLED, ShipmentStatus.FAILED}


def _now() -> datetime:
    return datetime.now(UTC)


def append_event(
    db: Session,
    *,
    exchange_id: uuid.UUID | None,
    shipment_id: uuid.UUID | None = None,
    organisation_id: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
    event_type: str,
    title: str,
    detail: str | None = None,
    reason: str | None = None,
    payload: dict | None = None,
    corrects_event_id: uuid.UUID | None = None,
) -> TraceabilityEvent:
    event = TraceabilityEvent(
        exchange_id=exchange_id,
        shipment_id=shipment_id,
        organisation_id=organisation_id,
        actor_user_id=actor_user_id,
        event_type=event_type,
        title=title,
        detail=detail,
        reason=reason,
        payload=payload,
        corrects_event_id=corrects_event_id,
        occurred_at=_now(),
    )
    db.add(event)
    db.flush()
    return event


def _exchange(db: Session, ctx: TenantContext, exchange_id: uuid.UUID) -> Exchange:
    exchange = ExchangeRepository(db).get_for_organisation(exchange_id, ctx.organisation_id)
    if exchange is None:
        raise NotFoundError("Exchange not found.")
    return exchange


def _shipment(db: Session, ctx: TenantContext, shipment_id: uuid.UUID) -> Shipment:
    shipment = ExchangeRepository(db).get_shipment_for_organisation(
        shipment_id, ctx.organisation_id
    )
    if shipment is None:
        raise NotFoundError("Shipment not found.")
    return shipment


def create_shipment(
    db: Session, ctx: TenantContext, exchange: Exchange, payload: ShipmentCreate
) -> Shipment:
    if exchange.status not in SHIPMENT_ALLOWED_EXCHANGE_STATES:
        raise ConflictError(
            "A shipment can only be added to an accepted exchange.",
            code="EXCHANGE_NOT_READY_FOR_SHIPMENT",
            context={
                "status": exchange.status.value,
                "allowed": sorted(s.value for s in SHIPMENT_ALLOWED_EXCHANGE_STATES),
            },
        )
    if payload.dispatch_at and payload.eta_at and payload.eta_at < payload.dispatch_at:
        raise BadRequestError(
            "eta_at must be after dispatch_at.",
            code="VALIDATION_ERROR",
            details=[{"field": "eta_at", "reason": "must be after dispatch_at"}],
        )

    shipment = Shipment(
        exchange_id=exchange.id,
        carrier_name=payload.carrier_name.strip(),
        carrier_reference=payload.carrier_reference,
        origin_text=payload.origin_text.strip(),
        destination_text=payload.destination_text.strip(),
        dispatch_at=payload.dispatch_at,
        eta_at=payload.eta_at,
        status=ShipmentStatus.SCHEDULED,
    )
    db.add(shipment)
    db.flush()
    append_event(
        db,
        exchange_id=exchange.id,
        shipment_id=shipment.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type="shipment.scheduled",
        title="Shipment scheduled",
        detail=f"{shipment.carrier_name}: {shipment.origin_text} -> {shipment.destination_text}.",
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="shipment.created",
        entity_type="shipment",
        entity_id=shipment.id,
        to_state=shipment.status.value,
        metadata={"exchange_id": str(exchange.id)},
    )
    return shipment


def add_shipment(
    db: Session, ctx: TenantContext, exchange_id: uuid.UUID, payload: ShipmentCreate
) -> Shipment:
    exchange = _exchange(db, ctx, exchange_id)
    return create_shipment(db, ctx, exchange, payload)


def list_shipments(
    db: Session,
    ctx: TenantContext,
    *,
    exchange_id: uuid.UUID | None = None,
    status: ShipmentStatus | None = None,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Shipment], int]:
    if exchange_id is not None:
        _exchange(db, ctx, exchange_id)
    repo = ExchangeRepository(db)
    items = repo.list_shipments(
        ctx.organisation_id,
        exchange_id=exchange_id,
        status=status,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    total = repo.count_shipments(ctx.organisation_id, exchange_id=exchange_id, status=status)
    return items, total


def get_shipment(db: Session, ctx: TenantContext, shipment_id: uuid.UUID) -> Shipment:
    return _shipment(db, ctx, shipment_id)


def update_shipment(
    db: Session, ctx: TenantContext, shipment_id: uuid.UUID, payload: ShipmentUpdate
) -> Shipment:
    shipment = _shipment(db, ctx, shipment_id)
    if shipment.status in (
        ShipmentStatus.DELIVERED,
        ShipmentStatus.CANCELLED,
        ShipmentStatus.FAILED,
    ):
        raise ConflictError(
            "A closed shipment cannot be edited.",
            code="SHIPMENT_CLOSED",
            context={"status": shipment.status.value},
        )
    data = payload.model_dump(exclude_unset=True)
    if "evidence_document_id" in data and data["evidence_document_id"] is not None:
        document = db.get(MaterialDocument, data["evidence_document_id"])
        if document is None or document.organisation_id != ctx.organisation_id:
            raise NotFoundError("Document not found.")
    dispatch_at = data.get("dispatch_at", shipment.dispatch_at)
    eta_at = data.get("eta_at", shipment.eta_at)
    if dispatch_at and eta_at and eta_at < dispatch_at:
        raise BadRequestError(
            "eta_at must be after dispatch_at.",
            code="VALIDATION_ERROR",
            details=[{"field": "eta_at", "reason": "must be after dispatch_at"}],
        )
    for field, value in data.items():
        setattr(shipment, field, value)
    db.flush()
    append_event(
        db,
        exchange_id=shipment.exchange_id,
        shipment_id=shipment.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type="shipment.updated",
        title="Shipment details updated",
        payload={"fields": sorted(data)},
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="shipment.updated",
        entity_type="shipment",
        entity_id=shipment.id,
        metadata={"fields": sorted(data)},
    )
    return shipment


def attach_evidence(
    db: Session,
    ctx: TenantContext,
    shipment_id: uuid.UUID,
    *,
    document_id: uuid.UUID | None,
    evidence: dict | None,
) -> Shipment:
    shipment = _shipment(db, ctx, shipment_id)
    if shipment.status in (
        ShipmentStatus.DELIVERED,
        ShipmentStatus.CANCELLED,
        ShipmentStatus.FAILED,
    ):
        raise ConflictError("A closed shipment cannot be edited.", code="SHIPMENT_CLOSED")
    if document_id is not None:
        document = db.get(MaterialDocument, document_id)
        if document is None or document.organisation_id != ctx.organisation_id:
            raise NotFoundError("Document not found.")
        shipment.evidence_document_id = document.id
    if evidence is not None:
        shipment.evidence = evidence
    append_event(
        db,
        exchange_id=shipment.exchange_id,
        shipment_id=shipment.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type="shipment.evidence_recorded",
        title="Shipment evidence recorded",
        payload={
            "document_id": str(shipment.evidence_document_id)
            if shipment.evidence_document_id
            else None,
            "keys": sorted((shipment.evidence or {}).keys()),
        },
    )
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="shipment.evidence_recorded",
        entity_type="shipment",
        entity_id=shipment.id,
    )
    return shipment


def transition_shipment(
    db: Session,
    ctx: TenantContext,
    shipment_id: uuid.UUID,
    payload: ShipmentTransition,
) -> Shipment:
    repo = ExchangeRepository(db)
    shipment = repo.get_shipment_for_update(shipment_id, ctx.organisation_id)
    if shipment is None:
        raise NotFoundError("Shipment not found.")
    target = payload.to_status
    if target == shipment.status:
        return shipment
    allowed = SHIPMENT_TRANSITIONS[shipment.status]
    if target not in allowed:
        raise ConflictError(
            "Invalid shipment status transition.",
            code="INVALID_STATUS_TRANSITION",
            context={
                "current": shipment.status.value,
                "target": target.value,
                "allowed": sorted(s.value for s in allowed),
            },
        )
    if target in REASON_REQUIRED and not (payload.reason and payload.reason.strip()):
        raise BadRequestError(
            "A reason is required for this shipment transition.",
            code="REASON_REQUIRED",
            details=[{"field": "reason", "reason": "is required for this transition"}],
        )

    previous = shipment.status
    shipment.status = target
    if target == ShipmentStatus.DELIVERED:
        shipment.delivered_at = _now()
    append_event(
        db,
        exchange_id=shipment.exchange_id,
        shipment_id=shipment.id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type=f"shipment.{target.value}",
        title=f"Shipment {target.value.replace('_', ' ')}",
        detail=f"{shipment.carrier_name}: {shipment.origin_text} -> {shipment.destination_text}.",
        reason=payload.reason,
        payload={"from": previous.value, "to": target.value},
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="shipment.status_changed",
        entity_type="shipment",
        entity_id=shipment.id,
        from_state=previous.value,
        to_state=target.value,
        reason=payload.reason,
    )
    db.flush()
    return shipment


def exchange_events(
    db: Session,
    ctx: TenantContext,
    exchange_id: uuid.UUID,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[TraceabilityEvent], int]:
    _exchange(db, ctx, exchange_id)
    repo = ExchangeRepository(db)
    return (
        repo.events_for_exchange(exchange_id, limit=limit, offset=offset),
        repo.count_events_for_exchange(exchange_id),
    )


def feed(
    db: Session,
    ctx: TenantContext,
    *,
    exchange_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[TraceabilityEvent], int]:
    if exchange_id is not None:
        _exchange(db, ctx, exchange_id)
    repo = ExchangeRepository(db)
    return (
        repo.traceability_feed(
            ctx.organisation_id, exchange_id=exchange_id, limit=limit, offset=offset
        ),
        repo.count_feed(ctx.organisation_id, exchange_id=exchange_id),
    )


def correct_event(
    db: Session,
    ctx: TenantContext,
    exchange_id: uuid.UUID,
    event_id: uuid.UUID,
    payload: TraceabilityCorrection,
) -> TraceabilityEvent:
    exchange = _exchange(db, ctx, exchange_id)
    event = ExchangeRepository(db).get_event(event_id)
    if event is None or event.exchange_id != exchange.id:
        raise NotFoundError("Traceability event not found.")
    if event.corrects_event_id is not None and event.event_type.endswith(".correction"):
        raise ConflictError(
            "A correction cannot itself be corrected; append a new correction instead.",
            code="CORRECTION_OF_CORRECTION",
        )
    if event.organisation_id not in (None, ctx.organisation_id):
        raise ForbiddenError(
            "Only the organisation that recorded an event can correct it.",
            code="NOT_EVENT_AUTHOR",
        )

    correction = append_event(
        db,
        exchange_id=exchange.id,
        shipment_id=event.shipment_id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user.id,
        event_type=f"{event.event_type}.correction",
        title=f"Correction: {event.title}",
        detail=payload.detail,
        reason=payload.reason,
        corrects_event_id=event.id,
        payload={"corrected_event_id": str(event.id), "corrected_title": event.title},
    )
    audit.record_for_tenant(
        db,
        ctx,
        action="traceability.corrected",
        entity_type="traceability_event",
        entity_id=correction.id,
        reason=payload.reason,
        metadata={"corrects_event_id": str(event.id)},
    )
    return correction


__all__ = [
    "SHIPMENT_SORTABLE",
    "SHIPMENT_TRANSITIONS",
    "add_shipment",
    "append_event",
    "attach_evidence",
    "correct_event",
    "create_shipment",
    "exchange_events",
    "feed",
    "get_shipment",
    "list_shipments",
    "select",
    "traceability_event_id",
]


def traceability_event_id(event: TraceabilityEvent) -> uuid.UUID:
    return event.id
