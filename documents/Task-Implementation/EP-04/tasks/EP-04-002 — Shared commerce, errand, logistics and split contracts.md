# EP-04-002 — Shared commerce, errand, logistics and split contracts

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-002` |
| **Task title** | Shared commerce, errand, logistics and split contracts |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new shared contracts and capability-rule alignment; any widening of authority is `[FOUNDER]` |
| **Execution order** | 2 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Extend `@hivorr/shared` with the commerce, errand, logistics, dispatch, delivery, rating, analytics
and multi-payee split vocabulary, capability inputs and stable error semantics, and publish the
EP-04 OpenAPI component schemas — one contract across API, worker and clients, with no
client-supplied authority.

## 3. Scope

### 3.1 Included

- Shared states and strict request/response schemas for stores, products, taxonomy bindings, product
  media, inventory, carts, cart items, orders, order items, fulfilments, invoices/references, seller
  earnings, merchant analytics, buyer/seller/rider ratings, errand requests, logistics provider
  profile/service area/transport/availability, shared request-pool projections, dispatch
  assignments, delivery legs, multi-stop stops, tracking events, proof-of-delivery metadata, rider
  performance, fee configuration and split breakdown.
- Three-party boundary fields: exactly one buyer/requester, one seller/provider-payee and one
  rider/logistics provider account per order/errand, distinct accounts; one payment; no fourth party.
- Capability-context inputs and requirement rules for `market.*`, `errands.*` and `logistics.*`
  aligned to matrix §9.3, D-04-02 and TG-03, including KYC-above-threshold placement handling and
  logistics lane + identity + KYC `tier_1`+ for dispatch visibility/acceptance.
- Stable error codes and validation semantics for EP-04 outcomes (for example self-dealing,
  configuration missing, geo provider unavailable, dispatch unavailable, payee not eligible,
  order/errand not cancellable, stop out of order, delivery/errand state invalid) with denial copy.
- Dispatch, fee and split input contracts that reject any client-supplied price, fee, distance,
  weight, eligibility, payout, score, weight or ordering authority; NGN only (`D-04-08`).
- OpenAPI component schemas for the EP-04 vocabulary; operation paths arrive with the owning
  controllers so the controller/contract route-coverage invariant stays intact.
- Contract tests proving strict rejection of unknown fields and client authority, capability
  allow/deny for every new input, error-code stability and OpenAPI component presence.

### 3.2 Excluded

- Database schema, migrations, RLS policies or grants (`EP-04-010`, `014`, `015`, `030`, `031`).
- Domain services, repositories, controllers, workers or integrations.
- UI screens, tokens or visual changes (`EP-04-050`–`054`).
- Rebuilding EP-02/EP-03 ledger, escrow, verification, taxonomy, messaging or admin contracts.
- AI ranking/matching/pricing/moderation; paid promotion; multi-currency or FX.
- Routing optimisation, fleet planning or external logistics API (EP-05).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Contracts cover Buy/Sell/Errand/Logistics activities, seller/logistics/KYC inputs, store/product/cart/order/fulfilment/errand/assignment/delivery/rating/analytics states, dispatch inputs, fee/split inputs and stable error codes. | EP-04 plan §10 EP-04-002, TG-01–TG-17 |
| R-02 | Strict schemas (`z.strictObject`) reject unknown fields and any client-supplied price, fee, distance, weight, eligibility, payout amount, score, weight, ranking or amount authority. | EP-04 plan TG-04, TG-09, R6; `ARCHITECTURE.md` §9.9 |
| R-03 | `market.*`, `errands.*` and `logistics.*` capability rules match matrix §9.3 as qualified by D-04-02: `market.product.draft` activity only; publish/inventory/fulfil/invoice require seller lane; seller earnings add KYC; errand create/cancel/track activity only; pool browse activity only but dispatch/assignment projection requires identity + logistics lane + KYC; accept requires activity + identity + logistics lane + KYC; progress/complete require logistics lane; logistics earnings add KYC. | Matrix §9.3; D-04-02; EP-04 plan TG-03 |
| R-04 | Capability inputs remain server-computed; clients receive presentation capabilities only and never authority. | `ARCHITECTURE.md` §9.8; `AGENTS.md` Rule 4 |
| R-05 | Launch currency is NGN only; contracts reject any other currency and introduce no conversion/FX field. | D-04-08; EP-04 plan §5.3 |
| R-06 | Existing shared vocabulary (`activities`, `capabilities`, `errors`, `finance`, `messaging`, `pagination`, `routes`, `taxonomy`, `verification`) is extended, not duplicated. | `AGENTS.md` §3; EP-04 plan §9.3 |
| R-07 | OpenAPI 3.1 component schemas are published from code and the generated client is regenerated; no hand-edited contract. | `ARCHITECTURE.md` §9.9; standards §7.1 |
| R-08 | Audit-readiness impact note prepared before implementation, with R3/R4 controls classified and no R1/R2 obligation asserted. | Standards §19.2–§19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-001` (signed entry record); EP-03 shared contracts (`services.ts`,
  `messaging.ts`, `ranking.ts`), EP-02 shared contracts (`finance.ts`, `verification.ts`,
  `taxonomy.ts`) and existing capability engine.
