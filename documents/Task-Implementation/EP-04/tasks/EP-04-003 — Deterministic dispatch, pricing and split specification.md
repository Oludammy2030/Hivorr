# EP-04-003 — Deterministic dispatch, pricing and split specification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-003` |
| **Task title** | Deterministic dispatch, pricing and split specification |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — specification of founder-approved D-04-03/D-04-05/D-04-06 rules; any change to the rule is `[FOUNDER]` |
| **Execution order** | 3 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Write the approved specification and deterministic fixture set for dispatch eligibility/order,
delivery/errand fee pricing and multi-payee split arithmetic, and define the pure engines so money
and dispatch calculations are defensible, server-controlled and testable without AI or
client-supplied authority.

## 3. Scope

### 3.1 Included

- A written specification document (for example
  `documents/Engineering-Execution/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md`) versioned
  `ep04-v1` covering:
  - Dispatch eligibility and exclusions: active account; active `logistics.provide`; identity and
    logistics verification lanes `APPROVED`; KYC `tier_1`+; verified bound payout destination;
    active provider profile; availability; service area/transport match; request eligibility and
    radius containment; not the requester/buyer's own account; no existing active assignment;
    in-scope activity.
  - Deterministic ordering and tie-breakers from server-controlled inputs, with UUIDv7 ascending
    as the final stable tie-breaker; distance/radius from the platform `GeoProvider`; no client
    score/weight/eligibility/order; no AI; no paid promotion; no rating input while G0-01 is open
    (a later approved rating input requires a new versioned spec).
  - Shared request-pool projection rules for delivery and errand requests with separate
    `errands.request` and `logistics.provide` capability namespaces and no private contact/address
    exposure.
  - Delivery/errand fee formula from D-04-05 in integer minor units with explicit unit
    representation for distance and weight, `ceil` chargeable excess, effective-dated
    configuration lookup and fail-closed `CONFIGURATION_MISSING` behaviour.
  - Multi-payee split arithmetic from D-04-05: `buyerPayment`, `itemSubtotal`, `deliveryFee`,
    `sellerCommissionBps`, `sellerCommission`, `sellerPayout`, `riderShareBps`, `riderPayout`,
    `platformDeliveryMargin`, `platformFee`, sum invariant
    `sellerPayout + riderPayout + platformFee = buyerPayment`; half-up per component; integer only;
    no floating point; no buyer-side fee; no code defaults; ambiguity/missing configuration denies.
  - Reversal/refund legs for full refund before dispatch and partial/full dispute outcomes (mirror
    the split legs exactly; atomic; balanced).
  - Cancellation/auto-release timing inputs: 48-hour auto-release after delivered/complete when no
    dispute is open; confirmation releases immediately; dispute blocks release (D-04-06).
  - Three-party boundary and self-dealing exclusions (D-04-07).
- Pure engine contracts/functions for dispatch preparation/ranking, fee pricing and split
  computation with no I/O or provider SDK imports; deterministic fixture set proving identical
  inputs produce identical outputs.
- Boundary fixtures: exact included distance/weight, zero and excess distance/weight, ceiling
  rounding, 0 bps launch commission and 500 bps post-launch commission, rider 80%/platform 20%,
  missing/ambiguous config, ineligible payees, self-dealing, radius edge, tie-breakers.
- Property-test specification for rounding, boundaries, sum invariant and reversal symmetry.

### 3.2 Excluded

- Implementing database tables, services, endpoints or workers (`EP-04-020`, `030`, `031`).
- Changing D-04-05/D-04-06 rules or inventing fee parameter values or effective dates (G0-02).
- Rating-based ordering while G0-01 is open.
- Routing optimisation, ETA optimisation, fleet capacity planning, surge/forecast or external
  logistics API (EP-05).
