"""The production server: built frontend at /, API under /api."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import NullPool

from app.site import create_site

from .conftest import PASSWORD, reset_database

INDEX = "<!doctype html><title>Splitsy</title>"


@pytest.fixture
def site(tmp_path, db_url):
    static = tmp_path / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text(INDEX)
    (static / "assets" / "app-123.js").write_text("console.log(1)")
    (tmp_path / "secret.txt").write_text("not served")
    reset_database(db_url)
    return TestClient(create_site(str(static), db_url, poolclass=NullPool))


@pytest.mark.parametrize("path", ["/", "/history", "/settings", "/expenses/abc/edit"])
def test_page_addresses_serve_the_app(site, path):
    response = site.get(path)
    assert response.status_code == 200
    assert response.text == INDEX
    assert response.headers["cache-control"] == "no-cache"


def test_assets_are_cached_and_missing_files_are_404(site):
    response = site.get("/assets/app-123.js")
    assert response.status_code == 200
    assert "immutable" in response.headers["cache-control"]
    assert site.get("/assets/gone.js").status_code == 404
    assert site.get("/favicon.ico").status_code == 404


def test_api_lives_under_api(site):
    assert site.get("/api/me").status_code == 401
    login = site.post("/api/auth/login", json={"email": "alex@example.com", "password": PASSWORD})
    token = login.json()["accessToken"]
    me = site.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["user"]["name"] == "Alex"


def test_unknown_api_paths_are_not_the_app(site):
    response = site.get("/api/nope")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


@pytest.mark.parametrize("path", ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt"])
def test_files_outside_the_build_are_not_served(site, path):
    assert "not served" not in site.get(path).text
