# EP-04-023 — Errand matching, tracking and completion

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-023` |
| **Task title** | Errand matching, tracking and completion |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — errand lifecycle orchestration over shared dispatch, participant authorisation and release eligibility |
| **Execution order** | 13 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Complete the Errand lifecycle — create → review → submit → match provider → track → complete — on
the shared request pool and dispatch substrate, with requester-owned lifecycle reads, approved
rider acceptance, 48-hour release eligibility and audited transitions.

## 3. Scope

### 3.1 Included

- End-to-end errand orchestration linking `EP-04-014` request states, `EP-04-015` shared pool,
  `EP-04-020` deterministic dispatch/assignment, `EP-04-021` delivery/tracking/POD and `EP-04-022`
  stream.
- Requester view of own errand lifecycle and status history; approved rider view/accept of
  eligible errand requests through the same shared dispatch substrate; no separate errand matching
  algorithm.
- Provider match and assignment acceptance only for eligible providers (active `logistics.provide`,
  identity + logistics lane `APPROVED`, KYC `tier_1`+, verified payout destination, not requester's
  own account); single active assignment; assignment begins delivery/tracking.
- Errand progress and completion: rider completes delivery with proof (per `EP-04-021`); requester
  confirmation releases immediately (through `EP-04-030`/`033`); otherwise 48-hour auto-release
  eligibility after completion when no dispute is open (D-04-06).
- Cancel before provider assignment routes to full refund (`EP-04-033`); after assignment only via
  dispute; lifecycle transitions constrained/audited/outboxed.
- Non-participants receive not-found; participant-scoped projections; strict requests; rate
  limits; OpenAPI/client; integration tests covering the full errand cycle and deny paths.

### 3.2 Excluded

- New dispatch algorithm or matching model (`EP-04-020` owns dispatch; AI excluded).
- Escrow funding/split/refund/auto-release execution (`EP-04-030`, `031`, `032`, `033`).
- Dispute outcomes (`EP-04-034`), ratings (`EP-04-040`), analytics (`EP-04-041`).
- Notifications/templates (`EP-04-043`) and messaging (`EP-04-042`).
- Errand requester UI (`EP-04-052`) and logistics UI (`EP-04-053`).
- Routing optimisation, ETA or fleet capacity (EP-05).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Requester sees and acts on own errand lifecycle only; approved eligible riders see/accept eligible errand requests through the shared pool/dispatch; non-participants not-found. | EP-04 plan §10 EP-04-023; D-04-02 |
| R-02 | Matching uses only the deterministic `EP-04-020` dispatch substrate/eligibility; no separate errand matching model or AI. | D-04-02; EP-04 plan TG-04, TG-06 |
| R-03 | Single active assignment per errand; accept is concurrency-safe and idempotent; requester cannot accept own errand. | EP-04 plan TG-06, R4; D-04-07 |
| R-04 | Progress/completion follows delivery state machine and POD; completion records release eligibility; requester confirmation immediate; otherwise 48-hour auto-release if no dispute. | D-04-06; EP-04 plan §10 EP-04-023 |
| R-05 | Cancel before provider assignment follows the full-refund path; after assignment is dispute-only. | D-04-06; matrix §9.3 |
| R-06 | Every lifecycle transition is constrained in service/DB, audited in-transaction and emits outbox events. | EP-04 plan TG-07, TG-16 |
| R-07 | Tracking/status projections are participant-only and minimal; no exact address/contact in public projections/logs/notifications. | G0-05 baseline; `ARCHITECTURE.md` §10 |
| R-08 | No payout posted before completion/auto-release; money movement belongs to `EP-04-030`/`033`. | D-04-06; EP-04 plan §9.3 |
| R-09 | Strict schemas reject unknown fields and client-supplied status, fee, distance, eligibility, assignment or release authority. | EP-04 plan R6; D-04-05 |
| R-10 | Audit-readiness impact note and threat analysis recorded (requester/provider authorisation, location data, release timing). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-014` (errand request), `EP-04-020` (shared dispatch/assignment),
  `EP-04-021` (delivery/POD).
- **Decisions:** D-04-02, D-04-06, D-04-07; G0-04 confirmed multi-stop; G0-03 affects POD rules via
  021; G0-05 baseline; G0-10 affects Buy dispatch boundary; errand cancel boundary is provider
  assignment per matrix/D-04-06.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-023 and §11, D-04-02/D-04-06/D-04-07, matrix §9.3
   and entry record.
2. Inspect `errands`, `logistics` dispatch/delivery modules, participant derivation helpers,
   audit/outbox, release eligibility hooks from `EP-04-021` and `EP-03` engagement state-machine
   patterns.
