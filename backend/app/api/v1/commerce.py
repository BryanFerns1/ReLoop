"""Inquiry, exchange, shipment and traceability endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Header, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.pagination import (
    Page,
    PageParams,
    build_page,
    page_params,
    resolve_sort,
)
from app.models.enums import ExchangeStatus, InquiryStatus, ShipmentStatus
from app.schemas.commerce import (
    ExchangeCreate,
    ExchangeDetail,
    ExchangeRead,
    ExchangeTransition,
    InquiryDetail,
    InquiryRead,
    InquiryStatusUpdate,
    ShipmentCreate,
    ShipmentRead,
    ShipmentTransition,
    ShipmentUpdate,
    TraceabilityCorrection,
    TraceabilityEventRead,
)
from app.schemas.identity import AuditEventRead
from app.services import commerce as service
from app.services import idempotency, traceability
from app.services import inquiries as inquiry_service
from app.services.authorisation import TenantContext

router = APIRouter(tags=["commerce"])

IDEMPOTENCY_HEADER = Header(
    default=None,
    alias="Idempotency-Key",
    description="Replays the original response for a repeated key (24h).",
)


# --------------------------------------------------------------------- inquiries
@router.get("/inquiries", response_model=Page[InquiryRead])
def list_inquiries(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None, description="e.g. -created_at"),
    role: str | None = Query(default=None, pattern="^(buyer|supplier)$"),
    status_filter: InquiryStatus | None = Query(default=None, alias="status"),
    listing_id: uuid.UUID | None = Query(default=None),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    items, total = inquiry_service.list_inquiries(
        db,
        ctx,
        role=role,
        status=status_filter,
        listing_id=listing_id,
        sort=resolve_sort(sort, inquiry_service.INQUIRY_SORTABLE, "-created_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([InquiryRead.model_validate(i) for i in items], total, params)


@router.get("/inquiries/{inquiry_id}", response_model=InquiryDetail)
def read_inquiry(
    inquiry_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InquiryDetail:
    detail = inquiry_service.inquiry_detail(db, ctx, inquiry_id)
    payload = InquiryRead.model_validate(detail["inquiry"]).model_dump(mode="json")
    payload.update(
        {
            "listing_title": detail["listing_title"],
            "buyer_organisation_name": detail["buyer_organisation_name"],
            "supplier_organisation_name": detail["supplier_organisation_name"],
            "exchange_id": detail["exchange_id"],
            "history": [AuditEventRead.model_validate(e) for e in detail["history"]],
        }
    )
    return InquiryDetail.model_validate(payload)


@router.patch("/inquiries/{inquiry_id}/status", response_model=InquiryRead)
def update_inquiry_status(
    inquiry_id: uuid.UUID,
    payload: InquiryStatusUpdate,
    idempotency_key: str | None = IDEMPOTENCY_HEADER,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
):
    def action():
        inquiry = inquiry_service.transition_inquiry(db, ctx, inquiry_id, payload)
        db.commit()
        return InquiryRead.model_validate(inquiry)

    data, status_code, _replayed = idempotency.run(
        db,
        ctx,
        endpoint=f"PATCH /inquiries/{inquiry_id}/status",
        key=idempotency_key,
        payload=payload.model_dump(mode="json"),
        action=action,
    )
    db.commit()
    return JSONResponse(status_code=status_code, content=data)


# --------------------------------------------------------------------- exchanges
@router.get("/exchanges", response_model=Page[ExchangeRead])
def list_exchanges(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None, description="e.g. -created_at"),
    status_filter: ExchangeStatus | None = Query(default=None, alias="status"),
    role: str | None = Query(default=None, pattern="^(supplier|receiver)$"),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    items, total = service.list_exchanges(
        db,
        ctx,
        status=status_filter,
        role=role,
        sort=resolve_sort(sort, service.EXCHANGE_SORTABLE, "-created_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([ExchangeRead.model_validate(e) for e in items], total, params)


@router.post(
    "/exchanges",
    response_model=None,
    status_code=status.HTTP_201_CREATED,
    summary="Initiate an exchange from a listing (idempotent)",
)
def create_exchange(
    payload: ExchangeCreate,
    idempotency_key: str | None = IDEMPOTENCY_HEADER,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
):
    def action():
        exchange = service.create_exchange(db, ctx, payload)
        db.commit()
        return ExchangeRead.model_validate(exchange)

    data, status_code, _replayed = idempotency.run(
        db,
        ctx,
        endpoint="POST /exchanges",
        key=idempotency_key,
        payload=payload.model_dump(mode="json"),
        action=action,
        status_code=status.HTTP_201_CREATED,
    )
    db.commit()
    return JSONResponse(status_code=status_code, content=data)


@router.get("/exchanges/{exchange_id}", response_model=ExchangeDetail)
def read_exchange(
    exchange_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ExchangeDetail:
    detail = service.exchange_detail(db, ctx, exchange_id)
    payload = ExchangeRead.model_validate(detail["exchange"]).model_dump(mode="json")
    payload.update(
        {
            "listing_title": detail["listing_title"],
            "supplier_organisation_name": detail["supplier_organisation_name"],
            "receiver_organisation_name": detail["receiver_organisation_name"],
            "shipments": [
                ShipmentRead.model_validate(s).model_dump(mode="json") for s in detail["shipments"]
            ],
            "history": [
                AuditEventRead.model_validate(e).model_dump(mode="json") for e in detail["history"]
            ],
            "allowed_transitions": detail["allowed_transitions"],
        }
    )
    return ExchangeDetail.model_validate(payload)


@router.post(
    "/exchanges/{exchange_id}/transition",
    response_model=None,
    summary="Move an exchange through its documented state machine",
)
def transition_exchange(
    exchange_id: uuid.UUID,
    payload: ExchangeTransition,
    idempotency_key: str | None = IDEMPOTENCY_HEADER,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
):
    def action():
        exchange = service.transition_exchange(db, ctx, exchange_id, payload)
        db.commit()
        return ExchangeRead.model_validate(exchange)

    data, status_code, _replayed = idempotency.run(
        db,
        ctx,
        endpoint=f"POST /exchanges/{exchange_id}/transition",
        key=idempotency_key,
        payload=payload.model_dump(mode="json"),
        action=action,
    )
    db.commit()
    return JSONResponse(status_code=status_code, content=data)


# -------------------------------------------------------------------------- shipments
@router.get("/shipments", response_model=Page[ShipmentRead])
def list_shipments(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None),
    status_filter: ShipmentStatus | None = Query(default=None, alias="status"),
    exchange_id: uuid.UUID | None = Query(default=None),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    items, total = traceability.list_shipments(
        db,
        ctx,
        exchange_id=exchange_id,
        status=status_filter,
        sort=resolve_sort(sort, traceability.SHIPMENT_SORTABLE, "-created_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([ShipmentRead.model_validate(s) for s in items], total, params)


@router.get("/exchanges/{exchange_id}/shipments", response_model=Page[ShipmentRead])
def list_exchange_shipments(
    exchange_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    items, total = traceability.list_shipments(
        db,
        ctx,
        exchange_id=exchange_id,
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([ShipmentRead.model_validate(s) for s in items], total, params)


@router.post(
    "/exchanges/{exchange_id}/shipments",
    response_model=ShipmentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_shipment(
    exchange_id: uuid.UUID,
    payload: ShipmentCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ShipmentRead:
    shipment = traceability.add_shipment(db, ctx, exchange_id, payload)
    db.commit()
    return ShipmentRead.model_validate(shipment)


@router.patch("/shipments/{shipment_id}", response_model=ShipmentRead)
def update_shipment(
    shipment_id: uuid.UUID,
    payload: ShipmentUpdate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ShipmentRead:
    shipment = traceability.update_shipment(db, ctx, shipment_id, payload)
    db.commit()
    return ShipmentRead.model_validate(shipment)


@router.post("/shipments/{shipment_id}/transition", response_model=None)
def transition_shipment(
    shipment_id: uuid.UUID,
    payload: ShipmentTransition,
    idempotency_key: str | None = IDEMPOTENCY_HEADER,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
):
    def action():
        shipment = traceability.transition_shipment(db, ctx, shipment_id, payload)
        db.commit()
        return ShipmentRead.model_validate(shipment)

    data, status_code, _replayed = idempotency.run(
        db,
        ctx,
        endpoint=f"POST /shipments/{shipment_id}/transition",
        key=idempotency_key,
        payload=payload.model_dump(mode="json"),
        action=action,
    )
    db.commit()
    return JSONResponse(status_code=status_code, content=data)


# ----------------------------------------------------------------------- traceability
@router.get("/traceability", response_model=Page[TraceabilityEventRead])
def read_traceability(
    params: PageParams = Depends(page_params),
    exchange_id: uuid.UUID | None = Query(default=None),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    events, total = traceability.feed(
        db, ctx, exchange_id=exchange_id, limit=params.limit, offset=params.offset
    )
    return build_page([TraceabilityEventRead.model_validate(e) for e in events], total, params)


@router.get(
    "/exchanges/{exchange_id}/traceability",
    response_model=Page[TraceabilityEventRead],
)
def read_exchange_traceability(
    exchange_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    events, total = traceability.exchange_events(
        db, ctx, exchange_id, limit=params.limit, offset=params.offset
    )
    return build_page([TraceabilityEventRead.model_validate(e) for e in events], total, params)


@router.post(
    "/exchanges/{exchange_id}/traceability/{event_id}/corrections",
    response_model=TraceabilityEventRead,
    status_code=status.HTTP_201_CREATED,
    summary="Append a correction; the original event is never mutated",
)
def correct_traceability_event(
    exchange_id: uuid.UUID,
    event_id: uuid.UUID,
    payload: TraceabilityCorrection,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> TraceabilityEventRead:
    correction = traceability.correct_event(db, ctx, exchange_id, event_id, payload)
    db.commit()
    return TraceabilityEventRead.model_validate(correction)
