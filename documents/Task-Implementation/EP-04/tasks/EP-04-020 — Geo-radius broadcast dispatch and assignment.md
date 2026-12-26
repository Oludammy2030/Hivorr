# EP-04-020 — Geo-radius broadcast dispatch and assignment

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-020` |
| **Task title** | Geo-radius broadcast dispatch and assignment |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — assignment authorisation, concurrency-sensitive dispatch and geo calls |
| **Execution order** | 10 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Implement server-side geo-radius broadcast dispatch and rider assignment for Buy delivery and
Errand requests with deterministic ordering, eligibility, self-dealing exclusion, idempotency and
concurrency-safe single assignment.

## 3. Scope

### 3.1 Included

- Dispatch eligibility check for an order/errand: request in dispatch-eligible state (order paid/
  ready for dispatch; errand submitted/matchable), within configured radius from request location
  using `GeoProvider`, not cancelled/assigned/completed.
- Candidate provider eligibility: active account, `logistics.provide` active, identity `APPROVED`,
  logistics lane `APPROVED`, KYC `tier_1`+, verified bound payout destination, provider profile
  active/available, service area/transport match, inside radius; excludes requester/buyer's own
  account, already assigned or unavailable providers.
- Deterministic broadcast ordering from `EP-04-003` (`ep04-v1`) inputs with final stable UUIDv7
  tie-breaker; no client score/weight/eligibility/distance/fee; geo failure fails closed.
- Assignment acceptance by an eligible provider inside a transaction (`logistics.assignment.accept`
  = activity + identity + logistics lane + KYC): concurrency-safe single active assignment per
  order/errand via locks/conditional insert and a unique active assignment constraint; idempotent
  accept; revalidation of eligibility at accept time; denial when already assigned, expired,
  ineligible or self.
- Assignment record with provider account, request reference, status, timestamps; audit and outbox
  events in the same transaction (dispatch offered/assigned/cancelled/expired).
- Dispatch timeout/reassignment hint event through outbox/worker seam (no direct provider/SMS call
  from the service); optional assignment expiry handled deterministically.
- RLS/constraints, PostgreSQL 17 concurrency integration tests (two riders accept one request →
  exactly one wins), service/API tests, OpenAPI paths and client.

### 3.2 Excluded

- Delivery legs/stops/tracking/proof of delivery (`EP-04-021`, `022`).
- Errand completion and requester tracking UI logic (`EP-04-023`, `052`).
- Buyer/seller UI (`EP-04-050`, `051`) and provider UI (`EP-04-053`).
- Split/escrow/earnings/refund postings (`EP-04-030`–`033`).
- Routing optimisation, batching, fleet capacity or ETA optimisation (EP-05).
- AI ranking or paid priority; client-side distance/radius calculation.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Dispatch considers only active, approved logistics-lane, identity-approved, KYC `tier_1`+, verified-payout-destination providers with active profile/availability and service-area/transport match within radius. | EP-04 plan TG-03, §10 EP-04-020; D-04-02 |
| R-02 | Distance/radius and ordering use platform `GeoProvider` and `ep04-v1` deterministic inputs; identical inputs produce identical order; provider outage fails closed. | EP-04 plan TG-04, TG-05; D-04-03; `EP-04-003` |
| R-03 | Only one active assignment per order/errand can exist; concurrent acceptances result in exactly one success; acceptance is idempotent and serialized. | EP-04 plan R4, TG-13; §10 EP-04-020 |
| R-04 | Unapproved/ineligible providers cannot see dispatch details or accept; self-accept and self-dealing are blocked; non-participants get not-found. | EP-04 plan TG-03, R3; D-04-07 |
| R-05 | No client-supplied score, weight, distance, fee, radius, eligibility or priority is accepted; no AI. | EP-04 plan TG-04, R6; §5.2 |
| R-06 | Assignment, expiry, cancellation and offer events are audited in-transaction and emitted through the outbox. | EP-04 plan TG-16, §9.3 |
| R-07 | Every new table has forced RLS, constraints, grants and allow/deny probes; explicit participant filters accompany RLS. | EP-04 plan TG-17; C18 carry-over |
| R-08 | Pre-dispatch cancellation boundary follows D-04-06 and G0-10 once recorded; assignment marks the post-dispatch boundary for dispute-only cancellation. | D-04-06; entry record G0-10 |
| R-09 | Dispatch respects activity deactivation: open orders/errands remain completable, new work blocked. | Matrix §12.5; G0-09 |
| R-10 | Audit-readiness impact note and threat analysis recorded (dispatch manipulation, assignment race, location data). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-012` (orders), `EP-04-013` (GeoProvider), `EP-04-014` (errands),
  `EP-04-015` (provider profile/pool), `EP-04-003` (dispatch specification), `EP-04-002`
  (contracts).
- **Decisions:** D-04-02, D-04-03, D-04-06, D-04-07; G0-04 confirmed; G0-05 tracking baseline;
  G0-10 cancellation boundary must be recorded before final pre/post-dispatch cancellation
  transition; dispatch itself uses the assignment moment as the boundary.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-020, TG-03/TG-04, D-04-02/D-04-03/D-04-06/D-04-07,
   `EP-04-003` and entry record.
2. Inspect `logistics` module/schema from `EP-04-015`, platform `GeoProvider`, payout eligibility
   helper, services release/outbox worker pattern, locking patterns and DB test harness.
3. Write additive migration for assignment tables/constraints (unique active assignment per
   request/order, indexes, forced RLS, policies, grants, comments); update schema baseline.
4. Implement pure deterministic dispatch eligibility/ranking domain from `EP-04-003` inputs and
   service using platform `GeoProvider`, verifying eligibility inside the transaction.
