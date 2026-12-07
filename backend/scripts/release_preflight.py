#!/usr/bin/env python
"""Release preflight.

Run immediately before deploying a new application version (and after running
``alembic upgrade head``). It fails loudly instead of letting a misconfigured
release start:

1. Settings load and pass the environment validator.
2. Exactly one Alembic head exists (no unmerged branches).
3. The database is reachable and reports the expected revision.
4. Production-only requirements are actually set (not just defaulted).

Exit code 0 means the configuration is safe to serve traffic.

Usage (from ``backend/``):

    python scripts/release_preflight.py
    python scripts/release_preflight.py --allow-pending   # verify before migrating
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, text

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings  # noqa: E402

REDACTED = {"supabase_jwt_secret", "supabase_service_role_key", "dev_auth_secret", "ai_api_key"}


def load_settings() -> Settings:
    try:
        return Settings()
    except Exception as exc:  # noqa: BLE001 - a validation error is the report
        print(f"FAIL settings: {exc}")
        raise SystemExit(1) from exc


def alembic_heads() -> tuple[str, ...]:
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    script = ScriptDirectory.from_config(config)
    heads = tuple(script.get_heads())
    return heads


def database_revision(settings: Settings) -> str | None:
    engine = create_engine(settings.database_url, pool_pre_ping=True)
    try:
        with engine.connect() as connection:
            row = connection.execute(text("SELECT version_num FROM alembic_version")).first()
            return row[0] if row else None
    finally:
        engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--allow-pending",
        action="store_true",
        help="Pass when the database is behind head (use before running migrations).",
    )
    args = parser.parse_args()

    settings = load_settings()
    failures: list[str] = []

    print(f"environment           : {settings.app_env}")
    print(f"version               : {settings.app_version}")
    print(f"auth mode             : {settings.auth_mode}")
    print(f"storage backend       : {settings.storage_backend}")
    print(f"rate limit / minute   : {settings.rate_limit_per_minute}")
    print(f"security headers      : {settings.security_headers_enabled}")
    print(f"allowed origins       : {settings.allowed_origins}")

    heads = alembic_heads()
    if len(heads) != 1:
        failures.append(f"expected exactly one migration head, found {heads}")
    head = heads[-1] if heads else None
    print(f"migration head        : {head}")

    try:
        current = database_revision(settings)
        print(f"database revision     : {current}")
        if current is None:
            failures.append("database has no applied migration (run alembic upgrade head)")
        elif head and current != head and not args.allow_pending:
            failures.append(f"database is at {current}, head is {head}")
    except Exception as exc:  # noqa: BLE001 - report, do not leak the DSN
        failures.append(f"database unreachable ({type(exc).__name__})")

    if not settings.is_local_like:
        if settings.rate_limit_per_minute < 30:
            failures.append("RATE_LIMIT_PER_MINUTE must be at least 30")
        if not all(origin.startswith("https://") for origin in settings.allowed_origins):
            failures.append("every ALLOWED_ORIGINS entry must be https://")
        if settings.auth_mode != "supabase":
            failures.append("AUTH_MODE must be supabase")
        if settings.storage_backend == "disabled":
            failures.append("STORAGE_BACKEND must be configured for document uploads")
        if settings.storage_backend == "supabase" and not (
            settings.supabase_service_role_key
            and settings.supabase_service_role_key.get_secret_value()
        ):
            failures.append("STORAGE_BACKEND=supabase requires SUPABASE_SERVICE_ROLE_KEY")
        if settings.ai_provider != "disabled" and not (
            settings.ai_api_key and settings.ai_api_key.get_secret_value()
        ):
            failures.append("AI_PROVIDER is enabled but AI_API_KEY is empty")
        if settings.trust_proxy_headers and settings.app_env == "production":
            print("note                  : trusting X-Forwarded-For from the platform proxy")

    configured_secrets = [
        name
        for name in REDACTED
        if getattr(settings, name) is not None
        and getattr(getattr(settings, name), "get_secret_value", lambda: "")()
    ]
    print(f"secrets configured    : {len(configured_secrets)} (values never printed)")

    if failures:
        print("\nPREFLIGHT FAILED")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print("\nPREFLIGHT OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
