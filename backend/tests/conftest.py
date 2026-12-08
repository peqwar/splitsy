"""Fixtures. Every response in the tests is checked against openapi.yaml."""

import asyncio
import os
import re
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.pool import NullPool

from app.db import create_engine
from app.main import create_app
from app.seed import ALEX, GROUP_ID, SAM, seed, seed_id
from app.tables import Base

SPEC = yaml.safe_load((Path(__file__).parents[2] / "openapi.yaml").read_text(encoding="utf-8"))
PASSWORD = "test-password"


def _resolve(node: dict) -> dict:
    while "$ref" in node:
        target = SPEC
        for part in node["$ref"][2:].split("/"):
            target = target[part]
        node = target
    return node


def check_contract(response) -> None:
    """The status must be documented for the operation and the body must match its schema."""
    method = response.request.method.lower()
    path = response.request.url.path
    for template, item in SPEC["paths"].items():
        if method in item and re.fullmatch(re.sub(r"\{\w+\}", "[^/]+", template), path):
            break
    else:
        raise AssertionError(f"{method.upper()} {path} is not in openapi.yaml")
    documented = item[method]["responses"]
    status = str(response.status_code)
    assert status in documented, f"{method.upper()} {template}: undocumented status {status}"
    content = _resolve(documented[status]).get("content")
    if content is None:
        assert response.content == b""
        return
    schema = content["application/json"]["schema"]
    Draft202012Validator({**schema, "components": SPEC["components"]}).validate(response.json())


class ContractClient(TestClient):
    def request(self, *args, **kwargs):
        response = super().request(*args, **kwargs)
        check_contract(response)
        return response


def login(client: TestClient, name: str) -> dict[str, str]:
    response = client.post(
        "/auth/login", json={"email": f"{name}@example.com", "password": PASSWORD}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def run_db(url: str, work):
    """Runs `await work(session)` against the test database, outside the app."""

    async def main():
        engine = create_engine(url, poolclass=NullPool)
        try:
            async with async_sessionmaker(engine, expire_on_commit=False)() as db:
                return await work(db)
        finally:
            await engine.dispose()

    return asyncio.run(main())


def reset_database(url: str, *, with_expenses: bool = False) -> None:
    """Fresh tables with users, group and categories."""

    async def rebuild():
        engine = create_engine(url, poolclass=NullPool)
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.drop_all)
            await connection.run_sync(Base.metadata.create_all)
        await engine.dispose()

    asyncio.run(rebuild())
    run_db(url, lambda db: seed(db, PASSWORD, with_expenses=with_expenses))


def make_client(url: str) -> "ContractClient":
    # NullPool: the test client may use a new event loop for each request.
    return ContractClient(create_app(url, poolclass=NullPool))


@pytest.fixture
def db_url(tmp_path):
    """A throwaway SQLite file, or TEST_DATABASE_URL. Its tables are dropped and recreated."""
    return os.getenv("TEST_DATABASE_URL") or f"sqlite:///{(tmp_path / 'test.db').as_posix()}"


@pytest.fixture
def anon(db_url):
    """Users, group and categories, with an empty ledger."""
    reset_database(db_url)
    return make_client(db_url)


@pytest.fixture
def client(anon):
    """Signed in as Alex."""
    anon.headers.update(login(anon, "alex"))
    return anon


GROUP = f"/groups/{GROUP_ID}"
GROCERIES = seed_id("category:Groceries")


def expense(cents: int = 5000, paid_by: str = ALEX, split: dict | None = None, **extra) -> dict:
    return {
        "kind": "expense",
        "amountCents": cents,
        "description": "Weekly shop",
        "categoryId": GROCERIES,
        "paidBy": paid_by,
        "occurredOn": "2026-12-08",
        "split": split or {"type": "default"},
    } | extra


def transfer(cents: int, sender: str = SAM, to: str = ALEX, **extra) -> dict:
    return {
        "kind": "transfer",
        "amountCents": cents,
        "description": "",
        "paidBy": sender,
        "to": to,
        "occurredOn": "2026-12-08",
    } | extra


def balance(client: TestClient) -> dict[str, int]:
    return {b["memberId"]: b["netCents"] for b in client.get(f"{GROUP}/balance").json()}
