# EP-03-012 — Job posting and applications

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-012` |
| **Task title** | Job posting and applications |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new endpoints, ownership/authorisation checks and business-backed job gate |
| **Execution order** | 6 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Let a Client post personal or business-backed jobs, review applications and manage job state, and let a trade-approved professional draft and submit applications — proving the Hire/Offer demand-supply handshake with ownership, no-self-dealing and trade-lane enforcement.

## 3. Scope

### 3.1 Included

- Job posting lifecycle for a Client: draft, publish, pause/close, edit; personal job requires `services.hire` active (`services.job.post`); business-backed job requires `services.job.post.business` plus the approved `business` lane and an authorised representative membership; the business is a profile on the account, not a second account/wallet/login.
- Applications: professional draft and submit, withdraw; `services.job.apply` requires active Offer + identity approved + trade approved (matrix §9.3); drafting may exist before approval but submission requires the full gate.
- Ownership and no-self-dealing: an account cannot apply to its own job; only the job owner reviews applications (`services.application.review` + ownership check inside the transaction); another account cannot read or mutate the job's private applications (not-found semantics).
- Job state machine and application state machine constrained in domain and database; audit for every mutation; OpenAPI contract and generated client; tests for all allow/deny paths.

### 3.2 Excluded

- Service listings and discovery/search (EP-03-011); ranking engine (EP-03-013) — job search may use documented deterministic ordering.
- Engagement creation/hiring (EP-03-020) — this task ends at application review/accept decision; hiring is EP-03-020.
- Messaging, escrow, milestones, reviews, UI.
- Dispatch, logistics, Buy/Sell/Errand.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Personal jobs require `services.hire` active; business-backed jobs require `services.job.post.business`, the business lane approved and an authorised representative. | EP-03 plan §10 EP-03-012; matrix §9.3; `ARCHITECTURE.md` §16.4 #5 |
| R-02 | Applications require active Offer + identity approved + trade approved; drafting is allowed before approval but submission is denied until approved. | Matrix §9.3; EP-03 plan TG-02 |
| R-03 | An account cannot apply to its own job; the check runs inside the transaction, not in the client. | EP-03 plan TG-05, R3; matrix §9.4 |
| R-04 | Only the job owner reviews applications; another account cannot read or mutate the job's private applications and receives not-found semantics. | EP-03 plan TG-05; matrix §11.4 |
| R-05 | Every job/application mutation writes audit in the same transaction; a missing event fails a test. | EP-03 plan TG-14 |
| R-06 | Job and application states are constrained in domain and database; illegal transitions fail. | EP-03 plan TG-06 |
| R-07 | Endpoints are documented in OpenAPI with audience, pagination and stable error codes; unknown fields rejected. | `ARCHITECTURE.md` §9.9; standards §7.1 |
| R-08 | RLS enforces owner/party scoping; allow and deny probes exist. | EP-03 plan TG-15; database rules §12.7 |

## 5. Dependencies

- **Task dependencies:** EP-03-010; EP-03-002.
- **Decisions:** entry record signed; G0-02 contracts/milestones; G0-11 self-dealing exceptions (default no self-dealing).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-012, matrix §9.3–§9.4, `ARCHITECTURE.md` §16.4 #5 and the entry record.
2. Inspect services module boundary, shared contracts, business profile public interface/verification lane service, membership model and audit helpers.
3. Implement job domain/service/repository with personal vs business-backed creation, authorised-representative check, state machine and ownership.
4. Implement application domain/service/repository with draft/submit/withdraw, capability gate, no-self-apply and owner-only review/read.
5. Add controllers, OpenAPI contract, generated client, audit events, idempotency/ETag where applicable and rate limits.
6. Add tests: personal/business job allow/deny, business lane missing, non-representative, application draft/submit gates, self-apply, owner-only review/read, not-found for outsider, state transitions, audit coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/index.ts` | Module boundary |
| `server/src/modules/profile/profile.service.ts`, `verification.service.ts` | Business profile/verification state via public interface |
| `server/src/modules/identity/*` | Membership/representative identity |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/common/pagination.ts` | Cursor pagination |
| `tests/enforcement.test.ts`, `tests/profile-schema.test.ts` | Allow/deny and business patterns |

Reuse check: no job/application implementation exists; the task reuses capability, verification, audit and pagination foundations.

## 8. Files and systems affected

- `server/src/modules/services/*` (job/application domain, service, repository)
- `server/src/api/services-jobs.controller.ts`, `services-applications.controller.ts` (new)
- `packages/shared/src/services.ts`, `server/src/contracts/schemas.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is needed
- `tests/services-jobs*.test.ts`, `tests/services-applications*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Personal job post works with active Hire; business-backed job requires business approval and an authorised representative. | Service/API tests |
| DoD-02 | Application draft exists before approval; submission denied without identity+trade approval and allowed when approved. | Tests |
| DoD-03 | Self-application is blocked inside the transaction; only the job owner reviews applications; outsiders get not-found. | Deny tests and RLS probes |
| DoD-04 | Job/application state transitions are constrained in domain and database; every mutation emits audit. | Tests and probes |
| DoD-05 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-06 | Audit-readiness impact note and threat analysis recorded (personal/business data, authorisation, self-dealing). | Impact note |
| DoD-07 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All seven conditions are satisfied and validated; see `execution-records/EP-03-012.md`.

## 10. Acceptance criteria

- A Client with active Hire posts a personal job; a business-backed job is refused without business approval/representative and allowed with them.
- An unverified professional can draft an application but cannot submit; a trade-approved professional with identity approval submits.
- An account cannot apply to its own job even if it holds both activities.
- A non-owner cannot read the job's applications and receives not-found.
- Illegal job/application transitions fail in service and database.

## 11. Testing and validation

Actual validation (2026-12-20, local PostgreSQL 17.12 container `hivorr-pg17`):

- `pnpm vitest run tests/services-jobs-service.test.ts tests/services-applications-service.test.ts tests/services-jobs-api.test.ts tests/ep03-contracts.test.ts tests/audit-coverage.test.ts tests/openapi-route-coverage.test.ts tests/module-boundaries.test.ts tests/services-listing-service.test.ts tests/services-listing-api.test.ts` — **Pass** — 9 files, 103 tests.
- `pnpm test` — **Pass** — 122 files passed / 17 skipped; 1050 tests passed / 136 skipped.
- `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres node scripts/test-db-migrations.mjs` — **Pass** — all 87 migrations applied; job-update deny and application-visibility allow/deny RLS probes passed.
- `node scripts/lint-migrations.mjs` — **Pass** — 87 migrations checked (76 strict, 11 legacy-applied).
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — 116 paths; job/application operations and schemas published; generated client updated.

## 12. Risks and considerations

- Business membership/representative check must use the existing membership model and business lane case, not a second status store.
- The same account may hold Hire and Offer; self-apply must be checked by account identity, not role.
- Application visibility is owner + applicant + scoped admin only; never expose to other professionals.
- Avoid client-side eligibility checks; every mutation re-checks capability inside the transaction.
- Job discovery uses the approved deterministic order keys; the completed-engagement input for jobs ties at zero and full read-time eligibility exclusions are integrated with the pure ranking engine in EP-03-013.
- Business profile creation/submission endpoints are outside this task; jobs consume existing `profile.businesses` rows and the `business` lane state.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-012.md` |
| **Blocked by** | — |
| **Notes** | Personal/business job lifecycle, job discovery, application draft/submit/withdraw and owner-only review delivered with domain/database transitions, audit declarations, ETag/If-Match, rate limits, RLS probes and OpenAPI/client; 1050 tests passed. |
