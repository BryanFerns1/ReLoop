"""AI provider boundary.

The application never imports a vendor SDK. Providers are plain HTTP behind a
protocol, with timeouts, one retry, a circuit breaker and usage accounting.
An unavailable or misconfigured provider degrades to a deterministic response;
it never blocks a business transaction.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx

from app.core.config import Settings


@dataclass
class CompletionResult:
    text: str
    provider: str
    model: str | None
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: int = 0
    ok: bool = True
    degraded: bool = False
    error: str | None = None


class ChatProvider(Protocol):
    name: str

    def complete(self, messages: list[dict[str, str]], *, max_tokens: int) -> CompletionResult: ...


@dataclass
class CircuitBreaker:
    """Simple consecutive-failure breaker shared per provider process."""

    failure_threshold: int = 3
    reset_after_seconds: float = 60.0
    failures: int = 0
    opened_at: float | None = None
    _lock: Any = field(default=None, repr=False)

    def allow(self) -> bool:
        if self.opened_at is None:
            return True
        if time.monotonic() - self.opened_at >= self.reset_after_seconds:
            self.opened_at = None
            self.failures = 0
            return True
        return False

    def record_success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.opened_at = time.monotonic()


_breakers: dict[str, CircuitBreaker] = {}


def breaker_for(provider: str) -> CircuitBreaker:
    return _breakers.setdefault(provider, CircuitBreaker())


class OpenAiCompatibleProvider:
    """Minimal chat-completions client used for any compatible endpoint."""

    name = "openai_compatible"

    def __init__(self, settings: Settings) -> None:
        self.base_url = settings.ai_base_url.rstrip("/")
        self.api_key = settings.ai_api_key.get_secret_value() if settings.ai_api_key else None
        self.model = settings.ai_model
        self.timeout = settings.ai_timeout_seconds

    def complete(self, messages: list[dict[str, str]], *, max_tokens: int) -> CompletionResult:
        started = time.monotonic()
        if not self.api_key:
            return CompletionResult(
                text="",
                provider=self.name,
                model=self.model,
                ok=False,
                degraded=True,
                error="provider_not_configured",
            )

        breaker = breaker_for(self.name)
        if not breaker.allow():
            return CompletionResult(
                text="",
                provider=self.name,
                model=self.model,
                ok=False,
                degraded=True,
                error="circuit_open",
            )

        payload = {
            "model": self.model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": 0.1,
        }
        headers = {"Authorization": f"Bearer {self.api_key}"}
        last_error: str | None = None
        for attempt in range(2):
            try:
                with httpx.Client(timeout=self.timeout) as client:
                    response = client.post(
                        f"{self.base_url}/chat/completions", json=payload, headers=headers
                    )
                if response.status_code >= 500 and attempt == 0:
                    last_error = f"upstream_{response.status_code}"
                    continue
                if response.status_code >= 400:
                    last_error = f"upstream_{response.status_code}"
                    breaker.record_failure()
                    break
                data = response.json()
                choice = (data.get("choices") or [{}])[0]
                text = ((choice.get("message") or {}).get("content") or "").strip()
                usage = data.get("usage") or {}
                breaker.record_success()
                return CompletionResult(
                    text=text,
                    provider=self.name,
                    model=data.get("model") or self.model,
                    prompt_tokens=int(usage.get("prompt_tokens") or 0),
                    completion_tokens=int(usage.get("completion_tokens") or 0),
                    latency_ms=int((time.monotonic() - started) * 1000),
                    ok=bool(text),
                    degraded=not text,
                    error=None if text else "empty_completion",
                )
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = type(exc).__name__
                if attempt == 0:
                    continue
            except (ValueError, KeyError):
                last_error = "malformed_response"
                break

        breaker.record_failure()
        return CompletionResult(
            text="",
            provider=self.name,
            model=self.model,
            latency_ms=int((time.monotonic() - started) * 1000),
            ok=False,
            degraded=True,
            error=last_error or "provider_error",
        )


def build_provider(settings: Settings) -> ChatProvider | None:
    if settings.ai_provider == "openai_compatible" and settings.ai_api_key:
        return OpenAiCompatibleProvider(settings)
    return None


def complete(
    settings: Settings, messages: list[dict[str, str]], *, max_tokens: int | None = None
) -> CompletionResult:
    provider = build_provider(settings)
    if provider is None:
        return CompletionResult(
            text="",
            provider="disabled",
            model=None,
            ok=False,
            degraded=True,
            error="provider_disabled",
        )
    return provider.complete(messages, max_tokens=max_tokens or settings.ai_max_output_tokens)
