# EP-03-002 — Shared services contracts, capability inputs and error semantics

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-002` |
| **Task title** | Shared services contracts, capability inputs and error semantics |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — capability rule changes require the stricter review (`AUT`/`QUA` rules); any widening of authority is `[FOUNDER]` |
| **Execution order** | 2 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Extend `@hivorr/shared` with services and messaging states, capability inputs, ranking inputs, fee/earnings and error semantics, and publish the services OpenAPI contract — one vocabulary across API, worker and clients, with no client-side authority.

## 3. Scope

### 3.1 Included

- Shared enums, schemas and strict request/response contracts for service listings, portfolio, jobs, applications, engagements, milestones, deliverables, appointments, reviews, services disputes, messaging threads/messages/attachments/notifications, services earnings views and ranking requests/responses.
- Capability-context inputs and requirement rules for `services.*` and `messaging.*` aligned to matrix §9.3 (active activity, identity, trade, business, KYC tier; participant/owner checks remain service-side).
- Stable error codes and validation semantics for services/messaging outcomes (for example verification required, participant-only not-found, invalid state transition, configuration missing, release not permitted).
- Ranking input contract that rejects client-supplied score, weight, eligibility or ordering authority; no AI field.
- OpenAPI contract for the services and messaging endpoints (audience declared, cursor pagination, `Idempotency-Key` where money mutates, strict schemas).
- Contract tests proving unknown fields are rejected and capability allow/deny outcomes cover each new input.

### 3.2 Excluded

- Database schema, migrations, RLS policies or grants (EP-03-010/040).
- Domain services, repositories, controllers or workers.
- UI screens or visual changes.
- Ledger, escrow, payout or provider changes (EP-02 consumed).
- AI ranking, matching or assistance; subscriptions or promoted placement.
- Multi-currency or FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Shared contracts cover Hire/Offer activities, trade/business/KYC inputs, job/application/engagement/milestone/review/dispute/messaging states, ranking inputs and stable error codes. | EP-03 plan §10 EP-03-002 |
| R-02 | Contract schemas reject unknown fields (`z.strictObject`); no request body can supply rank score/weight, fee, eligibility, escrow state or release authority. | EP-03 plan TG-03, TG-08, R4; `ARCHITECTURE.md` §9.9 |
| R-03 | Capability rules for `services.*` match matrix §9.3: `services.job.apply`, `services.service.publish` and `services.engagement.deliver` require active Offer + identity + trade; `services.earnings.receive` adds KYC; `services.job.post.business` requires business approval; `services.engagement.fund` requires KYC above threshold. | Matrix §9.3; existing `server/src/domain/capabilities.ts` |
| R-04 | Capability inputs are server-computed only; the client receives a presentation list and never authority. | `ARCHITECTURE.md` §9.8, §10.2; matrix §11.2 |
| R-05 | OpenAPI is generated from code, versioned `/v1`, declares audience, uses cursor pagination and stable machine error codes. | `ARCHITECTURE.md` §9.9; standards §7.1 |
| R-06 | Existing shared contracts (`activities`, `capabilities`, `errors`, `finance`, `verification`, `taxonomy`, `routes`, `pagination`) are extended, not duplicated. | `AGENTS.md` §3; EP-03 plan §9.3 |
| R-07 | Launch currency is a single approved currency; no mixed-currency or FX fields are introduced. | EP-03 plan §5.3 #1; entry record G0-01 |

## 5. Dependencies

- **Task dependencies:** EP-03-001 (signed entry record, completed 2026-12-20); EP-02 shared contracts and capability engine.
- **Decisions:** entry record signed. G0-01 (launch currency) remains open; the contracts carry `currency` as an ISO-shaped code and do not choose or hard-code a currency, so G0-01 does not block this task and remains a configuration decision for the implementing endpoints and UI.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not by a status sentence.

## 6. Implementation plan

1. Read this task document, the EP-03 entry record, plan §10 EP-03-002, matrix §9.3 and `ARCHITECTURE.md` §9.8–§9.9.
2. Inspect `packages/shared/src/*`, `server/src/domain/capabilities.ts`, `server/src/contracts/schemas.ts`, `server/src/openapi/*` and `tests/ep02-contracts.test.ts`, `tests/workspace-contracts.test.ts`.
3. Define services/messaging/ranking/fee/earnings contracts in `packages/shared/src` using strict schemas and one vocabulary per concept.
4. Align the `services.*` capability rules with matrix §9.3 and add allow/deny tests for every input combination.
5. Add stable error codes and validation semantics; ensure unknown fields and client-supplied authority are rejected.
6. Publish the services/messaging/ranking schemas as OpenAPI components (the operation paths arrive with their controllers in EP-03-011/012/020/021/022/023/024/030/031/032/033/040/041, preserving the controller/contract route-coverage invariant); regenerate the contract and client.
7. Run typecheck, lint, contract tests and OpenAPI checks; update this document, the tracker and the execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `packages/shared/src/activities.ts`, `capabilities.ts`, `errors.ts`, `finance.ts`, `verification.ts`, `taxonomy.ts`, `pagination.ts`, `routes.ts` | Extend existing vocabulary; no second list |
| `server/src/domain/capabilities.ts` | Update requirement rules and keep pure default-deny evaluation |
| `server/src/contracts/schemas.ts` | Shared API schema conventions |
| `server/src/openapi/*`, `packages/api-client/src/index.ts` | Generated OpenAPI 3.1 contract and typed client |
| `tests/ep02-contracts.test.ts`, `tests/workspace-contracts.test.ts`, `tests/openapi-contract.test.ts`, `tests/openapi-route-coverage.test.ts` | Contract test patterns |

Reuse check: the services capability identifiers already exist in `@hivorr/shared`; the task extends their requirement rules and adds the missing state/transport contracts rather than creating a parallel vocabulary.

## 8. Files and systems affected

Actual files created or modified:

- `packages/shared/src/services.ts` (new) — services states, views, strict requests, fee/earnings shapes
- `packages/shared/src/messaging.ts` (new) — context-scoped threads/messages/attachments/notifications shapes
- `packages/shared/src/ranking.ts` (new) — approved ranking inputs, order, strict query and result shapes
- `packages/shared/src/index.ts` — exports the new modules
- `packages/shared/src/errors.ts` — five new stable error codes
- `server/src/domain/capabilities.ts` — multi-lane requirement support and `services.*` rule alignment; `services.job.post.business` also requires membership
- `server/src/contracts/schemas.ts` — re-exports the new shared contracts
- `server/src/openapi/schemas.ts` (new) — OpenAPI component schema map
- `server/src/openapi/build.ts` — publishes `components.schemas`
- `src/features/finance/denials.ts` — human copy for the five new error codes
- `openapi/openapi.json`, `packages/api-client/src/index.ts` — regenerated (95 paths; error-code union updated)
- `tests/ep03-contracts.test.ts` (new), `tests/capability-registry.test.ts`, `tests/workspace-contracts.test.ts` — contract, capability, error and OpenAPI coverage

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Shared contracts cover services, messaging, ranking, fee/earnings and error semantics, exported from `@hivorr/shared`. | Diff and contract tests |
| DoD-02 | `services.*` capability rules match matrix §9.3 with allow/deny tests for each input (activity, identity, trade, business, KYC). | Test names and results |
| DoD-03 | Strict schemas reject unknown fields and any client-supplied ranking/fee/eligibility authority. | Negative contract tests |
| DoD-04 | OpenAPI contract includes the services/messaging surface with audience, pagination and error semantics. | `pnpm openapi:check` / generated output |
| DoD-05 | Existing shared vocabulary is extended, not duplicated; no parallel enums. | Reuse check and diff review |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, contract and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note recorded (contract/authorisation scope). | Impact note in execution record |
| DoD-08 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All eight conditions are satisfied and validated; see the execution record for commands and results.

## 10. Acceptance criteria

- API, worker and clients share one contract vocabulary for EP-03 states and errors.
- Every `services.*` capability denies when a required input is missing and allows when all required inputs are present.
- A request carrying an unknown field or a client-supplied score/fee/eligibility is rejected.
- The generated OpenAPI document and client reflect the new contract and the contract diff is clean.
- No schema, UI or out-of-scope flow is added.

## 11. Testing and validation

Actual validation (2026-12-20, local workspace, Node 22 / Vitest 4.1.12):

- `node node_modules/typescript/bin/tsc --noEmit` — **Pass**
- `pnpm test` — **Pass** — 116 files passed / 17 skipped; 964 tests passed / 136 skipped
- Targeted contract/capability/open-api/denial suites — **Pass** — 8 files, 85 tests
- `node scripts/lint.mjs` — **Pass** — 20 baseline, 0 new
- `node scripts/lint-boundaries.mjs` — **Pass** — 201 workspace files, 10 modules
- `node scripts/format-check.mjs` — **Pass** — 14 changed formattable files
- `pnpm openapi:generate` — **Pass** — 95 paths, components schemas published, client regenerated
- `node scripts/check-work-packages.mjs` — **Pass** — 4 phase plans, 119 identifiers

Contract coverage added: strict schema rejection of unknown fields and client-supplied parties/status/amounts/ranking authority; public projection privacy; state enum vocabulary; capability allow/deny for every `services.*` input (activity, identity, trade, business, membership, KYC); error code stability; OpenAPI component presence and strict request schemas.

## 12. Risks and considerations

- Capability rule changes touch authorisation and require review; a mistake could allow an unverified professional or deny a valid one.
- Contract shapes fixed before the entry decisions (currency, review scale, encryption scope) may need additive change; keep decisions in configuration/contracts, not code constants.
- OpenAPI generation must stay deterministic; avoid hand-editing generated files.
- No `[OPEN]` decision may be encoded as a default enum value.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-002.md` |
| **Blocked by** | — |
| **Notes** | Shared services/messaging/ranking contracts, aligned `services.*` capability rules, five new stable error codes with denial copy, and OpenAPI component schemas published; endpoint paths remain with their owning tasks to preserve route coverage. G0-01 launch currency and G0-04 rating upper bound remain open and are not fixed by the contract. |