5. Implement assignment accept with row/advisory lock or conditional insert and unique constraint;
   revalidate provider eligibility, self-check and idempotency; emit audit/outbox.
6. Add outbox event for dispatch offer/expiry/reassignment hint; add worker handler if required by
   the approved outbox seam; add controllers/OpenAPI/client.
7. Add tests: deterministic fixture replay, eligibility exclusions, geo outage fail-closed,
   self-accept denial, non-approved provider denial, idempotent accept, real-PostgreSQL 17
   two-provider concurrency test (one winner), RLS/constraint probes, audit/outbox.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/logistics/*` (`EP-04-015`) | Provider profile, request pool, module boundary |
| `server/src/modules/platform/geo.ts` (`EP-04-013`) | Geo distance/radius via `GeoProvider` |
| `packages/shared/src/logistics.ts`, `errands.ts`, `market.ts` | Dispatch/assignment contracts |
| `server/src/modules/finance/payout-account.service.ts` | Verified payout destination check |
| `server/src/modules/services/ranking.ts` | Pure deterministic engine pattern |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit and transactional outbox |
| `server/src/worker/outbox.ts`, `services-release-worker.ts` | Worker/outbox handler pattern |
| `scripts/test-db-migrations.mjs` | RLS/constraint probes |

Reuse check: dispatch-specific pieces are new, but pure ranking, GeoProvider, payout eligibility,
audit, outbox, locking and worker patterns exist; do not create a second queue or provider client.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_logistics_add_assignment.sql` (new); `supabase/schema-baseline.txt`.
- `server/src/modules/logistics/dispatch.service.ts`, `assignment.service.ts`,
  `domain/dispatch.ts`, `index.ts`.
- `packages/shared/src/logistics.ts` additive refinements.
- `server/src/api/logistics-dispatch.controller.ts`, `logistics-assignments.controller.ts` (new).
- `server/src/worker/outbox.ts`/handlers if new event types require routing.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/logistics-dispatch-*.test.ts`, `tests/logistics-assignment-*.test.ts`,
  `tests/logistics-assignment-integration.test.ts`, `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Candidate eligibility matches D-04-02/TG-03 (activity, identity, logistics lane, KYC, payout destination, profile, service area, radius, not self, not assigned). | Service tests and deny tests |
| DoD-02 | Dispatch ordering is deterministic per `EP-04-003`; identical inputs produce identical order. | Fixture/replay tests |
| DoD-03 | Geo provider failure fails closed; no fallback/guessed distance. | Failure tests |
| DoD-04 | Exactly one active assignment per order/errand under concurrency; accept is idempotent and serialized. | Real-PostgreSQL concurrency integration test |
| DoD-05 | Unapproved/ineligible provider cannot see or accept; self-accept denied; non-participants not-found. | Deny tests and RLS probes |
| DoD-06 | Audit and outbox emitted in-transaction; expiry/reassignment hint handled idempotently. | Tests |
| DoD-07 | New tables have forced RLS, constraints, grants and allow/deny probes. | Migration and DB probes |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- An eligible order/errand produces a deterministic ordered candidate broadcast from server inputs.
- Two eligible providers accepting the same request concurrently: exactly one assignment succeeds;
  the other receives a stable already-assigned conflict.
- An unapproved/logistics-unapproved/tier_0/no-payout-destination provider cannot see or accept
  dispatch; the requester/buyer cannot accept its own request.
- Geo provider outage blocks dispatch fail-closed while existing orders remain readable.
- Every assignment/offer/expiry transition is audited and outboxed; RLS/DB probes pass.

## 11. Testing and validation

- Unit/service/API tests for eligibility, exclusions, deterministic ordering, idempotency, self-
  accept, non-participant not-found, audit/outbox, strict request rejection.
- Real-PostgreSQL 17 concurrency integration test for double-accept and constraint enforcement.
- DB RLS/constraint probes; geo fake failure tests.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Dispatch race/double assignment is a core risk (R4); rely on both locks/conditional writes and a
  unique active-assignment constraint, and test with two real sessions.
- Worker/outbox handlers must be idempotent; an expiring offer must not produce a second assignment.
- Mapbox failure must fail closed and not corrupt existing dispatch state.
- G0-10 cancellation boundary is open; assignment is the post-dispatch boundary, but exact
  pre-dispatch cancellation transitions must follow the recorded decision before shipping final
  cancellation logic.
- Location/address data in dispatch projections must respect G0-05 minimisation; no exact
  addresses in logs/notifications.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `execution-records/EP-04-020.md` |
| **Blocked by** | — (G0-10 affects only final Buy cancellation boundary; assignment moment recorded as dispatch boundary) |
| **Notes** | Complete — five additive migrations (`profile.public_logistics_eligibility`, `finance.public_verified_payout_account_ids`, market/errands dispatch-context and assignment-linkage definer functions, `logistics.assignments` with forced RLS/constraints/partial unique active indexes/definer helpers), deterministic `ep04-v1` broadcast via platform `GeoService` with fail-closed geo outage and candidate eligibility, provider assignment visibility/accept API with revalidation, idempotent accept, advisory-lock serialization, partial-unique single winner, competing-offer cancellation, in-transaction audit/outbox, timeout/reassignment-hint worker seam, 4 new OpenAPI operations (205 paths), 30 new logistics tests incl. 8 PostgreSQL 17 integration tests (two-provider concurrent accept, expiry replay, geo outage, denials); full suite 179 files passed / 27 skipped (1595 tests passed / 188 skipped); schema baseline 120 tables / 1210 columns / 852 constraints / 388 indexes / 120 RLS / 246 policies / 1098 table-grants / 238 functions; all gates green; no delivery/tracking/POD, ledger/earnings/refund posting or UI |
