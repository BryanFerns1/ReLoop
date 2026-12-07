"""Explainable material matching: hard eligibility filters, then ranking.

Deterministic and reproducible: every score is produced by the versioned weight
set below from stored inputs, and the stored explanation can be re-derived. No
language model participates in scoring, and a match is decision support, not a
technical or regulatory approval.
"""

from __future__ import annotations

import hashlib
import json
import math
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.models.catalog import Material
from app.models.documents import MaterialDocument
from app.models.enums import (
    ListingStatus,
    MatchStatus,
    RequirementStatus,
    ReviewStatus,
)
from app.models.identity import Organisation
from app.models.inventory import InventoryItem, Listing
from app.models.requirements import BuyerRequirement, MaterialMatch
from app.repositories.listings import DISCOVERABLE_STATUSES, ListingRepository
from app.repositories.requirements import RequirementRepository
from app.services.authorisation import TenantContext

# Bump whenever weights, filters or factor definitions change. Stored matches
# keep the version that produced them.
MATCH_RULE_VERSION = "match-v1"

DEFAULT_WEIGHTS: dict[str, float] = {
    "property_similarity": 0.34,
    "application_fit": 0.18,
    "quantity_fit": 0.14,
    "distance": 0.12,
    "evidence_quality": 0.12,
    "freshness": 0.10,
}

# Classification thresholds. A score is never an approval.
EXACT_MIN = 82.0
POTENTIAL_MIN = 55.0

CLASSIFICATION_LABELS = {
    "exact": "Exact match",
    "potential": "Potential match",
    "requires_review": "Requires technical review",
}

MAX_MATCHES_PER_REQUIREMENT = 25


@dataclass
class Factor:
    key: str
    label: str
    weight: float
    value: float | None  # 0..1, None means unknown
    rationale: str
    known: bool = True

    def as_dict(self) -> dict:
        return {
            "key": self.key,
            "label": self.label,
            "weight": round(self.weight, 4),
            "value": None if self.value is None else round(self.value, 4),
            "rationale": self.rationale,
            "known": self.known,
        }


@dataclass
class Candidate:
    listing: Listing
    item: InventoryItem
    factors: list[Factor] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    rejected: str | None = None
    score: float = 0.0
    classification: str = "requires_review"


def _now() -> datetime:
    return datetime.now(UTC)


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    radius = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def _as_float(value) -> float | None:
    if value is None:
        return None
    try:
        return float(str(value).strip().rstrip("%").replace(",", ""))
    except (TypeError, ValueError):
        return None


