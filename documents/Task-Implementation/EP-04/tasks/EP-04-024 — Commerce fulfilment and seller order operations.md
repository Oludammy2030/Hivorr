# EP-04-024 — Commerce fulfilment and seller order operations

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-024` |
| **Task title** | Commerce fulfilment and seller order operations |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — seller-lane authorisation, stock integrity, order/fulfilment state machine and invoice references |
| **Execution order** | 14 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Let a seller-lane-approved seller manage incoming orders, reserve/decrement stock without oversell,
accept/fulfil/dispatch orders, issue server-generated invoices/references and view order status,
connecting product stock to the dispatch flow.

## 3. Scope

### 3.1 Included

- Seller order operations for orders on the seller's own store only, gated by active `market.sell`
  + `APPROVED` seller lane (`market.order.fulfil`, `market.invoice.issue`): view incoming orders,
  accept, reserve stock, mark ready/dispatch, cancel before dispatch, view fulfilment status.
- Stock reservation/decrement with concurrency safety: atomic conditional update/row lock so two
  checkouts/orders cannot oversell the same stock; restore/release stock on cancellation per D-04-06
  and G0-10 boundary once recorded; stock ledger/history append-only where required.
- Order and fulfilment state machine: seller-side transitions constrained in service and DB,
  audited in-transaction, emit outbox events; dispatch-ready signal triggers `EP-04-020` dispatch.
- Server-generated invoice/reference numbers and invoice view data (no client calculation; NGN
  totals from server order snapshot); immutability/audit after issue.
- Seller-only reads/mutations (non-owner/other seller not-found); buyer cannot call seller ops;
  participant filters + RLS.
- Strict requests, rate limits, OpenAPI/client; tests for stock concurrency (real PostgreSQL two-
  session), oversell denial, state transitions, ownership, self-dealing, audit/outbox, RLS probes.

### 3.2 Excluded

- Cart/checkout/order creation (`EP-04-012`).
- Dispatch eligibility/assignment (`EP-04-020`) and delivery/tracking/POD (`EP-04-021`, `022`).
- Escrow/split/earnings/refund postings (`EP-04-030`–`033`) and disputes (`EP-04-034`).
- Seller UI (`EP-04-051`) and seller analytics (`EP-04-041`).
- Seller verification lane implementation (consumed from EP-02).
- Client price/total calculation; AI inventory forecasting (out of scope).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only the seller-lane-approved owner of the order's store can view/operate seller order actions; non-owner/other seller not-found. | EP-04 plan §10 EP-04-024, TG-02; matrix §9.3 |
| R-02 | Accept/fulfil/dispatch transitions are constrained in service and DB, audited in-transaction, and emit outbox events. | EP-04 plan TG-07, TG-16 |
| R-03 | Stock is reserved/decremented atomically with no oversell under concurrent orders; cancellation releases stock per D-04-06 boundary. | EP-04 plan §10 EP-04-024 |
| R-04 | Buyer cancellation before dispatch follows D-04-06 full-refund route; exact pre/post-dispatch boundary follows G0-10 once recorded; after dispatch only via dispute. | D-04-06; entry record G0-10 |
| R-05 | Invoice/reference is server-generated and immutable/audited; server totals only, NGN, no client calculation. | EP-04 plan §10 EP-04-024; D-04-05, D-04-08 |
| R-06 | Dispatch-ready signal only after seller fulfilment preconditions; seller cannot fabricate rider assignment. | D-04-06, D-04-07; EP-04 plan §10 EP-04-020 |
| R-07 | Unapproved/inactive seller cannot fulfil/dispatch/invoice/earn; drafts and history remain visible per matrix. | EP-04 plan TG-02; matrix §7.6, §10.4 |
| R-08 | Deactivation with open orders leaves obligations completable; new work blocked. | Matrix §12.5; G0-09 |
| R-09 | Strict schemas reject client totals/status/stock authority; RLS/constraint probes pass. | EP-04 plan R6, TG-17 |
| R-10 | Audit-readiness impact note and threat analysis recorded (inventory integrity, seller authorisation, invoice records). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-011` (products/inventory), `EP-04-012` (orders), `EP-04-020`
  (dispatch readiness).
- **Decisions:** D-04-06, D-04-07; G0-10 open (exact cancellation boundary before final cancel
  transition); G0-09 confirmed (open obligations completable); G0-02 staging synthetic config only.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-024, D-04-06/D-04-07, matrix §9.3/§12.5 and entry
   record.
2. Inspect `market` schema/orders/products/inventory from `EP-04-010`–`012`, services state-machine
   patterns, idempotency/audit/outbox and DB test harness.
3. Implement seller order query/fulfilment service with owner/store/seller-lane checks inside the
   transaction and order/fulfilment transition validation.
4. Implement stock reservation/decrement/release with locks/conditional updates and real-PG
   concurrency tests; reject oversell with stable error.
