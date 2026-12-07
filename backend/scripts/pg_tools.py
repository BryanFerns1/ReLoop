"""Locate ``pg_dump`` / ``pg_restore`` for the backup scripts.

The PostgreSQL client tools are frequently installed without being added to
PATH (the default on Windows installers). Set ``PG_BIN`` to the ``bin``
directory to override discovery.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path


def find_pg_tool(name: str) -> str | None:
    explicit = os.environ.get("PG_BIN")
    if explicit:
        candidate = Path(explicit) / (f"{name}.exe" if os.name == "nt" else name)
        if candidate.exists():
            return str(candidate)

    found = shutil.which(name)
    if found:
        return found

    patterns = []
    if os.name == "nt":
        for base in (r"C:\Program Files\PostgreSQL", r"C:\Program Files (x86)\PostgreSQL"):
            patterns.append(Path(base).glob(f"*/bin/{name}.exe"))
    patterns.extend(
        [
            Path("/usr/lib/postgresql").glob(f"*/bin/{name}"),
            Path("/opt/homebrew/opt").glob(f"postgresql@*/bin/{name}"),
            Path("/usr/local/opt").glob(f"postgresql@*/bin/{name}"),
        ]
    )

    candidates: list[Path] = []
    for group in patterns:
        candidates.extend(p for p in group if p.exists())
    if not candidates:
        return None
    # Prefer the newest server version directory.
    candidates.sort(key=lambda path: str(path), reverse=True)
    return str(candidates[0])
