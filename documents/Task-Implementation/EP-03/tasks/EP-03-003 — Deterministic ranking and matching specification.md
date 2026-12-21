# EP-03-003 — Deterministic ranking and matching specification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-003` |
| **Task title** | Deterministic ranking and matching specification |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — specification; any rule that affects who is discovered or engaged is reviewed by the architect and recorded |
| **Execution order** | 3 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Document the ranking and matching inputs, ordering, tie-breakers and exclusions, and define the pure deterministic engine contract so discovery is defensible and testable without AI or client-supplied scoring.

## 3. Scope

### 3.1 Included

- A written specification (inputs, ordering, tie-breakers, exclusions, versioning, determinism and auditability) for discovering professionals/services and open work/jobs.
- An approved input list restricted to server-controlled data: activity/lane approval state, listing/job publication state, taxonomy category/profession binding, aggregate rating and completed engagement counts, availability, recency and other documented server fields.
- Deterministic tie-breaker rules ending in a stable unique key.
- Explicit exclusions: unapproved/unverified/inactive/suspended accounts, unpublished/draft listings or jobs, the caller's own listing/job (no self-dealing), out-of-scope activities, and records lacking required approval.
- A fixture set that proves identical inputs produce an identical ordered result; a pure engine contract signature and versioning rule.
- No AI, no paid promotion, no client-supplied score/weight/eligibility.

### 3.2 Excluded

- Engine implementation (EP-03-013) and search/listing endpoints (EP-03-011/012).
- Database schema (EP-03-010).
- Any machine learning model, provider call or automated decision.
- Paid placement, advertising or subscriptions.
- Geo-radius/map matching (no geo provider; out of scope for EP-03).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Inputs, ordering, tie-breakers and exclusions are documented and approved before implementation. | EP-03 plan §1, §5.3 #5; EES §6.6 |
| R-02 | The same approved inputs always produce the same ordered result; a stable unique key closes every tie. | EP-03 plan TG-03 |
| R-03 | No client-supplied score, weight, eligibility claim or ordering parameter is accepted. | EP-03 plan TG-03, R4 |
| R-04 | No AI, model call, paid promotion or advertising influences ranking. | EP-03 plan §5.2; `AGENTS.md` Rule 1 |
| R-05 | Unapproved, inactive, suspended, unpublished or out-of-scope profiles/listings/jobs are excluded. | EP-03 plan §10 EP-03-013 |
| R-06 | The specification is versioned and includes a fixture set covering ties, exclusions and replay. | EP-03 plan §10 EP-03-003 |

## 5. Dependencies

- **Task dependencies:** EP-03-001 (completed 2026-12-20); EP-03-002 (completed 2026-12-20).
- **Entry condition:** ranking engine inputs documented and free of client-supplied authority (entry record B-04) — **closed 2026-12-20**; approved inputs and ordering recorded in `EP-03-ENTRY-RECORD.md` §3.1 and §4A.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, the EP-03 entry record (proposed ranking inputs), plan §10 EP-03-003 and matrix §9.3.
2. Inspect existing taxonomy read contracts, capability computation, verification lane states and finance/review read models that can supply approved inputs.
3. Write the ranking specification: purpose, scope, inputs and their sources, ordering, tie-breakers, exclusions, version field and change process.
4. Confirm with the architect that every input is server-controlled and no client authority or AI is present; record approval.
5. Build the fixture set (normal ordering, ties, each exclusion, empty result, replay) and define the pure engine contract signature.
6. Run fixture determinism checks against the contract expectations; update this document, tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `packages/shared/src/taxonomy.ts` | Profession/category identifiers for matching |
| `packages/shared/src/verification.ts` | Lane states and KYC tiers used as eligibility inputs |
| `packages/shared/src/capabilities.ts`, `server/src/domain/capabilities.ts` | Server-computed capability inputs; no client trust |
| `server/src/modules/platform/taxonomy.ts` | Taxonomy read contract |
| `server/src/modules/profile/verification.service.ts` | Lane state source |
| `documents/Task-Implementation/EP-03/execution-records/EP-03-001.md` (via entry record §4) | Proposed input list awaiting approval |

