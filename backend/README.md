# Splitsy backend

FastAPI implementation of [`openapi.yaml`](../openapi.yaml).

## Run it

Requires [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run python -m alembic upgrade head              # create or update the tables
uv run python -m app.seed                          # demo data, only into an empty database
uv run python -m uvicorn app.main:app --reload     # http://localhost:8000, docs at /docs
```

Then, in `web/`, `npm run dev:http` and sign in with `alex@example.com` or `sam@example.com`.
The development password is `splitsy-dev`; set `SPLITSY_SEED_PASSWORD` before seeding to use another.

## Database

The `DATABASE_URL` environment variable picks the database. SQLite and PostgreSQL are supported;
plain `postgres://` and `postgresql://` URLs are switched to the async driver.

| `DATABASE_URL` | Database |
|---|---|
| unset | SQLite file `backend/splitsy.db` |
| `sqlite:///C:/path/to/file.db` | another SQLite file |
| `postgresql://splitsy:splitsy@127.0.0.1:5432/splitsy` | the local PostgreSQL from `make db-up` |

For the local PostgreSQL, in PowerShell from the repo root:

```powershell
make db-up
$env:DATABASE_URL = "postgresql://splitsy:splitsy@127.0.0.1:5432/splitsy"
make dev
```

After changing `app/tables.py`, create a migration and read it before applying:

```bash
uv run python -m alembic revision --autogenerate -m "what changed"
```

Where the two databases differ, the code handles it:

| Difference | Handling |
|---|---|
| SQLite has no exact decimals | `Money` type: `numeric(12,2)` in PostgreSQL, integer cents in SQLite |
| SQLite drops time zones | `UTCDateTime` type |
| SQLite ignores foreign keys by default | switched on per connection in `app/db.py` |
| PostgreSQL errors on a malformed uuid | ids from URLs are checked in `app/store.py` |
| SQLite can't alter most columns | Alembic batch mode in `migrations/env.py` |

## Test

```bash
uv run python -m pytest
uv run ruff check .
uv run ruff format --check .
```

Every response in the tests is checked against `openapi.yaml`. They use a temporary SQLite file;
`make test-postgres` (or `TEST_DATABASE_URL`) runs them against PostgreSQL.
**Whatever database `TEST_DATABASE_URL` names has all its tables dropped.**

## Layout

| Path | Role |
|---|---|
| `app/main.py` | App factory |
| `app/routers/` | `auth`, `expenses` (with balance), `categories` |
| `app/models.py` | Pydantic schemas (camelCase on the wire) |
| `app/db.py` | `DATABASE_URL` and the engine |
| `app/tables.py` | SQLAlchemy tables and column types |
| `app/store.py` | All database queries |
| `migrations/` | Alembic migrations |
| `app/seed.py` | Demo users, categories and entries |
| `app/auth.py` | Argon2 password hashes, bearer tokens, route dependencies |
| `app/ledger.py` | Split rounding and balance |
