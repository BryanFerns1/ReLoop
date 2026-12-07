"""Typed application errors.

Wire format (Phase 07):

    {
      "success": false,
      "error": {
        "code": "VALIDATION_ERROR",
        "message": "A field is invalid.",
        "details": [{"field": "quantity", "reason": "must be greater than zero"}],
        "context": {},
        "request_id": "..."
      },
      "meta": {"request_id": "..."}
    }

``code`` is stable and machine readable. ``message`` is safe for end users.
``details`` always lists field-level problems and is always an array.
``context`` carries non-field machine data (available quantity, allowed
transitions, ...) without leaking internals.
"""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    status_code: int = 500
    code: str = "INTERNAL_ERROR"

    def __init__(
        self,
        message: str = "An unexpected error occurred.",
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: list[dict[str, Any]] | None = None,
        context: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        self.details = details or []
        self.context = context or {}

    def to_error(self, request_id: str | None) -> dict[str, Any]:
        error: dict[str, Any] = {
            "code": self.code,
            "message": self.message,
            "details": self.details,
            "request_id": request_id,
        }
        if self.context:
            error["context"] = self.context
        return error


class BadRequestError(AppError):
    status_code = 400
    code = "BAD_REQUEST"


class UnprocessableError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"


class UnauthorisedError(AppError):
    status_code = 401
    code = "UNAUTHORIZED"


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"


class RateLimitedError(AppError):
    status_code = 429
    code = "RATE_LIMITED"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "SERVICE_UNAVAILABLE"


class ImmutableRecordError(AppError):
    status_code = 409
    code = "IMMUTABLE_RECORD"


def field_error(field: str, reason: str) -> dict[str, str]:
    return {"field": field, "reason": reason}
