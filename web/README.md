# Splitsy web (PWA)

React + Vite + TypeScript frontend for the shared expenses tracker described in [`_docs/plan.md`](../_docs/plan.md).
It runs today with **no backend**: every server call goes through one services layer, which has a mock implementation.

## Run it

Requires Node.js 20+.

```bash
cd web
npm install
npm run dev          # http://localhost:5173, mock backend (default)
```

Sign in with **Alex** or **Sam** (Jordan shows the "not on the allowlist" refusal). Demo data lives in `localStorage`;
*Settings → Reset demo data* restores it.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with the mock backend |
| `npm run dev:http` | Dev server against the real API: `/api/*` is proxied to `API_PROXY_TARGET` (default `http://localhost:8000`) |
| `npm test` | All tests once (`npm run test:watch` to keep watching) |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build` / `npm run preview` | Production build (with service worker) and a local preview of it |

## Services layer

Everything the app asks the server goes through the `Backend` interface in [`src/services/backend.ts`](src/services/backend.ts).
Components never call `fetch`: they use the TanStack Query hooks in [`src/services/queries.ts`](src/services/queries.ts),
which get the `Backend` from React context.

| File | Role |
|---|---|
| `services/backend.ts` | The contract, with the HTTP endpoint of each method |
| `services/httpBackend.ts` | Real implementation for FastAPI (session cookie, JSON in camelCase, money in integer cents) |
| `services/mockBackend.ts` + `mockSeed.ts` | In-browser fake with the same rules as the API: allowlist, 401 without session, 422 validation, materialized shares, soft delete |
| `services/index.ts` | Picks the implementation from `VITE_BACKEND` (`mock` or `http`) |

The interface adds four endpoints that the plan's API table doesn't list yet: `POST /auth/logout`,
`GET /expenses/{id}`, `POST /expenses/{id}/restore` (undo of a delete) and `PATCH /groups/{id}/categories/{categoryId}`.
`GET /me` is expected to return the user, their default group with its members, and their member id.
After Google sign-in, the API's callback should redirect to `/` so the app opens on Home (the mock does the same),
or to `/?auth_error=not_allowed` when the account isn't on the allowlist.

## Money and splits

Amounts are integer cents end to end (`src/lib/money.ts`). Shares are rounded down and the leftover cent goes to the payer,
so they always add up to the amount (`src/lib/split.ts`). Balance = Σ paid − Σ share per member (`src/lib/balance.ts`).

## Tests

Vitest + Testing Library + fast-check:

- `src/lib/*.test.ts`: money parsing, splits and rounding, balance, dates.
- `src/services/mockBackend.test.ts`: acceptance criteria US1–US8 against the mock, plus a property-based test
  that the balance equals Σ paid − Σ share after any random sequence of adds, edits, deletes, restores and transfers.
- `src/services/httpBackend.test.ts`: each method hits the plan's endpoint, and errors map to `BackendError`.
- `src/App.test.tsx`: the whole app on the mock: sign-in, add, split override, transfer, edit, delete with undo, history filters, settings.

## Not done yet

- PNG icons for iOS (`apple-touch-icon`); the manifest only has an SVG icon.
- Playwright e2e for the add-expense flow (plan §2b).
