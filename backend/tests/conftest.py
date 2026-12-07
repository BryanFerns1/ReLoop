"""Shared test fixtures.

Environment is configured before importing the app so settings validation runs
with test-safe values.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime, timedelta

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("AUTH_MODE", "dev")
os.environ.setdefault("DEV_AUTH_SECRET", "test-dev-secret-that-is-at-least-32-chars-long")
os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite://")
os.environ.setdefault("LOG_JSON", "false")
os.environ.setdefault("ALLOWED_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("SEED_DEMO_DATA", "false")

import jwt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

import app.models  # noqa: E402,F401  (register all tables)
from app.api.deps import get_db  # noqa: E402
from app.core.config import Settings, get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.base import Base  # noqa: E402
from app.services.catalog import seed_catalog  # noqa: E402

TEST_SECRET = os.environ["DEV_AUTH_SECRET"]


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings(
        app_env="test",
        auth_mode="dev",
        dev_auth_secret=TEST_SECRET,
        database_url="sqlite+pysqlite://",
        log_json=False,
        allowed_origins=["http://localhost:5173"],
    )


@pytest.fixture()
def engine():
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def db(engine) -> Session:
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    session = factory()
    seed_catalog(session)
    session.commit()
    yield session
    session.close()


@pytest.fixture()
def application(settings, db):
    app = create_app(settings)

    def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_settings] = lambda: settings
    return app


@pytest.fixture()
def client(application):
    with TestClient(application) as test_client:
        yield test_client


@pytest.fixture()
def make_headers():
    def _make(
        subject: str = "user-a",
        email: str = "a@example.com",
        *,
        verified: bool = True,
        ttl_seconds: int = 3600,
        secret: str = TEST_SECRET,
        organisation_id=None,
        audience: str = "reloop-api",
        issuer: str = "reloop-dev",
    ) -> dict[str, str]:
        payload = {
            "sub": subject,
            "aud": audience,
            "iss": issuer,
            "role": "authenticated",
            "email": email,
            "email_verified": verified,
            "exp": datetime.now(UTC) + timedelta(seconds=ttl_seconds),
            "iat": datetime.now(UTC),
        }
        token = jwt.encode(payload, secret, algorithm="HS256")
        headers = {"Authorization": f"Bearer {token}"}
        if organisation_id:
            headers["X-Organisation-Id"] = str(organisation_id)
        return headers

    return _make


@pytest.fixture()
def create_org(client):
    def _create(headers: dict[str, str], name: str = "Test Facility", **extra):
        response = client.post(
            "/api/v1/organisations",
            json={"name": name, "industry": "Foundry & Metallurgy", **extra},
            headers=headers,
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["success"] is True, body
        return body["data"]

    return _create
