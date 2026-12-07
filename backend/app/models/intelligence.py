"""Phase 08 intelligence records: curated alternatives, extraction runs and AI usage.

These tables make AI behaviour auditable: what was suggested, what evidence it
rested on, which provider/model produced it and what it cost.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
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
from app.models.enums import ExtractionStatus


class MaterialAlternative(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Curated reuse/displacement mapping.

    A row is a suggestion candidate, never a safety or equivalence claim. Only
    ``approved`` rows are returned by default; ``suppressed`` rows are retained
    for audit but never proposed.
    """

    __tablename__ = "material_alternatives"

    category_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("material_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    # NULL organisation_id means platform-curated guidance visible to everyone.
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("organisations.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    known_properties: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    # Checks a qualified reviewer must complete before the substitution is used.
    required_checks: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)
    evidence_note: Mapped[str | None] = mapped_column(Text)
    approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    suppressed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    curated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    provenance: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)

    __table_args__ = (
        Index("ix_material_alternatives_category_approved", "category_id", "approved"),
    )


class DocumentExtractionRun(UUIDPrimaryKeyMixin, Base):
    """One extraction attempt, preserving provenance and failure history.

    Original files are never modified or replaced when extraction fails; the
    document row keeps its storage key and only the run records the error.
    """

    __tablename__ = "document_extraction_runs"

    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("material_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[ExtractionStatus] = mapped_column(
        enum_type(ExtractionStatus, "extraction_status"),
        nullable=False,
        default=ExtractionStatus.PENDING,
    )
    provider: Mapped[str | None] = mapped_column(String(80))
    model_version: Mapped[str | None] = mapped_column(String(80))
    fields: Mapped[dict | None] = mapped_column(JSONType)
    provenance: Mapped[dict | None] = mapped_column(JSONType)
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    __table_args__ = (
        Index("ix_document_extraction_runs_document_started", "document_id", "started_at"),
    )


class AiUsageEvent(UUIDPrimaryKeyMixin, Base):
    """Per-call cost and outcome record for AI providers (no prompt content)."""

    __tablename__ = "ai_usage_events"

    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("organisations.id", ondelete="SET NULL"), index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    feature: Mapped[str] = mapped_column(String(60), nullable=False)
    provider: Mapped[str] = mapped_column(String(80), nullable=False)
    model: Mapped[str | None] = mapped_column(String(80))
    prompt_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    outcome: Mapped[str] = mapped_column(String(40), nullable=False)
    trace_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    __table_args__ = (Index("ix_ai_usage_events_org_created", "organisation_id", "created_at"),)


class LogisticsEstimate(UUIDPrimaryKeyMixin, Base):
    """Stored route estimate, including whether it was approximated."""

    __tablename__ = "logistics_estimates"

    organisation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organisations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    shipment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("shipments.id", ondelete="SET NULL"), index=True
    )
    provider: Mapped[str] = mapped_column(String(80), nullable=False)
    approximate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    distance_km: Mapped[float | None] = mapped_column()
    duration_minutes: Mapped[float | None] = mapped_column()
    origin_label: Mapped[str | None] = mapped_column(String(255))
    destination_label: Mapped[str | None] = mapped_column(String(255))
    note: Mapped[str | None] = mapped_column(Text)
    raw: Mapped[dict | None] = mapped_column(JSONType)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
