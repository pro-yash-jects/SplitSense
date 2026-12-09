# SplitSense

A full-stack **ledger-sourced expense sharing, RBAC, and Minimum Cash Flow debt simplification** application built with Node.js, Express 5, SQLite (`better-sqlite3`), Zod, and React 19 + Vite.

SplitSense replaces naive float-based pairwise debt tracking with **integer minor-unit accounting**, **Hamilton Largest-Remainder split allocation**, **Role-Based Access Control (RBAC)**, **Idempotency-Key protection**, **recurring bills**, and an **optimal Minimum Cash Flow graph simplifier**.

---

## Key Engineering Highlights

### 1. Database & Ledger-Sourced State (SQLite 3 in WAL Mode)
- Backed by **SQLite 3 (`better-sqlite3`)** running in Write-Ahead Logging (`WAL`) mode with strict foreign key enforcement (`PRAGMA foreign_keys = ON`) and versioned schema migrations (`schema_migrations`).
- Schema tables: `users`, `groups`, `members`, `expenses`, `expense_splits`, `settlements`, `recurring_expenses`, `idempotency_keys`, and `activity_logs`.
- Net member balances, raw bilateral obligations, and simplified transfer routes are **deterministically derived** from the ledger inside ACID transactions—keeping expense edits, deletions, and settlement reversals 100% consistent without drift.

### 2. Authentication, RBAC & API Security
- **Password & Session Security**: `crypto.scryptSync` salted password hashing with `crypto.timingSafeEqual`, plus HS256 JWT sessions stored in `httpOnly; SameSite=Lax` cookies (with `Authorization: Bearer` header support).
- **Role-Based & Resource-Level Authorization**:
  - `owner`: Full control including deleting groups, managing roles, rotating invite codes, and editing/deleting any entry.
  - `admin`: Manage members, invite codes, and edit/delete any expense or settlement.
  - `member`: Log expenses, edit/delete only their own expenses, and record/revert settlements they participate in.
  - `viewer`: Read-only workspace and CSV export access.
- **Abuse & Retry Protection**: Sliding-window rate limiting on `/auth/login` and `/auth/register`, security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `X-Request-Id`), and `Idempotency-Key` request hashing & replay protection on `POST /expenses` and `POST /settlements`.

### 3. Integer Minor-Unit Precision & Hamilton Split Allocation
- Monetary values are converted to integer minor units (cents/paise/yen) via string decimal decomposition (`toMinorUnits`) to prevent IEEE-754 floating-point errors.
- Supports **Equal**, **Exact**, **Percentage**, and **Weighted Shares** split strategies using **Hamilton's Largest Remainder Method** (`allocateByWeights` with `BigInt` precision), guaranteeing:
  $$\sum_{i} \text{share}_i = \text{totalMinorUnits} \quad \text{and} \quad \sum_{u \in G} \text{netBalance}(u) = 0$$

### 4. Optimal Minimum Cash Flow Graph Simplification
For $k$ non-zero net member balances summing to zero:
1. **Exact Opposite Pair Pre-Pass:** Extracts equal creditor/debtor pairs $(+x, -x)$ in linear time.
2. **Zero-Sum Subset Partitioning DP ($k \le 16$):** Uses bitmask dynamic programming with lowest-set-bit anchor pruning over irreducible zero-sum subsets to maximize the count $m$ of disjoint zero-sum components, achieving the provable global minimum transfer count $k - m$.
3. **Greedy Cash-Flow Fallback ($k > 16$):** Matches largest creditor with largest debtor in $O(k \log k)$ per step.

On the seeded **Lake Tahoe Weekend** 5-member / 6-expense scenario, this collapses **10 raw bilateral debts into 4 optimal transfers (60% fewer payments)** in under a millisecond.

### 5. Recurring Bills & Modern React UI
- **Recurring Schedules:** Define `weekly`, `biweekly`, or `monthly` bills, pause/resume schedules, post occurrences immediately, or batch-process all due bills inside a transaction.
- **Accessible Frontend:** Interactive SVG Transfer Graph, Simplified vs Raw toggle, clipboard payment summary export, group invite-code sharing/joining, native `<dialog>` modals, live split previews, responsive `@container` tables, and adaptive light/dark `color-scheme` theming.