- **Decisions:** entry record records D-04-01–D-04-08. G0-10 cancellation boundary affects service
  behaviour, not the order/errand state vocabulary fixed by D-04-06; G0-01 rating semantics may
  affect rating contract details and must be recorded before rating-specific fields are finalised
  (the rating shape can remain minimal/generic until G0-01).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, the EP-04 plan §3–§5 and §10 EP-04-002, the entry record, matrix §9.3,
   and `ARCHITECTURE.md` §9.8–§9.9.
2. Inspect `packages/shared/src/*`, `server/src/domain/capabilities.ts`,
   `server/src/contracts/schemas.ts`, `server/src/openapi/*`, `tests/ep03-contracts.test.ts`,
   `tests/workspace-contracts.test.ts` and `tests/capability-registry.test.ts`.
3. Define `market.ts`, `errands.ts`, `logistics.ts` and `geo.ts` (or dispatch module) with state
   vocabularies, strict requests, views and explicit public projections.
4. Extend `finance.ts` with effective-dated fee/split configuration shapes and breakdown views
   (gross, seller commission, seller payout, delivery fee, rider payout, platform delivery margin,
   platform fee, buyer payment) without duplicating ledger/escrow contracts.
5. Extend `errors.ts` with the stable EP-04 error codes and add human denial copy in
   `packages/shared/src/denials.ts`.
6. Align `server/src/domain/capabilities.ts` requirement rules with matrix §9.3 and D-04-02; add
   allow/deny tests for every input (activity, identity, seller/logistics lane, KYC, threshold).
7. Publish component schemas via `server/src/openapi/schemas.ts` and `build.ts`; regenerate
   OpenAPI and the client; leave operation paths to owning controllers.
8. Add contract tests; run typecheck, lint, tests, OpenAPI check and docs check; update task doc,
   tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `packages/shared/src/activities.ts`, `capabilities.ts`, `errors.ts`, `finance.ts`, `messaging.ts`, `pagination.ts`, `routes.ts`, `taxonomy.ts`, `verification.ts` | Extend existing vocabulary; no second list |
| `server/src/domain/capabilities.ts` | Update requirement rules; keep pure default-deny evaluation |
| `server/src/contracts/schemas.ts` | Re-export new shared schemas |
| `server/src/openapi/schemas.ts`, `build.ts`, `packages/api-client/src/index.ts` | Generated OpenAPI 3.1 contract and typed client |
| `packages/shared/src/denials.ts` | Denial copy for new error codes |
| `tests/ep03-contracts.test.ts`, `tests/workspace-contracts.test.ts`, `tests/capability-registry.test.ts`, `tests/openapi-contract.test.ts` | Contract test patterns |

Reuse check: the market/errands/logistics capability identifiers already exist in `@hivorr/shared`
and the matrix; the task extends requirement rules and adds missing state/transport contracts
rather than inventing parallel enums. Finance money/escrow/currency schemas are reused.

## 8. Files and systems affected

- `packages/shared/src/market.ts` (new) — stores, products, media, inventory, carts, orders,
  fulfilments, invoices, ratings, analytics, fee/split views.
- `packages/shared/src/errands.ts` (new) — errand request states and strict requests/views.
- `packages/shared/src/logistics.ts` (new) — provider profile, service area, availability, shared
  pool projection, assignment, delivery legs, stops, tracking events, proof-of-delivery metadata,
  rider performance.