- AI or client-side pricing/dispatch calculation.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Dispatch eligibility, exclusions, ordering and tie-breakers are documented from server-controlled inputs only; identical inputs produce identical order. | EP-04 plan TG-04, §3 objective 4; D-04-02 |
| R-02 | Unapproved/unavailable/ineligible providers and self-dealing are excluded by server eligibility; no client-supplied score, weight, distance, eligibility or order is accepted. | EP-04 plan TG-03, TG-04, R6; D-04-07 |
| R-03 | Fee formula exactly matches D-04-05: `baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0, ceil(weightKg − includedKg)) × perKgFee`; integer minor units; no floating point; no code default. | D-04-05; EP-04 plan TG-09, TG-11 |
| R-04 | Split arithmetic exactly matches D-04-05: seller commission 0 bps during the two-quarter launch zero-commission period then 500 bps from effective-dated config; seller payout `itemSubtotal − sellerCommission`; rider payout `roundHalfUp(deliveryFee × 8000 / 10000)`; platform delivery margin `deliveryFee − riderPayout`; platform fee `sellerCommission + platformDeliveryMargin`; sum invariant. | D-04-05; EP-04 plan TG-09 |
| R-05 | Missing or ambiguous configuration denies with `CONFIGURATION_MISSING`; no fallback rate/formula exists in code. | EP-04 plan TG-11 |
| R-06 | Rounding is half-up per component, integer minor units, property-tested for boundary values and reversals. | D-04-05; EP-04 plan TG-09 |
| R-07 | Dispatch and split inputs/outputs reject unknown fields and client-supplied pricing/fee/distance/eligibility/payout authority; NGN only. | EP-04 plan TG-04, TG-09; D-04-08 |
| R-08 | Specification records the three-party boundary (one buyer/requester, one seller/payee, one rider, distinct accounts; one payment; no fourth party) and reversed split legs. | D-04-07, D-04-06 |
| R-09 | Fixture set and pure-engine contract are deterministic, versioned and reusable by later tasks and tests; no I/O or provider SDK in domain code. | EP-04 plan §9.3; `ARCHITECTURE.md` §9.1 |
| R-10 | Audit-readiness impact note prepared; requirement classes classified (R3 for founder-approved internal rules; no R1/R2 assertion). | Standards §19.2–§19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-001`, `EP-04-002`; D-04-03 (Mapbox behind `GeoProvider`),
  D-04-05 (split rule), D-04-06 (release/cancellation).
- **Open G0 items affecting version:** G0-01 (rating inputs — excluded from `ep04-v1` until
  decided), G0-02 (exact operator configuration values — fixtures use labelled synthetic values
  only), G0-03 (proof-of-delivery rules — not part of this spec), G0-05 (tracking precision — not
  part of this spec), G0-10 (cancellation boundary — timing boundary recorded as input; exact
  boundary must be recorded before final cancellation execution).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §3, §5.3, §5.4, TG-04/TG-09/TG-11, the entry record and
   `EP-03-RANKING-SPECIFICATION.md` for specification/fixture conventions.
2. Inspect `packages/shared/src/finance.ts`, `ranking.ts`, `services.ts`, existing fixtures under
   `tests/fixtures/` and `server/src/modules/finance/ledger.ts`/`escrow.service.ts` for money
   conventions.
3. Write the `ep04-v1` specification: dispatch eligibility/exclusions/order/tie-breakers, shared
   pool projection, fee unit model and formula, split breakdown, rounding, configuration lookup
   and failure semantics, reversal legs, release/cancellation timing inputs, three-party boundary.
4. Define pure engine interfaces and fixture schema; create deterministic fixtures for dispatch,
   fee and split including all boundary/exclusion cases.
5. Add the pure implementation or fixture-validation harness required to prove the fixture replay
   (no database or provider I/O); expose it for later engine tasks.
6. Add tests: fixture replay determinism, property-based split/rounding tests, invariant checks,
   missing/ambiguous configuration denial, client-authority rejection and exclusion fixtures.
7. Run typecheck, lint, tests and docs check; update task document, tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Engineering-Execution/EP-03-RANKING-SPECIFICATION.md` | Versioned specification + fixture convention |
| `tests/fixtures/ep03-ranking/fixtures.json`, `tests/services-ranking.test.ts` | Deterministic fixture replay pattern |
| `packages/shared/src/finance.ts`, `packages/shared/src/services.ts` | Money amount/currency/state vocabulary |
| `server/src/modules/finance/ledger.ts`, `escrow.service.ts`, `limits.ts` | Integer/decimal money conventions and fail-closed config read pattern |
| `server/src/modules/services/domain/fees.ts` | Existing pure fee calculation pattern to mirror, not duplicate |
| `tests/services-fees.test.ts`, `services-fees-service.test.ts` | Boundary/property test patterns |

Reuse check: EP-03 already established a versioned ranking specification, fixture replay and pure
fee math pattern; EP-04 adds a new `ep04-v1` specification because dispatch inputs, delivery fee
formula and multi-payee split are materially different (three-party), while reusing money and
fixture conventions.

## 8. Files and systems affected

