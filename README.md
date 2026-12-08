# Splitsy

Shared expenses tracker for two partners: log expenses, split them by category defaults or per-expense overrides, and see a live "who owes whom" balance.

- Plan: [`_docs/plan.md`](_docs/plan.md)
- API contract: [`openapi.yaml`](openapi.yaml)
- Backend (FastAPI): [`backend/`](backend/README.md)
- Frontend (PWA): [`web/`](web/README.md)

## Run it

Needs [uv](https://docs.astral.sh/uv/), Node.js 20+ and `make` (on Windows: `winget install ezwinports.make`).

```bash
make install
make dev       # API and app, http://localhost:5173
```

## Run it as in production

The `Dockerfile` builds one image: FastAPI serves the built frontend at `/` and the API under `/api`.
It needs `DATABASE_URL`, and applies the migrations when it starts.

```bash
make docker-up   # image + PostgreSQL + demo data, http://localhost:8080
make db-down
```

Not ready to be public yet: there is no way to create real accounts (only the demo users), and sign-in has no rate limit.

## Development data

Data is kept in `backend/splitsy.db`; see [the database section](backend/README.md#database) to use PostgreSQL.

Sign in with `alex@example.com` or `sam@example.com`, password `splitsy-dev`. Run `make` to see the other targets.
