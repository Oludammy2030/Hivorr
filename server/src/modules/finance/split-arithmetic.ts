import {
  MONEY_MINOR_FACTOR,
  MONEY_MINOR_LIMIT,
  NGN_CURRENCY,
  minorUnitsToMoney,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
  type SplitBreakdown,
  type SplitSettlementActivity,
} from "@hivorr/shared"

import {
  EP04_BPS_DENOMINATOR,
  EP04_NGN_CURRENCY,
  EP04_ROUNDING_POLICY,
  EP04_SPLIT_SPEC_VERSION,
  Ep04PricingError,
  computeDeliveryFee,
  computeReleasedReversal,
  computeSplit,
  computeUnreleasedFullRefund,
  evaluatePayeeEligibility,
  evaluateReleaseTiming,
  quoteDeliveryOrder,
  requireEffectiveDeliveryFeeConfiguration,
  requireEffectiveSellerCommissionConfiguration,
  roundHalfUpDiv,
  selectEffectiveDeliveryFeeConfiguration,
  selectEffectiveSellerCommissionConfiguration,
  validateOutcomeAllocation,
  type ConfigurationSelection,
  type DeliveryFeeComputation,
  type Ep04OrderQuote,
  type Ep04PayeeEligibilityReason,
  type Ep04PayeeRole,
  type Ep04RefundLegs,
  type Ep04SplitComputation,
  type OutcomeAllocation,
  type PayeeEligibilityDecision,
  type QuoteDeliveryOrderInput,
  type ReleaseTimingEvaluation,
  type ReleaseTimingReason,
} from "../../domain/ep04-split"

/**
 * Pure split arithmetic engine facade (EP-04-031, D-04-05).
 *
 * The canonical integer-minor-unit formulas and effective-dated selectors live
 * in the EP-04-003 `ep04-v1` domain engine. This finance-facing module is the
 * single entry point consumed by EP-04-030 settlement and order/errand pricing:
 * it adds the allocation shapes, the errand no-seller split and the shared
 * rider-share payout helper with no duplicate rounding math, I/O, clock, AI,
 * float, fallback rate or code default.
 */
export class SplitReleaseValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SplitReleaseValidationError"
  }
}

const MONEY_PATTERN = /^(0|[1-9]\d{0,19})(\.\d{1,4})?$/

/** Parses a canonical non-negative money string into integer minor units. */
export function parseSplitMoney(value: string): bigint {
  if (typeof value !== "string") {
    throw new SplitReleaseValidationError("A money amount is not a string.")
  }
  const trimmed = value.trim()
  if (!MONEY_PATTERN.test(trimmed)) {
    throw new SplitReleaseValidationError("A money amount is not a canonical numeric(20,4) value.")
  }
  const [whole = "0", fraction = ""] = trimmed.split(".")
  if (whole.length > 16) {
    throw new SplitReleaseValidationError("A money amount exceeds the supported range.")
  }
  const minor = BigInt(whole) * MONEY_MINOR_FACTOR + BigInt(fraction.padEnd(4, "0"))
  if (minor < 0n || minor >= MONEY_MINOR_LIMIT) {
    throw new SplitReleaseValidationError("A money amount is outside the representable range.")
  }
  return minor
}

function canonicalMoney(minor: bigint): string {
  if (minor < 0n || minor >= MONEY_MINOR_LIMIT) {
    throw new SplitReleaseValidationError("A money amount is outside the representable range.")
  }
  return minorUnitsToMoney(minor)
}

function assertBps(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new SplitReleaseValidationError(`${label} must be an integer between 0 and 10000.`)
  }
}

