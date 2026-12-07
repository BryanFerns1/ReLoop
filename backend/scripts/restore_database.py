#!/usr/bin/env python
"""Restore a PostgreSQL backup created by ``backup_database.py``.

This is destructive: it drops and recreates the ``public`` schema of the target
database. It therefore requires an explicit ``--confirm`` token equal to the
target database name and refuses to run if the checksum sidecar does not match.

Restore into a *new* database and verify the application against it before
pointing production at restored data. See docs/OPERATIONS.md.

Usage (from ``backend/``):

    python scripts/backup_database.py --out-dir ../backups
    python scripts/restore_database.py --file ../backups/reloop-....dump --confirm reloop
"""

from __future__ import annotations

import argparse
import hashlib
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings  # noqa: E402
from scripts.pg_tools import find_pg_tool  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", required=True, help="Path to the .dump file")
    parser.add_argument(
        "--confirm",
        required=True,
        help="Database name you are restoring into; must match DATABASE_URL exactly.",
    )
    args = parser.parse_args()

    dump = Path(args.file).resolve()
    if not dump.exists():
        print(f"FAIL {dump} does not exist")
        return 1

    sidecar = dump.with_suffix(dump.suffix + ".sha256")
    if not sidecar.exists():
        print(f"FAIL checksum sidecar {sidecar.name} is missing; refusing an unverified restore")
        return 1
    expected = sidecar.read_text(encoding="utf-8").split()[0]
    actual = hashlib.sha256(dump.read_bytes()).hexdigest()
    if expected != actual:
        print("FAIL checksum mismatch; the backup file is corrupt or was modified")
        return 1
    print(f"Checksum verified: {actual}")

    pg_restore = find_pg_tool("pg_restore")
    if not pg_restore:
        print("FAIL pg_restore not found. Install the postgresql-client package or set PG_BIN.")
        return 1

    settings = Settings()
    url = urlparse(settings.database_url)
    if not url.scheme.startswith("postgresql"):
        print("FAIL restore requires a PostgreSQL DATABASE_URL")
        return 1
    database = (url.path or "/").lstrip("/")
    if args.confirm != database:
        print(f"FAIL --confirm must equal the target database name '{database}'")
        return 1

    env = os.environ.copy()
    if url.password:
        env["PGPASSWORD"] = unquote(url.password)
    if url.hostname:
        env["PGHOST"] = url.hostname
    if url.port:
        env["PGPORT"] = str(url.port)
    if url.username:
        env["PGUSER"] = unquote(url.username)

    print(f"Restoring {dump.name} into database '{database}' (public schema will be replaced)")
    result = subprocess.run(
        [
            pg_restore,
            "--clean",
            "--if-exists",
            "--no-owner",
            "--no-privileges",
            "--schema=public",
            f"--dbname={database}",
            str(dump),
        ],
        env=env,
        capture_output=True,
        text=True,
    )
    # pg_restore returns 1 for warnings such as "role does not exist"; surface them.
    if result.returncode != 0:
        print(f"FAIL pg_restore exited {result.returncode}: {result.stderr.strip()[:800]}")
        return 1

    print("OK restore completed. Run scripts/release_preflight.py and smoke-test the API.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
