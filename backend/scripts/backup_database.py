#!/usr/bin/env python
"""Create a verified PostgreSQL backup.

Uses ``pg_dump`` in custom format (compressed, restorable with ``pg_restore``)
and writes a SHA-256 sidecar so a restore can prove it used the intended file.

Usage (from ``backend/``):

    python scripts/backup_database.py --out-dir ../backups

``pg_dump`` must match (or be newer than) the server major version. The script
refuses to run against SQLite because a file copy is not a consistent backup of
a live database.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings  # noqa: E402
from scripts.pg_tools import find_pg_tool  # noqa: E402


def postgres_env(settings: Settings) -> tuple[dict[str, str], list[str]]:
    """Convert the SQLAlchemy DSN into libpq flags without touching argv secrets."""
    url = urlparse(settings.database_url)
    if not url.scheme.startswith("postgresql"):
        raise SystemExit("FAIL backup requires a PostgreSQL DATABASE_URL")
    env = os.environ.copy()
    if url.password:
        env["PGPASSWORD"] = unquote(url.password)
    if url.hostname:
        env["PGHOST"] = url.hostname
    if url.port:
        env["PGPORT"] = str(url.port)
    if url.username:
        env["PGUSER"] = unquote(url.username)
    database = (url.path or "/").lstrip("/")
    if not database:
        raise SystemExit("FAIL DATABASE_URL does not name a database")
    return env, [database]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", default="var/backups", help="Where to write the dump")
    parser.add_argument("--label", default="manual", help="Suffix for the file name")
    args = parser.parse_args()

    pg_dump = find_pg_tool("pg_dump")
    if not pg_dump:
        print("FAIL pg_dump not found. Install the postgresql-client package or set PG_BIN.")
        return 1

    settings = Settings()
    env, [database] = postgres_env(settings)

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    safe_label = "".join(ch for ch in args.label if ch.isalnum() or ch in "-_") or "manual"
    target = out_dir / f"{database}-{stamp}-{safe_label}.dump"

    print(f"Backing up database '{database}' to {target}")
    result = subprocess.run(
        [
            pg_dump,
            "--format=custom",
            "--no-owner",
            "--no-privileges",
            "--schema=public",
            f"--file={target}",
        ],
        env=env,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        print(f"FAIL pg_dump exited {result.returncode}: {result.stderr.strip()[:500]}")
        target.unlink(missing_ok=True)
        return 1

    if not target.exists() or target.stat().st_size < 1024:
        print("FAIL dump is missing or implausibly small")
        return 1

    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    sidecar = target.with_suffix(target.suffix + ".sha256")
    sidecar.write_text(f"{digest}  {target.name}\n", encoding="utf-8")

    print(f"OK {target.stat().st_size} bytes, sha256 {digest}")
    print("Record the size and checksum in the operations log before pruning old backups.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
