# EP-04 — Deterministic Dispatch, Pricing and Split Specification

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Phase-Specifications/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md` |
| **Task** | `EP-04-003` — Deterministic dispatch, pricing and split specification |
| **Phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Specification version** | `ep04-v1` (`DISPATCH_SPEC_VERSION` in `packages/shared/src/logistics.ts`; `EP04_SPLIT_SPEC_VERSION` in `server/src/domain/ep04-split.ts`) |
| **Status** | **Approved rules recorded 2026-12-21** — D-04-03 (Mapbox behind `GeoProvider`), D-04-05 (multi-payee split financial rule), D-04-06 (release/auto-release/cancellation), D-04-07 (three-party boundary), D-04-08 (NGN only) in `EP-04-ENTRY-RECORD.md` §3.1/§5.3; this document turns those rules into the implementation specification |
| **Authority** | `EP-04-ENTRY-RECORD.md` §3.1/§4/§4A/§5.3; EP-04 plan §3, §5.3, §5.4, TG-03/04/09/11/12; `ARCHITECTURE.md` §9.1/§9.8–§9.10; `AGENTS.md` Rule 1, Rule 3, Rule 4, §4A |
| **Fixture sets** | `tests/fixtures/ep04-dispatch/fixtures.json`, `tests/fixtures/ep04-split/fixtures.json` |
| **Pure implementation** | `server/src/domain/ep04-dispatch.ts`, `server/src/domain/ep04-split.ts` |
| **Specification tests** | `tests/ep04-dispatch-spec.test.ts`, `tests/ep04-split.test.ts` |
| **Production wiring** | Dispatch preparation/service `EP-04-020`; settlement `EP-04-030`; fee configuration administration `EP-04-031`; cancellation/refund/auto-release `EP-04-033`; payee gating `EP-04-030`/`032` |

---

## 1. Purpose and scope

This specification defines the **pure, deterministic, server-side** rules for:

1. **Dispatch eligibility, exclusions and ordering** for Buy delivery requests and Errand requests
   on the shared request pool.
2. **Delivery/errand fee pricing** from effective-dated configuration (D-04-05).
3. **Multi-payee split arithmetic** from one buyer payment to seller payout, rider payout and
   platform fee (D-04-05).
4. **Refund/reversal legs, outcome conservation and release timing** under D-04-06.
5. **Payee eligibility** gates for seller and rider payouts (D-04-05/D-04-07).

The engines are pure functions over documented server-loaded inputs. They perform no database,
network, filesystem, environment, clock or randomness access; they do not call AI, rank by hidden
signals, accept paid placement, or trust client-supplied score, weight, distance, fee, eligibility,
payout or amount authority.

---

## 2. Dispatch eligibility and ordering

### 2.1 Three-party and self-dealing boundary

- Every order/errand has exactly one buyer/requester, one seller/provider-payee and one rider
  (logistics provider) — all distinct accounts (D-04-07).
- A requester/buyer account is excluded from receiving its own request (`SELF_REQUEST`); the
  service layer passes `isRequesterAccount` from authoritative records.
- A request with any active assignment excludes every candidate (`ALREADY_ASSIGNED`); only one
  active assignment may exist per order/errand.

### 2.2 Candidate eligibility inputs (server-loaded only)

Each candidate is described by the strict `DispatchCandidateInput` contract
(`packages/shared/src/logistics.ts`):

| Field | Server source | Meaning |
|---|---|---|
| `providerAccountId` | identity/profile | Provider account identifier (UUIDv7); unique per candidate set |
| `distanceMetres` | platform `GeoProvider` (Mapbox adapter; deterministic fake in CI) | Server-computed distance from request origin to provider, non-negative integer metres |
| `withinRadius` | server radius configuration + `GeoProvider` | `true` when distance is inside the server-configured radius |
| `serviceAreaMatch` | provider profile + request area | Provider service area covers the request area |
| `transportMatch` | provider profile + request requirements | Provider transport type can serve the request |
| `providerProfileActive` | logistics provider profile | Provider profile is active |
| `providerAvailable` | logistics availability | Provider availability is `AVAILABLE` |
| `accountActive` | identity/account status | Account is active (not suspended/restricted/closed) |
| `activityActive` | profile activity state | `logistics.provide` is active |
| `identityApproved` | profile verification lane | `identity` lane is `APPROVED` |
| `logisticsApproved` | profile verification lane | `logistics` lane is `APPROVED` |
| `kycEligible` | profile KYC tier | KYC tier is `tier_1` or above (`FINANCIALLY_ELIGIBLE_KYC_TIERS`) |
| `payoutDestinationVerified` | finance payout accounts | A verified bound payout destination exists |
| `hasActiveAssignment` | logistics assignments | Provider already has an active assignment |
| `isRequesterAccount` | request owner | Provider account is the requester/buyer account |
| `requestEligible` | order/errand state | Request is in a dispatch-eligible state (paid/ready delivery or submitted errand, not cancelled/completed/disputed) |

No other input affects eligibility or order. A client-supplied `score`, `weight`, `rank`,
`eligibility`, `boost`, `paidPlacement`, `revealedRating` or ordering field is rejected by the
strict schema. Disabled/absent provider profile flags (`PROVIDER_INACTIVE`, `PROVIDER_UNAVAILABLE`)
refer to the server-loaded provider/profile values above.

### 2.3 Exclusion reasons and precedence

All matching reasons are returned in the following documented precedence order. A candidate is
eligible only when the list is empty (`eligible: true`).

| Precedence | Reason code | Excludes when |
|---:|---|---|
| 1 | `REQUEST_NOT_ELIGIBLE` | `requestEligible` is `false` |
| 2 | `SELF_REQUEST` | `isRequesterAccount` is `true` |
| 3 | `ALREADY_ASSIGNED` | `hasActiveAssignment` is `true` |
| 4 | `ACCOUNT_INACTIVE` | `accountActive` is `false` |
| 5 | `ACTIVITY_INACTIVE` | `activityActive` is `false` |
| 6 | `IDENTITY_NOT_APPROVED` | `identityApproved` is `false` |
| 7 | `LOGISTICS_NOT_APPROVED` | `logisticsApproved` is `false` |
| 8 | `KYC_REQUIRED` | `kycEligible` is `false` |
| 9 | `PAYOUT_DESTINATION_REQUIRED` | `payoutDestinationVerified` is `false` |
| 10 | `PROVIDER_INACTIVE` | `providerProfileActive` is `false` |
| 11 | `PROVIDER_UNAVAILABLE` | `providerAvailable` is `false` |
| 12 | `SERVICE_AREA_MISMATCH` | `serviceAreaMatch` is `false` |
| 13 | `TRANSPORT_MISMATCH` | `transportMatch` is `false` |
| 14 | `OUT_OF_RADIUS` | `withinRadius` is `false` |

### 2.4 Deterministic ordering and tie-breakers

Eligible candidates are ordered by the total order `EP04_DISPATCH_ORDER`:

1. **`distanceMetres` ascending** — lower server-computed distance first; the radius boundary
   is inclusive when the server sets `withinRadius = true` (for example radius 5000 m: 5000 m is
   eligible, 5001 m is `OUT_OF_RADIUS`).
2. **`providerAccountId` ascending** — canonical lowercase UUIDv7 string lexicographic order as
   the final stable tie-breaker.

Because provider account identifiers are unique per candidate set, the comparator is a total
order: identical inputs produce the identical ranked list regardless of input order, retry,
database order or process. Excluded candidates are returned in ascending canonical
`providerAccountId` order so the full result is permutation-invariant. Duplicate provider
accounts in one candidate set are rejected (`VALIDATION_FAILED`). Ranks start at 1 in ranked
order.

### 2.5 Explicitly prohibited

- Client-supplied `score`, `weight`, `distance`, `radius`, `eligibility`, `boost`, `rank`,
  `order`, `paidPlacement`, `revealedRating` or equivalent fields.
- Rating-based ordering while G0-01 is open. A future approved quality input requires a recorded
  decision and a new specification version (`ep04-v2`); existing `ep04-v1` fixtures remain.
- AI/model calls, learned weights, hidden personalisation, random ordering.
- Paid promotion, advertising, sponsored placement or subscriptions.
- Routing optimisation, ETA optimisation, fleet capacity planning, surge or external logistics API
  (EP-05).
- Direct feature-module calls to Mapbox; coordinates/distance come only through the platform
  `GeoProvider` port (D-04-03). Provider outage fails closed for dispatch radius while existing
  orders remain readable.

### 2.6 Shared request-pool projection rules

- One shared pool serves both delivery and errand requests (`SHARED_REQUEST_POOL_KINDS =
  ["delivery", "errand"]`) while `errands.request` (requester) and `logistics.provide` (provider)
  remain separate capability namespaces (D-04-02). No separate errand-only provider lane exists.
- Matrix capability `logistics.pool.browse` remains activity-only (`logistics.provide` active).
  Before any dispatch/request pool item is shown, the service projection additionally requires:
  active `logistics.provide` + identity lane `APPROVED` + logistics lane `APPROVED` + KYC
  `tier_1`+; acceptance additionally requires a verified bound payout destination
  (`logistics.assignment.accept` capability rule; TG-03).
- Pool items expose only the allowlisted fields of `SharedRequestPoolItem`: `id`, `kind`,
  `pickupArea`, `dropoffArea`, `itemSummary`, `weightKg`, `distanceKm`, `quotedDeliveryFee`,
  `quotedRiderPayout`, `currency`, `expiresAt`, `createdAt`.
- Private buyer/requester contact details, exact addresses, coordinates, account identifiers and
  private evidence are never exposed in pool projections, logs or notifications (G0-05 baseline;
  precision/retention remains open).
- Own requests (`isRequesterAccount`), already-assigned requests, and requests not in a
  dispatch-eligible state are excluded before projection.
- Request-pool queries are strict, cursor-paginated and reject ranking-authority fields.

---

## 3. Delivery/errand fee pricing

### 3.1 Unit model (no floating point)

- **Money** is stored and computed in **integer minor units**: the repository's `numeric(20,4)`
  scale, i.e. `MONEY_SCALE = 4`, `1 minor unit = 0.0001 NGN`; `1 kobo = 100 minor units`.
  Amounts are rendered as canonical decimal strings (`moneyAmountSchema`, up to four fractional
  digits; `minorUnitsToMoney` pads to four). All arithmetic uses `bigint`; JavaScript floating
  point is never used.
- **Distance** inputs are decimal strings with at most three fractional digits
  (`distanceKmSchema`), parsed to **thousandths of a kilometre (metres)**: e.g. `"3.001"` →
  `3001`.
- **Weight** inputs are decimal strings with at most three fractional digits (`weightKgSchema`),
  parsed to **grams (thousandths of a kilogram)**: e.g. `"5.001"` → `5001`.
- **Basis points** (`sellerCommissionBps`, `riderShareBps`) are integers `0..10000`, where
  `100 bps = 1%` and denominator = `10000`.

### 3.2 Formula (D-04-05)

For `distanceKm`, `weightKg` and the selected effective-dated delivery fee configuration:

```
chargeableKm    = max(0, ceil(distanceKm − includedKm))
chargeableKg    = max(0, ceil(weightKg − includedKg))
deliveryFee     = baseFee + chargeableKm × perKmFee + chargeableKg × perKgFee
```

In integer measurement units:

```
excessMetres    = max(0, distanceMetres − includedMetres)
chargeableKm    = ceil(excessMetres / 1000) = (excessMetres + 999) / 1000   // integer division
excessGrams     = max(0, weightGrams − includedGrams)
chargeableKg    = ceil(excessGrams / 1000)  = (excessGrams + 999) / 1000     // integer division
deliveryFeeMinor = baseFeeMinor + chargeableKm × perKmFeeMinor + chargeableKg × perKgFeeMinor
```

- Exact inclusion (`distanceKm == includedKm`) or below inclusion yields zero chargeable excess;
  the `baseFee` still applies.
- Any positive excess beyond inclusion rounds **up** to one whole unit (`3.001` km with `3.000`
  included → 1 chargeable km; `4.500` km with `3.000` included → 2 chargeable km).
- `baseFee`, `perKmFee` and `perKgFee` are non-negative configured money amounts; a computed fee
  exceeding `numeric(20,4)` range is denied (`VALIDATION_FAILED`).
- The same formula applies to Errands (D-04-05).

### 3.3 Effective-dated configuration selection

- Two server-owned configuration row families exist: delivery/errand fee configuration
  (`baseFee`, `includedKm`, `perKmFee`, `includedKg`, `perKgFee`, `riderShareBps`) and seller
  commission schedule (`sellerCommissionBps`).
- Selection at instant `at` and currency `NGN` considers rows whose effective window is
  **half-open `[effectiveFrom, effectiveTo)`** compared in UTC epoch milliseconds:
  `effectiveFrom <= at` and (`effectiveTo == null` or `effectiveTo > at`).
- Wrong-currency (non-NGN) rows do not apply; malformed/unknown-field rows make selection invalid.
- Outcomes:
  - exactly one applicable, valid row → **selected**;
  - no applicable row (including invalid `at`, gap, future-only, expired-only, wrong currency) →
    **missing**;
  - more than one applicable row → **ambiguous**;
  - any malformed row in the supplied set → **invalid**.
- Missing, ambiguous or invalid selection **denies** with `CONFIGURATION_MISSING`. No code
  default, fallback rate, assumed zero commission or implicit formula exists.
- **G0-02 / D-04-05:** the rule fixes 0 bps during the two-quarter launch zero-commission period
  and 500 bps (5%) after it, rider share 8000 bps (80%) with platform delivery margin 20%, and the
  delivery fee parameter set is operator-seeded as effective-dated rows. Exact production values
  and effective dates are not in code; fixtures use clearly labelled synthetic values
  (`"synthetic": true`) and must never be seeded as production configuration.

---

## 4. Multi-payee split arithmetic (D-04-05)

### 4.1 Inputs

- `itemSubtotal`: positive money amount (the order/errand item subtotal, NGN).
- `deliveryFee`: non-negative money amount from §3.
- `sellerCommissionBps`: effective-dated integer `0..10000` (0 during the launch period, 500
  after it from configuration).
- `riderShareBps`: effective-dated integer `0..10000` (configured 8000 = 80%).
- Currency is **NGN only** (D-04-08); there is no buyer-side fee, multi-currency or FX.

### 4.2 Formulas and rounding

All components are computed in integer minor units with **half-up rounding to the nearest minor
unit (0.0001 NGN) per component**:

```
roundHalfUp(numerator, denominator) = (numerator + denominator / 2) / denominator   // integer division

