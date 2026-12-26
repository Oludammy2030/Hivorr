# EP-04-041 — Merchant analytics and rider performance

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-041` |
| **Task title** | Merchant analytics and rider performance |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` — cross-record read models and privacy-scoped analytics |
| **Execution order** | 21 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Provide server-computed merchant sales reporting (orders, revenue, fees, net, best sellers) and
rider performance tracking (completed deliveries, on-time rate, ratings, earnings) derived from
server records and ledger data, visible only to the owning seller or rider.

## 3. Scope

### 3.1 Included

- Merchant sales reporting for the caller's own store only: order counts/status, revenue
  (item subtotal/gross), seller commission/fees, net payout, best-selling products, period
  summaries, all derived from orders/order items/ledger postings/settlement allocations.
- Rider performance for the caller only: completed deliveries count, on-time rate (defined from
  recorded timestamps/SLA rule; no AI/ETA prediction), ratings aggregate when available under
  G0-01, earnings from ledger postings.
- Server-derived read models/queries via module public interfaces (no cross-schema joins);
  period/range validation, cursor pagination, deterministic ordering; explicit server
  computation, no client calculation.
- Strict ownership/participant checks and RLS/probes; no PII or other-account/store data in
  responses, logs or analytics payloads; no private evidence/addresses/contacts.
- Controllers/OpenAPI paths, generated client, audit where required, tests including other-
  account not-found, aggregate accuracy vs records/ledger, period validation, determinism,
  privacy and RLS probes.

### 3.2 Excluded

- Rating semantics/creation (`EP-04-040`) — rating metrics are included only once available and
  per G0-01; if G0-01 is open, rating fields remain absent and other metrics may proceed.
- Per-order/errand earnings list and withdrawal (`EP-04-032`; reused as source).
- Underlying ledger postings/split settlement (`EP-04-030`, `031`).
- Seller/rider UI dashboards (`EP-04-051`, `053`, `054`).
- Forecasts, surge, fleet capacity planning, provider benchmarking/SLA monitoring (EP-05) or AI.
- Cross-account leaderboards or public ranking.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Seller sees only own store analytics; another account/store gets not-found or denied. | EP-04 plan §10 EP-04-041; matrix §11.4 |
| R-02 | Rider sees only own performance; another account not-found. | EP-04 plan §10 EP-04-041 |
| R-03 | Metrics derive from server records (orders, deliveries, ledger postings, ratings when available) and match them; no client calculation or mutable summary as source. | EP-04 plan TG-14, §10 EP-04-041 |
| R-04 | No PII, private evidence, exact addresses, contact details or another account's data appears in analytics/logs/payloads. | `ARCHITECTURE.md` §10; EP-04 plan §9.3 |
| R-05 | Period/range/cursor inputs are strictly validated and deterministic; invalid ranges rejected. | EP-04 plan §10 EP-04-041; standards §4.5 |
| R-06 | Rating aggregate fields follow G0-01; while open they are omitted, not invented; no rating-based ordering. | Entry record G0-01 |
| R-07 | No AI, forecasts, surge, fleet planning, benchmarking or public ranking; ratings/earnings are not double-source. | EP-04 plan §5.2; EES §6.8 |
| R-08 | Read models use module public interfaces/read models, no cross-schema feature joins; RLS/probes apply. | `ARCHITECTURE.md` §9.3; EP-04 plan TG-17 |
| R-09 | Audit where required and strict projections; no raw SQL/user input interpolation. | Standards §19.8; OWASP baseline |
| R-10 | Audit-readiness impact note and threat analysis recorded (aggregate privacy, cross-account inference). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-024` (seller order/fulfilment), `EP-04-032` (earnings/settlement
  data), `EP-04-040` (ratings aggregates for rating metrics).
- **Decisions:** G0-01 (rating aggregates) — rating metrics blocked/omitted until decided; other
  metrics may proceed. G0-02 staging synthetic config only.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-041, TG-14, matrix §11.4 and entry record.
2. Inspect order/order-item/inventory, delivery/assignment, ledger settlement allocations,
   EP-04-032 earnings service, EP-03 analytics read-model pattern and cursor/period validators.
3. Define metric definitions and read-model query contracts (period boundaries UTC, currency NGN,
   deterministic ordering); document on-time definition from recorded timestamps (no ETA/AI).
4. Implement seller analytics service (own store filter) and rider performance service (own
   account filter) via public module interfaces/read models; omit rating fields while G0-01 open.
5. Add controllers/OpenAPI paths, strict query schemas, cursor pagination, audit where required.
6. Add tests: aggregate accuracy vs seeded orders/ledger, caller-only/not-found, period validation,
   deterministic cursor, no PII/cross-account data, rating omission while open, RLS/probes.
7. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/market/*` (`EP-04-024`) | Order/order-item/seller-own records |
| `server/src/modules/logistics/*` (`EP-04-020`, `021`, `023`) | Assignment/delivery/tracking completion timestamps |
| `server/src/modules/finance/*` (`EP-04-030`, `032`) | Ledger postings, allocations, earnings views |
| `server/src/modules/finance/reconciliation-report.ts` | Read-model/report/cursor pattern |
| `server/src/modules/services/*` earnings/analysis read models | Read-model projection pattern |
| `server/src/common/pagination.ts`, `validation.ts` | Cursor/period validation |
| `packages/shared/src/finance.ts`, `market.ts`, `logistics.ts` | Contract vocabulary |

