"""Buyer requirements and generated material matches."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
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
    utcnow,
)
from app.models.enums import MatchStatus, RequirementStatus, UnitCode


class BuyerRequirement(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "buyer_requirements"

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
    target_industry: Mapped[str | None] = mapped_column(String(160))
    application: Mapped[str | None] = mapped_column(Text)
    acceptable_alternatives: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)

    quantity_min: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    quantity_max: Mapped[float | None] = mapped_column(Numeric(18, 4))
    unit_code: Mapped[UnitCode] = mapped_column(
        enum_type(UnitCode, "unit_code", length=8), nullable=False
    )
    max_distance_km: Mapped[int | None] = mapped_column(Integer)
    required_properties: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)

    location_text: Mapped[str | None] = mapped_column(String(255))
    latitude: Mapped[float | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[float | None] = mapped_column(Numeric(9, 6))
    needed_by: Mapped[date | None] = mapped_column(Date)
    status: Mapped[RequirementStatus] = mapped_column(
        enum_type(RequirementStatus, "requirement_status"),
        nullable=False,
        default=RequirementStatus.OPEN,
    )

    __table_args__ = (
        CheckConstraint("quantity_min > 0", name="quantity_min_positive"),
        CheckConstraint(
            "quantity_max IS NULL OR quantity_max >= quantity_min", name="quantity_max_gte_min"
        ),
        CheckConstraint(
            "max_distance_km IS NULL OR max_distance_km >= 0", name="max_distance_non_negative"
        ),
        Index("ix_buyer_requirements_org_status", "organisation_id", "status"),
    )


class MaterialMatch(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Scored requirement <-> listing pair with an auditable explanation."""

    __tablename__ = "material_matches"

    requirement_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("buyer_requirements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    listing_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True
    )
    score: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False)
    explanation: Mapped[str | None] = mapped_column(Text)
    property_comparison: Mapped[list | None] = mapped_column(JSONType)
    missing_evidence: Mapped[list | None] = mapped_column(JSONType)
    # Reproducibility: the exact factor breakdown, inputs and rule version that
    # produced this row are stored with it.
    factors: Mapped[list | None] = mapped_column(JSONType)
    classification: Mapped[str] = mapped_column(String(24), nullable=False, default="potential")
    inputs: Mapped[dict | None] = mapped_column(JSONType)
    input_hash: Mapped[str | None] = mapped_column(String(64))
    rule_version: Mapped[str] = mapped_column(String(50), nullable=False)
    model_version: Mapped[str | None] = mapped_column(String(80))
    status: Mapped[MatchStatus] = mapped_column(
        enum_type(MatchStatus, "match_status"), nullable=False, default=MatchStatus.RECOMMENDED
    )
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    __table_args__ = (
        CheckConstraint("score >= 0 AND score <= 100", name="score_range"),
        UniqueConstraint(
            "requirement_id", "listing_id", "rule_version", name="uq_material_matches_pair_rule"
        ),
        Index("ix_material_matches_requirement_score", "requirement_id", "score"),
    )
