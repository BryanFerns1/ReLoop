"""Logistics estimates and consolidation suggestions.

Distance is either reported by a configured routing provider or explicitly
labelled a straight-line approximation. A missing coordinate means no estimate,
never a made-up distance. Consolidation is a suggestion for human review.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.integrations import logistics as routing
from app.models.intelligence import LogisticsEstimate
from app.repositories.exchanges import ExchangeRepository
from app.schemas.intelligence import (
    ConsolidationSuggestion,
    RouteEstimateCreate,
    RouteEstimateRead,
)
from app.services import audit
from app.services.authorisation import TenantContext

CONSOLIDATION_DISCLAIMER = (
    "Suggestion only. Verify carrier capacity, load compatibility and actual "
    "route feasibility before consolidating shipments."
)


def _read(estimate: LogisticsEstimate) -> RouteEstimateRead:
    return RouteEstimateRead(
        id=estimate.id,
        distance_km=estimate.distance_km,
        duration_minutes=estimate.duration_minutes,
        provider=estimate.provider,
        approximate=estimate.approximate,
        note=estimate.note,
        origin_label=estimate.origin_label,
        destination_label=estimate.destination_label,
        created_at=estimate.created_at,
    )


def estimate(db: Session, ctx: TenantContext, payload: RouteEstimateCreate) -> RouteEstimateRead:
    settings = get_settings()
    result = routing.road_route(
        settings,
        (payload.origin_lat, payload.origin_lon),
        (payload.destination_lat, payload.destination_lon),
    )
    estimate_row = LogisticsEstimate(
        organisation_id=ctx.organisation_id,
        shipment_id=payload.shipment_id,
        provider=result.provider,
        approximate=result.approximate,
        distance_km=result.distance_km,
        duration_minutes=result.duration_minutes,
        origin_label=payload.origin_label,
        destination_label=payload.destination_label,
        note=result.note,
        raw=result.raw,
    )
    db.add(estimate_row)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="logistics.estimated",
        entity_type="logistics_estimate",
        entity_id=estimate_row.id,
        metadata={
            "provider": result.provider,
            "approximate": result.approximate,
            "shipment_id": str(payload.shipment_id) if payload.shipment_id else None,
        },
    )
    return _read(estimate_row)


def list_estimates(db: Session, ctx: TenantContext) -> list[RouteEstimateRead]:
    rows = db.scalars(
        select(LogisticsEstimate)
        .where(LogisticsEstimate.organisation_id == ctx.organisation_id)
        .order_by(LogisticsEstimate.created_at.desc())
    )
    return [_read(row) for row in rows]


def consolidation_suggestions(db: Session, ctx: TenantContext) -> list[ConsolidationSuggestion]:
    """Group open shipments sharing a destination text.

    Only shipments the organisation can already see are considered; grouping is
    by destination label, so it is advisory rather than a routing plan.
    """
    shipments = ExchangeRepository(db).list_shipments(ctx.organisation_id, limit=200)
    groups: dict[str, list] = {}
    for shipment in shipments:
        if shipment.status.value not in ("scheduled", "in_transit"):
            continue
        key = (shipment.destination_text or "").strip().lower()
        if not key:
            continue
        groups.setdefault(key, []).append(shipment)

    suggestions: list[ConsolidationSuggestion] = []
    for rows in groups.values():
        if len(rows) < 2:
            continue
        suggestions.append(
            ConsolidationSuggestion(
                destination_label=rows[0].destination_text,
                shipment_ids=[row.id for row in rows],
                reason=(
                    f"{len(rows)} open shipments share the destination "
                    f"'{rows[0].destination_text}'. Consolidating may reduce trips."
                ),
                disclaimer=CONSOLIDATION_DISCLAIMER,
            )
        )
    suggestions.sort(key=lambda item: len(item.shipment_ids), reverse=True)
    return suggestions


def estimate_for_shipment(db: Session, ctx: TenantContext, shipment_id) -> LogisticsEstimate:
    row = db.scalar(
        select(LogisticsEstimate).where(
            LogisticsEstimate.shipment_id == shipment_id,
            LogisticsEstimate.organisation_id == ctx.organisation_id,
        )
    )
    if row is None:
        raise NotFoundError("No logistics estimate exists for this shipment.")
    return row


__all__ = [
    "CONSOLIDATION_DISCLAIMER",
    "consolidation_suggestions",
    "estimate",
    "estimate_for_shipment",
    "list_estimates",
]
