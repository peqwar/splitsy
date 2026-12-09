"""Database connection, configured by the DATABASE_URL environment variable."""

import os
from pathlib import Path

from sqlalchemy import event
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

DEFAULT_URL = f"sqlite:///{(Path(__file__).parents[1] / 'splitsy.db').as_posix()}"

# Plain URLs (what hosting panels hand out) are switched to the async driver.
ASYNC_DRIVERS = {
    "sqlite": "sqlite+aiosqlite",
    "postgresql": "postgresql+asyncpg",
    "postgres": "postgresql+asyncpg",
}


def database_url(url: str | None = None) -> URL:
    parsed = make_url(url or os.getenv("DATABASE_URL") or DEFAULT_URL)
    driver = ASYNC_DRIVERS.get(parsed.drivername, parsed.drivername)
    if driver not in ASYNC_DRIVERS.values():
        raise ValueError(f"DATABASE_URL must be SQLite or PostgreSQL, not {parsed.drivername!r}")
    return parsed.set(drivername=driver)


def create_engine(url: str | None = None, **options) -> AsyncEngine:
    engine = create_async_engine(database_url(url), **options)
    if engine.dialect.name == "sqlite":
        # SQLite ignores foreign keys unless each connection asks for them.
        @event.listens_for(engine.sync_engine, "connect")
        def enable_foreign_keys(connection, _record):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine
