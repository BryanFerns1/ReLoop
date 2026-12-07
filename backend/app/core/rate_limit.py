"""Per-client request throttling.

A fixed one-minute window per client address protects the unauthenticated
surface (token minting, health, docs) and shared-IP abuse from exhausting the
database pool. It is deliberately dependency free and in-process: each API
instance enforces its own budget, so with N instances the effective limit is
N x ``RATE_LIMIT_PER_MINUTE``. That is documented in docs/OPERATIONS.md as the
point at which a Redis-backed limiter becomes necessary.

``RATE_LIMIT_PER_MINUTE=0`` disables the middleware (local development and
tests). Staging and production are required to enable it at startup.
"""

from __future__ import annotations

import json
import time
from collections import OrderedDict
from uuid import uuid4

from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.logging import request_id_ctx

_EXEMPT = {"/health", "/ready", "/openapi.json"}
_MAX_TRACKED_CLIENTS = 20_000
_WINDOW_SECONDS = 60


class RateLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        per_minute: int,
        trust_forwarded_for: bool = False,
        exempt_paths: set[str] | None = None,
    ) -> None:
        self.app = app
        self.per_minute = per_minute
        self.trust_forwarded_for = trust_forwarded_for
        self.exempt_paths = _EXEMPT | (exempt_paths or set())
        # ip -> [window_start_epoch_seconds, request_count]
        self._buckets: OrderedDict[str, list[int]] = OrderedDict()

    def _client_ip(self, scope: Scope) -> str:
        if self.trust_forwarded_for:
            for key, value in scope.get("headers", []):
                if key == b"x-forwarded-for":
                    first = value.decode("latin-1").split(",")[0].strip()
                    if first:
                        return first
        client = scope.get("client")
        return client[0] if client else "unknown"

    def _hit(self, ip: str, now: int) -> int:
        window_start = now - (now % _WINDOW_SECONDS)
        entry = self._buckets.get(ip)
        if entry is None or entry[0] != window_start:
            entry = [window_start, 0]
            self._buckets[ip] = entry
            self._buckets.move_to_end(ip)
        entry[1] += 1

        if len(self._buckets) > _MAX_TRACKED_CLIENTS:
            for stale_ip in [k for k, v in self._buckets.items() if v[0] != window_start][:1000]:
                self._buckets.pop(stale_ip, None)
        return entry[1]

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or self.per_minute <= 0:
            await self.app(scope, receive, send)
            return
        if scope.get("path") in self.exempt_paths:
            await self.app(scope, receive, send)
            return

        now = int(time.monotonic())
        count = self._hit(self._client_ip(scope), now)
        if count <= self.per_minute:
            await self.app(scope, receive, send)
            return

        retry_after = _WINDOW_SECONDS - (now % _WINDOW_SECONDS)
        request_id = request_id_ctx.get() or str(uuid4())
        body = json.dumps(
            {
                "success": False,
                "error": {
                    "code": "RATE_LIMITED",
                    "message": "Too many requests. Please wait and try again.",
                    "details": [],
                    "request_id": request_id,
                },
                "meta": {"request_id": request_id},
            }
        ).encode()
        headers = [
            (b"content-type", b"application/json"),
            (b"content-length", str(len(body)).encode()),
            (b"retry-after", str(retry_after).encode()),
            (b"x-request-id", request_id.encode()),
        ]
        await send({"type": "http.response.start", "status": 429, "headers": headers})
        await send({"type": "http.response.body", "body": body, "more_body": False})
