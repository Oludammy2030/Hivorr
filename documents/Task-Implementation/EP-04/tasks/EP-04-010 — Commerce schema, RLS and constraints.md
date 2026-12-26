# EP-04-010 — Commerce schema, RLS and constraints

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-010` |
| **Task title** | Commerce schema, RLS and constraints |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new tables, RLS policies, grants and additive migration (second reviewer required per GOV-09) |
| **Execution order** | 4 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Create the `market` schema tables, constraints, indexes, forced RLS policies, grants and comments
for stores, products, taxonomy bindings, product media, inventory, carts, cart items, orders, order
items, fulfilments, invoice references, ratings and analytics read-model inputs so ownership,
seller-lane boundaries, three-party relationships and legal transitions are structural.

## 3. Scope

### 3.1 Included

- `market` tables: `stores`, `products`, product taxonomy bindings, `product_media`, inventory/stock
  records, `carts`, `cart_items`, `orders`, `order_items`, `fulfillments` (or `fulfilments` matching
  project spelling), invoice/reference records, `order_events`/status history, and tables required
  by buyer/seller ratings and merchant analytics read models (behaviour owned by `EP-04-040`/`041`).
- Constraints: one active cart per buyer; one active fulfilment per order; order and fulfilment
  status enum + legal-transition check constraints; order item quantity/price bounds; non-negative
  stock; NGN-only currency check; exactly one buyer and one seller account on an order and, when
  assigned, a distinct rider account; buyer ≠ seller; money columns `numeric(20,4)` plus currency;
  unique and supporting indexes for ownership, store, product, order and status queries.
- Forced RLS on every table, one policy per operation (select/insert/update/delete as applicable),
  deny-by-default, grants for `hivorr_api`, least-privilege read-only exposure where required,
  comments and self-contained migration (columns, keys, constraints, indexes, RLS, grants).
- PostgreSQL 17 probes in `scripts/test-db-migrations.mjs`: migration applied from empty and from
  previous state; constraint allow/deny; RLS allow/deny for owner/participant vs non-participant;
  cross-account read denied; update/delete policies.
- Schema baseline update (`supabase/schema-baseline.txt`) and migration lint.

### 3.2 Excluded

- Store/product/cart/order services, controllers and behaviour (`EP-04-011`, `012`, `024`, `040`,
  `041`).
- Errand, logistics, delivery, tracking, proof-of-delivery and dispute tables (`EP-04-014`, `015`,
  `021`, `030`, `033`, `034`).
- Cross-schema foreign keys or feature joins; module public interfaces only.
- Backfills or destructive migrations; no deletion/purge path (retain-and-hold).
- UI or contracts (`EP-04-002`, `050`–`054`).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Every `market` table has forced RLS, one policy per operation, grants and deny tests. | EP-04 plan TG-17; database rules §6 |
| R-02 | One active cart per buyer, one active fulfilment per order and legal state transitions are enforced by constraints as well as service logic. | EP-04 plan §10 EP-04-010; `ARCHITECTURE.md` §9.4 |
| R-03 | Three-party relationships are structural: order carries buyer and seller accounts, distinct; rider/assignment linkage is distinct and never replaces seller; no fourth party payee columns. | D-04-07; EP-04 plan TG-01 |
| R-04 | Money is `numeric(20,4)` plus explicit currency; NGN only; no floating point. | D-04-08; `ARCHITECTURE.md` §9.4 |
| R-05 | Migration is self-contained (columns, keys, constraints, indexes, RLS, policies, grants, comments together), forward-only, expand/contract; schema baseline updated. | Database rules §9–§10; EP-04 plan §9.3 |
| R-06 | No cross-schema feature joins/FKs; only shared identifiers across modules. | `ARCHITECTURE.md` §9.3; `AGENTS.md` §4A |
| R-07 | Audit/immutability: append-only order events/status history; no application delete of financial/audit records. | `ARCHITECTURE.md` §9.4, §10.9 |
| R-08 | Every new table has comments and least-privilege grants; readonly role is narrow, not table-wide private data. | Standards §19.8; EP-03 `L-07` carry-over |
| R-09 | Audit-readiness impact note and threat analysis recorded before implementation; R3/R4 controls classified. | Standards §19.3, §19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-002` (shared contracts and state vocabularies).
- **Decisions:** D-04-07 (three-party boundary), D-04-08 (NGN only), D-04-06 (release/cancel
  states). G0-04 multi-stop semantics affects logistics schema (`EP-04-021`), not the core market
  tables. G0-10 cancellation boundary does not change the state vocabulary.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-010, the entry record, matrix §9.3–§9.4 and
   database rules §6, §9–§12.
2. Inspect the services schema migrations (`20261220000300_services_create_tables.sql`), finance
   migrations, RLS policy patterns, `scripts/test-db-migrations.mjs` and `supabase/schema-baseline.txt`.
3. Write self-contained migrations for `market` tables in dependency order (stores → products →
   media/taxonomy bindings → inventory → carts/cart_items → orders/order_items → fulfilments →
   events → invoice references → rating/analytics inputs).
4. Add constraints, checks, unique/partial indexes and comments; ensure status/transition checks
   match shared state contracts.
