"""HTTP transport hardening.

Adds the response headers a browser needs in order to treat the API as a
non-frameable, non-sniffable JSON origin, and marks API responses as
uncacheable so private tenant data never lands in a shared cache.

HSTS is only emitted when ``APP_ENV=production`` because staging and local
origins in front of this service may not terminate TLS for every host that
reaches it.
"""

from __future__ import annotations

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_API_PREFIX = "/api/"


class SecurityHeadersMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        enabled: bool = True,
        hsts: bool = False,
        hsts_max_age: int = 31536000,
    ) -> None:
        self.app = app
        self.enabled = enabled
        self.hsts = hsts and hsts_max_age > 0
        self.hsts_max_age = hsts_max_age

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not self.enabled:
            await self.app(scope, receive, send)
            return

        is_api = scope.get("path", "").startswith(_API_PREFIX)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
                headers.setdefault(
                    "Permissions-Policy",
                    "accelerometer=(), camera=(), geolocation=(), microphone=(), payment=()",
                )
                headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
                headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
                if is_api:
                    headers.setdefault("Cache-Control", "no-store")
                if self.hsts:
                    headers.setdefault(
                        "Strict-Transport-Security",
                        f"max-age={self.hsts_max_age}; includeSubDomains",
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)
