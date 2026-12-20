# EP-03-011 — Service listing, discovery and search

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-011` |
| **Task title** | Service listing, discovery and search |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new endpoints, capability enforcement and public projection |
| **Execution order** | 5 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Let an approved professional create, draft, publish and manage service listings and portfolio projections, and expose public discovery/search with cursor pagination — without granting publish authority before trade approval.

## 3. Scope

### 3.1 Included

- Services module listing service and endpoints: create draft, edit draft, publish, unpublish/pause, archive/delete draft; ownership checked in the transaction.
- Drafts allowed before verification; `services.service.publish` requires active Offer (`services.offer`), identity lane approved and trade lane approved (matrix §9.3); an unverified professional cannot publish.
- Public discovery/search endpoints returning public projections only (no private account, legal name, evidence, payout or internal fields); server-side filters by taxonomy/category/profession, text query and documented filters; cursor pagination with stable ordering; deterministic ordering contract supplied by EP-03-003/013.
- ETag/`If-Match` where competing editors apply; audit for every mutation; RLS allow/deny; OpenAPI contract and generated client; tests for allow/deny and public projection.

### 3.2 Excluded

- Job posting/applications (EP-03-012); ranking engine implementation (EP-03-013) — discovery uses the documented deterministic order and integrates the engine when available.
- Full portfolio management (EP-03-024) — this task exposes the portfolio projection on listings; EP-03-024 owns portfolio maintenance.
- Messaging, contracts, milestones, escrow, reviews, UI.
- Any Buy/Sell/Errand/logistics listing.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Drafts may exist before approval; publish requires active Offer + identity approved + trade approved. | EP-03 plan §10 EP-03-011; matrix §9.3 |
| R-02 | Public projections expose no private data; public search is server-side and cursor-paginated with stable ordering. | EP-03 plan TG-04; `ARCHITECTURE.md` §9.9; standards §8.3 |
| R-03 | Only the owning professional can mutate a listing; another account receives not-found semantics. | Matrix §11.4; `ARCHITECTURE.md` §10.2 |
| R-04 | Every listing mutation writes audit in the same transaction; a missing event fails a test. | EP-03 plan TG-14; `ARCHITECTURE.md` §9.3 |
| R-05 | No client-supplied rank/score/weight or eligibility claim is accepted; ordering uses documented server inputs. | EP-03 plan TG-03, R4 |
| R-06 | Endpoints are documented in OpenAPI with audience, pagination and stable error codes; contract tests pass. | EP-03 plan TG-04; `ARCHITECTURE.md` §9.9 |
| R-07 | RLS denies a non-owner read/write of private fields and enforces public projection rules. | EP-03 plan TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-010; EP-03-002.
- **Decisions:** entry record signed; G0-01 launch currency; G0-07 screen composition is not required for API.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-011, matrix §9.3 and the entry record.
2. Inspect the services module boundary, shared contracts from EP-03-002, profile verification service, taxonomy read contract, audit/idempotency helpers and existing controller patterns.
3. Implement listing domain (states, transitions, publish gate), repository and service with ownership checks inside the transaction.
4. Implement public projection queries and search filters with cursor pagination; ensure no private columns are selected; wire deterministic ordering.
5. Add controller endpoints, OpenAPI annotations/contract, generated client, audit events and rate limits.
6. Add tests: draft/publish allow/deny (unverified/identity-missing/trade-missing), ownership not-found, public projection field allowlist, pagination stability, unknown-field rejection, audit coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/index.ts` | Module boundary to implement |
| `server/src/modules/profile/verification.service.ts` | Lane state inputs (read via public interface) |
| `server/src/modules/platform/taxonomy.ts` | Taxonomy read contract for profession/category binding |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/modules/platform/idempotency.ts` | Idempotency where mutations require it |
| `server/src/common/pagination.ts` | Cursor pagination helper |
| `server/src/api/*.controller.ts` | Controller/OpenAPI patterns |
| `tests/enforcement.test.ts`, `tests/verification.test.ts` | Allow/deny test patterns |

Reuse check: services module is an empty boundary; no listing code exists. Reuse shared capability computation, audit, pagination and taxonomy contracts.

## 8. Files and systems affected

- `server/src/modules/services/*` (domain, service, repository)
- `server/src/api/services-listing.controller.ts` (new)
- `packages/shared/src/services.ts`, `server/src/contracts/schemas.ts`, `server/src/openapi/*`, `openapi/openapi.json`, `packages/api-client/src/index.ts`
- `supabase/migrations/*` only if EP-03-010 schema needs a forward-only amendment
- `tests/services-listing*.test.ts`, `scripts/test-db-migrations.mjs` probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Draft create/edit works for an active Offer account; publish is denied without identity+trade approval and allowed when all requirements are met. | Service and API tests |
| DoD-02 | Public discovery/search returns only public projections, is server-side, cursor-paginated and contract-tested. | Tests and OpenAPI |
| DoD-03 | Non-owner mutation returns not-found; no private field leaks. | Deny tests and RLS probes |
| DoD-04 | Every mutation emits declared in-transaction audit; unknown fields/client authority rejected. | Audit coverage and contract tests |
| DoD-05 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-06 | Audit-readiness impact note and threat analysis recorded (personal data, public projection, authorisation). | Impact note |
| DoD-07 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All seven conditions are satisfied and validated; see `execution-records/EP-03-011.md`.

## 10. Acceptance criteria

- An unverified professional can save a private draft but cannot publish or appear publicly.
- A trade-approved professional with active Offer and identity approval publishes and appears in discovery.
- Search returns a stable cursor-paginated page of public projections; no private data appears in the response.
- Another account cannot read or modify a private draft; the API returns not-found.
- OpenAPI documents the endpoints and the contract diff is clean.

## 11. Testing and validation

Actual validation (2026-12-20, local PostgreSQL 17.12 container `hivorr-pg17`):

- `pnpm vitest run tests/services-listing-service.test.ts tests/services-listing-api.test.ts tests/ep03-contracts.test.ts tests/audit-coverage.test.ts tests/openapi-route-coverage.test.ts tests/module-boundaries.test.ts` — **Pass** — 6 files, 59 tests.
- `pnpm test` — **Pass** — 119 files passed / 17 skipped; 1006 tests passed / 136 skipped.
- `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres node scripts/test-db-migrations.mjs` — **Pass** — all 87 migrations applied; services schema probes, RLS allow/deny probes and the `services.public_completed_engagement_count` privilege/count probe passed.
- `node scripts/lint-migrations.mjs` — **Pass** — 87 migrations checked (76 strict, 11 legacy-applied).
- `supabase/schema-baseline.txt` — regenerated from a freshly migrated database.
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — 101 paths; services listing operations and schemas published; generated client updated.

## 12. Risks and considerations

- Public projection must be explicit allowlist, not `select *` with redaction.
- Publish gate depends on capability rules fixed in EP-03-002; verify both service check and capability evaluation.
- Search ordering before EP-03-013 lands must follow the approved specification, not a temporary random order.
- Rate limits on public search must follow standards §7.3 without introducing a new dependency.
- `available` is server-owned; the EP-03-010 listing schema has no availability column, so published listings currently carry `available = true`. Full read-time eligibility exclusions (`ACCOUNT_INACTIVE`, `ACTIVITY_INACTIVE`, identity/trade lanes) are integrated with the pure ranking engine in EP-03-013; EP-03-011 enforces the publish gate, published-only visibility, self-record exclusion and the approved order keys.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-011.md` |
| **Blocked by** | — |
| **Notes** | G0-01 decided NGN only 2026-12-20; listing service, controller, OpenAPI/client, audit declarations, ETag/If-Match, deterministic cursor search, public projection allowlist, forward-only engagement-count helper and PostgreSQL 17 probes delivered. |
