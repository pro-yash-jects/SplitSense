# SplitSense

A full-stack **ledger-sourced expense sharing and debt simplification** application built with Node.js, Express 5, SQLite (`better-sqlite3`), Zod, and React 19 + Vite.

SplitSense replaces naive float-based pairwise debt tracking with **integer minor-unit accounting**, **Hamilton Largest-Remainder split allocation**, and an **optimal Minimum Cash Flow graph simplifier** that minimizes the number of real-world payments needed to settle a group.

---

## Key Engineering Highlights

### 1. Ledger-Sourced State (Single Source of Truth)
Instead of mutating a fragile cached `debts` table on every expense, SplitSense persists normalized `expenses`, `expense_splits`, and `settlements` inside ACID SQLite transactions (WAL mode, strict foreign keys). Net member balances, raw bilateral obligations, and simplified transfer routes are deterministically derived from the ledger—making expense edits, deletions, and settlement reversals 100% consistent without drift.

### 2. Integer Minor-Unit Precision & Hamilton Split Allocation
- Monetary values are converted to integer minor units (cents/paise/yen) using string-based decimal decomposition (`toMinorUnits`) to prevent IEEE-754 floating-point errors (`1.005`, `0.1 + 0.2`).
- Supports four split strategies: **Equal**, **Exact**, **Percentage**, and **Weighted Shares**.
- Remainder pennies from non-divisible totals (e.g., `$100.00 / 3`) are distributed using **Hamilton's Largest Remainder Method** (`allocateByWeights`) with deterministic `memberId` tie-breaking, guaranteeing:
  $$\sum_{i} \text{share}_i = \text{totalMinorUnits} \quad \text{and} \quad \sum_{u \in G} \text{netBalance}(u) = 0$$

### 3. Optimal Minimum Cash Flow Graph Simplification
For $k$ non-zero net member balances summing to zero:
1. **Exact Opposite Pair Pre-Pass:** Extracts equal creditor/debtor pairs $(+x, -x)$ in $O(k)$ time (provably optimal-preserving).
2. **Zero-Sum Subset Partitioning DP ($k \le 16$):** Uses bitmask dynamic programming with lowest-set-bit anchor pruning over irreducible zero-sum subsets to maximize the count $m$ of disjoint zero-sum components, achieving the provable global minimum transfer count $k - m$.
3. **Greedy Cash-Flow Fallback ($k > 16$):** Matches largest creditor with largest debtor in $O(k \log k)$ per step, completing in at most $k - 1$ transfers.

On the built-in **Lake Tahoe Weekend** 5-member / 6-expense scenario, this collapses **10 raw bilateral debts into 4 optimal transfers (60% fewer payments)** in under a millisecond.

### 4. Accessible, Responsive Frontend
- **Interactive SVG Transfer Network Graph** with member-node filtering and side-by-side toggle between **Simplified** vs **Raw Pairwise** debts.
- **Native `<dialog>` Modals** with top-layer focus management, `overscroll-behavior: contain`, light-dismiss fallback, and live Hamilton split previews.
- **Adaptive Dark/Light Theme** honoring `prefers-color-scheme` and persisting explicit overrides via `<meta name="color-scheme">` without flash of un-themed content.
- **Responsive Expenses Ledger** using CSS `@container` queries, category spending breakdown, search/filter controls, and RFC 4180 CSV export.

---

## Architecture

```text
┌───────────────────────────┐        HTTP / JSON         ┌──────────────────────────────────┐
│   React 19 + Vite UI      │ ─────────────────────────► │   Express 5 REST API (/api/v1)   │
│   - SVG Debt Graph        │                            │   - Zod Schema Validation        │
│   - Live Split Builder    │ ◄───────────────────────── │   - OpenAPI 3.1 Contract         │
│   - Native <dialog> UX    │                            │   - Legacy Route Compatibility   │
└───────────────────────────┘                            └────────────────┬─────────────────┘
                                                                          │
                                                         ┌────────────────▼─────────────────┐
                                                         │   Domain & Service Layer         │
                                                         │   - money.js (Minor Units + LRM) │
                                                         │   - simplifier.js (Subset DP)    │
                                                         │   - groupService.js              │
                                                         └────────────────┬─────────────────┘
                                                                          │
                                                         ┌────────────────▼─────────────────┐
                                                         │   SQLite (better-sqlite3, WAL)   │
                                                         │   groups · members · expenses    │
                                                         │   expense_splits · settlements   │
                                                         │   activity_logs                  │
                                                         └──────────────────────────────────┘
```

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (tested on Node `v22.23.2`)
- npm `>= 10`

