from datetime import timedelta

import pytest
from sqlalchemy import select, update

from app.seed import ALEX, GROUP_ID
from app.store import utcnow
from app.tables import TokenRow, UserRow

from .conftest import GROUP, PASSWORD, SPEC, login, make_client, reset_database, run_db


def test_login_returns_a_token_and_the_session(anon):
    response = anon.post("/auth/login", json={"email": "  Alex@Example.com ", "password": PASSWORD})
    body = response.json()
    assert response.status_code == 200
    assert body["tokenType"] == "bearer"
    assert body["session"]["memberId"] == ALEX
    assert body["session"]["group"]["id"] == GROUP_ID
    assert "password" not in response.text.lower()


@pytest.mark.parametrize("email", ["alex@example.com", "jordan@example.com"])
def test_wrong_password_and_unknown_email_look_the_same(anon, email):
    response = anon.post("/auth/login", json={"email": email, "password": "nope"})
    assert response.status_code == 401
    assert response.json() == {"detail": "Wrong email or password."}


def test_passwords_and_tokens_are_not_stored_in_clear(anon, db_url):
    token = login(anon, "alex")["Authorization"].removeprefix("Bearer ")

    async def read(db):
        users = list(await db.scalars(select(UserRow)))
        return users, list(await db.scalars(select(TokenRow.token_hash)))

    users, hashes = run_db(db_url, read)
    assert all(u.password_hash.startswith("$argon2") for u in users)
    assert len(hashes) == 1 and token not in hashes


PROTECTED = [
    (method, path)
    for path, item in SPEC["paths"].items()
    for method, op in item.items()
    if method != "parameters" and op.get("security") != []
]


@pytest.mark.parametrize("method,path", PROTECTED)
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer made-up"}])
def test_every_protected_endpoint_needs_a_valid_token(anon, method, path, headers):
    url = path.replace("{groupId}", GROUP_ID).replace("{expenseId}", "x")
    url = url.replace("{categoryId}", "x")
    response = anon.request(method.upper(), url, headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_logout_revokes_only_that_token(anon):
    first, second = login(anon, "alex"), login(anon, "alex")
    assert anon.post("/auth/logout", headers=first).status_code == 204
    assert anon.get("/me", headers=first).status_code == 401
    assert anon.get("/me", headers=second).status_code == 200


def test_logout_without_a_token_succeeds(anon):
    assert anon.post("/auth/logout").status_code == 204


def test_tokens_expire_after_30_days(client, db_url):
    expires_at = run_db(db_url, lambda db: db.scalar(select(TokenRow.expires_at)))
    assert expires_at - utcnow() > timedelta(days=29, hours=23)

    async def expire(db):
        await db.execute(update(TokenRow).values(expires_at=utcnow() - timedelta(seconds=1)))
        await db.commit()

    run_db(db_url, expire)
    assert client.get("/me").status_code == 401


def test_other_groups_are_not_found(client):
    assert client.get("/groups/someone-else/balance").status_code == 404
    assert client.get(f"{GROUP}/balance").status_code == 200


def test_seeded_database_has_data_to_show(db_url):
    reset_database(db_url, with_expenses=True)
    client = make_client(db_url)
    client.headers.update(login(client, "sam"))
    assert len(client.get(f"{GROUP}/expenses").json()) == 15
    assert len(client.get(f"{GROUP}/categories").json()) == 6
    nets = [b["netCents"] for b in client.get(f"{GROUP}/balance").json()]
    assert sum(nets) == 0 and any(nets)
