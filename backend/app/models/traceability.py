"""Append-oriented chain-of-custody events.

Traceability rows are immutable at the ORM layer and, on PostgreSQL, protected
by a trigger installed in the initial migration. Corrections are made by
appending a new event, never by rewriting history.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.errors import ImmutableRecordError
from app.models.base import Base, JSONType, UUIDPrimaryKeyMixin, utcnow


class TraceabilityEvent(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "traceability_events"

    exchange_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("exchanges.id", ondelete="RESTRICT"), index=True
    )
    shipment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("shipments.id", ondelete="RESTRICT"), index=True
    )
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("organisations.id", ondelete="SET NULL"), index=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    corrects_event_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("traceability_events.id", ondelete="SET NULL"), index=True
    )
    event_type: Mapped[str] = mapped_column(String(60), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    detail: Mapped[str | None] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(Text)
    payload: Mapped[dict | None] = mapped_column(JSONType)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    __table_args__ = (
        CheckConstraint(
            "exchange_id IS NOT NULL OR shipment_id IS NOT NULL",
            name="traceability_event_has_subject",
        ),
        Index("ix_traceability_events_exchange_occurred", "exchange_id", "occurred_at"),
    )


@event.listens_for(TraceabilityEvent, "before_update")
def _block_update(_mapper, _connection, _target):  # noqa: ANN001
    raise ImmutableRecordError(
        "Traceability events are append-only; record a new event instead of editing."
    )


@event.listens_for(TraceabilityEvent, "before_delete")
def _block_delete(_mapper, _connection, _target):  # noqa: ANN001
    raise ImmutableRecordError("Traceability events are append-only and cannot be deleted.")
