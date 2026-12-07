"""Liveness and readiness probes.

Readiness reports dependency health without exposing DSNs, keys or stack traces.
"""

from __future__ import annotations

import logging
import time

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import Settings, get_settings
from app.core.db import check_database

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


@router.get("/health", summary="Liveness probe")
def health(settings: Settings = Depends(get_settings)) -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
    }


@router.get("/ready", summary="Readiness probe")
def ready(
    response: Response,
    request: Request,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict:
    components: dict[str, dict] = {}
    healthy = True

    started = time.perf_counter()
    try:
        check_database(db)
        components["database"] = {
            "status": "ok",
            "latency_ms": round((time.perf_counter() - started) * 1000, 2),
        }
    except Exception as exc:  # noqa: BLE001 - readiness must never raise
        healthy = False
        logger.warning("readiness_database_failed", extra={"error_type": type(exc).__name__})
        components["database"] = {"status": "error"}

    components["storage"] = {
        "status": "ok" if getattr(request.app.state, "storage", None) else "not_configured"
    }
    components["auth"] = {"status": "ok", "mode": settings.auth_mode}

    if not healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {"status": "ready" if healthy else "degraded", "components": components}