### Run Locally (Development)
```bash
# Install backend and frontend dependencies
npm run install:all

# Start backend (:3001) and frontend (:5173) concurrently
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://localhost:3001`.
On first boot with an empty database, SplitSense seeds the **Lake Tahoe Weekend** sample workspace (`SEED_DEMO=true` by default).

### Run with Docker Compose
```bash
docker compose up --build
```
Open `http://localhost:8080`. SQLite data persists in the `splitsense_data` volume.

---

## Testing, Linting & Build

```bash
# Run backend (unit + Supertest HTTP integration) and frontend (Vitest + RTL) suites
npm test

# Lint frontend
npm run lint

# Production frontend bundle
npm run build
```

---

## API Overview (`/api/v1`)

Full OpenAPI 3.1 specification is served live at `GET /api/v1/openapi.json`.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service health & database status |
| `GET` | `/api/v1/metadata` | Supported currencies, categories, split types & demo presets |
| `GET` | `/api/v1/groups` | List expense workspaces with spend summary |
| `POST` | `/api/v1/groups` | Create a blank group or instantiate a demo preset |
| `GET` | `/api/v1/groups/:groupId` | Full dashboard: members, expenses, settlements, balances, simplified graph |
| `PATCH` | `/api/v1/groups/:groupId` | Update group name, description, or currency |
| `DELETE` | `/api/v1/groups/:groupId` | Delete workspace and cascade ledger records |
| `GET` | `/api/v1/groups/:groupId/export.csv` | Export expenses & settlements as RFC 4180 CSV |
| `POST` | `/api/v1/groups/:groupId/members` | Add member to workspace |
| `DELETE` | `/api/v1/groups/:groupId/members/:memberId` | Remove unreferenced member (`409` if referenced in ledger) |
| `POST` | `/api/v1/groups/:groupId/expenses` | Add expense (`equal`, `exact`, `percentage`, `shares`) |
| `PATCH` | `/api/v1/groups/:groupId/expenses/:expenseId` | Edit expense and recompute derived balances |
| `DELETE` | `/api/v1/groups/:groupId/expenses/:expenseId` | Delete expense and recompute derived balances |
| `POST` | `/api/v1/groups/:groupId/settlements` | Record settlement payment between two members |
| `DELETE` | `/api/v1/groups/:groupId/settlements/:settlementId` | Revert settlement payment |

Backward-compatible routes (`GET/POST /members`, `GET/POST /expenses`, `GET /debts`, `GET /debts/:memberName`) remain available for legacy clients.

---

## Project Structure

```text
SplitSense/
├── backend/
│   ├── index.js                         # Server entrypoint with graceful shutdown
│   ├── src/
│   │   ├── app.js                       # Express app factory (testable with :memory: DB)
│   │   ├── config/env.js                # Typed env loader with safe defaults
│   │   ├── db/database.js               # SQLite WAL setup & relational schema migrations
│   │   ├── docs/openapi.js              # OpenAPI 3.1 contract builder
│   │   ├── domain/
│   │   │   ├── money.js                 # Minor-unit math & Hamilton LRM split allocator
│   │   │   └── simplifier.js            # Ledger balance derivation & Subset-DP simplifier
│   │   ├── middleware/errorHandler.js   # Structured JSON errors & Zod formatter
│   │   ├── repositories/ledgerRepository.js
│   │   ├── routes/{v1,legacy}.js
│   │   ├── services/groupService.js     # Business rules, demo presets & CSV exporter
│   │   └── validation/schemas.js        # Zod payload validation
│   └── tests/                           # Unit & HTTP integration tests (Vitest + Supertest)
├── frontend/
│   ├── index.html                       # FOUC-safe theme bootstrap & fonts
│   └── src/
│       ├── api/client.js                # Typed fetch wrapper
│       ├── components/                  # Modular UI, SVG Debt Graph & native <dialog> modals
│       ├── utils/currency.js            # Intl formatting & live split preview engine
│       └── test/                        # Frontend unit & component tests
├── scripts/dev.mjs                      # Cross-platform concurrent dev runner
├── .github/workflows/ci.yml             # Automated test, lint & build workflow
└── docker-compose.yml                   # Multi-container production deployment
```
