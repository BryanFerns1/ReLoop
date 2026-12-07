"""Routing provider adapter.

Only two outcomes are possible: a provider-reported road route, or an explicitly
labelled straight-line approximation. The API never presents an approximation
as a road distance and never invents one when coordinates are missing.
"""

from __future__ import annotations

import math
import time
from dataclasses import dataclass

import httpx

from app.core.config import Settings

ROAD_EARTH_FACTOR = 1.25  # typical detour factor; always disclosed


@dataclass
class RouteResult:
    distance_km: float | None
    duration_minutes: float | None
    provider: str
    approximate: bool
    note: str
    raw: dict | None = None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def straight_line(lat1: float, lon1: float, lat2: float, lon2: float) -> RouteResult:
    distance = haversine_km(lat1, lon1, lat2, lon2)
    return RouteResult(
        distance_km=round(distance * ROAD_EARTH_FACTOR, 2),
        duration_minutes=None,
        provider="straight_line_approximation",
        approximate=True,
        note=(
            "Approximation only: straight-line distance with a 1.25 road factor. "
            "No routing provider was consulted; do not treat this as a road distance."
        ),
    )


def road_route(
    settings: Settings,
    origin: tuple[float, float],
    destination: tuple[float, float],
) -> RouteResult:
    """Query the configured routing provider, degrading to an approximation."""
    if settings.routing_provider == "disabled":
        return straight_line(*origin, *destination)

    started = time.monotonic()
    lat1, lon1 = origin
    lat2, lon2 = destination
    url = f"{settings.routing_base_url.rstrip('/')}/route/v1/driving/{lon1},{lat1};{lon2},{lat2}"
    try:
        with httpx.Client(timeout=settings.routing_timeout_seconds) as client:
            response = client.get(url, params={"overview": "false"})
        if response.status_code >= 400:
            raise httpx.HTTPError(f"routing_status_{response.status_code}")
        data = response.json()
        route = (data.get("routes") or [None])[0]
        if not route:
            raise httpx.HTTPError("routing_no_route")
        return RouteResult(
            distance_km=round(float(route["distance"]) / 1000, 2),
            duration_minutes=round(float(route["duration"]) / 60, 1),
            provider="openstreetmap_osrm",
            approximate=False,
            note="Road route reported by the configured routing provider.",
            raw={"latency_ms": int((time.monotonic() - started) * 1000)},
        )
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        result = straight_line(lat1, lon1, lat2, lon2)
        result.note = (
            "Routing provider unavailable; approximated with straight-line distance and a "
            "1.25 road factor. Treat as an estimate only."
        )
        return result
