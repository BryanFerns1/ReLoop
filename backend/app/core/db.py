"""Database engine and session management."""

from __future__ import annotations

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings


def build_engine(settings: Settings) -> Engine:
    url = settings.database_url
    kwargs: dict[str, object] = {"echo": settings.db_echo, "pool_pre_ping": True, "future": True}
    if not url.startswith("sqlite"):
        kwargs["pool_size"] = settings.db_pool_size
        kwargs["max_overflow"] = settings.db_max_overflow
    return create_engine(url, **kwargs)


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)


def check_database(session: Session) -> None:
    """Cheapest possible connectivity probe. Raises on failure."""
    session.execute(text("SELECT 1"))
