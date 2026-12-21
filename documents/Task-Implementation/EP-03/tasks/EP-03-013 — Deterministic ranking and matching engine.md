# EP-03-013 — Deterministic ranking and matching engine

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-013` |
| **Task title** | Deterministic ranking and matching engine |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — deterministic discovery behaviour; no AI, no client authority |
| **Execution order** | 7 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Implement the pure server-side ranking and matching engine for discovering professionals/services and open work, turning the approved ranking specification into deterministic, testable behaviour without AI or client authority.

## 3. Scope

### 3.1 Included

- A pure, framework-free engine implementing the approved EP-03-003 specification: typed inputs, ordering, tie-breakers (ending in a stable unique key), exclusions and version.
- Integration into the discovery/search endpoints from EP-03-011 and job discovery from EP-03-012 using only server-loaded inputs.
- Exclusion of unapproved/inactive/suspended profiles, unpublished listings/jobs, out-of-scope activities and the caller's own records where required.
- Tests for ties, every exclusion, deterministic replay, unknown/extra input rejection, and a test proving no client-supplied score/weight/eligibility is accepted.
- Auditability: ranking version recorded where useful for diagnostics; no model call or paid placement.

### 3.2 Excluded

- Writing the specification (EP-03-003).
- Listing/job CRUD and endpoints (EP-03-011/012).
- AI, machine learning, model providers or automated decisions.
- Paid promotion, advertising, subscriptions or featured placement.
- Geo-radius/map matching (no geo provider; out of scope for EP-03).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | The engine uses only documented server inputs and tie-breakers from the approved specification. | EP-03 plan §10 EP-03-013, TG-03 |
| R-02 | Identical inputs produce an identical ordered result; ties resolve deterministically by a stable unique key. | EP-03 plan TG-03 |
| R-03 | Unapproved, inactive, suspended, unpublished and out-of-scope profiles/jobs are excluded. | EP-03 plan §10 EP-03-013 |
| R-04 | No client-supplied score, weight, eligibility claim or ordering parameter is accepted; no AI is called. | EP-03 plan TG-03, R4; `AGENTS.md` Rule 1 |
| R-05 | Cursor pagination remains stable under the deterministic order. | EP-03 plan TG-04; `ARCHITECTURE.md` §9.9 |
| R-06 | Tests cover ties, exclusions and deterministic replay. | EP-03 plan §10 EP-03-013 |

## 5. Dependencies

- **Task dependencies:** EP-03-003; EP-03-010; EP-03-011; EP-03-012.
- **Decisions:** entry record signed; approved ranking specification (B-04); G0-04 review semantics if rating is an input.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, the approved ranking specification, plan §10 EP-03-013 and the discovery/job contracts.
2. Inspect the listing/job repositories and read models that supply approved inputs.
3. Implement the pure engine as a deterministic function with typed input/output, documented version and no I/O.
4. Integrate the engine into discovery/search and job listing queries without accepting any client ranking parameter.
5. Add fixture-driven tests: ties, each exclusion, replay, empty result, pagination stability, rejection of client-supplied authority.
6. Run typecheck, lint, tests, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Engineering-Execution/EP-03-RANKING-SPECIFICATION.md` (EP-03-003) | Approved inputs, order, tie-breakers, exclusions |
| `server/src/modules/services/*` (EP-03-011/012) | Listing/job repositories and projections |
| `server/src/domain/capabilities.ts` | Server-computed eligibility inputs |
| `packages/shared/src/ranking.ts` (EP-03-002) | Shared ranking contract |
| `tests/fixtures/ep03-ranking/*` (EP-03-003) | Determinism fixtures |

Reuse check: no ranking engine exists; the task creates a pure engine and reuses shared ranking contracts and existing read models.

## 8. Files and systems affected

- `server/src/modules/services/ranking.ts` (pure engine)
- `server/src/modules/services/*` discovery/job query integration
- `tests/services-ranking.test.ts`, `tests/services-ranking-replay.test.ts`
- `packages/shared/src/ranking.ts` only if contract adjustment is approved

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Pure engine implements the approved specification exactly; no I/O, no AI, no randomness. | Code review and tests |
| DoD-02 | Identical inputs produce identical ordered results; tie fixtures resolve by the documented tie-breakers. | Replay and tie tests |
| DoD-03 | Every exclusion is proven by a test; unapproved/inactive/unpublished records never appear. | Exclusion tests |
| DoD-04 | Client-supplied score/weight/eligibility/order is rejected and never influences output. | Negative contract tests |
| DoD-05 | Discovery/search integration uses the engine and preserves stable cursor pagination. | API tests |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All seven conditions are satisfied and validated; see `execution-records/EP-03-013.md`.

## 10. Acceptance criteria

- Running the engine twice on the same approved inputs returns the same ordered list.
- Changing a client-supplied score/weight has no effect; adding an unknown field is rejected.
- Unapproved professionals, unpublished listings and inactive jobs never appear.
- Ties resolve consistently across runs and pagination pages.

## 11. Testing and validation

Actual validation (2026-12-20, local PostgreSQL 17.12 container `hivorr-pg17`):

- `pnpm vitest run tests/services-ranking.test.ts tests/services-ranking-replay.test.ts tests/services-listing-service.test.ts tests/services-jobs-service.test.ts tests/services-applications-service.test.ts tests/services-jobs-api.test.ts tests/services-listing-api.test.ts tests/module-boundaries.test.ts tests/ep03-contracts.test.ts` — **Pass** — 9 files, 113 tests.
- `pnpm test` — **Pass** — 124 files passed / 17 skipped; 1068 tests passed / 136 skipped.
- `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres node scripts/test-db-migrations.mjs` — **Pass** — all 90 migrations applied; lookup function privilege/behaviour probes and existing services RLS probes passed.
- `node scripts/lint-migrations.mjs` — **Pass** — 90 migrations checked (79 strict, 11 legacy-applied).
- `supabase/schema-baseline.txt` — regenerated from a freshly migrated database.
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — 116 paths; search descriptions updated; generated client current.

## 12. Risks and considerations

- Any drift from the approved specification is a defect; keep the specification version alongside the engine.
- Inputs must be captured consistently at query time so pages do not duplicate or skip records.
- No hidden weighting or tie-breaker may be added without review.
- If rating is an input, EP-03-022 must be complete or the input explicitly omitted per the specification.
- Discovery loads a bounded 500-candidate window per the ranking contract; larger datasets need a scalable candidate loader later.
- `available` is true for public listings/jobs and `expiresAt` is null because the schema has no such columns; the engine implements both inputs for future schema support.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-013.md` |
| **Blocked by** | — |
| **Notes** | Pure `ep03-v1` engine (`prepare`/`rank`), shared keyset cursor, module eligibility read-model lookups, listing and job discovery integration, three forward-only migrations, schema baseline regeneration, PostgreSQL 17 probes, fixture/replay/integration tests; 1068 tests passed. |
