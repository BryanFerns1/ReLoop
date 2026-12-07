"""Consistent success envelope.

Every ``/api/v1`` JSON response that is not already an error envelope becomes:

    {"success": true, "data": <payload>, "meta": {"request_id": "..."}}

Health probes and the OpenAPI/docs endpoints are intentionally left raw so
orchestrators and tooling can consume them unchanged.
"""

from __future__ import annotations

import json
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

from app.core.logging import request_id_ctx

RAW_PATHS = ("/health", "/ready", "/docs", "/redoc", "/openapi.json")


class SuccessEnvelopeMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, api_prefix: str = "/api/v1") -> None:
        super().__init__(app)
        self.api_prefix = api_prefix

    async def dispatch(self, request: Request, call_next) -> Response:  # noqa: ANN001
        response = await call_next(request)

        path = request.url.path
        if not path.startswith(self.api_prefix) or path in RAW_PATHS:
            return response
        content_type = response.headers.get("content-type", "")
        if "application/json" not in content_type or response.status_code == 204:
            return response

        body = b"".join([chunk async for chunk in response.body_iterator])
        if not body:
            return response

        try:
            payload: Any = json.loads(body)
        except json.JSONDecodeError:
            return Response(
                content=body,
                status_code=response.status_code,
                headers=dict(response.headers),
                media_type=content_type,
            )

        # Error handlers already emit the failure envelope.
        if isinstance(payload, dict) and payload.get("success") is False:
            return Response(
                content=body,
                status_code=response.status_code,
                headers=_without_length(response.headers),
                media_type="application/json",
            )

        request_id = request_id_ctx.get() or response.headers.get("X-Request-ID")
        wrapped = {
            "success": True,
            "data": payload,
            "meta": {"request_id": request_id},
        }
        response.headers["Content-Length"] = str(len(json.dumps(wrapped).encode()))
        return Response(
            content=json.dumps(wrapped, default=str),
            status_code=response.status_code,
            headers=_without_length(response.headers),
            media_type="application/json",
        )


def _without_length(headers) -> dict[str, str]:  # noqa: ANN001
    return {k: v for k, v in headers.items() if k.lower() != "content-length"}
