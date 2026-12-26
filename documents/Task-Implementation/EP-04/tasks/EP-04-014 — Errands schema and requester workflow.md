# EP-04-014 — Errands schema and requester workflow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-014` |
| **Task title** | Errands schema and requester workflow |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new `errands` schema, RLS and requester endpoints |
| **Execution order** | 8 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Create the `errands` schema and the errand requester workflow — draft, create, review, submit,
cancel before assignment, track and complete — on the shared request pool substrate with
requester-only ownership, constrained states, audit and participant privacy.

## 3. Scope

### 3.1 Included

- `errands` tables: errand requests (requester account, pickup/drop-off details, description,
  weight/size/distance inputs, status, timestamps), status history/events and any request fields
  required by the shared pool projection; constraints on states and ownership; forced RLS, grants,
  comments and probes.
- Requester workflow using `errands.request.create`, `errands.request.cancel` and
  `errands.request.track` (activity `errands.request` active):
  - draft creation and editing (owner only);
  - review (server-returned summary/fee inputs; no client authority);
  - submit (moves to a matchable state, projects into shared request pool);
  - cancel before a provider is assigned (routes to full refund under D-04-06/`EP-04-033`);
  - track own request status and history;
  - complete confirmation (buyer/requester confirmation path, releases per D-04-06 through
    `EP-04-030`/`033`).
- Self-dealing block: requester cannot accept or be assigned its own errand; the requester account
  is recorded distinctly from any provider/rider account (D-04-07).
- Shared request-pool projection contract for delivery and errand requests with no private
  contact/address details exposed; provider visibility/acceptance eligibility is enforced by
  `EP-04-015`/`020`.
- Requester-only reads/mutations (non-owner not-found), in-transaction audit declarations, outbox
  events for state changes, strict validation, rate limits, OpenAPI paths and client.
- Tests: owner allow/deny, state machine, cancel-before-assignment, no self-accept, pool projection
  privacy, RLS/constraint probes, audit/outbox.

### 3.2 Excluded

- Provider/dispatch assignment and matching (`EP-04-015`, `020`, `023`).
- Fee/split arithmetic and escrow/refund postings (`EP-04-003`, `030`, `031`, `033`).
- Delivery legs, tracking stream and proof of delivery (`EP-04-021`, `022`).
- Errand requester UI (`EP-04-052`).
- Provider-side errand acceptance or a separate errand provider lane (D-04-02 forbids).
- Disputes (`EP-04-034`), ratings (`EP-04-040`).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Requester with active `errands.request` can draft/create/review/submit/cancel-before-assignment/track/complete own errands; non-enter cannot read/mutate (not-found). | EP-04 plan §10 EP-04-014; matrix §9.3 |
| R-02 | Errand status machine is explicit, constrained in service and DB, transition-audited in-transaction and never set by client input. | EP-04 plan TG-07, TG-16; `ARCHITECTURE.md` §9.4 |
| R-03 | Cancel before a provider is assigned follows the D-04-06 full-refund route; after assignment cancellation is dispute-only. | D-04-06; matrix §9.3; G0-10 (exact boundary for Buy; errand assignment boundary recorded here) |
| R-04 | A requester cannot accept or be assigned its own errand; requester and provider accounts are distinct. | D-04-02, D-04-07; matrix §9.4 |
| R-05 | Errand requests project into the shared request pool with separate `errands.request` and `logistics.provide` namespaces and no private contact/address data. | D-04-02; EP-04 plan §10 EP-04-014/015 |
| R-06 | Every table has forced RLS, one policy per operation, constraints, grants and PostgreSQL 17 allow/deny probes. | EP-04 plan TG-17 |
| R-07 | NGN only; fee/distance/weight totals are server-computed or server-quoted; client-supplied amounts/fees/distance/eligibility rejected. | D-04-05, D-04-08; EP-04 plan R6 |
| R-08 | No AI matching/pricing; no separate errand provider lane; no routing optimisation. | EP-04 plan §5.2; D-04-02 |
| R-09 | Deactivation does not cancel open errands; existing obligations remain completable; new work blocked. | Matrix §12.5; G0-09 |
| R-10 | Audit-readiness impact note and threat analysis recorded (personal pickup/drop-off data, requester authorisation). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-010` (market schema conventions/shared identity), `EP-04-002`
  (contracts), `EP-04-013` (geo queries for distance/fee inputs).
- **Decisions:** D-04-02, D-04-06, D-04-07, D-04-08, G0-09; G0-03/G0-05 affect later delivery/
  tracking not errand request creation.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-014, D-04-02/D-04-06/D-04-07, matrix §9.3 and
   the entry record.
2. Inspect services job/application state-machine migrations and services, schema/RLS test harness,
   audit/outbox helpers, platform geo interface.
3. Write a self-contained migration for `errands` tables with constraints, indexes, forced RLS,
   policies, grants, comments and schema baseline update.
4. Implement errand domain/repository/service with owner-only access, status transitions,
   cancel-before-assignment rule, request-pool projection data and audit/outbox events.
5. Add controllers/OpenAPI operations and strict schemas; rate limits; no client authority.
6. Extend PostgreSQL 17 probes for constraints and RLS allow/deny.
7. Add service/API/integration tests: owner flow, illegal transitions, self-accept block, cancel
   path, pool projection privacy, non-owner not-found, audit/outbox, strict request rejection.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/errands/index.ts` | Empty module boundary to implement |
