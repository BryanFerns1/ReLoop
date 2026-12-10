"""FastAPI application factory."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.db import build_engine, build_session_factory
from app.core.envelope import SuccessEnvelopeMiddleware
from app.core.errors import AppError, field_error
from app.core.http_security import SecurityHeadersMiddleware
from app.core.logging import configure_logging, request_id_ctx
from app.core.metrics import setup_metrics
from app.core.middleware import RequestContextMiddleware
from app.core.rate_limit import RateLimitMiddleware
from app.integrations.storage import build_storage_client
from app.models.base import Base
from app.services.catalog import seed_catalog

logger = logging.getLogger(__name__)

DESCRIPTION = """
ReLoop Belagavi circular-materials API.

* Every protected route requires a verified bearer token and an active
  organisation (`X-Organisation-Id`, defaults to the first membership).
* Successful responses use `{"success": true, "data": ..., "meta": ...}`.
* Quantities are exact decimals serialised as strings.
* Mutating retry-prone routes accept an `Idempotency-Key` header.
"""

HTTP_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMITED",
    503: "SERVICE_UNAVAILABLE",
}


def _request_id(request: Request) -> str | None:
    return request_id_ctx.get() or request.headers.get("X-Request-ID")


def _failure(
    request: Request,
    status_code: int,
    code: str,
    message: str,
    details: list[dict] | None = None,
    context: dict | None = None,
) -> JSONResponse:
    request_id = _request_id(request)
    error: dict = {
        "code": code,
        "message": message,
        "details": details or [],
        "request_id": request_id,
    }
    if context:
        error["context"] = context
    return JSONResponse(
        status_code=status_code,
        content={"success": False, "error": error, "meta": {"request_id": request_id}},
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        request_id = _request_id(request)
        payload: dict = {
            "success": False,
            "error": exc.to_error(request_id),
            "meta": {"request_id": request_id},
        }
        return JSONResponse(status_code=exc.status_code, content=payload)

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details: list[dict] = []
        for error in exc.errors():
            location = [
                str(part)
                for part in error.get("loc", [])
                if part not in ("body", "query", "path", "header")
            ]
            field = ".".join(location) or "request"
            details.append(field_error(field, error.get("msg", "is invalid")))
        return _failure(
            request,
            422,
            "VALIDATION_ERROR",
            "One or more fields are invalid.",
            details,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return _failure(
            request,
            exc.status_code,
            HTTP_CODES.get(exc.status_code, "HTTP_ERROR"),
            str(exc.detail),
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(
            "unhandled_exception",
            extra={"path": request.url.path, "error_type": type(exc).__name__},
        )
        return _failure(request, 500, "INTERNAL_ERROR", "An unexpected error occurred.")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings)

    engine = build_engine(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Local development needs the canonical taxonomy present so onboarding
        # and inventory forms have categories to select. This is idempotent and
        # never runs outside APP_ENV=local.
        if settings.app_env == "local":
            try:
                Base.metadata.create_all(bind=app.state.engine)
                factory = app.state.session_factory
                with factory() as session:
                    seed_catalog(session)
                    session.commit()
            except Exception as exc:  # noqa: BLE001 - startup must not be blocked
                logger.warning("catalog_seed_skipped", extra={"error_type": type(exc).__name__})
        logger.info(
            "application_started",
            extra={"environment": settings.app_env, "version": settings.app_version},
        )
        yield
        engine.dispose()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=DESCRIPTION,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = build_session_factory(engine)
    app.state.storage = build_storage_client(settings)

    # Middleware added last runs outermost. Order, outermost first:
    #   CORS -> security headers -> request id/logging -> rate limit -> envelope
    # so throttled and error responses still carry CORS and correlation headers.
    app.add_middleware(SuccessEnvelopeMiddleware, api_prefix=settings.api_v1_prefix)
    app.add_middleware(
        RateLimitMiddleware,
        per_minute=settings.rate_limit_per_minute,
        trust_forwarded_for=settings.trust_proxy_headers,
    )
    app.add_middleware(
        RequestContextMiddleware,
        header_name=settings.request_id_header,
        trust_incoming=True,
    )
    app.add_middleware(
        SecurityHeadersMiddleware,
        enabled=settings.security_headers_enabled,
        hsts=settings.is_production,
        hsts_max_age=settings.hsts_max_age_seconds,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Organisation-Id",
            "X-Request-ID",
            "Idempotency-Key",
        ],
        expose_headers=["X-Request-ID"],
    )

    register_exception_handlers(app)
    setup_metrics(app)
    app.include_router(health_router)
    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
