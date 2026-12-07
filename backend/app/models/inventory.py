"""Inventory, published listings and organisation interests."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    JSONType,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    enum_type,
)
from app.models.enums import ListingStatus, ListingVisibility, UnitCode


class OrganisationMaterialInterest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Material interests selected during onboarding."""

    __tablename__ = "organisation_material_interests"

    organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    material_category_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("material_categories.id", ondelete="CASCADE"), nullable=False, index=True
    )

    __table_args__ = (
        UniqueConstraint(
            "organisation_id",
            "material_category_id",
            name="uq_organisation_material_interests_org_category",
        ),
    )


class InventoryItem(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """A physical residual-material stream held by a facility."""

    __tablename__ = "inventory_items"

    organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    material_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("materials.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("material_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    grade: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)

    # Precise decimal storage. Never float for business quantities.
    quantity: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    unit_code: Mapped[UnitCode] = mapped_column(
        enum_type(UnitCode, "unit_code", length=8), nullable=False
    )
    quantity_reserved: Mapped[float] = mapped_column(
        Numeric(18, 4), nullable=False, default=0, server_default="0"
    )

    location_text: Mapped[str] = mapped_column(String(255), nullable=False)
    latitude: Mapped[float | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[float | None] = mapped_column(Numeric(9, 6))

    available_from: Mapped[date | None] = mapped_column(Date)
    available_until: Mapped[date | None] = mapped_column(Date)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    properties: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)

    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("quantity_reserved >= 0", name="quantity_reserved_non_negative"),
        CheckConstraint("quantity_reserved <= quantity", name="quantity_reserved_within_quantity"),
        CheckConstraint(
            "available_until IS NULL OR available_from IS NULL OR available_until >= available_from",
            name="availability_window_ordered",
        ),
        Index("ix_inventory_items_org_available", "organisation_id", "is_available"),
    )


class Listing(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Published offer. Draft listings are visible only to their organisation."""

    __tablename__ = "listings"

    organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    inventory_item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    # Denormalised for marketplace filtering without extra joins.
    material_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("materials.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("material_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[ListingStatus] = mapped_column(
        enum_type(ListingStatus, "listing_status"),
        nullable=False,
        default=ListingStatus.DRAFT,
        index=True,
    )
    visibility: Mapped[ListingVisibility] = mapped_column(
        enum_type(ListingVisibility, "listing_visibility"),
        nullable=False,
        default=ListingVisibility.NETWORK,
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    terms: Mapped[dict | None] = mapped_column(JSONType)

    __table_args__ = (
        CheckConstraint(
            "status <> 'active' OR published_at IS NOT NULL", name="active_listing_has_publish_time"
        ),
        Index("ix_listings_status_visibility", "status", "visibility"),
        Index("ix_listings_org_status", "organisation_id", "status"),
    )