5. Implement server-generated invoice/reference service and immutable invoice record/audit.
6. Wire dispatch-ready event to `EP-04-020`; add controllers/OpenAPI/client and strict schemas.
7. Add tests: ownership/non-owner not-found, unapproved seller denial, transition legality, oversell
   concurrency, cancel boundary per D-04-06/G0-10, invoice/reference immutability, audit/outbox,
   RLS/constraint probes.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/market/*` (`EP-04-010`–`012`) | Orders, order items, products, inventory, cart/checkout |
| `server/src/modules/services/engagements.service.ts`, `domain/*` | Constrained state-machine/audit patterns |
| `server/src/modules/logistics/dispatch.service.ts` (`EP-04-020`) | Dispatch-ready integration point |
| `server/src/common/idempotency.ts`, `server/src/modules/platform/audit.ts`, `outbox.ts` | Idempotency, audit/outbox |
| `server/src/modules/finance/ledger.service.ts` | Reference/number conventions (no posting here) |
| `packages/shared/src/market.ts` | Order/fulfilment/invoice contracts |
| `scripts/test-db-migrations.mjs` | Constraint/RLS probes |

Reuse check: order/inventory tables and dispatch service already exist or are owned by sibling
tasks; reuse state-machine, lock and audit patterns; no second inventory store or invoice system.

## 8. Files and systems affected

- `server/src/modules/market/seller-orders.service.ts`, `fulfilment.service.ts`,
  `inventory.service.ts`, `invoices.service.ts`, `domain/orders.ts`, `index.ts`.
- `server/src/api/market-seller-orders.controller.ts`, `market-invoices.controller.ts` (new).
- `packages/shared/src/market.ts` additive refinements.
- `supabase/migrations/<timestamp>_market_*.sql` only if additive constraints/columns/indexes are
  needed; `supabase/schema-baseline.txt` if added.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-seller-orders-*.test.ts`, `tests/market-fulfilment-integration.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Seller-lane-approved store owner sees/operates own orders; unapproved seller/other account denied/not-found. | Service/API/RLS tests |
| DoD-02 | Order/fulfilment transitions constrained and audited; illegal transitions fail in service and DB. | Tests and probes |
| DoD-03 | Stock reservation/decrement is concurrency-safe; no oversell; cancellation releases stock per D-04-06. | Real-PostgreSQL concurrency test |
| DoD-04 | Dispatch readiness triggers only legal fulfilment; seller cannot create assignment. | Tests |
| DoD-05 | Invoice/reference server-generated, immutable and audited; totals server/NGN only. | Tests |
| DoD-06 | Cancellation boundary follows D-04-06 and G0-10; post-dispatch cancellation routes to dispute. | Tests/review against decision |
| DoD-07 | Every mutation audited in-transaction and outboxed; RLS/constraint probes pass. | Tests and DB output |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- An approved seller accepts an order, reserves stock, fulfils and marks it dispatch-ready; an
  unapproved seller or another store owner cannot.
- Two concurrent orders for the last stock unit result in at most one successful reservation;
  cancellation releases stock according to the recorded boundary.
- An invoice/reference is generated server-side, immutable and audited; client totals are ignored
  and rejected.
- Illegal status transitions fail; every transition is audited and outboxed.
- No payout, earnings or refund posting occurs in this task.

## 11. Testing and validation

- Unit/service/API tests for ownership, seller-lane gate, transitions, invoice/reference
  immutability, strict schemas, audit/outbox.
- Real-PostgreSQL 17 concurrency test for stock reservation/oversell.
- DB constraint/RLS probes; OpenAPI route coverage and client generation.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Oversell under concurrent checkouts is a core integrity risk; rely on DB constraints/locks and
  test with two sessions.
- G0-10 cancellation boundary is open; implement D-04-06 rule and keep exact boundary transitions
  behind the recorded decision.
- Seller lane revocation after accepting an order: open obligations must remain completable per
  matrix §12.5/G0-09; record the permitted path.
- Invoices are financial records: append-only, immutable, retained; no delete/purge.
- C18 carry-over: explicit seller/store owner filters are mandatory alongside RLS.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-024.md` |
| **Blocked by** | — (G0-10 remains open for the final Buy cancellation boundary; provider assignment remains the recorded pre-dispatch boundary) |
| **Notes** | Seller order operations for the owning store: deterministic list/detail/events, accept with atomic stock reservation, mark ready for dispatch with stock commitment and dispatch-ready outbox signal, pre-dispatch buyer/seller cancellation with stock release and `FULL_REFUND` route, server-generated idempotent immutable invoice/reference, rider-assignment fulfilment dispatch linkage and worker deferred acks; 1 additive `market` migration (append-only `inventory_movements` ledger, participant-only stock release function, invoice-reference immutability trigger, `assign_order_rider` fulfilment sync); 8 new OpenAPI operations (222 paths); 5 new test files / 16 tests incl. real PostgreSQL 17 concurrency/integration; schema baseline 126 tables / 1275 columns / 910 constraints / 411 indexes / 126 RLS / 273 policies / 1146 table-grants / 258 functions; no ledger/escrow/earnings/refund posting, dispatch algorithm/AI, notifications or UI |
