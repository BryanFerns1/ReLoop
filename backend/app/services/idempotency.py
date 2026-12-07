"""Idempotency protection for retry-prone mutations.

Callers send ``Idempotency-Key: <value>`` on exchange creation, exchange
transitions and shipment actions. The first successful call stores its response;
a retry with the same key and the same request body replays that response
without re-running the mutation. Reusing a key with a different body returns
``409 IDEMPOTENCY_KEY_REUSED``.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.models.idempotency import IdempotencyKey
from app.services.authorisation import TenantContext

TTL = timedelta(hours=24)


def _fingerprint(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, default=str, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def _serialise(value: Any) -> dict[str, Any]:
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    return dict(value)


def run(
    db: Session,
    ctx: TenantContext,
    *,
    endpoint: str,
    key: str | None,
    payload: dict[str, Any],
    action: Callable[[], Any],
    status_code: int = 200,
) -> tuple[dict[str, Any], int, bool]:
    """Execute ``action`` once per (organisation, endpoint, key).

    Returns ``(data, status_code, replayed)``.
    """
    if not key:
        return _serialise(action()), status_code, False

    request_hash = _fingerprint(payload)
    existing = db.scalar(
        select(IdempotencyKey).where(
            IdempotencyKey.organisation_id == ctx.organisation_id,
            IdempotencyKey.endpoint == endpoint,
            IdempotencyKey.idempotency_key == key,
        )
    )
    if existing is not None:
        if existing.request_hash != request_hash:
            raise ConflictError(
                "This idempotency key was already used with a different request body.",
                code="IDEMPOTENCY_KEY_REUSED",
                context={"endpoint": endpoint},
            )
        return existing.response_body, existing.response_status, True

    data = _serialise(action())
    record = IdempotencyKey(
        organisation_id=ctx.organisation_id,
        user_id=ctx.user.id,
        endpoint=endpoint,
        idempotency_key=key,
        request_hash=request_hash,
        response_status=status_code,
        response_body=data,
        expires_at=datetime.now(UTC) + TTL,
    )
    db.add(record)
    try:
        db.flush()
    except IntegrityError:
        # A concurrent request with the same key won the race. Its response is
        # authoritative; this one must not apply its side effects twice.
        db.rollback()
        winner = db.scalar(
            select(IdempotencyKey).where(
                IdempotencyKey.organisation_id == ctx.organisation_id,
                IdempotencyKey.endpoint == endpoint,
                IdempotencyKey.idempotency_key == key,
            )
        )
        if winner is None:  # pragma: no cover - unique violation without a winner
            raise
        if winner.request_hash != request_hash:
            raise ConflictError(
                "This idempotency key was already used with a different request body.",
                code="IDEMPOTENCY_KEY_REUSED",
            ) from None
        return winner.response_body, winner.response_status, True

    return data, status_code, False


__all__ = ["run", "uuid"]