| `server/src/modules/services/jobs.service.ts`, `engagements.service.ts`, `domain/*` | State-machine, ownership, idempotent transition and audit patterns |
| `server/src/modules/platform/geo.ts` (from `EP-04-013`) | Distance/geo inputs |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | In-transaction audit and outbox events |
| `server/src/modules/finance/escrow.service.ts` | Escrow activity list already includes `errands.request`; refund execution in `EP-04-033` |
| `packages/shared/src/errands.ts` | Contract vocabulary from `EP-04-002` |
| `scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt` | DB/RLS probe and baseline |

Reuse check: `errands` module/schema is empty; reuse EP-02/EP-03 state-machine, RLS, audit, outbox
and geo infrastructure; do not create a parallel dispatch or escrow path.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_errands_create_tables.sql` (new).
- `supabase/schema-baseline.txt`.
- `server/src/modules/errands/*` (domain, repository, service, index).
- `server/src/api/errands.controller.ts` (new).
- `packages/shared/src/errands.ts` (additive refinements).
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/errands-*.test.ts`, `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | `errands` tables have constraints, forced RLS, policies, grants, comments and schema baseline updated. | Migration and DB probes |
| DoD-02 | Requester can draft/review/submit/track/cancel-before-assignment/complete own request; non-owner gets not-found. | Service/API/RLS tests |
| DoD-03 | Illegal transitions and self-accept fail in service and DB. | Deny tests and probes |
| DoD-04 | Cancel before assignment follows D-04-06 full-refund route; after assignment is refused/dispute-only. | Tests |
| DoD-05 | Shared request-pool projection exposes only allowlisted fields, no private contact/address. | Projection tests |
| DoD-06 | Every mutation audited in-transaction and emits the declared outbox event. | Audit/outbox tests |
| DoD-07 | NGN only; client-supplied amount/fee/distance/eligibility rejected. | Contract tests |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A requester with active `errands.request` creates, reviews, submits and tracks an errand; a
  different account receives not-found for all operations.
- Submitting exposes the request to the shared request pool without private contact details.
- Cancelling an unassigned errand routes to the full-refund path; an assigned errand cannot be
  cancelled directly; self-acceptance is impossible.
- Every transition is constrained and audited; RLS/DB probes pass.
- No provider lane, dispatch engine, payment posting or UI is added by this task.

## 11. Testing and validation

- Unit/service/API tests for the requester flow, non-owner not-found, state transitions, cancel
  rule, self-accept block, pool projection privacy, strict requests, audit/outbox.
- PostgreSQL 17 migration/constraint/RLS probes.
- OpenAPI route-coverage and client generation.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

**Actual validation (2026-12-21):** `supabase/migrations/20261221000400_errands_create_tables.sql`
created 3 forced-RLS tables, 8 one-per-operation policies, 6 indexes, validation/append-only/
retention triggers and column-scoped API grants; `scripts/apply-migrations.mjs` applied 105
migrations; `scripts/test-db-migrations.mjs` passed against PostgreSQL 17.12 including errands
schema/RLS/privilege/constraint/probe assertions; schema baseline regenerated (117 tables, 1174
columns, 818 constraints, 375 indexes, 117 RLS, 229 policies, 1074 table-grants, 219 functions);
`pnpm lint:migrations` passed (105 checked, 94 strict / 11 legacy). New errand tests passed 28
tests across 4 files (domain 5, service 11, API 7, PostgreSQL integration 5); full `pnpm test`
passed 171 files / 25 skipped (1551 tests passed / 176 skipped); `pnpm typecheck` pass;
`pnpm lint` pass (20 baseline, 0 new); `pnpm lint:boundaries` pass (291 workspace source files,
107 frontend source files, 10 server modules); `pnpm test:gates` pass (30/30); `pnpm openapi:generate`
wrote 198 paths (9 new errand operations over 7 new paths); targeted OpenAPI/contract/boundary/audit
tests passed 6 files / 73 tests; `pnpm format:check` pass (340 changed files); `pnpm config:check`
pass (78 keys, 18 secrets); `pnpm security:secrets` clean (1297 files); `pnpm docs:check` pass
(5 plans, 151 allocated identifiers); `pnpm openapi:diff` reports dormant gate (no baseline published).

## 12. Risks and considerations

- Pickup/drop-off details and contact numbers are personal data; minimise projections, redact logs
  and keep participant-only reads.
- Cancellation boundary for errands is provider assignment; G0-10 remains open for Buy order
  dispatch boundary — do not conflate.
- The shared pool must not leak requester contact details before assignment (G0-05).
- Staging API role may bypass RLS (C18); explicit owner filters are mandatory.
- Retain-and-hold: no deletion/purge path.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-014.md` |
| **Blocked by** | — |
| **Notes** | Complete — `errands` schema/RLS/triggers/probes, owner-only requester workflow, server-derived geo/quote review/submit, pre-assignment cancel route, completion confirmation without ledger postings, shared-pool safe projection, audit/outbox, 9 OpenAPI operations (198 paths); 28 new errand tests (incl. 5 PostgreSQL integration); full suite 171 passed / 25 skipped (1551 tests passed / 176 skipped); all gates green; errand notification handlers/templates and dispatch/refund execution remain `EP-04-043`/`015`/`020`/`030`/`033` |