5. Add forced RLS, one policy per operation, grants and narrow readonly access; record any
   deliberate absence of a policy with reason.
6. Extend `scripts/test-db-migrations.mjs` with PostgreSQL 17 allow/deny and constraint probes;
   update schema baseline.
7. Run migration lint, DB probes, full unit tests, typecheck and lint; update documentation and
   execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `supabase/migrations/20261220000300_services_create_tables.sql` and later services migrations | Table/constraint/RLS migration style |
| `supabase/migrations/20261118000100_finance_create_ledger_tables.sql` | Money/ledger table and numeric conventions |
| `supabase/migrations/20261107000300_roles_and_grants.sql`, later grant/RLS migrations | Grants and policy patterns |
| `scripts/test-db-migrations.mjs` | PostgreSQL 17 migration/clean-apply/RLS/constraint probes |
| `scripts/lint-migrations.mjs` | Migration lint gate |
| `supabase/schema-baseline.txt` | Schema snapshot/baseline |
| `server/src/modules/services/domain/*` | State-machine constraint style |

Reuse check: EP-01/EP-02/EP-03 established schema, RLS, grant and probe conventions; the `market`
schema is empty, so new tables are required, but no new tooling or policy framework is created.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_market_create_tables.sql` (new; may be split into additive files).
- `supabase/schema-baseline.txt` (updated).
- `scripts/test-db-migrations.mjs` (probes added).
- `tests/market-schema.test.ts` or SQL probe assertions if applicable.
- No service code, endpoint or UI.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All `market` tables exist with keys, constraints, indexes, comments and NGN/numeric money columns. | Migration and schema baseline |
| DoD-02 | One active cart per buyer and one active fulfilment per order are structurally enforced; illegal order/fulfilment states fail. | Constraint probes |
| DoD-03 | Three-party account distinctness and no-fourth-party payee structure enforced. | Constraint probes |
| DoD-04 | Every table has forced RLS, one policy per operation, grants and allow/deny probes. | `scripts/test-db-migrations.mjs` output |
| DoD-05 | Migration applies cleanly from empty and from previous baseline; lint passes; no cross-schema join. | Migration run and lint output |
| DoD-06 | No destructive migration, deletion/purge path or schema-external FK introduced. | Review |
| DoD-07 | Audit-readiness impact note and threat analysis recorded. | Impact note |
| DoD-08 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All eight conditions satisfied; `market` migration, schema baseline, PostgreSQL 17.12 probes and all gates passed; see `execution-records/EP-04-010.md` §6. Task is `COMPLETED`.

## 10. Acceptance criteria

- A PostgreSQL 17 run applies the migration from empty and from the previous state and passes all
  probes.
- Attempts to violate ownership, active-cart, active-fulfilment, state-transition, distinct-account
  or money/currency constraints fail at the database boundary.
- Non-participants cannot read or mutate rows under RLS; probes demonstrate both allow and deny.
- `pnpm lint:migrations`, `pnpm test:db` and the relevant test suite pass.
- No service, endpoint or UI behaviour is added by this task.

## 11. Testing and validation

- `pnpm lint:migrations`, `pnpm test:db` (PostgreSQL 17 clean apply, upgrade apply, constraint and
  RLS allow/deny probes).
- Unit tests covering schema-derived status contracts if applicable.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.
- Record commands, PostgreSQL version and results in the execution record.

**Actual validation (2026-12-21):** PostgreSQL 17.12 (Docker `postgres:17`, local validation port
55432 because port 54322 is inside a Windows excluded port range); `node scripts/test-db-migrations.mjs`
applied all 102 migrations from an empty database (through the previous 101 and then the new
`market` migration) and passed all schema, RLS, grant and constraint probes; `scripts/apply-migrations.mjs`
applied 102 migrations and `scripts/db-schema-snapshot.mjs` regenerated `supabase/schema-baseline.txt`
(111 tables); `pnpm lint:migrations` pass (102 checked: 91 strict, 11 legacy-applied);
`pnpm typecheck` pass; `pnpm lint` pass (0 new); `pnpm lint:boundaries` pass (259 workspace source
files, 10 modules); `pnpm test` pass (159 files passed / 22 skipped; 1434 tests passed / 165
skipped); `format:check` pass (283 files); `docs:check` pass (5 plans, 151 ids);
`security:secrets` clean (1297 files).

## 12. Risks and considerations

- RLS is a second line; staged API runtime role has `rolbypassrls = true` (C18). Service-layer
  explicit ownership filters remain mandatory in `EP-04-011`/`012`/`024`.
- Partial unique indexes for active cart/fulfilment must be carefully defined to avoid blocking
  legitimate history.
- Status constraint changes later require additive migrations, not edits to applied migrations.
- `hivorr_readonly` must not be granted broad access to private order addresses/personal data
  (EP-03 `L-07` pattern).
- No deletion/purge path may be built while retention is retain-and-hold.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-010.md` |
| **Blocked by** | — |
| **Notes** | `market` migration creates 12 commerce tables with forced RLS, one policy per operation, narrow grants, NGN/numeric money, three-party constraints, active-cart/fulfilment partial unique indexes, legal transitions, server-derived fields and retain/append-only triggers; schema baseline updated; PostgreSQL 17.12 probes green; no service/endpoint/UI added |
