# AGENTS.md

## Backend

Use `uv` for dependency management. A few useful commands:

```bash
uv sync
uv add <PACKAGE-NAME>
uv run python <PYTHON-FILE>
```

## Git

Regularly commit code to git.

## API contract

`openapi.yaml` is the contract between `web/` and `backend/`. To change API behaviour, update `openapi.yaml` first, then the code on both sides.

## Tests

Run the tests before committing:

- Backend (in `backend/`): `uv run python -m pytest` (not `uv run pytest`: Windows Application Control blocks that launcher)
- Frontend (in `web/`): `npm test` and `npm run typecheck`
