"""The app and openapi.yaml must describe the same API."""

from openapi_spec_validator import validate

from app.main import create_app

from .conftest import SPEC


def operations(spec: dict) -> dict[tuple[str, str], bool]:
    """(method, path) -> needs authentication."""
    default = spec.get("security", [])
    return {
        (method, path): bool(op.get("security", default))
        for path, item in spec["paths"].items()
        for method, op in item.items()
        if method != "parameters"
    }


def test_spec_is_valid():
    validate(SPEC)


def test_same_operations_and_same_authentication(db_url):
    generated = create_app(db_url).openapi()
    expected = operations(SPEC)
    actual = operations(generated)
    # logout reads the token if there is one, but does not require it
    actual[("post", "/auth/logout")] = False
    assert actual == expected