sellerCommissionMinor = roundHalfUp(itemSubtotalMinor × sellerCommissionBps, 10000)
sellerPayoutMinor     = itemSubtotalMinor − sellerCommissionMinor
riderPayoutMinor      = roundHalfUp(deliveryFeeMinor × riderShareBps, 10000)
platformDeliveryMarginMinor = deliveryFeeMinor − riderPayoutMinor
platformFeeMinor      = sellerCommissionMinor + platformDeliveryMarginMinor
buyerPaymentMinor     = itemSubtotalMinor + deliveryFeeMinor
```

- `deliveryFee` is non-negative; `itemSubtotal` and `buyerPayment` are positive.
- `sellerPayoutMinor >= 0`, `riderPayoutMinor >= 0`, `platformDeliveryMarginMinor >= 0`,
  `platformFeeMinor >= 0` (follows from bounds and subtraction order).
- No component is negative or exceeds its base; half-up applies independently to commission and
  rider payout.

### 4.3 Sum invariant

For every accepted input the engine asserts:

```
sellerPayoutMinor + riderPayoutMinor + platformFeeMinor = buyerPaymentMinor
buyerPaymentMinor = itemSubtotalMinor + deliveryFeeMinor
sellerPayoutMinor + sellerCommissionMinor = itemSubtotalMinor
riderPayoutMinor + platformDeliveryMarginMinor = deliveryFeeMinor
platformFeeMinor = sellerCommissionMinor + platformDeliveryMarginMinor
```

A violation throws `Ep04PricingError` (`VALIDATION_FAILED`, `invariant`) and never returns a
partial result. No fourth payee, second seller/rider or client-supplied amount exists (D-04-07).

---

## 5. Refunds, reversals, outcomes and release timing (D-04-06)

### 5.1 Pre-dispatch cancellation / unreleased full refund

When no split has been released, cancellation before dispatch refunds the full buyer payment to
the buyer/requester wallet: `buyerRefund = buyerPayment`, and seller/rider/platform reversal
amounts are `"0.0000"`. No seller, rider or platform fee is paid.

### 5.2 Released split reversal (atomic mirror)

For a released split reversed in full (dispute full-refund outcome, reversal/unwind):

```
buyerRefund             = buyerPayment
sellerPayoutReversal    = sellerPayout
riderPayoutReversal     = riderPayout
platformFeeReversal     = platformFee
sellerPayoutReversal + riderPayoutReversal + platformFeeReversal = buyerRefund
```

The reversal mirrors the split legs exactly and balances to the buyer payment. Service/ledger
tasks (`EP-04-030`/`033`/`034`) post the reversal atomically with dual control.

### 5.3 Partial and full dispute outcomes

A partial/full refund or dispute outcome uses amounts approved through dual control (D-04-06).
The pure engine does not invent a partial-cost allocation formula; it validates **conservation**
and non-negativity:

```
buyerRefund + sellerPayout + riderPayout + platformFee = buyerPayment
```

with all amounts non-negative NGN money values. An allocation that does not conserve the buyer
payment or is malformed/negative/non-NGN is denied (`VALIDATION_FAILED`). Outcome rules beyond
this conservation check remain with `EP-04-034` and the dual-control approval record.

### 5.4 Release timing and 48-hour auto-release

- Immediate release: buyer/requester confirmation releases immediately (`reason: CONFIRMED`).
- Auto-release: otherwise, **48 hours** after the server-recorded delivered/completed timestamp
  (`deliveredAt`) with no open dispute, auto-release becomes due (`AUTO_RELEASE_DUE`) at
  `deliveredAt + 48 hours`; before that the state is `AWAITING_WINDOW` with the computed
  `autoReleaseAt`.
- An open dispute blocks release (`DISPUTE_OPEN`), including blocking confirmation/auto-release;
  no release occurs while disputed.
- No delivered/completed timestamp and no confirmation → `AWAITING_COMPLETION`.
- Invalid timestamps fail closed (`INVALID_TIMESTAMP`, not eligible).
- The engine uses only the supplied `now` instant; it never reads the clock.
- **G0-10 boundary not encoded:** whether cancellation is pre-dispatch or post-dispatch (order
  paid/accepted with no rider assigned; rider assigned; picked up; delivered) remains `[OPEN]`.
  The service layer applies the recorded boundary once decided; this engine provides refund and
  reversal arithmetic only.

---

## 6. Payee eligibility (D-04-05, D-04-07)

Seller and rider payees require all of:

| Reason if unmet | Requirement |
|---|---|
| `ACCOUNT_INACTIVE` | Account active (not suspended/restricted/closed) |
| `ACTIVITY_INACTIVE` | Applicable activity (`market.sell` for seller; `logistics.provide` for rider) is active |
| `IDENTITY_NOT_APPROVED` | Identity verification lane `APPROVED` |
| `LANE_NOT_APPROVED` | Seller lane / logistics lane `APPROVED` as applicable |
| `KYC_REQUIRED` | KYC tier `tier_1`+ (`tier_0` receives nothing) |
| `PAYOUT_DESTINATION_REQUIRED` | Verified bound payout destination exists |

All matching reasons are returned in the table order; `eligible` is true only when none apply.
Role must be `seller` or `rider`; any other role is rejected (`VALIDATION_FAILED`). The same gate
is mirrored by capability rules (`market.earnings.receive`, `logistics.earnings.receive`,
`logistics.assignment.accept`) and enforced again inside the payout transaction by `EP-04-030`/
`032`.

---

## 7. Pure engine contract

Pure modules live in `server/src/domain/` (shared by the owning feature modules without changing
their boundary during Stage A):

### 7.1 `server/src/domain/ep04-dispatch.ts`

| Export | Behaviour |
|---|---|
| `EP04_DISPATCH_ORDER` | `["distanceMetres", "providerAccountId"]` |
| `Ep04DispatchError` | `code: "VALIDATION_FAILED"`; used for malformed/unknown-field input or duplicate provider accounts |
| `evaluateDispatchCandidate(candidate)` | Validates strict `DispatchCandidateInput`, returns `DispatchEligibilityDecision` with all matching reasons in precedence order |
| `compareDispatchCandidates(left, right)` | Total-order comparator over distance then canonical lowercase provider account id |
| `rankDispatch({ candidates })` | Validates strict `DispatchEngineInput`; rejects duplicate accounts; ranks eligible, sorts excluded by account id; returns `DispatchResult` parsed with `dispatchResultSchema` (`dispatchVersion: "ep04-v1"`) |

### 7.2 `server/src/domain/ep04-split.ts`

| Export | Behaviour |
|---|---|
| `EP04_SPLIT_SPEC_VERSION` / `EP04_ROUNDING_POLICY` / `EP04_NGN_CURRENCY` / `EP04_AUTO_RELEASE_WINDOW_HOURS` | Version, rounding label, currency and 48-hour window constants |
| `Ep04PricingError` | `code: "CONFIGURATION_MISSING"` or `"VALIDATION_FAILED"`, with structured detail |
| `selectEffectiveDeliveryFeeConfiguration(rows, { currency, at })` / `selectEffectiveSellerCommissionConfiguration(...)` | Half-open effective-window selection returning `selected`, `missing`, `ambiguous`, or `invalid`; validates rows strictly |
| `requireEffective...Configuration(...)` | Returns the selected row or throws `CONFIGURATION_MISSING` |
| `computeDeliveryFee({ distanceKm, weightKg, configuration })` | Integer fee formula and `extraKmUnits`/`extraWeightUnits`; strict known keys |
| `roundHalfUpDiv(numerator, denominator)` | Non-negative integer half-up division |
| `computeSplit({ itemSubtotal, deliveryFee, sellerCommissionBps, riderShareBps })` | Returns `{ breakdown, minor, roundingPolicy }`; strict known keys; asserts invariants |
| `quoteDeliveryOrder({ itemSubtotal, distanceKm, weightKg, at, feeConfigurations, commissionConfigurations })` | Selects both configurations (fail-closed), computes fee and split; strict known keys; returns `{ specVersion, currency, at, deliveryFee, split, breakdown }` |
| `computeUnreleasedFullRefund(breakdown)` / `computeReleasedReversal(breakdown)` | Refund/reversal legs per §5; validates breakdown balance |
| `validateOutcomeAllocation(...)` | Dual-control-approved outcome conservation check per §5.3 |
| `evaluateReleaseTiming({ deliveredAt, confirmedAt, disputeOpen, now })` | D-04-06 timing decision per §5.4 |
| `evaluatePayeeEligibility(...)` | Payee gate per §6 |

Both modules import only `@hivorr/shared` types/schemas; they perform no I/O, read no clock
(`now`/`at` are supplied), use no randomness and do not mutate their inputs.

---

## 8. Fixture sets and determinism requirements

### 8.1 Dispatch fixtures — `tests/fixtures/ep04-dispatch/fixtures.json`

The fixture set must prove:

1. **Ordering** — `distanceMetres` ascending decides between candidates; canonical lowercase
   `providerAccountId` ascending decides equal-distance ties (final stable tie-breaker).
2. **Radius edge** — boundary radius candidate (`withinRadius: true`) is ranked; outside
   (`withinRadius: false`) is excluded `OUT_OF_RADIUS`.
3. **Exclusions** — every one of the 14 reason codes has at least one fixture candidate.
4. **Self-dealing and assignment** — `isRequesterAccount` excludes `SELF_REQUEST`;
   `hasActiveAssignment` excludes `ALREADY_ASSIGNED`; ineligible request excludes
   `REQUEST_NOT_ELIGIBLE`.
5. **Precedence** — a candidate matching all reasons returns all reasons in the §2.3 order.
6. **Permutation invariance** — reversed/shuffled candidate input produces the identical full
   result; repeated runs are identical; input is not mutated.
7. **Strict authority** — unknown fields (`score`, `weight`, `rank`, `paidPlacement`,
   `revealedRating`, `order`) are rejected; duplicate provider accounts are rejected.

### 8.2 Split/pricing fixtures — `tests/fixtures/ep04-split/fixtures.json`

All fixture values are labelled synthetic (`"synthetic": true`) and are not production fee
configuration. The fixture set and property tests must prove:

1. **Launch and post-launch rates** — 0 bps during the launch zero-commission window; 500 bps
   from the effective-date boundary (half-open switch at `effectiveFrom`).
2. **Fee formula boundaries** — exact included distance/weight charges only base fee; positive
   excess rounds up per `ceil`; fractional excess below one whole unit still charges one unit;
   deterministic integer calculation from metre/gram units.
3. **Rounding boundaries** — half-up rounding per component at fractional minor boundaries
   (0.5 minor unit rounds up), exact zeros, and invalid division rejection.
4. **Split invariant** — `sellerPayout + riderPayout + platformFee = buyerPayment`, plus
   `buyerPayment = itemSubtotal + deliveryFee` and component subtractions, verified by fixture
   replay and generated property cases (hundreds of random integer values).
5. **Configuration denial** — missing fee row, missing commission row, overlapping/ambiguous
   windows, wrong-currency/malformed rows, gap before effective start, invalid evaluation time →
   `CONFIGURATION_MISSING`; invalid amounts/distances/weights → `VALIDATION_FAILED`.
6. **Reversals** — released split reversal mirrors seller/rider/platform legs; unreleased
   full-payout refund credits only the buyer; conserved outcome allocations pass, unbalanced
   allocations fail.
7. **Release timing** — confirmation immediate, dispute blocks, before/at 48-hour boundary,
   missing delivery, invalid timestamp.
8. **Payee eligibility** — seller/rider allow with all inputs; tier_0, missing lane, missing
   identity, missing payout destination and multiple-failure precedence deny.
9. **No hidden inputs** — source purity check rejects clock/randomness/I/O/AI/import of server
   modules in the pure engine files; client authority fields are rejected at the engine boundary.

---

## 9. Change control

- This specification is versioned `ep04-v1`. Any change to dispatch inputs, exclusions, ordering
  keys, fee formula, split arithmetic, rounding policy, payee gates or release timing requires a
  recorded founder/architect decision and a new version identifier (`ep04-v2`); existing `ep04-v1`
  fixtures remain and are not edited to accommodate a new rule.
- Changing the D-04-05 financial rule, D-04-06 release/cancellation rule, D-04-07 three-party
  boundary or D-04-08 NGN-only currency is a `[FOUNDER]` decision. **GOV-09** applies.
- Adding a rating or other quality input is a scope/decision change requiring G0-01 resolution
  and a new version; no hidden rating tie-breaker is permitted.
- Paid promotion, advertising, subscriptions, AI ranking/pricing/moderation, routing optimisation
  or multi-currency/FX are outside EP-04 and are rejected as scope changes.
- Production fee values/effective dates are operator-seeded configuration (G0-02) and are never
  committed as code defaults or fixture values.

---

## 10. What this specification deliberately does not do

- It does not create database tables, services, controllers, workers, migrations or UI
  (`EP-04-020`, `030`, `031`, `033`, `034` own those integrations).
- It does not choose production fee parameters, effective dates, radius values, thresholds or
  operator-seeded rows.
- It does not resolve G0-01 (rating semantics), G0-03 (proof-of-delivery media), G0-05 tracking
  precision/retention or G0-10 cancellation boundary; where relevant those remain `[OPEN]`.
- It does not implement routing optimisation, ETA optimisation, fleet capacity planning, provider
  incentives, demand forecasting/surge or an external logistics API (EP-05).
- It does not use AI, paid promotion, subscriptions, multi-currency or FX.
- It does not replace the EP-02 ledger/escrow posting engine or the EP-04 settlement/refund
  services; it fixes the pure arithmetic those services must call.

---

## 11. Audit-readiness note

| Field | Content |
|---|---|
| **Requirement classes** | **R3** internal rules: D-04-03/D-04-05/D-04-06/D-04-07/D-04-08 founder decisions, matrix §9.3 capability gates, standards §19; **R4** OWASP input-validation/integrity guidance mapped through standards §4/§7 (not a certification). **R1/R2** questions (retention, KYC/AML applicability, Mapbox cross-border/lawful basis, consumer-protection terms) remain `[OPEN]`; no obligation is asserted. |
| **Data / money / access** | Pure arithmetic only; no data store, money movement, identity/access change or third-party call. Fixtures are synthetic. |
| **Evidence** | This specification, fixture JSON files, pure engines and specification tests (`tests/ep04-dispatch-spec.test.ts`, `tests/ep04-split.test.ts`) with property tests and deterministic replay results in the execution record. |
| **Open items** | G0-01, G0-02 production values, G0-03, G0-05 precision/retention, G0-10; carried EP-03/EP-02 residuals. |
