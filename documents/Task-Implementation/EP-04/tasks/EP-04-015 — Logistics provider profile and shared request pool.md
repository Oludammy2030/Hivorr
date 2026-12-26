# EP-04-015 — Logistics provider profile and shared request pool

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-015` |
| **Task title** | Logistics provider profile and shared request pool |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new `logistics` schema, provider profile endpoints and protected pool projection |
| **Execution order** | 9 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Create the `logistics` provider profile and availability tables and the shared request-pool read
model for delivery and errand requests, with logistics-lane, identity and KYC enforcement before
any dispatch is visible and separate `errands.request` and `logistics.provide` capability
namespaces.

## 3. Scope

### 3.1 Included

- `logistics` tables: provider profile (account, display name, service area, transport type,
  availability), availability/status records, and any persisted projection metadata needed by the
  request pool; constraints, indexes, forced RLS, one policy per operation, grants, comments and
  probes.
- Owner-managed provider profile/service area/transport/availability CRUD (owner only; active
  `logistics.provide` required; non-owner not-found).
- Shared request-pool projection combining Buy delivery requests (`market` orders ready for
  dispatch) and errand requests (`errands`), through module public interfaces/read models only — no
  cross-schema feature joins.
- Pool visibility enforcement: active `logistics.provide` + identity lane `APPROVED` + logistics
  lane `APPROVED` + KYC `tier_1`+; unapproved/ineligible providers cannot see dispatch details or
  accept; verified bound payout destination is additionally checked at acceptance
  (`EP-04-020`). Distinct capability namespaces remain: `errands.request` for requesters,
  `logistics.provide` for providers (D-04-02).
- Exclusions in pool projection: requester/buyer's own requests; already assigned requests;
  out-of-scope/cancelled/completed requests; no private buyer/requester contact details or exact
  address until assignment/authorised participant view.
- Audit for profile/availability mutations, in-transaction; strict requests, rate limits, OpenAPI
  and client; tests for allow/deny, privacy, projection consistency and RLS/constraints.

### 3.2 Excluded

- Geo-radius broadcast ordering and assignment acceptance (`EP-04-020`).
- Delivery legs, stops, tracking and proof of delivery (`EP-04-021`, `022`).
- Errand requester workflow (`EP-04-014`) and Buy order workflow (`EP-04-012`).
- Provider earnings/performance (`EP-04-032`, `041`) and UI (`EP-04-053`).
- Logistics verification lane implementation (consumed from EP-02).
- Routing optimisation, fleet capacity or external API (EP-05).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Provider profile/service area/transport/availability are owner-managed with owner-only access and `logistics.provide` activity requirement. | EP-04 plan §10 EP-04-015; matrix §9.3 |
| R-02 | Pool visibility requires active `logistics.provide` + identity `APPROVED` + logistics lane `APPROVED` + KYC `tier_1`+; otherwise dispatch details are denied. | EP-04 plan TG-03, §10 EP-04-015; D-04-02 |
| R-03 | Acceptance eligibility additionally checks a verified bound payout destination; no `tier_0` acceptance/earnings. | D-04-02, D-04-05, D-04-07; matrix §9.3 |
| R-04 | A provider cannot see or accept its own request; buyer/requester and provider accounts are distinct. | D-04-07; matrix §9.4 |
| R-05 | Shared request pool serves both delivery and errand requests while capability namespaces remain separate; no separate errand provider lane. | D-04-02; EP-04 plan §3 objective 6 |
| R-06 | Pool projections expose only allowlisted fields; no private buyer/requester contact details or exact address; non-participants get not-found. | G0-05 baseline; EP-04 plan §10 EP-04-015; `ARCHITECTURE.md` §10 |
| R-07 | No cross-schema feature joins; projections use `market` and `errands` public interfaces/read models. | `ARCHITECTURE.md` §9.3; EP-04 plan §9.3 |
| R-08 | Every new table has forced RLS, one policy per operation, grants and allow/deny probes; mutations audited. | EP-04 plan TG-17, TG-16 |
| R-09 | Strict requests; client cannot supply eligibility, distance, fee, payout or priority; NGN only. | EP-04 plan R6; D-04-08 |
| R-10 | Audit-readiness impact note and threat analysis recorded (provider KYC/lane, location/contact data, pool privacy). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-010` (market schema), `EP-04-012` (order states), `EP-04-014`
  (errand requests/pool projection), `EP-04-002` (contracts).
