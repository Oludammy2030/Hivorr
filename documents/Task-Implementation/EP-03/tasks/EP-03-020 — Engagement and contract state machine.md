# EP-03-020 — Engagement and contract state machine

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-020` |
| **Task title** | Engagement and contract state machine |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new contract/engagement domain, state machine and participant-only access |
| **Execution order** | 8 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Create an engagement/contract when a Client hires a professional from an application, with a server-owned state machine and participant-only access — exactly one requester and one provider, no self-engagement, illegal transitions rejected and every transition audited.

## 3. Scope

### 3.1 Included

- Engagement creation from an accepted application (or the plan's recorded hiring path): one `client_account_id` and one `professional_account_id`, distinct accounts; application and job must be consistent; ownership and no-self-engagement checked inside the transaction.
- Immutable contract terms/records referenced by the engagement (scope, price/currency, milestones/schedule representation per G0-02, release arrangement recorded per BD-D03); terms snapshot/versioning so later edits cannot rewrite the agreement.
- Server-owned engagement state machine validated in domain and constrained in the database; participant-only reads and mutations; non-party receives not-found semantics; scoped admin read only where authorised.
- Audit for creation and every transition; idempotency for creation; OpenAPI contract and generated client; RLS allow/deny; tests for two-party invariant, self-engagement, non-party access, illegal transitions and audit.

### 3.2 Excluded

- Milestones/deliverables workflow (EP-03-021); escrow funding/release (EP-03-030); fees/earnings (EP-03-031); reviews (EP-03-022); scheduling (EP-03-023); dispute flow (EP-03-032).
- Messaging (EP-03-040); notifications delivery (EP-03-041).
- UI (EP-03-052).
- Multi-party engagements, dispatch or splits (EP-04).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Exactly one requester and one provider; one account cannot be both parties to an engagement. | EP-03 plan TG-01, §10 EP-03-020; matrix §9.4 |
| R-02 | Only participants can read or mutate an engagement; a non-party receives not-found semantics. | EP-03 plan TG-01; matrix §11.4; database rules §12.7 |
| R-03 | Engagement states and transitions are validated in the service layer and constrained in the database; illegal transitions fail. | EP-03 plan TG-06; `ARCHITECTURE.md` §9.4 |
| R-04 | Contract terms are immutable/versioned references; later edits cannot silently change agreed terms. | EP-03 plan §10 EP-03-020 |
| R-05 | Creation and every transition write audit in the same transaction; idempotent creation replays the original result. | EP-03 plan TG-14, TG-16 |
| R-06 | Release/refund outcomes are not invented; the engagement exposes only states the approved decisions define. | EP-03 plan §3 objective 6; BD-D03 |
| R-07 | RLS enforces participant/party scoping with allow and deny probes. | EP-03 plan TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-010; EP-03-012.
- **Decisions:** entry record signed; G0-02 contracts/milestones; BD-D03 for release arrangements/states.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-020, matrix §9.4 and the entry record.
2. Inspect services schema from EP-03-010, job/application services from EP-03-012, audit/idempotency helpers and state-machine patterns.
3. Define the engagement states/transitions permitted by the recorded decisions; do not invent release/refund states.
4. Implement domain state machine, repository and service with participant/ownership checks inside the transaction and immutable terms snapshot.
5. Add controller endpoints, OpenAPI contract, generated client, audit events and idempotent creation.
6. Add tests: hire from application allow/deny, self-engagement blocked, third-party not-found, illegal transition rejection, terms immutability, audit coverage, idempotent replay, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/*` (EP-03-010/012) | Schema, job/application domain |
| `server/src/modules/platform/audit.ts`, `idempotency.ts` | Audit and idempotency |
| `server/src/common/errors.ts` | Stable error codes and not-found semantics |
| `server/src/modules/profile/verification.service.ts` | Provider approval input |
| `tests/services-jobs*.test.ts` | Test patterns |

Reuse check: no engagement implementation exists; reuse schema constraints, audit, idempotency and capability foundations.

## 8. Files and systems affected

- `server/src/modules/services/*` (engagement domain, service, repository)
- `server/src/api/services-engagements.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if a forward-only schema amendment is required
- `tests/services-engagements*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Engagement creation requires a valid application/job and produces exactly one client and one professional, distinct accounts. | Service/DB tests |
| DoD-02 | Self-engagement is blocked in service and database; a third party cannot be added. | Deny tests and probes |
| DoD-03 | Non-party reads/mutations return not-found; RLS allow/deny probes pass. | Deny tests and probes |
| DoD-04 | Engagement transitions are validated and constrained; illegal transitions fail. | Tests and probes |
| DoD-05 | Contract terms are immutable/versioned; creation/transition audit is emitted in-transaction; replay is idempotent. | Tests and audit coverage |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and threat analysis recorded. | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All eight conditions are satisfied and validated; see `execution-records/EP-03-020.md`.

## 10. Acceptance criteria

- A Client hires a professional from an application and exactly one engagement with two distinct parties exists.
- An account cannot create an engagement with itself; a third party cannot be attached.
- A non-party cannot read the engagement and receives not-found.
- Illegal state transitions fail in both service and database.
- Terms are preserved as agreed and cannot be silently rewritten.

## 11. Testing and validation

Actual validation (2026-12-20, local PostgreSQL 17.12 container `hivorr-pg17`):

- `pnpm vitest run tests/services-engagements-service.test.ts tests/services-engagements-api.test.ts tests/ep03-contracts.test.ts tests/audit-coverage.test.ts tests/openapi-route-coverage.test.ts tests/module-boundaries.test.ts tests/services-ranking.test.ts` — **Pass** — 7 files, 60 tests.
- `pnpm test` — **Pass** — 126 files passed / 17 skipped; 1086 tests passed / 136 skipped.
- `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres node scripts/test-db-migrations.mjs` — **Pass** — all 91 migrations applied; terms immutability, column-privilege deny and non-party engagement update probes passed.
- `node scripts/lint-migrations.mjs` — **Pass** — 91 migrations checked (80 strict, 11 legacy-applied).
- `supabase/schema-baseline.txt` — regenerated from a freshly migrated database.
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — 119 paths; generated client updated.

## 12. Risks and considerations

- Engagement state space must match only approved decisions; undecided release/refund/cancellation transitions remain disabled.
- Participant checks must use account identity and party columns, not derived roles.
- Contract terms may contain personal/commercial data; apply minimisation and private access rules.
- Hiring flow must not allow an application from another job or a withdrawn application.
- Funded activation/completion/dispute transitions are exposed only through the service state machine for later tasks; no controller can bypass escrow funding, milestones or dispute policy.
- Concurrent different-key hire for the same accepted application relies on the unique application constraint and returns `CONFLICT` to the loser.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-020.md` |
| **Blocked by** | — |
| **Notes** | Hire from accepted application, immutable versioned terms snapshot, G0-02 milestone schedule, participant-only reads/mutations, idempotent creation, engagement state machine, audit declarations, forward-only terms migration, schema baseline, PostgreSQL 17 probes and OpenAPI/client; 1086 tests passed. |
