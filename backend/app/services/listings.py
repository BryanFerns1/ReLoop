"""Inventory and marketplace workflows.

Mirrors the frontend flow: add a material stream -> save draft -> publish to the
marketplace -> receive inquiries. Business rules live here, never in handlers.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.models.enums import (
    ListingStatus,
    MemberRole,
    VerificationStatus,
)
from app.models.identity import Organisation
from app.models.inventory import InventoryItem, Listing
from app.repositories.inventory import InventoryRepository
from app.repositories.listings import ListingRepository
from app.schemas.inventory import (
    InventoryItemCreate,
    InventoryItemUpdate,
    ListingCreate,
    ListingDetail,
)
from app.services import audit
from app.services.authorisation import TenantContext
from app.services.catalog import resolve_category, resolve_material

INVENTORY_SORTABLE = {
    "updated_at": InventoryItem.updated_at,
    "created_at": InventoryItem.created_at,
    "title": InventoryItem.title,
    "quantity": InventoryItem.quantity,
}


def _now() -> datetime:
    return datetime.now(UTC)


# ------------------------------------------------------------------ inventory
def list_inventory(
    db: Session,
    ctx: TenantContext,
    *,
    category_code: str | None = None,
    search: str | None = None,
    is_available: bool | None = None,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[InventoryItem], int]:
    repo = InventoryRepository(db)
    items = repo.list_filtered(
        organisation_id=ctx.organisation_id,
        category_code=category_code,
        search=search,
        is_available=is_available,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    total = repo.count_filtered(
        organisation_id=ctx.organisation_id,
        category_code=category_code,
        search=search,
        is_available=is_available,
    )
    return items, total


def get_inventory_item(db: Session, ctx: TenantContext, item_id: uuid.UUID) -> InventoryItem:
    item = InventoryRepository(db).get_own(item_id, ctx.organisation_id)
    if item is None:
        raise NotFoundError("Inventory item not found.")
    return item


def create_inventory_item(
    db: Session, ctx: TenantContext, payload: InventoryItemCreate
) -> InventoryItem:
    if payload.available_from and payload.available_until:
        if payload.available_until < payload.available_from:
            raise BadRequestError(
                "available_until must be on or after available_from.",
                code="VALIDATION_ERROR",
                details=[
                    {"field": "available_until", "reason": "must be on or after available_from"}
                ],
            )

    category = resolve_category(db, payload.category_code)
    material = resolve_material(db, payload.material_id, category.id)

    item = InventoryItem(
        organisation_id=ctx.organisation_id,
        material_id=material.id if material else None,
        category_id=category.id,
        title=payload.title.strip(),
        grade=payload.grade,
        description=payload.description,
        quantity=payload.quantity,
        unit_code=payload.unit_code,
        location_text=payload.location_text,
        latitude=payload.latitude,
        longitude=payload.longitude,
        available_from=payload.available_from,
        available_until=payload.available_until,
        properties=payload.properties,
    )
    db.add(item)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="inventory.created",
        entity_type="inventory_item",
        entity_id=item.id,
        to_state=item.unit_code.value,
        metadata={"quantity": str(payload.quantity), "title": item.title},
    )
    return item


def update_inventory_item(
    db: Session, ctx: TenantContext, item_id: uuid.UUID, payload: InventoryItemUpdate
) -> InventoryItem:
    item = get_inventory_item(db, ctx, item_id)
    data = payload.model_dump(exclude_unset=True)

    category_code = data.pop("category_code", None)
    category_id = item.category_id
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
    elif category_code is not None and item.material_id is not None:
        # A category change invalidates an implicit material reference.
        current_material = resolve_material(db, item.material_id, item.category_id)
        if current_material is None or current_material.category_id != category_id:
            data["material_id"] = None

    quantity = data.get("quantity")
    if quantity is not None and Decimal(quantity) < Decimal(item.quantity_reserved):
        raise BadRequestError(
            "Quantity cannot be lower than the quantity reserved by exchanges.",
            code="QUANTITY_BELOW_RESERVED",
            details=[{"field": "quantity", "reason": "must be at least the reserved quantity"}],
            context={"quantity_reserved": str(item.quantity_reserved)},
        )
    if "unit_code" in data and data["unit_code"] != item.unit_code:
        if Decimal(item.quantity_reserved) > 0:
            raise ConflictError(
                "The unit cannot change while quantity is reserved by exchanges.",
                code="UNIT_LOCKED_BY_RESERVATION",
            )

    available_from = data.get("available_from", item.available_from)
    available_until = data.get("available_until", item.available_until)
    if available_from and available_until and available_until < available_from:
        raise BadRequestError(
            "available_until must be on or after available_from.",
            code="VALIDATION_ERROR",
            details=[{"field": "available_until", "reason": "must be on or after available_from"}],
        )

    previous = item.status if isinstance(item, Listing) else None
    for field, value in data.items():
        setattr(item, field, value)
    db.flush()

    audit.record_for_tenant(
        db,
        ctx,
        action="inventory.updated",
        entity_type="inventory_item",
        entity_id=item.id,
        metadata={"fields": sorted(data), "previous_status": previous},
    )
    return item


def archive_inventory_item(db: Session, ctx: TenantContext, item_id: uuid.UUID) -> InventoryItem:
    item = get_inventory_item(db, ctx, item_id)
    if Decimal(item.quantity_reserved) > 0:
        raise ConflictError(
            "Inventory with reserved quantity cannot be archived.",
            code="INVENTORY_HAS_RESERVATIONS",
            context={"quantity_reserved": str(item.quantity_reserved)},
        )
    item.deleted_at = _now()
    item.is_available = False
    for listing in ListingRepository(db).list_for_organisation(ctx.organisation_id):
        if listing.inventory_item_id == item.id and listing.status != ListingStatus.ARCHIVED:
            listing.status = ListingStatus.ARCHIVED
            listing.archived_at = _now()
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="inventory.archived",
        entity_type="inventory_item",
        entity_id=item.id,
    )
    return item


# ------------------------------------------------------------------- listings
def create_listing(db: Session, ctx: TenantContext, payload: ListingCreate) -> Listing:
    item = InventoryRepository(db).get_own(payload.inventory_item_id, ctx.organisation_id)
    if item is None:
        raise NotFoundError("Inventory item not found.")

    listing = Listing(
        organisation_id=ctx.organisation_id,
        inventory_item_id=item.id,
        material_id=item.material_id,
        category_id=item.category_id,
        title=(payload.title or item.title).strip(),
        description=payload.description or item.description,
        status=ListingStatus.DRAFT,
        visibility=payload.visibility,
        terms=payload.terms,
    )
    db.add(listing)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="listing.created",
        entity_type="listing",
        entity_id=listing.id,
        to_state=listing.status.value,
        metadata={"inventory_item_id": str(item.id)},
    )
    return listing


def publish_listing(db: Session, ctx: TenantContext, listing_id: uuid.UUID) -> Listing:
    listing = get_own_listing(db, ctx, listing_id)
    if listing.status not in (ListingStatus.DRAFT, ListingStatus.PENDING_VERIFICATION):
        raise ConflictError(
            "Only draft or pending listings can be published.",
            code="INVALID_STATUS_TRANSITION",
            context={"current": listing.status.value, "allowed": ["draft", "pending_verification"]},
        )

    item = InventoryRepository(db).get_own(listing.inventory_item_id, ctx.organisation_id)
    if item is None or not item.is_available:
        raise ConflictError(
            "The inventory item is not available for listing.",
            code="INVENTORY_UNAVAILABLE",
        )
    if Decimal(item.quantity) - Decimal(item.quantity_reserved) <= 0:
        raise ConflictError(
            "The inventory item has no available quantity to list.",
            code="INSUFFICIENT_QUANTITY",
            context={"available": str(Decimal(item.quantity) - Decimal(item.quantity_reserved))},
        )

    organisation = db.get(Organisation, ctx.organisation_id)
    verified = organisation is not None and (
        organisation.verification_status == VerificationStatus.VERIFIED
    )
    listing.status = ListingStatus.ACTIVE if verified else ListingStatus.PENDING_VERIFICATION
    listing.published_at = _now()
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="listing.published",
        entity_type="listing",
        entity_id=listing.id,
        to_state=listing.status.value,
    )
    return listing


def archive_listing(db: Session, ctx: TenantContext, listing_id: uuid.UUID) -> Listing:
    listing = get_own_listing(db, ctx, listing_id)
    if listing.status == ListingStatus.ARCHIVED:
        return listing
    listing.status = ListingStatus.ARCHIVED
    listing.archived_at = _now()
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="listing.archived",
        entity_type="listing",
        entity_id=listing.id,
        to_state=listing.status.value,
    )
    return listing


def get_own_listing(db: Session, ctx: TenantContext, listing_id: uuid.UUID) -> Listing:
    listing = ListingRepository(db).get(listing_id)
    if listing is None or listing.organisation_id != ctx.organisation_id:
        raise NotFoundError("Listing not found.")
    return listing


def visible_listing(db: Session, ctx: TenantContext, listing_id: uuid.UUID) -> Listing:
    repo = ListingRepository(db)
    listing = repo.get(listing_id)
    if listing is None or not repo.can_view(listing, ctx.organisation_id):
        raise NotFoundError("Listing not found.")
    return listing


def list_marketplace(
    db: Session,
    ctx: TenantContext,
    *,
    status: ListingStatus | None = None,
    category_code: str | None = None,
    search: str | None = None,
    own_only: bool = False,
    sort: list | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Listing], int]:
    repo = ListingRepository(db)
    listings = repo.list_filtered(
        organisation_id=ctx.organisation_id,
        status=status,
        category_code=category_code,
        search=search,
        own_only=own_only,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    total = repo.count_filtered(
        organisation_id=ctx.organisation_id,
        status=status,
        category_code=category_code,
        search=search,
        own_only=own_only,
    )
    return listings, total


def listing_detail(db: Session, listing: Listing) -> ListingDetail:
    item = db.get(InventoryItem, listing.inventory_item_id)
    detail = ListingDetail.model_validate(listing)
    if item is not None:
        detail.quantity = item.quantity
        detail.quantity_available = max(
            Decimal("0"), Decimal(item.quantity) - Decimal(item.quantity_reserved)
        )
        detail.unit_code = item.unit_code
        detail.location_text = item.location_text
        detail.grade = item.grade
        detail.properties = item.properties
    return detail


def ensure_can_inquire(ctx: TenantContext) -> None:
    if ctx.has_role(MemberRole.VIEWER):
        raise BadRequestError(
            "Viewers cannot submit inquiries.",
            code="FORBIDDEN",
            status_code=403,
        )