---

## Architecture

```text
┌───────────────────────────┐        HTTP / JSON         ┌──────────────────────────────────┐
│   React 19 + Vite UI      │ ─────────────────────────► │   Express 5 REST API (/api/v1)   │
│  - Auth + 1-Click Demo    │     Cookies + Bearer       │   - scrypt + HS256 JWT Auth      │
│  - SVG Debt Graph         │     Idempotency-Key        │   - Rate Limiter & Security Hdrs │
│  - Live Split Builder     │ ◄───────────────────────── │   - Zod Validation & OpenAPI 3.1 │
└───────────────────────────┘                            └────────────────┬─────────────────┘
                                                                          │
                                                         ┌────────────────▼─────────────────┐
                                                         │   Domain & Service Layer         │
                                                         │   - authorization.js (RBAC)      │
                                                         │   - money.js (Minor Units + LRM) │
                                                         │   - simplifier.js (Subset DP)    │
                                                         └────────────────┬─────────────────┘
                                                                          │
                                                         ┌────────────────▼─────────────────┐
                                                         │   SQLite 3 (better-sqlite3, WAL) │
                                                         │   users · groups · members       │
                                                         │   expenses · expense_splits      │
                                                         │   settlements · recurring_expenses│
                                                         │   idempotency_keys · logs        │
                                                         └──────────────────────────────────┘
```

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (tested on Node `v22.23.2`) and npm `>= 10`

### Run Locally (Development)
```bash
npm run install:all
npm run dev
```
Open `http://localhost:5173`. Use the **Instant Demo Access** buttons to explore Owner (`Aarav Mehta`) vs Member (`Maya Lin`) RBAC permissions immediately, or register a new account.

### Run with Docker Compose
```bash
docker compose up -d --build
```
Open `http://localhost:8040`. SQLite data persists in the `splitsense_data` volume.

---

## Testing, Linting & Build

```bash
# Run backend (unit, RBAC, idempotency, migration & Supertest HTTP tests) + frontend tests
npm test

# Lint frontend
npm run lint

# Production frontend bundle
npm run build
```

---

## API Overview (`/api/v1`)

Live OpenAPI 3.1 contract: `GET /api/v1/openapi.json`

| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Service & SQLite health telemetry |
| `POST` | `/api/v1/auth/register` | Public (Rate-limited) | Register user with `scrypt` password hash |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited) | Sign in & issue `httpOnly` JWT cookie + token |
| `POST` | `/api/v1/auth/demo` | Public | Sign in as demo persona (`aarav` / `maya`) |
| `POST` / `GET` | `/api/v1/auth/logout`, `/me` | Session | Session status & sign-out |
| `GET` / `POST` | `/api/v1/groups` | Authenticated | List user's groups or create group/preset |
| `POST` | `/api/v1/groups/join` | Authenticated | Join workspace via invite code |
| `GET` / `PATCH` / `DELETE` | `/api/v1/groups/:groupId` | Member / Admin / Owner | Dashboard, settings, or delete workspace |
| `POST` | `/api/v1/groups/:groupId/invite-code` | Owner / Admin | Rotate group invite code |
| `GET` | `/api/v1/groups/:groupId/export.csv` | Member+ | RFC 4180 CSV ledger export |
| `POST` / `PATCH` / `DELETE` | `/api/v1/groups/:groupId/members...` | Owner / Admin | Add guest/linked user, manage roles, remove |
| `POST` / `PATCH` / `DELETE` | `/api/v1/groups/:groupId/expenses...` | Member+ (Owner/Creator) | Manage expenses (`Idempotency-Key` on `POST`) |
| `POST` / `DELETE` | `/api/v1/groups/:groupId/settlements...` | Member+ (Participant) | Record/revert settlements (`Idempotency-Key` on `POST`) |
| `POST` / `PATCH` / `DELETE` | `/api/v1/groups/:groupId/recurring...` | Member+ | Schedule, pause, trigger, or batch-post recurring bills |