export interface SplitAllocation {
  readonly activityId: SplitSettlementActivity
  readonly currency: typeof NGN_CURRENCY
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly buyerPayment: string
  readonly sellerCommissionBps: number | null
  readonly sellerCommission: string
  readonly sellerPayout: string
  readonly riderShareBps: number
  readonly riderPayout: string
  readonly platformDeliveryMargin: string
  readonly platformFee: string
  readonly minor: {
    readonly itemSubtotal: bigint
    readonly sellerCommission: bigint
    readonly sellerPayout: bigint
    readonly deliveryFee: bigint
    readonly riderPayout: bigint
    readonly platformDeliveryMargin: bigint
    readonly platformFee: bigint
    readonly buyerPayment: bigint
  }
}

/**
 * D-04-05 order split through the shared `ep04-v1` pure engine. Missing,
 * ambiguous or malformed configuration is rejected by the callers' selectors;
 * this function performs the pure allocation arithmetic only.
 */
export function computeOrderSplitAllocation(input: {
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly sellerCommissionBps: number
  readonly riderShareBps: number
}): SplitAllocation {
  let computation
  try {
    computation = computeSplit(input)
  } catch (error) {
    throw new SplitReleaseValidationError(
      error instanceof Error ? error.message : "The order split input is invalid.",
    )
  }
  const minor = computation.minor
  return {
    activityId: "market.buy",
    currency: NGN_CURRENCY,
    itemSubtotal: computation.breakdown.itemSubtotal,
    deliveryFee: computation.breakdown.deliveryFee,
    buyerPayment: computation.breakdown.buyerPayment,
    sellerCommissionBps: input.sellerCommissionBps,
    sellerCommission: computation.breakdown.sellerCommission,
    sellerPayout: computation.breakdown.sellerPayout,
    riderShareBps: input.riderShareBps,
    riderPayout: computation.breakdown.riderPayout,
    platformDeliveryMargin: computation.breakdown.platformDeliveryMargin,
    platformFee: computation.breakdown.platformFee,
    minor: {
      itemSubtotal: minor.itemSubtotal,
      sellerCommission: minor.sellerCommission,
      sellerPayout: minor.sellerPayout,
      deliveryFee: minor.deliveryFee,
      riderPayout: minor.riderPayout,
      platformDeliveryMargin: minor.platformDeliveryMargin,
      platformFee: minor.platformFee,
      buyerPayment: minor.buyerPayment,
    },
  }
}

/**
 * Shared half-up rider-share payout for a delivery/errand fee. Accepts a
 * non-negative fee (including an explicit zero-fee configuration) and never
 * supplies a default share or rate.
 */
export function computeRiderPayout(input: {
  readonly deliveryFee: string
  readonly riderShareBps: number
}): string {
  const deliveryFeeMinor = parseSplitMoney(input.deliveryFee)
  assertBps(input.riderShareBps, "riderShareBps")
  return canonicalMoney(
    roundHalfUpDiv(deliveryFeeMinor * BigInt(input.riderShareBps), EP04_BPS_DENOMINATOR),
  )
}

/**
 * D-04-05 errand split: the errand fee is the full buyer payment; there is no
 * seller or item subtotal. The rider receives the configured share and the
 * platform delivery margin is the remainder; the sum invariant still holds.
 */
