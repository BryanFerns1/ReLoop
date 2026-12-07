"""Audit trail for meaningful state changes.

Audit rows are separate from traceability: traceability is the material chain
of custody shown in the UI; audit_events is the operational record of who
changed what, including organisation verification and membership changes that
are not material events.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.logging import request_id_ctx
from app.models.audit import AuditEvent
from app.services.authorisation import TenantContext


def record(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
    actor_organisation_id: uuid.UUID | None = None,
    from_state: str | None = None,
    to_state: str | None = None,
    reason: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    event = AuditEvent(
        organisation_id=actor_organisation_id,
        actor_user_id=actor_user_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        from_state=from_state,
        to_state=to_state,
        reason=reason,
        metadata_json=metadata or {},
        request_id=request_id_ctx.get(),
    )
    db.add(event)
    return event


def record_for_tenant(
    db: Session,
    ctx: TenantContext,
    *,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None,
    from_state: str | None = None,
    to_state: str | None = None,
    reason: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    return record(
        db,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor_user_id=ctx.user.id,
        actor_organisation_id=ctx.organisation_id,
        from_state=from_state,
        to_state=to_state,
        reason=reason,
        metadata=metadata,
    )


def history(
    db: Session,
    *,
    entity_type: str,
    entity_id: uuid.UUID,
    organisation_id: uuid.UUID | None,
) -> list[AuditEvent]:
    stmt = select(AuditEvent).where(
        AuditEvent.entity_type == entity_type,
        AuditEvent.entity_id == entity_id,
    )
    if organisation_id is not None:
        stmt = stmt.where(AuditEvent.organisation_id == organisation_id)
    return list(db.scalars(stmt.order_by(AuditEvent.created_at.asc())))
