# EP-04-031 — Fee configuration and split arithmetic engine

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-031` |
| **Task title** | Fee configuration and split arithmetic engine |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — fee rule and effective-dated configuration; money arithmetic |
| **Execution order** | 16 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Implement effective-dated delivery/errand fee configuration and seller-commission/rider-share
configuration, and the pure split arithmetic engine with property tests — making fees and
multi-payee splits configurable, auditable and fail-closed without client calculation or
hard-coded rates.

## 3. Scope

### 3.1 Included

- Fee configuration storage with effective-dated rows (valid-from/valid-to, currency NGN,
  actor/reason/audit):
  - delivery/errand fee parameters: `baseFee`, `includedKm`, `perKmFee`, `includedKg`, `perKgFee`;
  - rider share `riderShareBps` (D-04-05 fixes 8000 bps / 80% for platform margin 20%);
  - seller commission schedule effective-dated `sellerCommissionBps` (0 bps during the two-quarter
    launch zero-commission period, then 500 bps / 5% from effective-dated config).
- Fail-closed configuration read service: missing row, gap, overlap/ambiguity, expired/not-yet-
  effective, wrong currency or malformed values deny with `CONFIGURATION_MISSING`; no code
  default, no hard-coded rate, no seeded production values in migrations.
- Staging synthetic seed for test-mode E2E is a separate labelled fixture/operator act, never a
  code fallback or production value.
- Pure split arithmetic engine (from `EP-04-003` contract, no I/O):
  - delivery fee `baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0, ceil(weightKg − includedKg)) × perKgFee`;
  - `buyerPayment = itemSubtotal + deliveryFee`;
  - `sellerCommission = roundHalfUp(itemSubtotal × sellerCommissionBps / 10000)`;
  - `sellerPayout = itemSubtotal − sellerCommission`;
  - `riderPayout = roundHalfUp(deliveryFee × riderShareBps / 10000)`;
  - `platformDeliveryMargin = deliveryFee − riderPayout`;
  - `platformFee = sellerCommission + platformDeliveryMargin`;
  - invariant `sellerPayout + riderPayout + platformFee = buyerPayment`; integer minor units;
    half-up per component; no floating point; NGN only; no buyer-side fee.
- Configuration administration/operator contract: write endpoints or operator path gated by
  `admin.configuration.write`/finance permissions and audited with reason, effective dates,
  no self-approval/dual control as required; no control-portal UI required unless contract demands.
- Property/boundary tests: rounding, boundaries, included/excess distance/weight, 0 vs 500 bps,
  rider 80/20, sum invariant across ranges, reversal symmetry, missing/ambiguous config denial,
  no float drift, rule change requires founder approval (D-04-05 is the only default-free rule).

### 3.2 Excluded

- New ledger/escrow mechanics (`EP-04-030` consumed).
- Earnings read models/withdrawal (`EP-04-032`), cancellation/refund/auto-release worker
  (`EP-04-033`), disputes (`EP-04-034`).
- Inventing production fee values or effective launch dates (G0-02: operator-seeded; staging
  synthetic only).
- Changing D-04-05 arithmetic; any change is a `[FOUNDER]` decision.
- Multi-currency/FX, buyer-side fee or promoted placement.
- UI screens (`EP-04-050`–`054`).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Delivery/errand fee parameters, rider share and seller commission schedule are effective-dated configuration rows in NGN; no rate/formula is hard-coded, seeded or defaulted in code or migrations. | EP-04 plan TG-11, §10 EP-04-031; D-04-05 |
| R-02 | Missing, ambiguous, overlapping, gapped or wrong-currency configuration denies with `CONFIGURATION_MISSING`. | EP-04 plan TG-11; D-04-05 |
| R-03 | Pure split engine matches D-04-05 exactly in integer minor units with half-up rounding per component and no floating point. | D-04-05; EP-04 plan TG-09 |
| R-04 | Seller commission is 0 bps during the two-quarter launch zero-commission period then 500 bps (5%) from effective-dated config; rider share 8000 bps (80%) with platform delivery margin 20%; platform fee = commission + margin. | D-04-05 |
| R-05 | Sum invariant `sellerPayout + riderPayout + platformFee = buyerPayment` holds for every accepted input; reversal/refund legs mirror exactly. | D-04-05; EP-04 plan TG-09, TG-10 |
| R-06 | Configuration writes are privileged, reason-bearing, effective-dated and audited; no client can set fees or supply breakdown amounts. | `ARCHITECTURE.md` §9.8; standards §19.8 |
| R-07 | Property/boundary tests cover rounding, thresholds, 0/500 bps, 80/20, sum invariant, denials; fixtures replay deterministically. | EP-04 plan TG-09, TG-11 |
| R-08 | Staging synthetic configuration rows are labelled and separate from production; production seeding remains a founder/operator act. | Entry record G0-02; D-04-05 |
| R-09 | New configuration tables have forced RLS, constraints, grants and allow/deny probes; audit-readiness impact note and financial traceability recorded. | EP-04 plan TG-17; standards §19.5 |
| R-10 | No change to D-04-05 without founder decision; NGN only; no AI. | D-04-08; GOV-09 |

## 5. Dependencies

- **Task dependencies:** `EP-04-030` (settlement integration), `EP-04-003` (split specification),
  D-04-05 signed rule.
- **Decisions:** G0-02 — rule decided, exact production values/effective dates operator-seeded;
  staging uses synthetic values only. `EP-04-030` and `031` coordinate so the engine/config read
  has one implementation and `030` consumes it.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-031, TG-09/TG-11, D-04-05, entry record G0-02 and
   EP-03 fee implementation (`services/fees.service.ts`, `domain/fees.ts`) as a pattern.
2. Inspect finance module, ledger/escrow split integration from `EP-04-030`, idempotency/audit,
   config/RLS migration conventions and property test tooling.
3. Write additive migration for effective-dated fee/commission/rider-share configuration with
   constraints (NGN, non-negative, unique non-overlapping validity ranges, effective dates) and
   forced RLS, grants, comments; schema baseline update.
4. Implement configuration read/validation service (fail-closed) and privileged audited write path.
5. Implement pure split arithmetic engine from `EP-04-003` with integer math; wire `EP-04-030` to
   consume it; remove any temporary duplication introduced during 030.
6. Add property/boundary tests and fixture replay; test missing/ambiguous/overlap/gap/wrong-currency
   denials and effective-date transitions (0→500 bps).
7. Add staging synthetic seed as a labelled non-production test fixture only (not a migration
   default); document operator seeding.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/fees.service.ts`, `domain/fees.ts` | Effective-dated fee config read and fail-closed pattern |