- `documents/Engineering-Execution/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md` (new).
- `tests/fixtures/ep04-dispatch/fixtures.json`, `tests/fixtures/ep04-split/fixtures.json` (new).
- Pure engine module(s) for dispatch preparation/ranking, fee and split (location agreed with
  `EP-04-020`/`030`/`031`; no DB/provider imports) and shared contract exports from `EP-04-002`.
- `tests/ep04-spec.test.ts` or `tests/ep04-dispatch-spec.test.ts` / `ep04-split.test.ts` (new).
- No migration, endpoint, worker or UI.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | `ep04-v1` specification documents dispatch eligibility/exclusions/order/tie-breakers, fee formula, split arithmetic, rounding, configuration denial, reversal legs and three-party boundary. | Specification document |
| DoD-02 | Fee and split formulas reproduce D-04-05 exactly in integer minor units with half-up per component and sum invariant. | Tests and review against D-04-05 |
| DoD-03 | Identical inputs produce identical dispatch order; every exclusion and tie-breaker has a fixture. | Fixture replay test |
| DoD-04 | Missing/ambiguous configuration denies; no code default/fallback rate exists. | Tests |
| DoD-05 | Client-supplied score/weight/distance/fee/eligibility/payout authority is rejected. | Contract tests |
| DoD-06 | No AI, rating input (while G0-01 open), paid promotion, routing optimisation or client calculation enters the engines. | Review and tests |
| DoD-07 | Property tests cover boundaries, rounding, sum invariant and reversal symmetry. | Test results |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, contract and docs gates pass; audit-readiness impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All nine conditions satisfied; specification `ep04-v1`, fixture
replay, property tests, pure engines, contract/OpenAPI updates and all gates passed; see
`execution-records/EP-04-003.md` §5. Task is `COMPLETED`.

## 10. Acceptance criteria

- A third party can read the specification and compute the same fee, split and dispatch order from
  the stated server inputs.
- Fixture replay proves deterministic dispatch ordering and split results for every boundary and
  exclusion case.
- The sum invariant holds for every fixture; an ambiguous or missing configuration is denied.
- No undocumented input, AI, paid promotion or client authority appears anywhere in the engines.
- Pure engines are reusable by EP-04 dispatch, settlement, refund and test packages without I/O.

## 11. Testing and validation

- Unit and property-based tests (Vitest) for split/fee arithmetic: rounding boundaries, 0 vs 500
  bps, included/excess distance and weight, sum invariant, reversal equality.
- Dispatch fixture replay: identical inputs → identical order; exclusions for unapproved/inactive/
  tier_0/no-payout-destination/out-of-radius/self-dealing/assigned; tie-breaker to UUIDv7.
- Configuration denial tests: missing row, overlapping/ambiguous effective-dated rows, wrong
  currency, unknown fields.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; record results in execution record.

**Actual validation (2026-12-21):** `pnpm typecheck` pass; `pnpm lint` pass (20 baseline, 0 new);
`pnpm lint:boundaries` pass (263 files/10 modules); engine spec tests pass (2 files/55 tests);
contract/spec/OpenAPI/boundary suite pass (9 files/131 tests); full `pnpm test` 159 files
passed/22 skipped (1432 passed/165 skipped); `pnpm openapi:generate` wrote 165 paths
deterministically; `format:check` pass (204 files); `docs:check` pass (5 plans/151 ids);
`security:secrets` clean (1293 files).

## 12. Risks and considerations

- A rounding/unit error in the fee/split spec becomes a money defect in `EP-04-031`/`030`; test
  distances/weights in integer units to avoid float ambiguity.
- Exact fee values are undecided operator configuration; fixtures must use clearly labelled
  synthetic values and must never seed production values.
- Rating-based dispatch is excluded until G0-01 is decided; do not add a hidden rating tie-breaker.
- G0-10 cancellation boundary affects release/cancel timing; the spec records the input shape and
  D-04-06 rule without inventing the boundary.
- No provider SDK or I/O in domain engines (`ARCHITECTURE.md` §9.1).

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-003.md` |
| **Blocked by** | — |
| **Notes** | `ep04-v1` specification, synthetic fixtures and pure engines (`server/src/domain/ep04-dispatch.ts`, `ep04-split.ts`) implemented; dispatch ordering/exclusions, D-04-05 fee/split arithmetic, reversals/outcomes, 48h release timing and payee eligibility tested; shared dispatch contract updated with `requestEligible`/`DispatchEngineInput` and OpenAPI regenerated (165 paths); full tests 1432 passed; G0-01/G0-02/G0-03/G0-05/G0-10 remain open |
