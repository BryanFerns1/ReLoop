"""Export the OpenAPI schema for the frontend type generator.

Run from ``backend/``:

    ./.venv/Scripts/python.exe scripts/export_openapi.py

Writes ``backend/openapi.json`` without connecting to a database. The frontend
``npm run types:api`` command consumes this file.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("AUTH_MODE", "dev")
os.environ.setdefault("DEV_AUTH_SECRET", "openapi-export-secret-at-least-32-characters")
os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite://")
os.environ.setdefault("LOG_JSON", "false")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def main() -> int:
    app = create_app(
        Settings(
            app_env="test",
            auth_mode="dev",
            dev_auth_secret="openapi-export-secret-at-least-32-characters",
            database_url="sqlite+pysqlite://",
            log_json=False,
        )
    )
    schema = app.openapi()
    target = ROOT / "openapi.json"
    target.write_text(json.dumps(schema, indent=2, sort_keys=True), encoding="utf-8")
    print(f"wrote {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
