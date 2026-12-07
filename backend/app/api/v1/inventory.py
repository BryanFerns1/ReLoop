"""Inventory and marketplace endpoints with paged collections."""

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
from app.models.enums import ListingStatus
from app.models.inventory import Listing
from app.schemas.commerce import InquiryCreate, InquiryRead, ListingInquiryCreate
from app.schemas.inventory import (
    InventoryItemCreate,
    InventoryItemRead,
    InventoryItemUpdate,
    ListingCreate,
    ListingDetail,
    ListingRead,
)
from app.services import inquiries as inquiry_service
from app.services import listings as service
from app.services.authorisation import TenantContext

router = APIRouter(tags=["inventory"])

LISTING_SORTABLE = {
    "updated_at": Listing.updated_at,
    "created_at": Listing.created_at,
    "published_at": Listing.published_at,
    "title": Listing.title,
}


# ------------------------------------------------------------------ inventory
@router.get("/inventory", response_model=Page[InventoryItemRead], summary="Inventory")
def list_inventory(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None, description="e.g. -updated_at"),
    category: str | None = Query(default=None, max_length=60),
    q: str | None = Query(default=None, max_length=120),
    is_available: bool | None = Query(default=None),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    items, total = service.list_inventory(
        db,
        ctx,
        category_code=category,
        search=q,
        is_available=is_available,
        sort=resolve_sort(sort, service.INVENTORY_SORTABLE, "-updated_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([InventoryItemRead.model_validate(i) for i in items], total, params)


@router.post(
    "/inventory",
    response_model=InventoryItemRead,
    status_code=status.HTTP_201_CREATED,
    summary="Add a material stream to inventory",
)
def create_inventory(
    payload: InventoryItemCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InventoryItemRead:
    item = service.create_inventory_item(db, ctx, payload)
    db.commit()
    return InventoryItemRead.model_validate(item)


@router.get("/inventory/{item_id}", response_model=InventoryItemRead)
def read_inventory(
    item_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InventoryItemRead:
    return InventoryItemRead.model_validate(service.get_inventory_item(db, ctx, item_id))


@router.patch("/inventory/{item_id}", response_model=InventoryItemRead)
def update_inventory(
    item_id: uuid.UUID,
    payload: InventoryItemUpdate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InventoryItemRead:
    item = service.update_inventory_item(db, ctx, item_id, payload)
    db.commit()
    return InventoryItemRead.model_validate(item)


@router.post("/inventory/{item_id}/archive", response_model=InventoryItemRead)
def archive_inventory(
    item_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InventoryItemRead:
    item = service.archive_inventory_item(db, ctx, item_id)
    db.commit()
    return InventoryItemRead.model_validate(item)


# ------------------------------------------------------------------ marketplace
@router.get("/listings", response_model=Page[ListingRead], summary="Visible listings")
def list_listings(
    params: PageParams = Depends(page_params),
    sort: str | None = Query(default=None, description="e.g. -published_at"),
    status_filter: ListingStatus | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None, max_length=60),
    q: str | None = Query(default=None, max_length=120),
    own_only: bool = Query(default=False, description="Only the active organisation's listings"),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    listings, total = service.list_marketplace(
        db,
        ctx,
        status=status_filter,
        category_code=category,
        search=q,
        own_only=own_only,
        sort=resolve_sort(sort, LISTING_SORTABLE, "-updated_at"),
        limit=params.limit,
        offset=params.offset,
    )
    return build_page([ListingRead.model_validate(x) for x in listings], total, params)


@router.post(
    "/listings",
    response_model=ListingRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a draft listing from inventory",
)
def create_listing(
    payload: ListingCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ListingRead:
    listing = service.create_listing(db, ctx, payload)
    db.commit()
    return ListingRead.model_validate(listing)


@router.get("/listings/{listing_id}", response_model=ListingDetail)
def read_listing(
    listing_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ListingDetail:
    listing = service.visible_listing(db, ctx, listing_id)
    return service.listing_detail(db, listing)


@router.post("/listings/{listing_id}/publish", response_model=ListingRead)
def publish_listing(
    listing_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ListingRead:
    listing = service.publish_listing(db, ctx, listing_id)
    db.commit()
    return ListingRead.model_validate(listing)


@router.post("/listings/{listing_id}/archive", response_model=ListingRead)
def archive_listing(
    listing_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ListingRead:
    listing = service.archive_listing(db, ctx, listing_id)
    db.commit()
    return ListingRead.model_validate(listing)


@router.post(
    "/listings/{listing_id}/inquiries",
    response_model=InquiryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a buyer inquiry",
)
def create_inquiry(
    listing_id: uuid.UUID,
    payload: ListingInquiryCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> InquiryRead:
    inquiry = inquiry_service.create_inquiry(
        db,
        ctx,
        InquiryCreate(
            listing_id=listing_id,
            requested_quantity=payload.requested_quantity,
            unit_code=payload.unit_code,
            message=payload.message,
        ),
    )
    db.commit()
    return InquiryRead.model_validate(inquiry)