def _property_value(raw) -> float | None:
    """Extract a comparable number from values like '>= 92%' or 1.8."""
    if isinstance(raw, (int, float)):
        return float(raw)
    if not isinstance(raw, str):
        return None
    cleaned = raw.strip().replace("%", "").replace(">=", "").replace("<=", "")
    cleaned = cleaned.replace(">", "").replace("<", "").replace("~", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def compare_properties(required: dict, observed: dict) -> tuple[list[dict], float | None]:
    """Compare declared specification values.

    Numeric values are compared with a 5% relative tolerance; text values must
    match case-insensitively. A property with no observed value is "missing",
    never assumed to pass.
    """
    if not required:
        return [], None
    compared: list[dict] = []
    matched = 0
    for key, expected in required.items():
        actual = observed.get(key)
        entry = {"property": key, "required": expected, "observed": actual, "status": "missing"}
        if actual is not None:
            expected_number = _property_value(expected)
            actual_number = _property_value(actual)
            if expected_number is not None and actual_number is not None:
                tolerance = max(abs(expected_number) * 0.05, 0.01)
                if abs(actual_number - expected_number) <= tolerance:
                    entry["status"] = "match"
                    matched += 1
                else:
                    entry["status"] = "mismatch"
            elif str(expected).strip().lower() == str(actual).strip().lower():
                entry["status"] = "match"
                matched += 1
            else:
                entry["status"] = "mismatch"
        compared.append(entry)
    return compared, matched / len(required)


def _keywords(text: str | None) -> set[str]:
    if not text:
        return set()
    stop = {"and", "the", "for", "with", "from", "grade", "material", "sample"}
    return {
        token
        for token in "".join(c.lower() if c.isalnum() else " " for c in text).split()
        if len(token) > 3 and token not in stop
    }


def _application_fit(requirement: BuyerRequirement, listing: Listing) -> Factor:
    wanted = _keywords(requirement.application) | _keywords(requirement.target_industry)
    available = _keywords(listing.description) | _keywords(listing.title)
    if not wanted:
        return Factor(
            "application_fit",
            "Intended application",
            DEFAULT_WEIGHTS["application_fit"],
            0.5,
            "No application was declared; fit cannot be assessed.",
            known=False,
        )
    overlap = len(wanted & available) / len(wanted)
    if overlap == 0:
        return Factor(
            "application_fit",
            "Intended application",
            DEFAULT_WEIGHTS["application_fit"],
            0.2,
            "The listing text does not reference the declared application.",
            known=False,
        )
    return Factor(
        "application_fit",
        "Intended application",
        DEFAULT_WEIGHTS["application_fit"],
        min(1.0, 0.5 + overlap),
        "The listing references part of the declared application.",
    )


def _quantity_fit(requirement: BuyerRequirement, available: Decimal, unit: str) -> Factor:
    minimum = Decimal(requirement.quantity_min)
    maximum = Decimal(requirement.quantity_max) if requirement.quantity_max else None
    if available < minimum:
        return Factor(
            "quantity_fit",
            "Quantity fit",
            DEFAULT_WEIGHTS["quantity_fit"],
            0.0,
            f"Only {available} {unit} available; {minimum} {unit} required.",
        )
    if maximum is None or available <= maximum:
        return Factor(
            "quantity_fit",
            "Quantity fit",
            DEFAULT_WEIGHTS["quantity_fit"],
            1.0,
            f"{available} {unit} available covers the requested range.",
        )
    ratio = float(maximum / available)
    return Factor(
        "quantity_fit",
        "Quantity fit",
        DEFAULT_WEIGHTS["quantity_fit"],
        max(0.3, ratio),
        f"{available} {unit} available exceeds the preferred maximum; a partial lot may fit.",
    )


def _distance_factor(
    db: Session, requirement: BuyerRequirement, listing: Listing, item: InventoryItem
) -> Factor:
    """Distance uses coordinates only; unknown coordinates stay unknown."""
    buyer = db.get(Organisation, requirement.organisation_id)
    supplier = db.get(Organisation, listing.organisation_id)
    lat_b = buyer.latitude if buyer else None
    lon_b = buyer.longitude if buyer else None
    lat_s = (
        item.latitude if item.latitude is not None else (supplier.latitude if supplier else None)
    )
    lon_s = (
        item.longitude if item.longitude is not None else (supplier.longitude if supplier else None)
    )
    if None in (lat_b, lon_b, lat_s, lon_s):
        return Factor(
            "distance",
            "Logistics distance",
            DEFAULT_WEIGHTS["distance"],
            None,
            "Coordinates are missing for one party; distance cannot be computed.",
            known=False,
        )
    distance = haversine_km(float(lat_b), float(lon_b), float(lat_s), float(lon_s))
    limit = requirement.max_distance_km
    if limit is None:
        value = max(0.2, 1 - distance / 500)
        rationale = f"Straight-line distance is about {distance:.0f} km; no limit was set."
    elif distance <= limit:
        value = max(0.3, 1 - distance / (limit * 2))
        rationale = f"About {distance:.0f} km away, within the {limit} km limit."
    else:
        value = 0.0
        rationale = f"About {distance:.0f} km away, beyond the {limit} km limit."
    return Factor("distance", "Logistics distance", DEFAULT_WEIGHTS["distance"], value, rationale)


def _evidence_factor(db: Session, item: InventoryItem) -> tuple[Factor, list[str]]:
    documents = list(
        db.scalars(
            select(MaterialDocument).where(
                MaterialDocument.inventory_item_id == item.id,
                MaterialDocument.deleted_at.is_(None),
            )
        )
    )
    confirmed = [d for d in documents if d.review_status == ReviewStatus.CONFIRMED]
    missing: list[str] = []
    if not documents:
        missing.append("No supporting assay or test report is attached to this inventory.")
        value, rationale = 0.1, "No supporting evidence is attached."
    elif not confirmed:
        missing.append("Attached documents have not been reviewed and approved.")
        value, rationale = 0.4, "Documents exist but none has been reviewed."
    else:
        value = min(1.0, 0.6 + 0.2 * len(confirmed))
        rationale = f"{len(confirmed)} reviewed document(s) support the declared properties."
    return Factor(
        "evidence_quality",
        "Evidence quality",
        DEFAULT_WEIGHTS["evidence_quality"],
        value,
        rationale,
    ), missing


def _freshness_factor(listing: Listing) -> Factor:
    published = listing.published_at or listing.updated_at
    if published is None:
        return Factor(
            "freshness",
            "Freshness",
            DEFAULT_WEIGHTS["freshness"],
            0.5,
            "Publication date is unknown.",
            known=False,
        )
    days = max(0, (_now() - published.replace(tzinfo=published.tzinfo or UTC)).days)
    value = max(0.2, 1 - days / 180)
    return Factor(
        "freshness",
        "Freshness",
        DEFAULT_WEIGHTS["freshness"],
        value,
        f"Published {days} day(s) ago.",
    )


def _eligible(
    db: Session, requirement: BuyerRequirement, listing: Listing, item: InventoryItem
) -> str | None:
    """Hard filters. Returns a rejection reason, or None when eligible."""
    if listing.status not in DISCOVERABLE_STATUSES:
        return "Listing is not published."
    if listing.organisation_id == requirement.organisation_id:
        return "The listing belongs to the buying organisation."
    if listing.category_id != requirement.category_id:
        return "Material category differs."
    if requirement.material_id and listing.material_id:
        if requirement.material_id != listing.material_id:
            accepted = {
                str(value).strip().lower() for value in (requirement.acceptable_alternatives or [])
            }
            material = db.get(Material, listing.material_id)
            if material is None or material.name.strip().lower() not in accepted:
                return "Material identity differs and is not an accepted alternative."
    if item.unit_code != requirement.unit_code:
        return "Inventory unit differs from the requirement unit."
    available = Decimal(item.quantity) - Decimal(item.quantity_reserved)
    if available <= 0:
        return "No available quantity."
    if available < Decimal(requirement.quantity_min):
        return "Available quantity is below the required minimum."
    if requirement.max_distance_km is not None:
        factor = _distance_factor(db, requirement, listing, item)
        if factor.value == 0.0:
            return "Distance exceeds the requirement limit."
    return None


def evaluate(
    db: Session, requirement: BuyerRequirement, listing: Listing, item: InventoryItem
) -> Candidate:
    candidate = Candidate(listing=listing, item=item)
    rejection = _eligible(db, requirement, listing, item)
    if rejection:
        candidate.rejected = rejection
        candidate.classification = "rejected"
        return candidate

    available = Decimal(item.quantity) - Decimal(item.quantity_reserved)
    comparison, property_score = compare_properties(
        requirement.required_properties or {}, item.properties or {}
    )
    missing = [
        f"No observed value for {row['property']}."
        for row in comparison
        if row["status"] == "missing"
    ]
    mismatch = [
        f"{row['property']} does not meet the declared value."
        for row in comparison
        if row["status"] == "mismatch"
    ]
    missing.extend(mismatch)

    if property_score is None:
        property_factor = Factor(
            "property_similarity",
            "Property similarity",
            DEFAULT_WEIGHTS["property_similarity"],
            0.5,
            "No properties were required.",
            known=False,
        )
    else:
        property_factor = Factor(
            "property_similarity",
            "Property similarity",
            DEFAULT_WEIGHTS["property_similarity"],
            property_score,
            f"{sum(1 for row in comparison if row['status'] == 'match')} of "
            f"{len(comparison)} declared properties match the stored values.",
            known=all(row["status"] != "missing" for row in comparison),
        )

    evidence_factor, evidence_missing = _evidence_factor(db, item)
    missing.extend(evidence_missing)

    factors = [
        property_factor,
        _application_fit(requirement, listing),
        _quantity_fit(requirement, available, item.unit_code.value),
        _distance_factor(db, requirement, listing, item),
        evidence_factor,
        _freshness_factor(listing),
    ]

    total_weight = sum(f.weight for f in factors if f.value is not None) or 1.0
    score = sum((f.value or 0) * f.weight for f in factors) / total_weight * 100
    candidate.factors = factors
    candidate.missing = missing
    candidate.score = round(score, 2)

    known_all = all(f.known for f in factors) and not any(
        row["status"] == "missing" for row in comparison
    )
    if candidate.score >= EXACT_MIN and known_all and not mismatch:
        candidate.classification = "exact"
    elif candidate.score >= POTENTIAL_MIN:
        candidate.classification = "potential"
    else:
        candidate.classification = "requires_review"
    return candidate


def _explanation(requirement: BuyerRequirement, candidate: Candidate) -> str:
    label = CLASSIFICATION_LABELS.get(candidate.classification, "Requires technical review")
    parts = [
        f"{label} ({candidate.score:.0f}/100) against '{requirement.title}'.",
        "This is decision support, not technical or regulatory approval.",
    ]
    for factor in candidate.factors:
        parts.append(f"{factor.label}: {factor.rationale}")
    if candidate.missing:
        parts.append("Missing evidence: " + " ".join(candidate.missing))
    return " ".join(parts)


def _stable_decimal(value) -> str | None:
    """Canonical fixed-scale decimal, so stored and reloaded values hash alike."""
    if value is None:
        return None
    return str(Decimal(value).quantize(Decimal("0.0001")))


def _input_snapshot(requirement: BuyerRequirement, candidate: Candidate) -> dict:
    return {
        "requirement": {
            "id": str(requirement.id),
            "title": requirement.title,
            "category_id": str(requirement.category_id),
            "material_id": str(requirement.material_id) if requirement.material_id else None,
            "quantity_min": _stable_decimal(requirement.quantity_min),
            "quantity_max": _stable_decimal(requirement.quantity_max),
            "unit_code": requirement.unit_code.value,
            "max_distance_km": requirement.max_distance_km,
            "required_properties": requirement.required_properties,
            "acceptable_alternatives": requirement.acceptable_alternatives,
        },
        "listing": {
            "id": str(candidate.listing.id),
            "title": candidate.listing.title,
            "organisation_id": str(candidate.listing.organisation_id),
            "published_at": candidate.listing.published_at.isoformat()
            if candidate.listing.published_at
            else None,
            "properties": candidate.item.properties,
            "available_quantity": _stable_decimal(
                Decimal(candidate.item.quantity) - Decimal(candidate.item.quantity_reserved)
            ),
            "unit_code": candidate.item.unit_code.value,
        },
    }


def _upsert_match(
    db: Session, requirement: BuyerRequirement, candidate: Candidate
) -> MaterialMatch:
    existing = db.scalar(
        select(MaterialMatch).where(
            MaterialMatch.requirement_id == requirement.id,
            MaterialMatch.listing_id == candidate.listing.id,
            MaterialMatch.rule_version == MATCH_RULE_VERSION,
        )
    )
    comparison, _ = compare_properties(
        requirement.required_properties or {}, candidate.item.properties or {}
    )
    snapshot = _input_snapshot(requirement, candidate)
    payload = {
        "score": Decimal(str(candidate.score)),
        "explanation": _explanation(requirement, candidate),
        "property_comparison": [{**row, "weight": None} for row in comparison],
        "missing_evidence": candidate.missing,
        "factors": [factor.as_dict() for factor in candidate.factors],
        "classification": candidate.classification,
        "inputs": snapshot,
        "input_hash": hashlib.sha256(
            json.dumps(snapshot, sort_keys=True, default=str).encode()
        ).hexdigest(),
        "generated_at": _now(),
    }
    if existing is None:
        match = MaterialMatch(
            requirement_id=requirement.id,
            listing_id=candidate.listing.id,
            rule_version=MATCH_RULE_VERSION,
            status=MatchStatus.RECOMMENDED,
            **payload,
        )
        db.add(match)
    else:
        match = existing
        for key, value in payload.items():
            setattr(match, key, value)
    return match


def recompute_requirement(
    db: Session, requirement: BuyerRequirement, *, persist: bool = True
) -> list[Candidate]:
    """Recompute all candidate listings for one requirement."""
    listings = ListingRepository(db).list_filtered(
        organisation_id=requirement.organisation_id,
        status=ListingStatus.ACTIVE,
        category_code=None,
        limit=100,
        offset=0,
    )
    candidates: list[Candidate] = []
    for listing in listings:
        if listing.category_id != requirement.category_id:
            continue
        item = db.get(InventoryItem, listing.inventory_item_id)
        if item is None:
            continue
        candidate = evaluate(db, requirement, listing, item)
        candidates.append(candidate)

    eligible = [c for c in candidates if c.rejected is None]
    eligible.sort(key=lambda c: c.score, reverse=True)
    if persist:
        for candidate in eligible[:MAX_MATCHES_PER_REQUIREMENT]:
            _upsert_match(db, requirement, candidate)
        # Listings that no longer pass the hard filters stop being proposed.
        stale = db.scalars(
            select(MaterialMatch).where(
                MaterialMatch.requirement_id == requirement.id,
                MaterialMatch.rule_version == MATCH_RULE_VERSION,
                MaterialMatch.listing_id.notin_(
                    [c.listing.id for c in eligible[:MAX_MATCHES_PER_REQUIREMENT]] or [uuid.uuid4()]
                ),
            )
        )
        for match in stale:
            match.status = MatchStatus.EXPIRED
        db.flush()
    return candidates


def recompute_for_listing(db: Session, listing: Listing) -> int:
    """Recompute open requirements in the listing's category after a change."""
    requirements = list(
        db.scalars(
            select(BuyerRequirement).where(
                BuyerRequirement.status == RequirementStatus.OPEN,
                BuyerRequirement.category_id == listing.category_id,
                BuyerRequirement.deleted_at.is_(None),
            )
        )
    )
    for requirement in requirements:
        recompute_requirement(db, requirement)
    return len(requirements)


def recompute_for_requirement(
    db: Session, ctx: TenantContext, requirement_id: uuid.UUID
) -> list[MaterialMatch]:
    requirement = RequirementRepository(db).get_own(requirement_id, ctx.organisation_id)
    if requirement is None:
        raise NotFoundError("Requirement not found.")
    recompute_requirement(db, requirement)
    return list(
        db.scalars(
            select(MaterialMatch)
            .where(
                MaterialMatch.requirement_id == requirement.id,
                MaterialMatch.rule_version == MATCH_RULE_VERSION,
                MaterialMatch.status != MatchStatus.EXPIRED,
            )
            .order_by(MaterialMatch.score.desc())
        )
    )


def mark_match_status(
    db: Session, ctx: TenantContext, match_id: uuid.UUID, status: str
) -> MaterialMatch | None:
    match = RequirementRepository(db).get_match(match_id)
    if match is None:
        return None
    if RequirementRepository(db).get_own(match.requirement_id, ctx.organisation_id) is None:
        return None
    match.status = MatchStatus(status)
    db.flush()
    return match


def classification_for(match: MaterialMatch) -> str:
    return getattr(match, "classification", None) or (
        "exact"
        if float(match.score) >= EXACT_MIN
        else "potential"
        if float(match.score) >= POTENTIAL_MIN
        else "requires_review"
    )