- **Decisions:** D-04-02 (shared pool), D-04-07 (three-party boundary), G0-04 (multi-stop semantics
  does not alter pool eligibility), G0-05 (tracking data minimisation baseline), G0-08 (business
  verified profiles if a provider is business-backed).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-015 and §3 objective 6, D-04-02/D-04-07, matrix
   §9.3 and entry record.
2. Inspect `logistics` module boundary, profile verification read interfaces (`profile` lanes and
   KYC), payout destination helper (`hasVerifiedPayoutDestinationInTransaction`), market/errand
   read interfaces, audit and RLS test harness.
3. Write a self-contained migration for logistics provider/profile/availability tables with
   constraints, forced RLS, policies, grants, comments and schema baseline update.
4. Implement provider profile/availability service and repository (owner-only, capability checks).
5. Implement shared request-pool projection service with eligibility/KYC/lane checks, self-request
   exclusion, allowlist projection and cursor pagination; consume market/errand public interfaces.
6. Add controllers/OpenAPI operations and audit declarations; strict schemas and rate limits.
7. Extend PostgreSQL 17 probes and add service/API/integration tests for allow/deny, privacy,
   non-owner/not-found, self-exclusion, RLS and constraints.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/logistics/index.ts` | Empty module boundary to implement |
| `server/src/modules/profile/*` | Verification lane states, KYC tier helpers, business profile |
| `server/src/modules/finance/payout-account.service.ts` | `hasVerifiedPayoutDestinationInTransaction` helper |
| `server/src/modules/market` (from `EP-04-012`) and `server/src/modules/errands` (`014`) | Public read interfaces for pool projection |
| `server/src/modules/services/search-cursor.ts`, `listing.service.ts` | Cursor pagination and public projection patterns |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `scripts/test-db-migrations.mjs` | RLS/constraint probes |

Reuse check: `logistics` schema/module is empty; reuse eligibility/KYC/payout-destination reads,
cursor pagination, audit and RLS patterns; do not duplicate verification or finance logic.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_logistics_create_tables.sql` (new).
- `supabase/schema-baseline.txt`.
- `server/src/modules/logistics/provider.service.ts`, `request-pool.service.ts`, `domain/*`,
  `index.ts`.
- `server/src/api/logistics-provider.controller.ts`, `logistics-pool.controller.ts` (new).
- `packages/shared/src/logistics.ts` (additive refinements).
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/logistics-provider-*.test.ts`, `tests/logistics-pool-*.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Logistics provider/profile tables exist with constraints, forced RLS, policies, grants, comments and schema baseline updated. | Migration and DB probes |
| DoD-02 | Provider profile/service area/transport/availability are owner-managed; non-owner not-found. | Service/API/RLS tests |
| DoD-03 | Unapproved/inactive/no-identity/no-logistics/tier_0 providers cannot see pool dispatch details or accept. | Deny tests (service and DB) |
| DoD-04 | Pool combines delivery and errand requests via public interfaces with no cross-schema joins; namespaces separate. | Code review and tests |
| DoD-05 | Pool projection exposes no private contact/exact address and excludes own requests/already-assigned requests. | Projection privacy tests |
| DoD-06 | Acceptance eligibility includes verified bound payout destination. | Tests |
| DoD-07 | Every mutation audited; strict schemas; NGN only; rate limits. | Tests |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A logistics-approved, identity-approved, KYC `tier_1`+ provider manages its profile and sees
  eligible delivery and errand requests in one shared pool.
- A provider missing any required lane/KYC input gets denied/no dispatch details; a provider's own
  request never appears.
- The pool exposes no buyer/requester contact details or exact address; non-participants get
  not-found.
- All new tables pass RLS/constraint probes and no cross-schema join is introduced.

## 11. Testing and validation

- Unit/service/API tests: provider CRUD ownership, capability/lane/KYC payout gates, pool
  eligibility, self-exclusion, privacy projection, cursor pagination, audit.
- PostgreSQL 17 integration and RLS/constraint probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

**Actual validation (2026-12-23):** two migrations added: `20261223000100_market_add_order_pool_snapshots.sql` (order pool snapshot columns, all-or-none check/immutability guard/partial index, column-scoped insert grant and narrow `market.delivery_request_pool_page` security-definer read model with pinned `search_path` and API-only execute) and `20261223000200_logistics_create_tables.sql` (`provider_profiles` + append-only `provider_availability_events`, 2 forced-RLS tables, 5 one-per-operation policies, 2 indexes, 5 triggers, validation/append-only/retain functions and column-scoped grants). `node scripts/apply-migrations.mjs` applied 107 migrations; `scripts/test-db-migrations.mjs` passed against PostgreSQL 17.12 including logistics schema/RLS/privilege/constraint/append-only/retain probes and market order snapshot probes; schema baseline regenerated (119 tables, 1195 columns, 837 constraints, 381 indexes, 119 RLS, 236 policies, 1090 table-grants, 225 functions); `pnpm lint:migrations` passed (107 checked, 96 strict / 11 legacy). New logistics tests passed 24 tests across 5 files (domain 4, provider service 4, pool service 5, API 7, PostgreSQL integration 4); targeted OpenAPI/contract/boundary/audit/logistics tests passed 10 files / 95 tests; full `pnpm test` passed 175 files / 26 skipped (1573 tests passed / 180 skipped); `IDENTITY_TEST_DATABASE_URL=... pnpm vitest run tests/logistics-integration.test.ts` passed 1 file / 4 tests; `pnpm typecheck` pass; `pnpm lint` pass (20 baseline, 0 new); `pnpm lint:boundaries` pass (301 workspace source files, 107 frontend source files, 10 server modules); `pnpm test:gates` pass (30/30); `pnpm openapi:generate` wrote 201 paths (5 new operations over 3 new paths); `pnpm format:check` pass (357 changed files); `pnpm config:check` pass (78 keys, 18 secrets); `pnpm security:secrets` clean (1297 files); `pnpm docs:check` pass (5 plans, 151 allocated identifiers); `pnpm openapi:diff` reports dormant gate (no baseline published).

## 12. Risks and considerations

- Matrix capability `logistics.pool.browse` requires only active activity; the task must keep that
  contract while the request-pool projection adds the D-04-02 eligibility gate (identity,
  logistics lane, KYC). Document the distinction in tests and code so it is not mistaken for an
  authorisation bypass.
- Pool data includes pickup/drop-off locations; keep exact address out of pre-assignment pool
  projection and logs (G0-05).
- Staging runtime role bypasses RLS (C18); explicit participant/eligibility filters are mandatory.
- Do not create an errand-only provider path or a second dispatch pool.
- Profile changes must not bypass lane/KYC checks; eligibility re-evaluated per request.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `execution-records/EP-04-015.md` |
| **Blocked by** | — |
| **Notes** | Complete — `logistics` provider profile/availability schema/RLS/triggers/probes, owner-only provider CRUD + append-only availability events, shared request pool combining Buy delivery orders (safe snapshot/read model) and submitted errands, activity+identity/logistics+KYC gate, acceptance eligibility helper with verified payout destination, audit, 5 OpenAPI operations (201 paths); 24 new logistics tests incl. 4 PostgreSQL integration; full suite 175 files passed / 26 skipped (1573 tests passed / 180 skipped); all gates green; dispatch/assignment (`EP-04-020`) and delivery/tracking remain later tasks |
