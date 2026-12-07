"""Impact accounting with explicit methodology provenance."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    JSONType,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    enum_type,
    utcnow,
)
from app.models.enums import UnitCode


class ImpactRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "impact_records"

    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("organisations.id", ondelete="SET NULL"), index=True
    )
    exchange_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("exchanges.id", ondelete="SET NULL"), index=True
    )
    methodology_version: Mapped[str] = mapped_column(String(50), nullable=False)
    diverted_quantity: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    unit_code: Mapped[UnitCode] = mapped_column(
        enum_type(UnitCode, "unit_code", length=8), nullable=False
    )
    co2e_avoided_kg: Mapped[float | None] = mapped_column(Numeric(18, 4))
    confidence: Mapped[float] = mapped_column(Numeric(3, 2), nullable=False, default=1)
    inputs: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    outputs: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    assumptions: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    __table_args__ = (
        CheckConstraint("diverted_quantity >= 0", name="diverted_quantity_non_negative"),
        CheckConstraint("confidence >= 0 AND confidence <= 1", name="confidence_range"),
        CheckConstraint(
            "co2e_avoided_kg IS NULL OR co2e_avoided_kg >= 0", name="co2e_non_negative"
        ),
    )
