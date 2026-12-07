"""Inquiries, exchanges and shipments."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    JSONType,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    enum_type,
    utcnow,
)
from app.models.enums import ExchangeStatus, InquiryStatus, ShipmentStatus, UnitCode


class Inquiry(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "inquiries"

    listing_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("listings.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    buyer_organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    supplier_organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    match_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("material_matches.id", ondelete="SET NULL"), index=True
    )
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    requested_quantity: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    unit_code: Mapped[UnitCode] = mapped_column(
        enum_type(UnitCode, "unit_code", length=8), nullable=False
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[InquiryStatus] = mapped_column(
        enum_type(InquiryStatus, "inquiry_status"), nullable=False, default=InquiryStatus.PENDING
    )
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("requested_quantity > 0", name="requested_quantity_positive"),
        CheckConstraint(
            "buyer_organisation_id <> supplier_organisation_id",
            name="inquiry_parties_distinct",
        ),
        Index("ix_inquiries_buyer_status", "buyer_organisation_id", "status"),
        Index("ix_inquiries_supplier_status", "supplier_organisation_id", "status"),
    )


class Exchange(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Historic transaction record. Exchanges are never hard-deleted; a cancelled
    exchange keeps its row so traceability stays coherent."""

    __tablename__ = "exchanges"

    listing_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("listings.id", ondelete="RESTRICT"), index=True
    )
    inquiry_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("inquiries.id", ondelete="SET NULL"), unique=True
    )
    supplier_organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    receiver_organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    quantity: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    unit_code: Mapped[UnitCode] = mapped_column(
        enum_type(UnitCode, "unit_code", length=8), nullable=False
    )
    terms: Mapped[dict | None] = mapped_column(JSONType)
    status: Mapped[ExchangeStatus] = mapped_column(
        enum_type(ExchangeStatus, "exchange_status"),
        nullable=False,
        default=ExchangeStatus.REQUESTED,
        index=True,
    )
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint(
            "supplier_organisation_id <> receiver_organisation_id",
            name="exchange_parties_distinct",
        ),
        CheckConstraint(
            "status <> 'completed' OR completed_at IS NOT NULL",
            name="completed_exchange_has_timestamp",
        ),
        Index("ix_exchanges_supplier_status", "supplier_organisation_id", "status"),
        Index("ix_exchanges_receiver_status", "receiver_organisation_id", "status"),
    )


class Shipment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "shipments"

    exchange_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("exchanges.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    carrier_name: Mapped[str] = mapped_column(String(160), nullable=False)
    carrier_reference: Mapped[str | None] = mapped_column(String(120))
    origin_text: Mapped[str] = mapped_column(String(255), nullable=False)
    destination_text: Mapped[str] = mapped_column(String(255), nullable=False)
    dispatch_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    eta_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[ShipmentStatus] = mapped_column(
        enum_type(ShipmentStatus, "shipment_status"),
        nullable=False,
        default=ShipmentStatus.SCHEDULED,
    )
    evidence_document_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("material_documents.id", ondelete="SET NULL")
    )
    evidence: Mapped[dict | None] = mapped_column(JSONType)

    __table_args__ = (
        CheckConstraint(
            "status <> 'delivered' OR delivered_at IS NOT NULL",
            name="delivered_shipment_has_timestamp",
        ),
        Index("ix_shipments_status_eta", "status", "eta_at"),
    )
