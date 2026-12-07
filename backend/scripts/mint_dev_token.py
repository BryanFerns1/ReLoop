"""Mint a local development JWT (AUTH_MODE=dev only)."""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings


def main() -> int:
    settings = get_settings()
    if settings.auth_mode != "dev" or settings.dev_auth_secret is None:
        raise SystemExit("DEV token minting requires AUTH_MODE=dev and DEV_AUTH_SECRET.")

    parser = argparse.ArgumentParser(description="Mint a local ReLoop dev token")
    parser.add_argument("--subject", default="dev:local-user", help="Token subject (user id)")
    parser.add_argument("--email", default="dev@reloop.local")
    parser.add_argument("--name", default="Local Developer")
    parser.add_argument("--minutes", type=int, default=120)
    args = parser.parse_args()

    payload = {
        "sub": args.subject,
        "aud": "reloop-api",
        "iss": "reloop-dev",
        "role": "authenticated",
        "email": args.email,
        "email_verified": True,
        "full_name": args.name,
        "exp": datetime.now(UTC) + timedelta(minutes=args.minutes),
        "iat": datetime.now(UTC),
    }
    token = jwt.encode(payload, settings.dev_auth_secret.get_secret_value(), algorithm="HS256")
    print(token)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