Reuse check: EP-03 built earnings/read-model queries and EP-04-032 builds per-order earnings; EP-04
adds aggregated reporting over existing records through read models, not new tables or
client-side aggregation.

## 8. Files and systems affected

- `server/src/modules/market/merchant-analytics.service.ts` (new), `index.ts`.
- `server/src/modules/logistics/rider-performance.service.ts` (new), `index.ts`.
- `server/src/api/market-analytics.controller.ts`, `logistics-performance.controller.ts` (new).
- `packages/shared/src/market.ts`, `logistics.ts` analytics/performance contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-merchant-analytics-*.test.ts`, `tests/logistics-rider-performance-*.test.ts`,
  `tests/analytics-integration.test.ts`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Seller analytics and rider performance are caller-scoped; other account not-found. | Allow/deny tests |
| DoD-02 | Metrics derive from records/ledger and match seeded data; no client calculation. | Unit/integration tests |
| DoD-03 | No PII/private evidence/other-account data in payloads or logs. | Privacy tests and review |
| DoD-04 | Period/cursor validation strict and deterministic; invalid inputs rejected. | Tests |
| DoD-05 | Rating fields omitted while G0-01 open and follow it once decided; no AI/forecast/surge/benchmarking. | Review and tests |
| DoD-06 | No cross-schema joins; read models use public interfaces; RLS/probes pass. | Code review/probes |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A seller sees accurate order/revenue/fee/net/best-seller metrics for its own store only; another
  account receives not-found.
- A rider sees accurate completed-delivery/on-time/earnings metrics for itself only.
- Metrics reconcile with underlying order/ledger records and contain no PII/cross-account data.
- Rating metrics are absent until G0-01 is recorded and match server aggregates afterwards.
- No AI/forecast/surge/fleet-planning feature is added.

## 11. Testing and validation

- Service/API tests: aggregate accuracy, caller scoping/not-found, period/cursor validation,
  privacy projections, rating-omission while G0-01 open, strict query rejection.
- PostgreSQL integration/read-model and RLS probes if new objects; OpenAPI route coverage.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Aggregates can leak other accounts' data through loose filters; enforce owner/store/rider
  filters in service and RLS, and test non-owner not-found.
- On-time rate definition must be explicit from recorded timestamps; no ETA prediction or AI.
- Rating aggregates depend on G0-01; do not invent scale/reveal semantics in analytics.
- Period ranges must be UTC-bounded and validated to avoid expensive/unbounded queries.
- Retain-and-hold; no analytics export containing PII.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-041.md` |
| **Blocked by** | — (`EP-04-040` completed 2026-12-25; G0-01 decided D-04-09) |
| **Notes** | Completed: caller-scoped merchant sales analytics (own store only; per-status order counts; released-ledger-reconciled gross sales/seller fees/net payout; deterministic cursor-paginated best sellers from released order items; period/range/limit/cursor validation) and caller-only rider performance (completed deliveries, documented 24-hour timestamp-derived on-time rate, exact combined D-04-09 revealed rating count/average, ledger-reconciled released earnings, cursor-paginated completed-delivery breakdown); read models use public module interfaces (no cross-schema joins/TS table access), no PII/addresses/contact/other-account data; 2 new OpenAPI operations (261 paths); 5 new test files / 15 tests incl. 3 PostgreSQL 17 integration; no schema migration/baseline change (121 migrations, 132/1379/1012/446/132/329/1212/311); full suite 216 files passed / 39 skipped (1813 passed / 240 skipped); targeted PostgreSQL regression 7 files / 43 tests; all gates green; no AI/forecast/surge/benchmarking/ranking |