- `packages/shared/src/geo.ts` (new) — `GeoProvider` contract inputs/results used by consumers.
- `packages/shared/src/finance.ts` — additive fee/split configuration and breakdown contracts.
- `packages/shared/src/errors.ts`, `packages/shared/src/index.ts`.
- `server/src/domain/capabilities.ts` — rule alignment.
- `server/src/contracts/schemas.ts`, `server/src/openapi/schemas.ts`, `server/src/openapi/build.ts`.
- `packages/shared/src/denials.ts`.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/ep04-contracts.test.ts` (new) and existing capability/contract test updates.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Shared contracts cover commerce, errands, logistics, dispatch, delivery, ratings, analytics, geo and split vocabulary, exported from `@hivorr/shared`. | Diff and contract tests |
| DoD-02 | Capability rules for `market.*`, `errands.*`, `logistics.*` match matrix §9.3 and D-04-02 with allow/deny tests for each input. | Test names and results |
| DoD-03 | Strict schemas reject unknown fields and any client-supplied fee, price, distance, weight, eligibility, payout, score or ordering authority. | Negative contract tests |
| DoD-04 | NGN-only currency contract rejects non-NGN values. | Contract tests |
| DoD-05 | Stable error codes with denial copy are registered and tested for stability. | Error tests |
| DoD-06 | OpenAPI component schemas published and generated client regenerated deterministically. | `pnpm openapi:check` and diff |
| DoD-07 | Existing shared vocabulary extended, not duplicated; no DB, endpoints or UI added. | Reuse check and diff review |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, contract and OpenAPI gates pass; audit-readiness impact note recorded. | Command output and impact note |
| DoD-09 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All nine conditions satisfied; contract, capability, error,
OpenAPI, full tests and gates passed; see `execution-records/EP-04-002.md` §5. Task is
`COMPLETED`.

## 10. Acceptance criteria

- API, worker and clients share one vocabulary for EP-04 activities, states, requests and errors.
- Each `market.*`, `errands.*` and `logistics.*` capability denies when a required input is missing
  and allows when all required inputs are present; no client request can grant authority.
- Requests carrying unknown fields or client-supplied price/fee/distance/weight/eligibility/payout/
  score/ordering fields are rejected.
- The generated OpenAPI document and client reflect the new component schemas and the contract diff
  is clean.
- No schema, endpoint, UI or out-of-scope flow is added.

## 11. Testing and validation

- `pnpm typecheck`, `pnpm lint`, `node scripts/lint-boundaries.mjs`, `pnpm test`.
- Targeted contract, capability, error, OpenAPI and denial-copy suites.
- `pnpm openapi:generate` / `pnpm openapi:check`; `pnpm docs:check`.
- Contract coverage: strict schema rejection, public projection privacy, state enums, capability
  allow/deny combinations, NGN-only currency, error code stability, OpenAPI component presence.
- Record actual commands and results in the execution record.

**Actual validation (2026-12-21):** `pnpm typecheck` pass; `pnpm lint` pass (20 baseline, 0 new);
`pnpm lint:boundaries` pass (261 files/10 modules); `pnpm lint:migrations` pass (101 migrations);
targeted contract/capability/denials/OpenAPI tests pass (5 files/65 tests; earlier route-coverage
+ denials 3 files/21 tests); full `pnpm test` 157 files passed/22 skipped (1377 passed/165 skipped);
`pnpm openapi:generate` wrote 165 paths and regenerated client deterministically; `format:check`
pass (200 files); `docs:check` pass (5 plans/151 ids); `security:secrets` clean (1293 files).

## 12. Risks and considerations

- Capability-rule changes touch authorisation and require review; a mistake could unblock an
  unapproved seller/rider or deny a valid actor.
- Matrix `logistics.pool.browse` is activity-only while D-04-02/TG-03 require identity +
  logistics lane + KYC for dispatch pool visibility; the contract must preserve the matrix
  capability vocabulary while the dispatch request-pool projection adds server eligibility checks.
- `market.order.place` currently uses unconditional KYC; the matrix requires KYC **above threshold**
  with finance limits — do not silently change the threshold or invent a value.
- G0-01 rating semantics remain open; keep rating contract fields generic and do not encode a
  reveal/moderation policy before the decision.
- Generated files must stay deterministic; never hand-edit OpenAPI or the client.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-002.md` |
| **Blocked by** | — |
| **Notes** | Shared geo/market/errands/logistics/split contracts, capability alignment, six error codes with denial copy and OpenAPI components published; 165 operation paths unchanged; full tests/gates pass; G0-01/G0-03/G0-05/G0-10 remain open and not defaulted |
