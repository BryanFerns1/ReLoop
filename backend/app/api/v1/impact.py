"""Impact endpoints: measured diversion plus explicitly sourced estimates."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.pagination import Page, PageParams, build_page, page_params
from app.schemas.misc import ImpactRecordRead, ImpactSummary
from app.services import impact as service
from app.services.authorisation import TenantContext

router = APIRouter(prefix="/impact", tags=["impact"])


@router.get(
    "/summary",
    response_model=ImpactSummary,
    summary="Impact with methodology, boundaries and omitted metrics",
)
def read_summary(
    ctx: TenantContext = Depends(get_tenant), db: Session = Depends(get_db)
) -> ImpactSummary:
    return service.summary(db, ctx)


@router.get("/records", response_model=Page[ImpactRecordRead])
def read_records(
    params: PageParams = Depends(page_params),
    methodology_version: str | None = Query(default=None, max_length=50),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    records = service.records(db, ctx)
    if methodology_version:
        records = [r for r in records if r.methodology_version == methodology_version]
    page_items = records[params.offset : params.offset + params.limit]
    return build_page(
        [ImpactRecordRead.model_validate(r) for r in page_items], len(records), params
    )
