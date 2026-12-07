"""Environmental impact with explicit methodology and honest gaps.

Rules enforced here:

* A metric is shown only when the record that supports it exists.
* Diverted material is *measured* (completed exchange quantity), never modelled.
* CO2e avoided is *estimated* only when an emission factor is configured with a
  source and version; otherwise the value is omitted, not invented.
* Every record stores methodology version, inputs, outputs, assumptions and a
  quality indicator so a later audit can reproduce it.
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.commerce import Exchange
from app.models.enums import ExchangeStatus, ListingStatus
from app.models.impact import ImpactRecord
from app.models.inventory import Listing
from app.schemas.misc import ImpactRecordRead, ImpactSummary
from app.services.authorisation import TenantContext

METHODOLOGY_VERSION = "impact-v1"

METHODOLOGY = {
    "version": METHODOLOGY_VERSION,
    "functional_unit": "one completed exchange lot",
    "boundary": (
        "Cradle-to-gate avoided primary material production for the diverted stream. "
        "Transport and downstream processing are outside the boundary."
    ),
    "baseline": "Disposal of the residual stream (landfill or incineration) by the supplier.",
    "geography": "India, as declared by the exchange parties.",
    "period": "The exchange completion timestamp.",
    "measured_metrics": ["diverted_quantity"],
    "estimated_metrics": ["co2e_avoided_kg"],
    "exclusions": [
        "Transport emissions",
        "Processing energy at the receiving facility",
        "Rebound effects and market leakage",
    ],
}

KG_PER_UNIT = {
    "kg": Decimal("1"),
    "mt": Decimal("1000"),
    "t": Decimal("1000"),
}


def _now() -> datetime:
    return datetime.now(UTC)


def _factor_for(category_code: str | None) -> dict | None:
    if not category_code:
        return None
    factors = get_settings().impact_emission_factors or {}
    entry = factors.get(category_code)
    if not entry:
        return None
    if not entry.get("kg_co2e_per_kg") or not entry.get("source"):
        return None
    return entry


def record_exchange_impact(db: Session, exchange: Exchange) -> ImpactRecord | None:
    """Create one impact record per completed exchange (idempotent)."""
    if exchange.status != ExchangeStatus.COMPLETED:
        return None
    existing = db.scalar(
        select(ImpactRecord).where(
            ImpactRecord.exchange_id == exchange.id,
            ImpactRecord.methodology_version == METHODOLOGY_VERSION,
        )
    )
    if existing is not None:
        return existing

    listing = db.get(Listing, exchange.listing_id) if exchange.listing_id else None
    category_code = None
    if listing is not None:
        from app.models.catalog import MaterialCategory

        category = db.get(MaterialCategory, listing.category_id)
        category_code = category.code if category else None

    diverted = Decimal(exchange.quantity)
    unit_multiplier = KG_PER_UNIT.get(exchange.unit_code.value)
    factor = _factor_for(category_code)
    co2e: Decimal | None = None
    assumptions: dict = {
        "material_was_disposed": True,
        "primary_material_displaced": True,
        "transport_excluded": True,
        "category_code": category_code,
    }
    outputs: dict = {
        "diverted_quantity": str(diverted),
        "unit_code": exchange.unit_code.value,
        "co2e_avoided_kg": None,
    }

    if factor and unit_multiplier is not None:
        co2e = (diverted * unit_multiplier * Decimal(str(factor["kg_co2e_per_kg"]))).quantize(
            Decimal("0.0001")
        )
        outputs["co2e_avoided_kg"] = str(co2e)
        outputs["factor_source"] = factor.get("source")
        outputs["factor_version"] = factor.get("version")
        assumptions["factor_applied"] = True
        confidence = Decimal("0.80")
        quality = "estimated_with_sourced_factor"
    else:
        assumptions["factor_applied"] = False
        assumptions["co2e_reason"] = (
            "No emission factor is configured for this material category or unit, "
            "so CO2e is not reported."
        )
        confidence = Decimal("0.95")
        quality = "measured_diverted_only"

    record = ImpactRecord(
        organisation_id=exchange.supplier_organisation_id,
        exchange_id=exchange.id,
        methodology_version=METHODOLOGY_VERSION,
        diverted_quantity=diverted,
        unit_code=exchange.unit_code,
        co2e_avoided_kg=co2e,
        confidence=confidence,
        inputs={
            "exchange_id": str(exchange.id),
            "listing_id": str(exchange.listing_id) if exchange.listing_id else None,
            "quantity": str(exchange.quantity),
            "unit_code": exchange.unit_code.value,
            "completed_at": exchange.completed_at.isoformat() if exchange.completed_at else None,
        },
        outputs=outputs,
        assumptions={**assumptions, "quality": quality},
        computed_at=_now(),
    )
    db.add(record)
    db.flush()
    return record


def summary(db: Session, ctx: TenantContext) -> ImpactSummary:
    records = list(
        db.scalars(select(ImpactRecord).where(ImpactRecord.organisation_id == ctx.organisation_id))
    )
    diverted: dict[str, Decimal] = {}
    co2e_total = Decimal("0")
    co2e_records = 0
    factor_versions: set[str] = set()
    quality: dict[str, int] = {}
    for record in records:
        unit = (
            record.unit_code.value if hasattr(record.unit_code, "value") else str(record.unit_code)
        )
        diverted[unit] = diverted.get(unit, Decimal("0")) + Decimal(record.diverted_quantity or 0)
        if record.co2e_avoided_kg is not None:
            co2e_total += Decimal(record.co2e_avoided_kg)
            co2e_records += 1
        outputs = record.outputs or {}
        if outputs.get("factor_version"):
            factor_versions.add(str(outputs["factor_version"]))
        label = (record.assumptions or {}).get("quality", "unknown")
        quality[label] = quality.get(label, 0) + 1

    completed = db.scalar(
        select(func.count(Exchange.id)).where(
            (Exchange.supplier_organisation_id == ctx.organisation_id)
            | (Exchange.receiver_organisation_id == ctx.organisation_id),
            Exchange.status == ExchangeStatus.COMPLETED,
        )
    )
    verified = db.scalar(
        select(func.count(Listing.id)).where(
            Listing.organisation_id == ctx.organisation_id,
            Listing.status.in_((ListingStatus.ACTIVE, ListingStatus.MATCHED)),
        )
    )
    methodology_version = records[0].methodology_version if records else None

    return ImpactSummary(
        organisation_id=ctx.organisation_id,
        diverted_quantity_by_unit=diverted,
        co2e_avoided_kg=co2e_total if co2e_records else None,
        co2e_available=co2e_records > 0,
        completed_exchanges=int(completed or 0),
        verified_listings=int(verified or 0),
        methodology_version=methodology_version,
        methodology={
            **METHODOLOGY,
            "applied_factor_versions": sorted(factor_versions),
            "co2e_records": co2e_records,
            "records": len(records),
        },
        measured={
            "diverted_quantity_by_unit": {unit: str(value) for unit, value in diverted.items()},
            "source": "completed exchanges",
        },
        estimates={
            "co2e_avoided_kg": str(co2e_total) if co2e_records else None,
            "disclosure": (
                "Estimate derived from configured, sourced emission factors. "
                "Not a verified carbon credit."
                if co2e_records
                else "Not reported: no sourced emission factor covers these materials."
            ),
        },
        quality={"record_quality": quality, "confidence": "0.95 measured / 0.80 estimated"},
    )


def records(db: Session, ctx: TenantContext) -> list[ImpactRecord]:
    return list(
        db.scalars(
            select(ImpactRecord)
            .where(ImpactRecord.organisation_id == ctx.organisation_id)
            .order_by(ImpactRecord.computed_at.desc())
        )
    )


__all__ = [
    "METHODOLOGY",
    "METHODOLOGY_VERSION",
    "ImpactRecordRead",
    "record_exchange_impact",
    "records",
]
