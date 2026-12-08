"""Configuration by DATABASE_URL, persistence, migrations and database-level rules."""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.db import database_url
from app.seed import ALEX, SAM, seed
from app.tables import ExpenseRow

from .conftest import GROUP, PASSWORD, expense, make_client, run_db

ALEMBIC_INI = Path(__file__).parents[1] / "alembic.ini"


@pytest.mark.parametrize(
    "given,expected",
    [
        ("sqlite:///x.db", "sqlite+aiosqlite"),
        ("postgres://u:p@host/db", "postgresql+asyncpg"),
        ("postgresql://u:p@host/db", "postgresql+asyncpg"),
        ("postgresql+asyncpg://u:p@host/db", "postgresql+asyncpg"),
    ],
)
def test_database_url_comes_from_the_environment(monkeypatch, given, expected):
    monkeypatch.setenv("DATABASE_URL", given)
    assert database_url().drivername == expected


def test_other_databases_are_refused():
    with pytest.raises(ValueError, match="SQLite or PostgreSQL"):
        database_url("mysql://u:p@host/db")


def test_data_and_sessions_survive_a_restart(client, db_url):
    created = client.post(f"{GROUP}/expenses", json=expense(1001)).json()
    restarted = make_client(db_url)
    restarted.headers.update(client.headers)
    assert restarted.get(f"/expenses/{created['id']}").json() == created


def test_seeding_twice_changes_nothing(client, db_url):
    before = client.get(f"{GROUP}/categories").json()
    assert run_db(db_url, lambda db: seed(db, PASSWORD)) is False
    assert client.get(f"{GROUP}/categories").json() == before


def test_money_round_trips_exactly(client):
    biggest = 999_999_999_999
    body = client.post(f"{GROUP}/expenses", json=expense(biggest)).json()
    stored = client.get(f"/expenses/{body['id']}").json()
    assert stored["amountCents"] == biggest
    assert sum(stored["shares"].values()) == biggest
    nets = {b["memberId"]: b["netCents"] for b in client.get(f"{GROUP}/balance").json()}
    assert nets == {ALEX: stored["shares"][SAM], SAM: -stored["shares"][SAM]}


def test_foreign_keys_are_enforced(client, db_url):
    client.post(f"{GROUP}/expenses", json=expense())

    async def break_reference(db):
        row = await db.scalar(select(ExpenseRow))
        row.category_id = "00000000-0000-0000-0000-000000000000"
        await db.commit()

    with pytest.raises(IntegrityError):
        run_db(db_url, break_reference)


def test_migrations_build_the_same_schema_as_the_models(db_url):
    async def drop_everything(db):
        from app.tables import Base

        connection = await db.connection()
        await connection.run_sync(Base.metadata.drop_all)
        await db.execute(text("DROP TABLE IF EXISTS alembic_version"))
        await db.commit()

    run_db(db_url, drop_everything)
    config = Config(ALEMBIC_INI)
    config.set_main_option("sqlalchemy.url", db_url.replace("%", "%%"))  # ini escaping
    command.upgrade(config, "head")
    command.check(config)  # raises if the models have changes with no migration
    command.downgrade(config, "base")
