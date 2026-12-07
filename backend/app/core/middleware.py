"""Request correlation and access logging middleware."""

from __future__ import annotations

import logging
import re
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

from app.core.logging import request_id_ctx

logger = logging.getLogger("app.request")

_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class RequestContextMiddleware(BaseHTTPMiddleware):
    def __init__(
        self, app: ASGIApp, header_name: str = "X-Request-ID", trust_incoming: bool = True
    ):
        super().__init__(app)
        self.header_name = header_name
        self.trust_incoming = trust_incoming

    async def dispatch(self, request: Request, call_next) -> Response:  # noqa: ANN001
        incoming = request.headers.get(self.header_name) if self.trust_incoming else None
        request_id = (
            incoming if incoming and _SAFE_REQUEST_ID.match(incoming) else str(uuid.uuid4())
        )
        token = request_id_ctx.set(request_id)
        started = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception:
            duration = round((time.perf_counter() - started) * 1000, 2)
            logger.exception(
                "request_failed",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "duration_ms": duration,
                },
            )
            raise
        finally:
            request_id_ctx.reset(token)

        duration = round((time.perf_counter() - started) * 1000, 2)
        response.headers[self.header_name] = request_id
        # Never log query strings: dev tokens may travel there.
        logger.info(
            "request_completed",
            extra={
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration,
                "request_id": request_id,
            },
        )
        return response
