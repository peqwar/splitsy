# Shared Expenses Tracker — MVP Plan

## 1. Goal

A tool for two partners to log shared expenses and see a live "who owes whom" balance, built as a portfolio-grade project (clean data model, API, integrations, self-hosted deployment).

**v1 success criteria:** both partners use it daily instead of mental math, and the balance always matches reality.

---

## 2. Decisions made

| Area | Decision |
|---|---|
| Users | Two partners, both log expenses |
| Entry | Mix: PWA UI (v1) + Wallet import (v2) + Claude/MCP (v3) |
| Splits | Category default splits + per-expense override |
| Settlement | No settle-up flow; live running balance, rebalanced by paying more. Optional "transfer" entry |
| Other people | Separate groups per trip/event, view-only link (v4) |
| Wallet import | Records labelled `shared` sync in and take the category default |
| Stack | FastAPI + Postgres backend, React or Svelte PWA frontend |
| Auth | Google sign-in for the two partners; no auth for view-only links |
| Hosting | Own VPS with Coolify, shared with other personal projects |
| Currency | Single currency (USD) |

---

## 2b. Tech stack

⚑ = open choice, recommendation listed first.

### Backend
| Layer | Choice | Notes |
|---|---|---|
| Language | Python 3.12+ | |
| Framework | FastAPI | Auto OpenAPI docs |
| Validation | Pydantic v2 | Request/response schemas, split-sum checks |
| ORM ⚑ | SQLAlchemy 2.0 (async) **or** SQLModel | SQLAlchemy is more standard and transferable; SQLModel has less boilerplate |
| DB driver | asyncpg | |
| Migrations | Alembic | |
| Auth | Authlib (Google OIDC) | Email allowlist in config |
| Sessions ⚑ | Signed httpOnly cookie **or** server-side session table | Cookie is simpler; a table allows revoking sessions |
| Dependency mgmt | uv | Fast, lockfile-based |
| Lint / format | Ruff (+ mypy optional) | |
| Testing | pytest, httpx, Hypothesis, testcontainers (Postgres) | Hypothesis for balance invariants |

### Database
| Layer | Choice | Notes |
|---|---|---|
| DB | PostgreSQL 16+ | Self-hosted in Coolify |
| Money | `numeric(12,2)`, integer cents in code | Never floats |
| Backups | Coolify scheduled backups → S3-compatible storage (Hetzner Object Storage or Backblaze B2) | Test a restore before dogfooding |

### Frontend
| Layer | Choice | Notes |
|---|---|---|
| Framework ⚑ | React + Vite + TypeScript **or** SvelteKit | React is more marketable; Svelte means less code |
| Data fetching | TanStack Query | Caching, optimistic updates for balance |
| Styling | Tailwind CSS | |
| Forms | React Hook Form + Zod (if React) | Zod schemas mirror the Pydantic ones |
| PWA | vite-plugin-pwa (Workbox) | Manifest, service worker, offline read-only Home |
| API client | Generated from OpenAPI (e.g. openapi-typescript) | Keeps types in sync with the backend |
| Testing | Vitest (unit), Playwright (e2e for the add-expense flow) | |

### Infrastructure
| Layer | Choice | Notes |
|---|---|---|
| Server | VPS (Hetzner or DigitalOcean), 2–4 GB RAM | Shared with other personal projects |
| PaaS layer | Coolify | Git-push deploys, env vars, scheduled tasks |
| Containers | Docker (multi-stage builds) | `docker-compose.yml` for local dev |
| Reverse proxy / TLS | Coolify's built-in proxy + Let's Encrypt | |
| CI | GitHub Actions | Lint + tests on PR; Coolify deploys `main` |
| Errors | Sentry (free tier) | API and frontend |
| Uptime | Uptime Kuma (self-hosted on the same VPS) | Useful across all projects |

