"""Logistics estimates and consolidation suggestions."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.pagination import Page, PageParams, build_page, page_params
from app.schemas.intelligence import (
    ConsolidationSuggestion,
    RouteEstimateCreate,
    RouteEstimateRead,
)
from app.services import logistics as service
from app.services.authorisation import TenantContext

router = APIRouter(prefix="/logistics", tags=["logistics"])


@router.post(
    "/estimates",
    response_model=RouteEstimateRead,
    status_code=status.HTTP_201_CREATED,
    summary="Provider road route, or a clearly labelled approximation",
)
def create_estimate(
    payload: RouteEstimateCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> RouteEstimateRead:
    return service.estimate(db, ctx, payload)


@router.get("/estimates", response_model=Page[RouteEstimateRead])
def list_estimates(
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    estimates = service.list_estimates(db, ctx)
    page_items = estimates[params.offset : params.offset + params.limit]
    return build_page(page_items, len(estimates), params)


@router.get(
    "/consolidation-suggestions",
    response_model=list[ConsolidationSuggestion],
    summary="Advisory grouping of open shipments sharing a destination",
)
def consolidation_suggestions(
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> list[ConsolidationSuggestion]:
    return service.consolidation_suggestions(db, ctx)