3. Implement errand lifecycle orchestration service: status projections, match/assignment linkage,
   cancel-before-assignment, completion confirmation and auto-release eligibility timestamp.
4. Wire the requester/rider endpoints and strict contracts; enforce participant and capability
   checks inside the transaction; emit audit/outbox events.
5. Ensure shared dispatch/pool is the only matching path; no duplicate eligibility/ranking logic.
6. Add tests: full errand cycle, illegal transitions, self-accept, non-participant not-found,
   cancel before/after assignment, confirmation vs 48-hour eligibility, audit/outbox, strict
   requests, RLS probes.
7. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/errands/*` (`EP-04-014`) | Errand request state, ownership and pool projection |
| `server/src/modules/logistics/*` (`EP-04-015`, `020`, `021`) | Shared pool, dispatch/assignment, delivery/tracking/POD |
| `server/src/modules/services/engagements.service.ts`, `domain/engagements.ts` | Lifecycle/state-machine, confirmation and audit patterns |
| `server/src/modules/services/domain/milestones.ts` | Auto-release eligibility window pattern (48h applies here per D-04-06) |
| `server/src/modules/finance/escrow.service.ts` | Escrow activity/state interfaces (postings in `EP-04-030`/`033`) |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `packages/shared/src/errands.ts`, `logistics.ts` | Contracts |

Reuse check: errand request, dispatch, delivery and escrow primitives exist from earlier tasks;
EP-04-023 orchestrates them and must not duplicate dispatch, delivery or money logic.

## 8. Files and systems affected

- `server/src/modules/errands/lifecycle.service.ts`, `matching.service.ts` (thin orchestration
  only), `index.ts`.
- `server/src/api/errands-lifecycle.controller.ts`, `logistics-errand-requests.controller.ts`
  (new/adjusted).
- `packages/shared/src/errands.ts`, `logistics.ts` additive refinements.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/errands-lifecycle-*.test.ts`, `tests/errands-lifecycle-integration.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Full errand cycle works: create → review → submit → match provider → track → complete; requester/rider see only their lifecycle. | Service/API/integration tests |
| DoD-02 | Matching uses shared dispatch only; eligible approved rider accepts a single assignment; self-accept denied. | Tests and concurrency test |
| DoD-03 | Cancel before assignment routes to full refund path; after assignment refused/dispute-only. | Tests |
| DoD-04 | Completion sets release eligibility; confirmation immediate; 48-hour auto-release eligibility with no open dispute. | Tests |
| DoD-05 | Every transition constrained, audited in-transaction and outboxed; no payout posted here. | Tests and audit review |
| DoD-06 | Non-participants get not-found; minimal participant-only projections; no PII in logs. | Tests |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A requester creates/reviews/submits an errand; an approved eligible rider accepts it through the
  shared pool; delivery progress/completion is visible to both parties only.
- Two riders accepting concurrently yield one assignment; the requester cannot accept own errand.
- Cancelling before assignment follows the full-refund route; cancelling after assignment is
  refused except through dispute.
- Completion without a confirmed requester yields a 48-hour auto-release eligibility timestamp if
  no dispute is open; confirmation yields immediate eligibility.
- No non-participant can read or mutate the errand/delivery; audit/outbox and DB probes pass.

## 11. Testing and validation

- Unit/service/API/integration tests for the full errand lifecycle, assignment concurrency,
  self-accept, cancel boundaries, completion/auto-release eligibility, non-party not-found,
  strict schemas, audit/outbox.
- PostgreSQL 17 constraint/RLS probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Do not duplicate dispatch eligibility or ranking in the errands module; `EP-04-020` is the single
  source.
- Auto-release timing must use the server recorded completion timestamp and check open disputes at
  execution; worker implementation follows `EP-04-033` (EP-03 `M-01` starvation pattern avoided).
- G0-03 proof-of-delivery rules flow through `EP-04-021`; completion cannot bypass clean scan.
- Location/contact minimisation applies to lifecycle projections and notifications.
- No payout posting here; release eligibility only.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-023.md` |
| **Blocked by** | — |
| **Notes** | Full errand lifecycle over the shared pool/dispatch/delivery substrate: assignment side effects, delivery-driven progress/completion, participant lifecycle projection with D-04-06 release eligibility, cancel-before-assignment FULL_REFUND route and audited/outboxed transitions; 1 additive errands migration (4 definer functions, 2 definer select policies), 215 OpenAPI paths, 12 new tests incl. 2 real PostgreSQL 17 integration; no ledger/escrow/earnings/refund posting, new matching algorithm or UI |