Reuse check: no ranking specification or engine exists in the repository; the task creates the specification only, reusing existing contract vocabulary.

## 8. Files and systems affected

Actual files created or modified:

- `documents/Engineering-Execution/EP-03-RANKING-SPECIFICATION.md` (new) — approved inputs, filters, exclusions, order, engine contract, determinism, change control
- `packages/shared/src/ranking.ts` — exclusion reason vocabulary, optional `skills`/`locationText` query filters, `RankingEngineInput` contract
- `server/src/contracts/schemas.ts`, `server/src/openapi/schemas.ts`, `openapi/openapi.json`, `packages/api-client/src/index.ts` — re-export and OpenAPI component publication of `RankingExclusionReason` and `RankingEngineInput` (regenerated)
- `tests/fixtures/ep03-ranking/fixtures.json` (new) — approved fixture set
- `tests/ep03-ranking-spec.test.ts` (new) — fixture validation and determinism checks
- `documents/Task-Implementation/EP-03/tasks/EP-03-003 — Deterministic ranking and matching specification.md` and `execution-records/EP-03-003.md`

No production ranking engine, endpoints, database schema or UI were added; the engine is EP-03-013.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Specification names every approved input, its server source and why it is not client-supplied. | Specification document |
| DoD-02 | Ordering, tie-breakers (ending in a stable unique key) and exclusions are explicit and testable. | Specification document |
| DoD-03 | Fixture set proves identical inputs produce identical order and covers ties, exclusions and replay. | Fixture files and validation output |
| DoD-04 | Approval by the founder/architect is recorded; no `[OPEN]` input is assumed. | Approval note in execution record |
| DoD-05 | No AI, paid promotion, client score/weight or geo matching is present. | Review of specification |
| DoD-06 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All six conditions are satisfied and validated; see `execution-records/EP-03-003.md`.

## 10. Acceptance criteria

- A third party can implement the engine from the specification alone and obtain the same ordered result for the same inputs.
- Every exclusion has a named rule and a fixture.
- No input depends on a request body or client-computed value.
- The specification states what it deliberately does not do (AI, paid placement, geo).

## 11. Testing and validation

Actual validation (2026-12-20, local workspace):

- `tests/ep03-ranking-spec.test.ts` — **Pass** — 9 tests: metadata/version/order vocabulary; strict query rejecting client authority and accepting `skills`/`locationText`; each fixture matches approved order and exclusions; reversed/shuffled input replay produces identical results; every exclusion and match-filter reason is covered.
- `tests/ep03-contracts.test.ts`, `openapi-contract`, `workspace-contracts`, `work-package-governance` — **Pass** — 66 tests across 5 files.
- `pnpm test` — **Pass** — 117 files passed / 17 skipped; 973 tests passed / 136 skipped.
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — regenerated with `RankingExclusionReason` and `RankingEngineInput` components.

Fixture coverage: 5 fixtures covering all six ordering keys, UUID tie-break, every eligibility exclusion, skills/location filters, jobs kind rules and replay from reversed/shuffled input.

## 12. Risks and considerations

- The proposed input set in the entry record is not an approval; implementation must wait for a recorded decision.
- Rating aggregates depend on review semantics (G0-04); if unavailable at launch, the input must be omitted explicitly, not faked.
- Inputs derived from mutable data must be captured consistently at query time so pagination is stable.
- Adding an input later changes ordering; version the specification and require review.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-003.md` |
| **Blocked by** | — |
| **Notes** | Specification `ep03-v1` published with approved inputs, exclusions, filters and ordering; fixture set and deterministic validation pass. The production engine is implemented by EP-03-013. |
