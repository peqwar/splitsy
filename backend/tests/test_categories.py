import pytest

from app.seed import ALEX, SAM

from .conftest import GROCERIES, GROUP, expense

URL = f"{GROUP}/categories"
HALF = {ALEX: 50, SAM: 50}


def test_create_goes_last(client):
    response = client.post(URL, json={"name": "  Pets ", "defaultSplit": HALF})
    assert response.status_code == 201
    assert response.json()["name"] == "Pets"
    assert client.get(URL).json()[-1] == response.json()


def test_new_default_leaves_past_expenses_alone(client):
    old = client.post(f"{GROUP}/expenses", json=expense(5000)).json()
    response = client.patch(f"{URL}/{GROCERIES}", json={"defaultSplit": HALF})
    assert response.json()["name"] == "Groceries"
    assert client.get(f"/expenses/{old['id']}").json()["shares"] == {ALEX: 3000, SAM: 2000}
    new = client.post(f"{GROUP}/expenses", json=expense(5000)).json()
    assert new["shares"] == {ALEX: 2500, SAM: 2500}


def test_archive_keeps_the_category_listed_and_usable(client):
    assert client.patch(f"{URL}/{GROCERIES}", json={"archived": True}).json()["archived"] is True
    assert any(c["id"] == GROCERIES for c in client.get(URL).json())
    assert client.post(f"{GROUP}/expenses", json=expense()).status_code == 201


@pytest.mark.parametrize(
    "body",
    [
        {"name": " ", "defaultSplit": HALF},
        {"name": "Pets", "defaultSplit": {ALEX: 90}},
        {"name": "Pets"},
    ],
)
def test_invalid_category(client, body):
    assert client.post(URL, json=body).status_code == 422


@pytest.mark.parametrize(
    "patch", [{"name": ""}, {"name": None}, {"defaultSplit": {ALEX: 1}}, {"archived": None}]
)
def test_invalid_patch_changes_nothing(client, patch):
    before = client.get(URL).json()
    assert client.patch(f"{URL}/{GROCERIES}", json=patch).status_code == 422
    assert client.get(URL).json() == before


def test_unknown_category(client):
    assert client.patch(f"{URL}/nope", json={"archived": True}).status_code == 404
