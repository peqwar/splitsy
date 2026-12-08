"""Fixtures. Every response in the tests is checked against openapi.yaml."""

import re
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from app.main import create_app
from app.seed import ALEX, GROUP_ID, SAM, create_seeded_store, seed_id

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


@pytest.fixture
def store():
    """Users, group and categories, with an empty ledger."""
    return create_seeded_store(PASSWORD, with_expenses=False)


@pytest.fixture
def anon(store):
    return ContractClient(create_app(store))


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
