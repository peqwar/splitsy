# Splitsy backend

FastAPI implementation of [`openapi.yaml`](../openapi.yaml).

## Run it

Requires [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run python -m uvicorn app.main:app --reload     # http://localhost:8000, docs at /docs
```

Then, in `web/`, `npm run dev:http` and sign in with `alex@example.com` or `sam@example.com`.
The development password is `splitsy-dev`; set `SPLITSY_SEED_PASSWORD` to use another.

**Data lives in memory** and goes back to the demo data on every restart (including `--reload`),
which also signs everyone out. Run a single worker. Not ready to deploy.

## Test

```bash
uv run python -m pytest
uv run ruff check .
uv run ruff format --check .
```

Every response in the tests is checked against `openapi.yaml`.

## Layout

| Path | Role |
|---|---|
| `app/main.py` | App factory |
| `app/routers/` | `auth`, `expenses` (with balance), `categories` |
| `app/models.py` | Pydantic schemas (camelCase on the wire) |
| `app/store.py` | In-memory store |
| `app/seed.py` | Demo users, categories and entries |
| `app/auth.py` | Argon2 password hashes, bearer tokens, route dependencies |
| `app/ledger.py` | Split rounding and balance |