export function computeErrandSplitAllocation(input: {
  readonly deliveryFee: string
  readonly riderShareBps: number
}): SplitAllocation {
  const deliveryFeeMinor = parseSplitMoney(input.deliveryFee)
  if (deliveryFeeMinor <= 0n) {
    throw new SplitReleaseValidationError("The errand delivery fee must be positive.")
  }
  assertBps(input.riderShareBps, "riderShareBps")
  const riderPayoutMinor = roundHalfUpDiv(
    deliveryFeeMinor * BigInt(input.riderShareBps),
    EP04_BPS_DENOMINATOR,
  )
  const platformDeliveryMarginMinor = deliveryFeeMinor - riderPayoutMinor
  const buyerPaymentMinor = deliveryFeeMinor
  if (riderPayoutMinor + platformDeliveryMarginMinor !== buyerPaymentMinor) {
    throw new SplitReleaseValidationError("The errand split does not conserve the buyer payment.")
  }
  const allocation: SplitAllocation = {
    activityId: "errands.request",
    currency: NGN_CURRENCY,
    itemSubtotal: "0.0000",
    deliveryFee: canonicalMoney(deliveryFeeMinor),
    buyerPayment: canonicalMoney(buyerPaymentMinor),
    sellerCommissionBps: null,
    sellerCommission: "0.0000",
    sellerPayout: "0.0000",
    riderShareBps: input.riderShareBps,
    riderPayout: canonicalMoney(riderPayoutMinor),
    platformDeliveryMargin: canonicalMoney(platformDeliveryMarginMinor),
    platformFee: canonicalMoney(platformDeliveryMarginMinor),
    minor: {
      itemSubtotal: 0n,
      sellerCommission: 0n,
      sellerPayout: 0n,
      deliveryFee: deliveryFeeMinor,
      riderPayout: riderPayoutMinor,
      platformDeliveryMargin: platformDeliveryMarginMinor,
      platformFee: platformDeliveryMarginMinor,
      buyerPayment: buyerPaymentMinor,
    },
  }
  if (
    allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee !==
    allocation.minor.buyerPayment
  ) {
    throw new SplitReleaseValidationError("The errand split violates the sum invariant.")
  }
  return allocation
}

export interface SplitRateInput {
  readonly activityId: SplitSettlementActivity
  readonly currency: string
  readonly at: string
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
}

export interface SplitRates {
  readonly sellerCommissionBps: number | null
  readonly riderShareBps: number
}

/**
 * Selects the effective-dated rates at the assessment instant through the
 * shared ep04-v1 engine. Missing, ambiguous or malformed configuration throws
 * `Ep04PricingError` (`CONFIGURATION_MISSING`); no default rate is used.
 */
export function selectSplitRates(input: SplitRateInput): SplitRates {
  if (input.currency !== NGN_CURRENCY) {
    throw new SplitReleaseValidationError("Split settlement supports NGN only.")
  }
  const feeConfiguration = requireEffectiveDeliveryFeeConfiguration(input.feeConfigurations, {
    currency: NGN_CURRENCY,
    at: input.at,
  })
  if (input.activityId === "errands.request") {
    return { sellerCommissionBps: null, riderShareBps: feeConfiguration.riderShareBps }
  }
  const commissionConfiguration = requireEffectiveSellerCommissionConfiguration(
    input.commissionConfigurations,
    { currency: NGN_CURRENCY, at: input.at },
  )
  return {
    sellerCommissionBps: commissionConfiguration.sellerCommissionBps,
    riderShareBps: feeConfiguration.riderShareBps,
  }
}

export {
  EP04_BPS_DENOMINATOR,
  EP04_NGN_CURRENCY,
  EP04_ROUNDING_POLICY,
  EP04_SPLIT_SPEC_VERSION,
  Ep04PricingError,
  computeDeliveryFee,
  computeReleasedReversal,
  computeSplit,
  computeUnreleasedFullRefund,
  evaluatePayeeEligibility,
  evaluateReleaseTiming,
  quoteDeliveryOrder,
  requireEffectiveDeliveryFeeConfiguration,
  requireEffectiveSellerCommissionConfiguration,
  roundHalfUpDiv,
  selectEffectiveDeliveryFeeConfiguration,
  selectEffectiveSellerCommissionConfiguration,
  validateOutcomeAllocation,
}
export type {
  ConfigurationSelection,
  DeliveryFeeComputation,
  DeliveryFeeConfiguration,
  Ep04OrderQuote,
  Ep04PayeeEligibilityReason,
  Ep04PayeeRole,
  Ep04RefundLegs,
  Ep04SplitComputation,
  OutcomeAllocation,
  PayeeEligibilityDecision,
  QuoteDeliveryOrderInput,
  ReleaseTimingEvaluation,
  ReleaseTimingReason,
  SellerCommissionConfiguration,
  SplitBreakdown,
}
