"""
Prometheus metrics exposition for ReLoop API.

Adds /metrics endpoint with:
- HTTP request duration, count, errors by route/status
- Database connection pool stats
- AI provider usage, latency, errors
- Background job queue depth (when implemented)
- Business metrics: active listings, exchanges, etc.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from functools import wraps

from fastapi import FastAPI, Request, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)
from prometheus_client.openmetrics.exposition import generate_latest as generate_latest_openmetrics
from sqlalchemy import event
from sqlalchemy.pool import Pool

from app.core.config import get_settings

registry = CollectorRegistry(auto_describe=True)

# HTTP metrics
http_requests_total = Counter(
    "http_requests_total",
    "Total HTTP requests by method, path, status",
    ["method", "path", "status"],
    registry=registry,
)

http_request_duration_seconds = Histogram(
    "http_request_duration_seconds",
    "HTTP request duration in seconds",
    ["method", "path"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
    registry=registry,
)

http_requests_in_flight = Gauge(
    "http_requests_in_flight",
    "HTTP requests currently being processed",
    ["method", "path"],
    registry=registry,
)

# Database metrics
db_pool_size = Gauge(
    "db_pool_size",
    "Database connection pool size",
    registry=registry,
)

db_pool_checked_out = Gauge(
    "db_pool_checked_out",
    "Database connections checked out",
    registry=registry,
)

db_pool_overflow = Gauge(
    "db_pool_overflow",
    "Database connection pool overflow",
    registry=registry,
)

db_query_duration_seconds = Histogram(
    "db_query_duration_seconds",
    "Database query duration in seconds",
    ["operation"],
    buckets=(0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0),
    registry=registry,
)

# AI provider metrics
ai_requests_total = Counter(
    "ai_requests_total",
    "Total AI provider requests by provider, model, outcome",
    ["provider", "model", "outcome"],
    registry=registry,
)

ai_request_duration_seconds = Histogram(
    "ai_request_duration_seconds",
    "AI provider request duration in seconds",
    ["provider", "model"],
    buckets=(0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0),
    registry=registry,
)

ai_tokens_used = Counter(
    "ai_tokens_used_total",
    "Total AI tokens used by provider, model, type",
    ["provider", "model", "token_type"],
    registry=registry,
)

ai_daily_budget_remaining = Gauge(
    "ai_daily_budget_remaining",
    "Remaining daily AI token budget",
    registry=registry,
)

# Business metrics
active_listings = Gauge(
    "reloop_active_listings",
    "Number of active marketplace listings",
    ["organisation_id"],
    registry=registry,
)

active_exchanges = Gauge(
    "reloop_active_exchanges",
    "Number of active (non-terminal) exchanges",
    ["organisation_id"],
    registry=registry,
)

pending_inquiries = Gauge(
    "reloop_pending_inquiries",
    "Number of pending inquiries for organisation",
    ["organisation_id"],
    registry=registry,
)

# Background jobs (placeholder for future)
job_queue_depth = Gauge(
    "reloop_job_queue_depth",
    "Number of pending background jobs",
    ["queue"],
    registry=registry,
)

job_duration_seconds = Histogram(
    "reloop_job_duration_seconds",
    "Background job duration in seconds",
    ["queue", "job_type"],
    buckets=(0.1, 0.5, 1.0, 5.0, 10.0, 30.0, 60.0, 300.0),
    registry=registry,
)


def setup_metrics(app: FastAPI) -> None:
    """Add Prometheus metrics endpoint and middleware."""
    get_settings()

    @app.middleware("http")
    async def metrics_middleware(request: Request, call_next: Callable) -> Response:
        method = request.method
        path = request.url.path

        # Skip metrics for health probes and metrics endpoint itself
        if path in ("/health", "/ready", "/metrics"):
            return await call_next(request)

        http_requests_in_flight.labels(method=method, path=path).inc()
        start = time.perf_counter()

        try:
            response = await call_next(request)
            status = str(response.status_code)
        except Exception:
            status = "500"
            raise
        finally:
            duration = time.perf_counter() - start
            http_requests_in_flight.labels(method=method, path=path).dec()
            http_requests_total.labels(method=method, path=path, status=status).inc()
            http_request_duration_seconds.labels(method=method, path=path).observe(duration)

        return response

    @app.get("/metrics", include_in_schema=False)
    async def metrics() -> Response:
        """Prometheus metrics endpoint."""
        accept = Request.headers.get("accept", "")
        if "application/openmetrics-text" in accept:
            output = generate_latest_openmetrics(registry)
        else:
            output = generate_latest(registry)
        return Response(content=output, media_type=CONTENT_TYPE_LATEST)

    # Database pool instrumentation
    @event.listens_for(Pool, "checkout")
    def _pool_checkout(dbapi_connection, connection_record, connection_proxy):
        db_pool_checked_out.inc()

    @event.listens_for(Pool, "checkin")
    def _pool_checkin(dbapi_connection, connection_record):
        db_pool_checked_out.dec()

    def update_pool_metrics():
        from app.core.db import get_engine

        engine = get_engine()
        if engine and engine.pool:
            db_pool_size.set(engine.pool.size())
            db_pool_overflow.set(engine.pool.overflow())

    # Periodic pool metrics update could be added via a background task


def record_db_query(operation: str) -> Callable:
    """Decorator to record database query duration."""

    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def async_wrapper(*args, **kwargs):
            start = time.perf_counter()
            try:
                return await func(*args, **kwargs)
            finally:
                duration = time.perf_counter() - start
                db_query_duration_seconds.labels(operation=operation).observe(duration)

        @wraps(func)
        def sync_wrapper(*args, **kwargs):
            start = time.perf_counter()
            try:
                return func(*args, **kwargs)
            finally:
                duration = time.perf_counter() - start
                db_query_duration_seconds.labels(operation=operation).observe(duration)

        import asyncio

        return async_wrapper if asyncio.iscoroutinefunction(func) else sync_wrapper

    return decorator


def record_ai_usage(provider: str, model: str, outcome: str, tokens: dict | None = None) -> None:
    """Record AI provider usage metrics."""
    ai_requests_total.labels(provider=provider, model=model, outcome=outcome).inc()
    if tokens:
        for token_type, count in tokens.items():
            ai_tokens_used.labels(provider=provider, model=model, token_type=token_type).inc(count)


def record_ai_duration(provider: str, model: str, duration: float) -> None:
    """Record AI provider request duration."""
    ai_request_duration_seconds.labels(provider=provider, model=model).observe(duration)