### Later versions
| Version | Addition |
|---|---|
| v2 | Wallet sync as a Coolify scheduled task (Python script sharing the API's models) |
| v3 | MCP server using the official MCP Python SDK, in the same repo |
| v4 | CSV export (stdlib) and Google Sheets export (gspread) |

---

## 3. v1 scope (MVP)

### In
- Couple ledger (one default group with two members)
- Add / edit / delete expense from the PWA
- Categories with default split (e.g. General 50/50, Groceries 60/40)
- Per-expense split override: custom %, "100% mine", "100% theirs"
- Transfer entry (direct payment between partners)
- Live net balance on the home screen ("Your partner owes you $23.40")
- Expense list with filters (month, category, payer)
- Google sign-in, restricted to an allowlist of two emails
- Installable PWA (manifest + service worker)

### Out (later versions)
- Wallet sync → v2
- MCP connector → v3
- Groups, view-only links, export → v4
- Itemized receipts, multi-currency, recurring expenses, notifications

---

## 4. User stories (v1)

1. As a partner, I sign in with Google and only allowlisted accounts get in.
2. As a partner, I add an expense (amount, description, category, date, payer) quickly from my phone.
3. When I pick a category, the split pre-fills with that category's default.
4. I can override the split for one expense (e.g. 100% hers) without changing the category default.
5. I see the current net balance as soon as I open the app.
6. I can log a transfer when one of us pays the other directly, and it adjusts the balance.
7. I can browse, filter, edit and delete past expenses.
8. I can edit category defaults (name, split) in settings.

---

## 4b. Acceptance criteria (v1)

Each criterion should map to at least one automated test. Examples assume Groceries = 60/40 (me/partner) and General = 50/50.

### US1 — Sign-in
- **Given** an allowlisted Google account, **when** I sign in, **then** I land on Home with a session valid for at least 30 days.
- **Given** a non-allowlisted Google account, **when** I sign in, **then** access is denied with a clear message and no user record is created.
- **Given** no session, **when** I call any API endpoint except auth, **then** I get `401`.

### US2 — Add expense
- **Given** I'm on Home, **when** I tap "+ Add", **then** the form opens with the numeric keypad focused, the date set to today, and payer set to me.
- **Given** amount, description and category are filled, **when** I save, **then** the expense appears at the top of the list and the balance updates without a page reload.
- Adding a typical expense takes **at most 4 taps after typing the amount** (category, description, save; payer only if not me).
- **Given** the amount is empty, zero, negative, or has more than 2 decimals, **when** I save, **then** I see a validation error and nothing is stored.

### US3 — Category default split
- **Given** I pick Groceries, **when** the form updates, **then** the split shows 60/40 before I save.
- **Given** I add a $50 Groceries expense paid by me, **then** shares are me $30.00 / partner $20.00 and the balance shows "Partner owes you $20.00".
- **Given** a split that doesn't divide evenly ($10.01 at 50/50, paid by me), **then** shares are me $5.01 / partner $5.00. The leftover cent goes to the payer, and shares always sum exactly to the amount.

### US4 — Split override
- **Given** I choose "100% theirs" on a $40 expense I paid, **then** partner's share is $40.00, mine is $0.00, and the category default is unchanged.
- **Given** I enter a custom split, **when** the percentages don't sum to 100, **then** save is disabled and the API rejects it with `422`.
- **Given** an overridden expense, **when** I view it later, **then** it is marked as overridden.

### US5 — Live balance
- **Given** any sequence of adds, edits, deletes and transfers, **then** the balance equals `Σ paid − Σ share` per member, verified by a property-based test (Hypothesis) over random sequences.
- **Given** the balance is zero, **then** Home shows "You're even".
- **Given** Home loads, **then** the balance shows in under 1 second on a normal mobile connection.

### US6 — Transfer
- **Given** partner owes me $20.00, **when** partner logs a $20.00 transfer to me, **then** the balance shows "You're even".
- Transfers have no category and no split options, and they are visually distinct in the list.

### US7 — History
- **Given** expenses across several months, **when** I open History, **then** they are grouped by month, newest first.
- **Given** I filter by category, payer or month, **then** only matching expenses show, and the filters combine with AND.
- **Given** I edit an expense's amount or split, **then** shares are recomputed and the balance updates.
- **Given** I delete an expense, **then** it disappears from lists and the balance (soft delete), and I can undo within 5 seconds.

### US8 — Category settings
- **Given** I change Groceries from 60/40 to 50/50, **then** new Groceries expenses use 50/50 and **past expenses keep their original shares**.
- **Given** a category used by existing expenses, **when** I remove it, **then** it is archived (hidden from the picker), not deleted.

### Non-functional
- Installable as a PWA on Android and iOS, and opens offline to a read-only cached view of Home.
- All money is stored as `numeric(12,2)` and calculated in integer cents, never floats.
- Daily Postgres backup runs, and a restore has been tested at least once before dogfooding.
- CI passes (lint + tests) before any deploy.

### v1 is done when
- All criteria above pass, and both partners have used it for **2 weeks** with the app balance matching reality.

---

## 5. Data model

Designed so groups (v4) and Wallet import (v2) fit without migrations of core tables.

```
users
  id (uuid, pk)
  email (unique)
  name
  google_sub (unique)
  created_at

groups
  id (uuid, pk)
  name
  is_default (bool)          -- the couple ledger
  share_token (nullable)     -- v4 view-only link
  created_at

group_members
  group_id (fk)
  user_id (fk, nullable)     -- null for non-user members in v4 groups
  display_name
  pk (group_id, id)

categories
  id (uuid, pk)
  group_id (fk)
  name
  default_split (jsonb)      -- {member_id: share_pct}, sums to 100
  archived (bool)

expenses
  id (uuid, pk)
  group_id (fk)
  kind (enum: expense | transfer)
  amount (numeric(12,2))
  description
  category_id (fk, nullable) -- null for transfers
  paid_by (fk group_members)
  occurred_on (date)
  split_overridden (bool)
  source (enum: pwa | wallet | mcp)   -- v2/v3 ready
  external_id (nullable, unique per source)  -- Wallet record id, dedup
  created_by (fk users)
  created_at, updated_at, deleted_at (soft delete)

expense_shares
  expense_id (fk)
  member_id (fk)
  share_amount (numeric(12,2))  -- what this member owes for the expense
  pk (expense_id, member_id)
```

### Rules
- Shares are **materialized as amounts** at save time (from category default or override), so later changes to a category default don't rewrite history.
- Rounding: compute shares in cents and assign any leftover cent to the payer.
- Transfer: `paid_by` = sender; a single share row for the receiver = full amount.

### Balance logic
For each member: `net = Σ paid_by_member.amount − Σ member.share_amount`.
Positive = is owed money; negative = owes. With two members, one number tells the story. Computed with a SQL view (fast enough at this scale; cache later if needed).

---

## 6. API (FastAPI, v1)

| Method | Path | Purpose |
|---|---|---|
| GET | `/auth/google/login` · `/auth/google/callback` | OAuth flow, sets session cookie |
| GET | `/me` | Current user |
| GET | `/groups/{id}/balance` | Net balance per member |
| GET | `/groups/{id}/expenses` | List with filters `from`, `to`, `category`, `paid_by` |
| POST | `/groups/{id}/expenses` | Create expense or transfer |
| PATCH | `/expenses/{id}` | Edit (recomputes shares) |
| DELETE | `/expenses/{id}` | Soft delete |
| GET/POST/PATCH | `/groups/{id}/categories` | Manage categories and default splits |

- Pydantic schemas validate that split percentages sum to 100.
- OpenAPI docs auto-generated, which also helps the portfolio.

---

## 7. Frontend (PWA)

**Screens**
1. **Home:** big balance card, "+ Add" button, last 10 expenses
2. **Add/Edit expense:** amount (numeric keypad first), description, category chips, payer toggle, split row (shows default, tap to override)
3. **History:** filterable list, grouped by month
4. **Settings:** categories and splits, sign out

**Tech:** React (Vite) or SvelteKit, TanStack Query (or the Svelte equivalent), Tailwind, `vite-plugin-pwa`.

---

## 8. Architecture and hosting

```
[PWA (static)] ──HTTPS──> [FastAPI] ──> [Postgres]
                                 ▲
             v2: Wallet sync job ┘   v3: MCP server (same repo)
```

- **VPS:** Hetzner or DigitalOcean, about 2–4 GB RAM, running **Coolify**
- **Services in Coolify:** `app` (one Docker image: FastAPI serving the API and the built PWA), `postgres` (with daily backups to object storage), and later `wallet-sync` (cron) and `mcp`
- **Domain:** e.g. `gastos.yourdomain.com`, TLS via Coolify/Let's Encrypt
- **Repo:** a monorepo with `/backend`, `/web` and a `Dockerfile` at the root
- **CI:** GitHub Actions running tests and lint; Coolify deploys on push to `main`
- **Migrations:** Alembic

---

## 9. Quality bar (portfolio)

- Unit tests for split calculation, rounding and balance (pytest)
- API tests with a test Postgres (pytest + httpx)
- Seed script with realistic demo data
- README with architecture diagram, decisions and a screenshot/GIF
- ADRs (short decision records) for the main choices: VPS vs managed, materialized shares, and so on

---

## 10. Roadmap

| Version | Scope |
|---|---|
| **v1** | Ledger, category splits and overrides, transfers, live balance, PWA, Google auth, deploy on VPS |
| **v2** | Wallet sync: scheduled job pulls records labelled `shared`, maps Wallet categories to app categories, dedups on `external_id` |
| **v3** | MCP server: tools `get_balance`, `list_expenses`, `add_expense`, `spending_by_category` |
| **v4** | Groups for trips/events, view-only share links, CSV / Google Sheets export |

---

## 11. Milestones for v1

1. **Foundations:** repo, Docker, Postgres, Alembic, data model, seed data
2. **Core logic:** split and balance service with tests
3. **API:** CRUD endpoints and Google OAuth with allowlist
4. **PWA:** Home, Add, History, Settings; installable
5. **Deploy:** VPS + Coolify, domain, backups, CI
6. **Dogfood:** two weeks of real use, then fix friction before starting v2

---

## 12. Open questions

- **Wallet access (v2):** confirm the API or export option available on your Wallet plan.
- **Category mapping (v2):** decide whether Wallet categories map 1:1 or through a mapping table.
- **Frontend:** choose between React and Svelte.
- **ORM:** choose between SQLAlchemy and SQLModel.
- **Sessions:** choose between a signed cookie and a server-side session table.
- **Edit permissions:** decide whether either partner can edit any expense, or only their own.
- **Balance display:** decide whether to show only the net number, or also a monthly breakdown.
