# EP-04-012 — Cart, checkout and order workflow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-012` |
| **Task title** | Cart, checkout and order workflow |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — buyer-side commerce workflow, new endpoints and state machine; financial rules remain `[FOUNDER]` |
| **Execution order** | 6 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Let a buyer manage a per-account cart, check out with a delivery address, place an order and track
its status — with server-derived item subtotal, delivery fee and total, idempotent order creation,
no self-purchase and no client-supplied price, fee, distance or amount authority.

## 3. Scope

### 3.1 Included

- Per-account active cart with add/update/remove item operations; cart belongs to the buyer
  account, not an activity; cart totals always server-derived from current public product price and
  stock.
- Checkout: delivery address capture (minimised, participant-scoped), server-side calculation of
  item subtotal, delivery fee (D-04-05 formula from effective-dated configuration) and
  `buyerPayment`; rejection on missing/ambiguous configuration (`CONFIGURATION_MISSING`).
- Order creation from cart with `Idempotency-Key`; immutable price/item snapshot on `order_items`;
  cart cleared/converted atomically; order status machine (`PLACED`/awaiting payment through paid,
  accepted, dispatched, delivered, completed, cancelled/disputed as defined with shared contracts
  and D-04-06); buyer-only order reads; transitional events audited.
- Self-purchase block: the store owner (seller account) cannot place an order from its own store;
  buyer, seller and rider are distinct accounts (D-04-07).
- Order status/payment-state projection; order events/history; explicit cancellation capability
  boundary (pre-dispatch full refund rule under D-04-06; exact boundary G0-10 applied when decided).
- Controllers, OpenAPI paths, generated client, service/API tests, integration and RLS probes.

### 3.2 Excluded

- Escrow funding/ledger movement (`EP-04-030`) — order placement does not move money; payment
  linkage arrives with `EP-04-030`.
- Seller order fulfilment/stock decrement/dispatch (`EP-04-024`, `020`).
- Delivery legs/tracking (`EP-04-021`, `022`).
- Cancellation/refund execution and auto-release worker (`EP-04-033`).
- Disputes (`EP-04-034`), ratings (`EP-04-040`), analytics (`EP-04-041`).
- Buyer UI screens (`EP-04-050`) and seller UI (`EP-04-051`).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Cart is per account; one active cart per buyer; operations are owner-only and never expose another account's cart. | EP-04 plan §10 EP-04-012; matrix §9.3; `ARCHITECTURE.md` §9.4 |
| R-02 | Checkout derives item subtotal, delivery fee and total server-side from owned product/stock data and effective-dated config; client-supplied price, fee, distance, weight or amount fields are rejected. | EP-04 plan TG-09, R6; D-04-05 |
| R-03 | Order placement is idempotent (`Idempotency-Key`); replay returns the original order without a second order or stock side effect. | `ARCHITECTURE.md` §9.9; EP-04 plan TG-16 |
| R-04 | A buyer cannot order from its own store; buyer, seller and rider accounts are distinct. | D-04-07; matrix §9.4 |
| R-05 | Missing/ambiguous fee configuration denies order placement; no default fee/rate is applied. | D-04-05; EP-04 plan TG-11 |
| R-06 | Only the buyer reads own orders; order state machine transitions are validated in service and constrained in DB, audited in-transaction. | EP-04 plan TG-07, TG-16; matrix §11.4 |
| R-07 | Delivery address and contact details are participant-scoped and redacted from logs/errors/public projections. | G0-05 baseline; `ARCHITECTURE.md` §10 |
| R-08 | NGN only; money stored as decimal string/minor-unit-safe values; no client calculation. | D-04-08; D-04-05 |
| R-09 | Audit-readiness impact note and threat analysis recorded (personal address data, buyer authorisation, order integrity). | Standards §19.3–§19.4; `AGENTS.md` §4A |
| R-10 | Cancellation before dispatch follows D-04-06 full-refund route; after dispatch only dispute route; final boundary uses G0-10 once recorded. | D-04-06; entry record G0-10 |

## 5. Dependencies

- **Task dependencies:** `EP-04-010` (schema), `EP-04-011` (catalogue), `EP-04-002` (contracts),
  `EP-04-003` (fee/pricing specification).
- **Coordination:** The fee calculation/config read needed at checkout is defined by `EP-04-003`
  and completed by `EP-04-031`. `EP-04-012` may land the minimal effective-dated read + pure-call
  path required for order placement without hard-coded values; no duplicate formula.
- **Decisions:** D-04-05, D-04-06, D-04-07, D-04-08; G0-02 (staging synthetic config rows only for
  tests); G0-10 cancellation boundary must be recorded before final cancellation transition logic.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-012, D-04-05–D-04-08, matrix §9.3–§9.4 and the
   entry record.
2. Inspect `market` schema and catalogue service, services job/engagement state-machine patterns,
   finance idempotency and money helpers, audit and validation conventions.
3. Implement cart domain/repository/service with one active cart per buyer and server-derived line
   totals from current product price/stock.
4. Implement checkout/order service: validate address, compute fee/total from effective-dated
   config via the `EP-04-003` fee contract, enforce self-purchase block, idempotent order creation,
   immutable item snapshots and status transitions.
5. Add controllers/OpenAPI operations and audit declarations; apply rate limits and strict schemas.
6. Add tests: cart ownership, server totals vs client fields, configuration missing denial,
   idempotent replay, self-purchase block, non-buyer not-found, state machine, audit, RLS probes.
7. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/market/*` from `EP-04-010`/`011` | Schema, catalogue and ownership patterns |
| `server/src/modules/services/engagements.service.ts`, `domain/engagements.ts` | State-machine and idempotent creation patterns |
| `packages/shared/src/services.ts`, `finance.ts` | Money/state/idempotency vocabulary |
| `server/src/common/idempotency.ts`, `server/src/modules/platform/idempotency.ts` | Idempotency claim/complete pattern |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/modules/finance/limits.ts`, `escrow.service.ts` | Effective-dated config and money invariants |
| `server/src/common/validation.ts`, `errors.ts` | Strict validation/error contract |

Reuse check: no existing cart/order engine exists; reuse state-machine, idempotency, audit, fee and
validation foundations from EP-02/EP-03 rather than creating parallel patterns.

## 8. Files and systems affected

- `server/src/modules/market/cart.service.ts`, `orders.service.ts`, `checkout.service.ts`,
  `domain/orders.ts`, `index.ts`.
- `server/src/api/market-cart.controller.ts`, `market-orders.controller.ts` (new).
- `packages/shared/src/market.ts` additive contract refinements if needed.
- `supabase/migrations/<timestamp>_market_*.sql` only for additive constraints/indexes; schema
  baseline if added.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-cart-*.test.ts`, `market-orders-*.test.ts`, `scripts/test-db-migrations.mjs` probes.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Cart is per account, one active per buyer, owner-only with non-owner not-found. | Service/API and RLS tests |
| DoD-02 | Checkout computes item subtotal, delivery fee and total server-side; client-supplied values rejected; missing config denies. | Tests and contract diff |
| DoD-03 | Order placement is idempotent; replay returns one order; no duplicate side effect. | Idempotency tests |
| DoD-04 | Self-purchase is blocked in service and structurally; buyer-only order reads enforced. | Deny tests and probes |
| DoD-05 | Order state machine constrained and audited in-transaction; order events append-only. | Tests and probes |
| DoD-06 | Address/contact data is participant-scoped and absent from logs/public projections. | Tests and log review |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All eight conditions satisfied; cart/checkout/order services, controllers, additive fee-configuration tables, OpenAPI operations, PostgreSQL 17.12 probes/integration tests and all gates passed; see `execution-records/EP-04-012.md` §6. Task is `COMPLETED`.

## 10. Acceptance criteria

- A buyer adds products to a per-account cart, checks out with an address, and receives an order
  whose item subtotal, delivery fee and total are server-computed from configuration.
- A request carrying a client price/fee/distance/amount or unknown field is rejected.
- Replaying the same `Idempotency-Key` returns the original order and creates no second order.
- A seller cannot buy from its own store; another account cannot read the buyer's order; missing
  configuration refuses checkout without a fallback fee.
- Order status transitions follow the constrained state machine and are audited in-transaction.

## 11. Testing and validation

- Unit/service/API tests: cart operations, totals, configuration failure, idempotent order
  creation, self-purchase, order reads, status transitions, strict request rejection, audit.
- PostgreSQL 17 integration and RLS/constraint probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

**Actual validation (2026-12-21):** PostgreSQL 17.12 (Docker `postgres:17`, validation port `55432`);
`node scripts/test-db-migrations.mjs` applied all 104 migrations from empty and passed all probes
including read-only `market.delivery_fee_configurations` and
`market.seller_commission_configurations` (15 market tables, unseeded, no API write grant);
`scripts/apply-migrations.mjs` applied 104 migrations and `supabase/schema-baseline.txt` was
regenerated (114 tables); `pnpm vitest run tests/market-cart-orders-domain.test.ts
tests/market-cart-orders-services.test.ts tests/market-cart-orders-api.test.ts` passed 3 files / 24
tests; `IDENTITY_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm vitest
run tests/market-orders-integration.test.ts` passed 1 file / 3 PostgreSQL integration tests;
`pnpm lint:migrations` passed (104 checked); `pnpm typecheck` pass; `pnpm lint` pass (20 baseline, 0
new); `pnpm lint:boundaries` pass (278 workspace source files, 10 modules); `pnpm openapi:generate`
wrote 191 paths (183 + 8 new paths / 10 new operations); full `pnpm test` pass (165 files passed /
24 skipped; 1493 tests passed / 171 skipped; integration suite skipped without DB env and passed
separately); `pnpm format:check` pass (313 changed files); `pnpm docs:check` pass (5 plans, 151 ids);
`pnpm security:secrets` clean (1297 files).

## 12. Risks and considerations

- Fee configuration is a founder/operator act; tests use synthetic effective-dated rows only and
  must not seed values into production paths.
- G0-10 cancellation boundary is open; implement the D-04-06 rule and keep final boundary
  transitions behind the recorded decision.
- Order placement does not move money; do not post ledger entries before `EP-04-030`.
- Stock reservation/decrement is completed in `EP-04-024`; coordinate to avoid oversell between
  order placement and seller fulfilment.
- Address data is personal; keep it out of logs/analytics and restrict projections.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-012.md` |
| **Blocked by** | — |
| **Notes** | Per-account cart CRUD, server-derived checkout summary with effective-dated fee/commission read via the `ep04-v1` pure engine, idempotent order placement with immutable item snapshots/order events/in-transaction audit, buyer-only order reads/cursor list/cancellation path, controllers/OpenAPI (191 paths), fee-config read-only tables, PostgreSQL 17.12 probes and integration tests; distance provider default fails closed until EP-04-013/020 wiring; no UI or ledger movement added |
