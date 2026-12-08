import pytest

from app.seed import ALEX, SAM

from .conftest import GROCERIES, GROUP, balance, expense, login, transfer

URL = f"{GROUP}/expenses"


def test_category_default_split(client):
    response = client.post(URL, json=expense(5000))
    body = response.json()
    assert response.status_code == 201
    assert body["shares"] == {ALEX: 3000, SAM: 2000}
    assert body["splitOverridden"] is False
    assert body["source"] == "pwa"
    assert balance(client) == {ALEX: 2000, SAM: -2000}


def test_leftover_cent_goes_to_the_payer(client):
    half = {"type": "percent", "percents": {ALEX: 50, SAM: 50}}
    body = client.post(URL, json=expense(1001, split=half)).json()
    assert body["shares"] == {ALEX: 501, SAM: 500}


def test_override_does_not_change_the_category(client):
    theirs = {"type": "percent", "percents": {SAM: 100}}
    body = client.post(URL, json=expense(4000, split=theirs)).json()
    assert body["shares"] == {ALEX: 0, SAM: 4000}
    assert body["splitOverridden"] is True
    categories = client.get(f"{GROUP}/categories").json()
    groceries = next(c for c in categories if c["id"] == GROCERIES)
    assert groceries["defaultSplit"] == {ALEX: 60, SAM: 40}


def test_transfer_settles_the_balance(client):
    client.post(URL, json=expense(5000))
    body = client.post(URL, json=transfer(2000)).json()
    assert body["description"] == "Transfer"
    assert body["categoryId"] is None
    assert body["shares"] == {ALEX: 2000}
    assert balance(client) == {ALEX: 0, SAM: 0}


@pytest.mark.parametrize(
    "body",
    [
        expense(0),
        expense(-5),
        expense(10.5),
        expense("500"),
        expense(1_000_000_000_000),
        expense(description="   "),
        expense(occurredOn="2026-02-30"),
        expense(occurredOn="2026-12-08T00:00:00"),
        expense(occurredOn=1765152000),
        expense(paidBy="nobody"),
        expense(categoryId="nope"),
        expense(split={"type": "percent", "percents": {ALEX: 60, SAM: 30}}),
        expense(split={"type": "percent", "percents": {ALEX: 50, "nobody": 50}}),
        expense(split={"type": "percent", "percents": {ALEX: 50.5, SAM: 49.5}}),
        transfer(100, sender=ALEX, to=ALEX),
        transfer(100, to="nobody"),
        {"kind": "loan"},
    ],
)
def test_invalid_input_is_rejected_and_nothing_is_stored(client, body):
    response = client.post(URL, json=body)
    assert response.status_code == 422
    assert response.json()["detail"]
    assert client.get(URL).json() == []


def test_list_is_newest_first_and_filters_combine(client):
    def add(day: str, **extra) -> str:
        return client.post(URL, json=expense(occurredOn=day, **extra)).json()["id"]

    old = add("2026-10-15")
    mine = add("2026-11-30")
    theirs = add("2026-11-30", paidBy=SAM)
    new = add("2026-12-01")

    def ids(**params) -> list[str]:
        return [e["id"] for e in client.get(URL, params=params).json()]

    assert ids() == [new, theirs, mine, old]
    assert ids(limit=2) == [new, theirs]
    assert ids(**{"from": "2026-11-30", "to": "2026-11-30"}) == [theirs, mine]
    assert ids(paid_by=SAM, category=GROCERIES) == [theirs]
    assert ids(paid_by=SAM, to="2026-10-31") == []
    assert client.get(URL, params={"limit": 0}).status_code == 422
    assert client.get(URL, params={"from": "yesterday"}).status_code == 422


def test_edit_recomputes_shares_and_either_partner_can_do_it(client):
    created = client.post(URL, json=expense(5000)).json()
    sam = login(client, "sam")
    response = client.patch(f"/expenses/{created['id']}", json=expense(1000), headers=sam)
    body = response.json()
    assert body["shares"] == {ALEX: 600, SAM: 400}
    assert body["createdAt"] == created["createdAt"]
    assert body["createdBy"] == created["createdBy"]
    assert client.get(f"/expenses/{created['id']}").json() == body


def test_kind_cannot_change(client):
    created = client.post(URL, json=expense()).json()
    response = client.patch(f"/expenses/{created['id']}", json=transfer(100))
    assert response.status_code == 422


def test_soft_delete_and_restore(client):
    url = f"/expenses/{client.post(URL, json=expense(5000)).json()['id']}"
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert client.delete(url).status_code == 404
    assert client.patch(url, json=expense()).status_code == 404
    assert client.get(URL).json() == []
    assert balance(client) == {ALEX: 0, SAM: 0}

    assert client.post(f"{url}/restore").status_code == 200
    assert client.post(f"{url}/restore").status_code == 200  # nothing to undo is fine
    assert balance(client) == {ALEX: 2000, SAM: -2000}


def test_unknown_expense(client):
    assert client.get("/expenses/nope").status_code == 404
    assert client.post("/expenses/nope/restore").status_code == 404
