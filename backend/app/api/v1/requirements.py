"""Buyer requirements, explainable matches and curated alternatives."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.pagination import (
    Page,
    PageParams,
    build_page,
    page_params,
    resolve_sort,
)
from app.models.enums import RequirementStatus
from app.schemas.commerce import (
    MatchRead,
    MatchStatusUpdate,
    RequirementCreate,
    RequirementRead,
    RequirementStatusUpdate,
    RequirementUpdate,
)
from app.schemas.intelligence import (
    AlternativeCreate,
    AlternativeRead,
    AlternativeReview,
    AlternativeSuggestion,
)
from app.services import alternatives as alternative_service
from app.services import matching
from app.services import requirements as service
from app.services.authorisation import TenantContext

router = APIRouter(tags=["requirements"])


@router.get("/requirements", response_model=Page[RequirementRead])
def list_requirements(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None, description="e.g. -created_at"),
    status_filter: RequirementStatus | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=120),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    requirements, total = service.list_requirements(
        db,
        ctx,
        status=status_filter,
        search=q,
        sort=resolve_sort(sort, service.REQUIREMENT_SORTABLE, "-created_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([RequirementRead.model_validate(r) for r in requirements], total, params)


@router.post(
    "/requirements",
    response_model=RequirementRead,
    status_code=status.HTTP_201_CREATED,
)
def create_requirement(
    payload: RequirementCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> RequirementRead:
    requirement = service.create_requirement(db, ctx, payload)
    matching.recompute_requirement(db, requirement)
    db.commit()
    return RequirementRead.model_validate(requirement)


@router.get("/requirements/{requirement_id}", response_model=RequirementRead)
def read_requirement(
    requirement_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> RequirementRead:
    return RequirementRead.model_validate(service.get_requirement(db, ctx, requirement_id))


@router.patch("/requirements/{requirement_id}", response_model=RequirementRead)
def update_requirement(
    requirement_id: uuid.UUID,
    payload: RequirementUpdate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> RequirementRead:
    requirement = service.update_requirement(db, ctx, requirement_id, payload)
    matching.recompute_requirement(db, requirement)
    db.commit()
    return RequirementRead.model_validate(requirement)


@router.post(
    "/requirements/{requirement_id}/status",
    response_model=RequirementRead,
    summary="Pause, reopen or close a requirement",
)
def change_requirement_status(
    requirement_id: uuid.UUID,
    payload: RequirementStatusUpdate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> RequirementRead:
    requirement = service.change_status(db, ctx, requirement_id, payload)
    db.commit()
    return RequirementRead.model_validate(requirement)


@router.get(
    "/requirements/{requirement_id}/matches",
    response_model=Page[MatchRead],
)
def read_matches(
    requirement_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    matches, total = service.list_matches(
        db, ctx, requirement_id, limit=params.limit, offset=params.offset
    )
    return build_page([MatchRead.model_validate(m) for m in matches], total, params)


@router.post(
    "/requirements/{requirement_id}/matches/recompute",
    response_model=Page[MatchRead],
    summary="Recompute deterministic matches for one requirement",
)
def recompute_matches(
    requirement_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    matches = matching.recompute_for_requirement(db, ctx, requirement_id)
    db.commit()
    page_items = matches[params.offset : params.offset + params.limit]
    return build_page([MatchRead.model_validate(m) for m in page_items], len(matches), params)


@router.get(
    "/requirements/{requirement_id}/alternatives",
    response_model=list[AlternativeSuggestion],
    summary="Discovery suggestions with missing evidence and required checks",
)
def read_alternatives(
    requirement_id: uuid.UUID,
    include_unapproved: bool = Query(default=False),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> list[AlternativeSuggestion]:
    requirement = alternative_service.requirement_for(db, ctx, requirement_id)
    return alternative_service.discover(db, ctx, requirement, include_unapproved=include_unapproved)


@router.get("/matches", response_model=Page[MatchRead], summary="Organisation matches")
def list_matches(
    params: PageParams = Depends(page_params),
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    matches, total = service.list_all_matches(
        db, ctx, status=status_filter, limit=params.limit, offset=params.offset
    )
    return build_page([MatchRead.model_validate(m) for m in matches], total, params)


@router.post("/matches/{match_id}/status", response_model=MatchRead)
def update_match_status(
    match_id: uuid.UUID,
    payload: MatchStatusUpdate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> MatchRead:
    match = service.update_match_status(db, ctx, match_id, payload.status)
    db.commit()
    return MatchRead.model_validate(match)


# ------------------------------------------------------------------ curation
@router.get("/alternatives", response_model=Page[AlternativeRead])
def list_alternatives(
    params: PageParams = Depends(page_params),
    include_suppressed: bool = Query(default=False),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    rows = alternative_service.list_alternatives(db, ctx, include_suppressed=include_suppressed)
    page_items = rows[params.offset : params.offset + params.limit]
    return build_page(
        [AlternativeRead.model_validate(row) for row in page_items], len(rows), params
    )


@router.post(
    "/alternatives",
    response_model=AlternativeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Curate an alternative mapping (owner/admin)",
)
def create_alternative(
    payload: AlternativeCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> AlternativeRead:
    alternative = alternative_service.create_alternative(db, ctx, payload)
    db.commit()
    return AlternativeRead.model_validate(alternative)


@router.patch(
    "/alternatives/{alternative_id}",
    response_model=AlternativeRead,
    summary="Approve or suppress a curated alternative (owner/admin)",
)
def review_alternative(
    alternative_id: uuid.UUID,
    payload: AlternativeReview,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> AlternativeRead:
    alternative = alternative_service.review_alternative(db, ctx, alternative_id, payload)
    db.commit()
    return AlternativeRead.model_validate(alternative)
