"""Buyer requirement lifecycle."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.models.enums import RequirementStatus
from app.models.requirements import BuyerRequirement
from app.repositories.requirements import RequirementRepository
from app.schemas.commerce import RequirementCreate, RequirementStatusUpdate, RequirementUpdate
from app.services import audit
from app.services.authorisation import TenantContext
from app.services.catalog import resolve_category, resolve_material

REQUIREMENT_SORTABLE = {
    "created_at": BuyerRequirement.created_at,
    "updated_at": BuyerRequirement.updated_at,
    "title": BuyerRequirement.title,
    "needed_by": BuyerRequirement.needed_by,
}

# A closed requirement is a terminal commercial decision; paused is reversible.
REQUIREMENT_TRANSITIONS: dict[RequirementStatus, set[RequirementStatus]] = {
    RequirementStatus.OPEN: {RequirementStatus.PAUSED, RequirementStatus.CLOSED},
    RequirementStatus.PAUSED: {RequirementStatus.OPEN, RequirementStatus.CLOSED},
    RequirementStatus.CLOSED: set(),
    RequirementStatus.FULFILLED: set(),
}


def _now() -> datetime:
    return datetime.now(UTC)


def get_requirement(db: Session, ctx: TenantContext, requirement_id: uuid.UUID) -> BuyerRequirement:
    requirement = RequirementRepository(db).get_own(requirement_id, ctx.organisation_id)
    if requirement is None:
        raise NotFoundError("Requirement not found.")
    return requirement


def list_requirements(
    db: Session,
    ctx: TenantContext,
    *,
    status: RequirementStatus | None = None,
    search: str | None = None,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[BuyerRequirement], int]:
    repo = RequirementRepository(db)
    items = repo.list_filtered(
        organisation_id=ctx.organisation_id,
        status=status,
        search=search,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    total = repo.count_filtered(organisation_id=ctx.organisation_id, status=status, search=search)
    return items, total


def _validate_quantities(quantity_min, quantity_max) -> None:
    if quantity_max is not None and quantity_min is not None and quantity_max < quantity_min:
        raise BadRequestError(
            "quantity_max must be greater than or equal to quantity_min.",
            code="VALIDATION_ERROR",
            details=[{"field": "quantity_max", "reason": "must be >= quantity_min"}],
        )


def create_requirement(
    db: Session, ctx: TenantContext, payload: RequirementCreate
) -> BuyerRequirement:
    _validate_quantities(payload.quantity_min, payload.quantity_max)
    category = resolve_category(db, payload.category_code)
    material = resolve_material(db, payload.material_id, category.id)

    requirement = BuyerRequirement(
        organisation_id=ctx.organisation_id,
        material_id=material.id if material else None,
        category_id=category.id,
        title=payload.title.strip(),
        target_industry=payload.target_industry,
        application=payload.application,
        quantity_min=payload.quantity_min,
        quantity_max=payload.quantity_max,
        unit_code=payload.unit_code,
        max_distance_km=payload.max_distance_km,
        required_properties=payload.required_properties,
        acceptable_alternatives=payload.acceptable_alternatives,
        location_text=payload.location_text,
        needed_by=payload.needed_by,
        status=RequirementStatus.OPEN,
    )
    db.add(requirement)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="requirement.created",
        entity_type="requirement",
        entity_id=requirement.id,
        to_state=requirement.status.value,
    )
    return requirement


def update_requirement(
    db: Session,
    ctx: TenantContext,
    requirement_id: uuid.UUID,
    payload: RequirementUpdate,
) -> BuyerRequirement:
    requirement = get_requirement(db, ctx, requirement_id)
    if requirement.status == RequirementStatus.CLOSED:
        raise ConflictError(
            "A closed requirement cannot be edited.",
            code="REQUIREMENT_CLOSED",
        )

    data = payload.model_dump(exclude_unset=True)
    category_code = data.pop("category_code", None)
    category_id = requirement.category_id
    if category_code is not None:
        category = resolve_category(db, category_code)
        category_id = category.id
        data["category_id"] = category.id
    if "material_id" in data:
        data["material_id"] = (
            resolve_material(db, data["material_id"], category_id).id
            if data["material_id"]
            else None
        )
    elif category_code is not None and requirement.material_id is not None:
        current = resolve_material(db, requirement.material_id, requirement.category_id)
        if current is None or current.category_id != category_id:
            data["material_id"] = None

    quantity_min = data.get("quantity_min", requirement.quantity_min)
    quantity_max = data.get("quantity_max", requirement.quantity_max)
    _validate_quantities(quantity_min, quantity_max)

    for field, value in data.items():
        setattr(requirement, field, value)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="requirement.updated",
        entity_type="requirement",
        entity_id=requirement.id,
        metadata={"fields": sorted(data)},
    )
    return requirement


def change_status(
    db: Session,
    ctx: TenantContext,
    requirement_id: uuid.UUID,
    payload: RequirementStatusUpdate,
) -> BuyerRequirement:
    requirement = get_requirement(db, ctx, requirement_id)
    if payload.status == requirement.status:
        return requirement
    allowed = REQUIREMENT_TRANSITIONS[requirement.status]
    if payload.status not in allowed:
        raise ConflictError(
            "Invalid requirement status transition.",
            code="INVALID_STATUS_TRANSITION",
            context={
                "current": requirement.status.value,
                "target": payload.status.value,
                "allowed": sorted(s.value for s in allowed),
            },
        )
    previous = requirement.status
    requirement.status = payload.status
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="requirement.status_changed",
        entity_type="requirement",
        entity_id=requirement.id,
        from_state=previous.value,
        to_state=payload.status.value,
        reason=payload.reason,
    )
    return requirement


def list_matches(
    db: Session,
    ctx: TenantContext,
    requirement_id: uuid.UUID,
    *,
    limit: int = 20,
    offset: int = 0,
):
    get_requirement(db, ctx, requirement_id)
    repo = RequirementRepository(db)
    return (
        repo.matches(requirement_id=requirement_id, limit=limit, offset=offset),
        repo.count_matches(requirement_id=requirement_id),
    )


def list_all_matches(
    db: Session,
    ctx: TenantContext,
    *,
    status: str | None = None,
    limit: int = 20,
    offset: int = 0,
):
    repo = RequirementRepository(db)
    return (
        repo.list_matches(
            organisation_id=ctx.organisation_id, status=status, limit=limit, offset=offset
        ),
        repo.count_org_matches(organisation_id=ctx.organisation_id, status=status),
    )


def get_match(db: Session, ctx: TenantContext, match_id: uuid.UUID):
    match = RequirementRepository(db).get_match(match_id)
    if match is None:
        raise NotFoundError("Match not found.")
    requirement = RequirementRepository(db).get_own(match.requirement_id, ctx.organisation_id)
    if requirement is None:
        raise NotFoundError("Match not found.")
    return match, requirement


def update_match_status(db: Session, ctx: TenantContext, match_id: uuid.UUID, status) -> object:
    match, _requirement = get_match(db, ctx, match_id)
    match.status = status
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="match.status_changed",
        entity_type="material_match",
        entity_id=match.id,
        to_state=status.value,
    )
    return match


__all__ = [
    "REQUIREMENT_SORTABLE",
    "change_status",
    "create_requirement",
    "get_match",
    "get_requirement",
    "list_all_matches",
    "list_matches",
    "list_requirements",
    "update_match_status",
    "update_requirement",
    "select",
]
