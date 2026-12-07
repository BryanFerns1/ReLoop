"""Alternative-material discovery and curation.

A suggestion is discovery assistance. It never asserts safety, certification or
technical equivalence; each result discloses known properties, missing
information and the checks a qualified reviewer must perform.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.models.catalog import Material
from app.models.enums import MemberRole
from app.models.intelligence import MaterialAlternative
from app.models.requirements import BuyerRequirement
from app.repositories.requirements import RequirementRepository
from app.schemas.intelligence import (
    AlternativeCreate,
    AlternativeReview,
    AlternativeSuggestion,
)
from app.services import audit
from app.services.authorisation import TenantContext
from app.services.catalog import resolve_category

DISCLAIMER = (
    "Discovery suggestion only. Not a statement of safety, certification, "
    "technical equivalence or regulatory compliance. Qualified review and "
    "testing are required before use."
)

BASE_CHECKS = [
    "Confirm the candidate specification in writing with the supplier.",
    "Obtain a laboratory assay of the candidate stream.",
    "Obtain qualified engineering approval for the intended application.",
]


def _assert_curator(ctx: TenantContext) -> None:
    if not ctx.has_role(MemberRole.OWNER, MemberRole.ADMIN):
        raise ForbiddenError(
            "Only organisation owners or admins can curate alternatives.",
            code="CURATION_FORBIDDEN",
        )


def discover(
    db: Session,
    ctx: TenantContext,
    requirement: BuyerRequirement,
    *,
    include_unapproved: bool = False,
) -> list[AlternativeSuggestion]:
    """Suggest candidates from the taxonomy and curated mappings.

    Hard suppression always wins: a suppressed mapping is never returned.
    """
    required = requirement.required_properties or {}
    suggestions: list[AlternativeSuggestion] = []

    curated = list(
        db.scalars(
            select(MaterialAlternative).where(
                MaterialAlternative.category_id == requirement.category_id,
                MaterialAlternative.suppressed.is_(False),
                (MaterialAlternative.organisation_id == ctx.organisation_id)
                | (MaterialAlternative.organisation_id.is_(None)),
            )
        )
    )
    for row in curated:
        if not row.approved and not include_unapproved:
            continue
        known = row.known_properties or {}
        missing = [key for key in required if key not in known or known.get(key) in (None, "")]
        suggestions.append(
            AlternativeSuggestion(
                name=row.name,
                description=row.description,
                source="curated_mapping" if row.approved else "unapproved_mapping",
                approved=row.approved,
                confidence=0.8 if row.approved else 0.4,
                known_properties=known,
                missing_information=[f"No documented value for {key}." for key in missing],
                required_checks=[*(row.required_checks or []), *BASE_CHECKS],
                evidence_note=row.evidence_note,
                disclaimer=DISCLAIMER,
            )
        )

    if not suggestions or include_unapproved:
        candidates = list(
            db.scalars(
                select(Material)
                .where(
                    Material.category_id == requirement.category_id,
                    Material.is_active.is_(True),
                )
                .order_by(Material.name)
                .limit(10)
            )
        )
        accepted = {
            str(value).strip().lower() for value in (requirement.acceptable_alternatives or [])
        }
        for material in candidates:
            if requirement.material_id and material.id == requirement.material_id:
                continue
            declared = material.name.strip().lower() in accepted
            suggestions.append(
                AlternativeSuggestion(
                    name=material.name,
                    description=material.description,
                    source="taxonomy",
                    approved=False,
                    confidence=0.5 if declared else 0.3,
                    known_properties={"grade": material.grade} if material.grade else {},
                    missing_information=[f"No observed value for {key}." for key in required],
                    required_checks=list(BASE_CHECKS),
                    evidence_note=(
                        "Named as an acceptable alternative on the requirement."
                        if declared
                        else "Same material category; no evidence of suitability."
                    ),
                    disclaimer=DISCLAIMER,
                )
            )

    suggestions.sort(key=lambda s: (s.approved, s.confidence), reverse=True)
    return suggestions


def list_alternatives(
    db: Session, ctx: TenantContext, *, include_suppressed: bool = False
) -> list[MaterialAlternative]:
    stmt = select(MaterialAlternative).where(
        (MaterialAlternative.organisation_id == ctx.organisation_id)
        | (MaterialAlternative.organisation_id.is_(None))
    )
    if not include_suppressed:
        stmt = stmt.where(MaterialAlternative.suppressed.is_(False))
    return list(db.scalars(stmt.order_by(MaterialAlternative.created_at.desc())))


def create_alternative(
    db: Session, ctx: TenantContext, payload: AlternativeCreate
) -> MaterialAlternative:
    _assert_curator(ctx)
    category = resolve_category(db, payload.category_code)
    alternative = MaterialAlternative(
        category_id=category.id,
        organisation_id=ctx.organisation_id,
        name=payload.name.strip(),
        description=payload.description,
        known_properties=payload.known_properties,
        required_checks=payload.required_checks or list(BASE_CHECKS),
        evidence_note=payload.evidence_note,
        approved=payload.approved,
        suppressed=False,
        curated_by_user_id=ctx.user.id,
        provenance={
            "curated_by_user_id": str(ctx.user.id),
            "organisation_id": str(ctx.organisation_id),
            "method": "human_curation",
        },
    )
    db.add(alternative)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="alternative.created",
        entity_type="material_alternative",
        entity_id=alternative.id,
        to_state="approved" if alternative.approved else "proposed",
    )
    return alternative


def review_alternative(
    db: Session,
    ctx: TenantContext,
    alternative_id: uuid.UUID,
    payload: AlternativeReview,
) -> MaterialAlternative:
    _assert_curator(ctx)
    alternative = db.scalar(
        select(MaterialAlternative).where(
            MaterialAlternative.id == alternative_id,
            (MaterialAlternative.organisation_id == ctx.organisation_id)
            | (MaterialAlternative.organisation_id.is_(None)),
        )
    )
    if alternative is None:
        raise NotFoundError("Alternative not found.")
    if payload.suppressed and payload.approved:
        raise ConflictError(
            "An alternative cannot be approved and suppressed at the same time.",
            code="CONFLICTING_REVIEW",
        )
    previous = "approved" if alternative.approved else "proposed"
    if payload.approved is not None:
        alternative.approved = payload.approved
    if payload.suppressed is not None:
        alternative.suppressed = payload.suppressed
    if alternative.suppressed:
        alternative.approved = False
    alternative.provenance = {
        **(alternative.provenance or {}),
        "last_review": {
            "reviewer_user_id": str(ctx.user.id),
            "note": payload.note,
        },
    }
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="alternative.reviewed",
        entity_type="material_alternative",
        entity_id=alternative.id,
        from_state=previous,
        to_state="suppressed"
        if alternative.suppressed
        else ("approved" if alternative.approved else "proposed"),
        reason=payload.note,
    )
    return alternative


def requirement_for(db: Session, ctx: TenantContext, requirement_id: uuid.UUID) -> BuyerRequirement:
    requirement = RequirementRepository(db).get_own(requirement_id, ctx.organisation_id)
    if requirement is None:
        raise NotFoundError("Requirement not found.")
    return requirement