| `server/src/modules/finance/*` (`EP-04-030`) | Split settlement consumer and ledger/runtime conventions |
| `server/src/modules/finance/limits.ts`, `limit.service.ts` | Effective-dated configuration selection pattern |
| `server/src/modules/finance/idempotency.ts` | Idempotent money operations |
| `server/src/modules/platform/audit.ts` | Configuration audit |
| `packages/shared/src/finance.ts` | Config/split contracts |
| `tests/services-fees*.test.ts`, `tests/ledger-engine.test.ts` | Property/boundary test patterns |

Reuse check: EP-03 already proved effective-dated fee config and half-up fee math for services;
EP-04 adds delivery/errand parameters and a multi-payee split, reusing the read/audit/integer math
conventions without duplicating ledger or admin configuration infrastructure.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_finance_add_fee_configuration.sql` (new); `schema-baseline.txt`.
- `server/src/modules/finance/fee-config.service.ts`, `split-arithmetic.ts`, `index.ts`.
- `server/src/api/finance-fee-configuration.controller.ts` (new, if operator API exposed).
- `packages/shared/src/finance.ts` additive contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated if endpoints added).
- `tests/finance-fee-configuration-*.test.ts`, `tests/split-arithmetic.test.ts`,
  `scripts/test-db-migrations.mjs`, staging synthetic seed fixture labelled synthetic.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Fee/commission/rider-share configuration is effective-dated, NGN-only, operator-seeded and has no code default/seeded rate in migrations. | Migration/schema diff and review |
| DoD-02 | Missing/ambiguous/overlapping/gapped/wrong-currency config denies with `CONFIGURATION_MISSING`. | Deny tests |
| DoD-03 | Pure split engine reproduces D-04-05 exactly in integer minor units with half-up rounding and sum invariant. | Property/boundary tests |
| DoD-04 | 0→500 bps effective-dated seller commission, rider 80%/platform 20%, delivery fee formula verified. | Tests |
| DoD-05 | Configuration writes are privileged, reason-bearing and audited; client cannot set fees/split/amount. | Tests and audit |
| DoD-06 | Reversal/refund legs mirror the split exactly; `EP-04-030` consumes the single engine. | Tests/code review |
| DoD-07 | New tables have forced RLS, constraints, grants and probes; staging seed labelled synthetic. | Migration/probes |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note/traceability recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A fee calculation with valid effective-dated configuration returns the D-04-05 breakdown in
  integer minor units; the sum invariant holds for every property fixture.
- Missing or ambiguous configuration refuses the operation; no default or fallback rate is used.
- Changing the effective date selects the correct 0 bps vs 500 bps commission schedule; rider share
  is 80% and platform margin 20%.
- A non-privileged account cannot write configuration; configuration changes are audited with a
  reason and effective date.
- No production fee value is seeded in code or migrations; staging seed is labelled synthetic.

## 11. Testing and validation

- Vitest property/boundary tests for fee/split arithmetic and sum invariant.
- Configuration read/write allow/deny tests; effective-date transition and deny tests.
- PostgreSQL 17 constraint/RLS probes; audit tests.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Define distance/weight units (metres/grams or integer decimals) before `ceil` logic to avoid
  floating-point drift; use integer arithmetic/unit conversion only.
- G0-02: do not invent production fee values/effective dates; only synthetic staging rows.
- Fee assessment point (EP-03 `M-10`) and fee rule changes are founder decisions; do not silently
  switch assessment point.
- Configuration overlap/gap bugs cause denial or wrong prices; unique constraints plus explicit
  read logic and tests.
- C18 runtime-role caveat: explicit checks still needed; config tables private.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | [`execution-records/EP-04-031.md`](../execution-records/EP-04-031.md) |
| **Blocked by** | — (engine implementation complete; production values/effective dates remain an operator/founder act per G0-02) |
| **Notes** | Follows `EP-04-030`/`EP-04-003`; additive `market` write-path migration, `FeeConfigService`, `split-arithmetic` single facade consumed by `EP-04-030`, 3 control OpenAPI operations (231 paths), 22 new tests incl. real PostgreSQL 17 integration, DB probes and schema baseline updated. No production fee values or dates seeded. |
