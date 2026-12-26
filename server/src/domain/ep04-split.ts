import {
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  MONEY_MINOR_FACTOR,
  MONEY_MINOR_LIMIT,
  deliveryFeeConfigurationSchema,
  distanceKmSchema,
  moneyAmountSchema,
  minorUnitsToMoney,
  sellerCommissionConfigurationSchema,
  splitBreakdownSchema,
  weightKgSchema,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
  type SplitBreakdown,
} from "@hivorr/shared"

/**
 * Pure delivery pricing and multi-payee split engine (`ep04-v1`, EP-04-003).
 *
 * Implements the founder-approved D-04-05 rule and D-04-06 release timing.
 * All arithmetic uses integer minor units (the repository's 1/10,000 NGN unit,
 * `MONEY_SCALE = 4`; 1 kobo = 100 minor units). No floating point, I/O, clock,
 * AI, fallback rate or code default is used. Missing, ambiguous, malformed or
 * wrong-currency configuration fails closed with `CONFIGURATION_MISSING`.
 */
export const EP04_SPLIT_SPEC_VERSION = "ep04-v1" as const
export const EP04_BPS_DENOMINATOR = 10_000n
export const EP04_ROUNDING_POLICY = "half_up_minor_unit" as const
export const EP04_AUTO_RELEASE_WINDOW_HOURS = 48
export const EP04_AUTO_RELEASE_WINDOW_MS = EP04_AUTO_RELEASE_WINDOW_HOURS * 60 * 60 * 1000
export const EP04_NGN_CURRENCY = "NGN" as const

export type Ep04PricingErrorCode = "CONFIGURATION_MISSING" | "VALIDATION_FAILED"
export type Ep04PricingErrorDetail =
  | "missing"
  | "ambiguous"
  | "invalid"
  | "invalid_amount"
  | "invalid_bps"
  | "invalid_measure"
  | "invalid_keys"
  | "invalid_role"
  | "overflow"
  | "invariant"
  | "currency"

export class Ep04PricingError extends Error {
  readonly code: Ep04PricingErrorCode
  readonly detail: Ep04PricingErrorDetail

  constructor(code: Ep04PricingErrorCode, detail: Ep04PricingErrorDetail, message: string) {
    super(message)
    this.name = "Ep04PricingError"
    this.code = code
    this.detail = detail
  }
}

export type ConfigurationSelection<T> =
  | { readonly status: "selected"; readonly configuration: T }
  | { readonly status: "missing" }
  | { readonly status: "ambiguous"; readonly count: number }
  | { readonly status: "invalid"; readonly count: number }

function parseNonNegativeMoneyMinor(value: string): bigint | null {
  if (!moneyAmountSchema.safeParse(value).success) return null
  const [whole = "0", fraction = ""] = value.split(".")
  const minor = BigInt(whole) * MONEY_MINOR_FACTOR + BigInt(fraction.padEnd(4, "0"))
  if (minor < 0n || minor >= MONEY_MINOR_LIMIT) return null
  return minor
}

function parsePositiveMoneyMinor(value: string): bigint | null {
  const minor = parseNonNegativeMoneyMinor(value)
  return minor !== null && minor > 0n ? minor : null
}

function parseMeasureThousandths(
  value: string,
  schema: typeof distanceKmSchema | typeof weightKgSchema,
): bigint | null {
  if (!schema.safeParse(value).success) return null
  const [whole = "0", fraction = ""] = value.split(".")
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"))
}

function isEffectiveAt(
  configuration: { effectiveFrom: string; effectiveTo: string | null },
  atMs: number,
): boolean {
  const from = Date.parse(configuration.effectiveFrom)
  if (!Number.isFinite(from) || from > atMs) return false
  if (configuration.effectiveTo === null) return true
  const to = Date.parse(configuration.effectiveTo)
  return Number.isFinite(to) && to > atMs
}

/**
 * Selects the one delivery-fee configuration active for NGN at `at`.
 * Effective windows are half-open `[effectiveFrom, effectiveTo)`. A malformed
 * row makes the selection invalid (fail closed); more than one applicable row
 * is ambiguous; none is missing.
 */
export function selectEffectiveDeliveryFeeConfiguration(
  configurations: readonly unknown[],
  input: { readonly currency: string; readonly at: string },
): ConfigurationSelection<DeliveryFeeConfiguration> {
  const atMs = Date.parse(input.at)
  if (!Number.isFinite(atMs) || input.currency !== EP04_NGN_CURRENCY) return { status: "missing" }
  let invalid = 0
  const applicable: DeliveryFeeConfiguration[] = []
  for (const row of configurations) {
    const parsed = deliveryFeeConfigurationSchema.safeParse(row)
    if (!parsed.success) {
      invalid += 1
      continue
    }
    if (parsed.data.currency !== input.currency) continue
    if (isEffectiveAt(parsed.data, atMs)) applicable.push(parsed.data)
  }
  if (invalid > 0) return { status: "invalid", count: invalid }
  if (applicable.length === 0) return { status: "missing" }
  if (applicable.length > 1) return { status: "ambiguous", count: applicable.length }
  return { status: "selected", configuration: applicable[0]! }
}

export function selectEffectiveSellerCommissionConfiguration(
  configurations: readonly unknown[],
  input: { readonly currency: string; readonly at: string },
): ConfigurationSelection<SellerCommissionConfiguration> {
  const atMs = Date.parse(input.at)
  if (!Number.isFinite(atMs) || input.currency !== EP04_NGN_CURRENCY) return { status: "missing" }
  let invalid = 0
  const applicable: SellerCommissionConfiguration[] = []
  for (const row of configurations) {
    const parsed = sellerCommissionConfigurationSchema.safeParse(row)
    if (!parsed.success) {
      invalid += 1
      continue
    }
    if (parsed.data.currency !== input.currency) continue
    if (isEffectiveAt(parsed.data, atMs)) applicable.push(parsed.data)
  }
  if (invalid > 0) return { status: "invalid", count: invalid }
  if (applicable.length === 0) return { status: "missing" }
  if (applicable.length > 1) return { status: "ambiguous", count: applicable.length }
  return { status: "selected", configuration: applicable[0]! }
}

function configurationMissing(
  status: "missing" | "ambiguous" | "invalid",
  label: string,
): Ep04PricingError {
  return new Ep04PricingError(
    "CONFIGURATION_MISSING",
    status,
    `${label} configuration is ${status}; no approved configuration applies.`,
  )
}

export function requireEffectiveDeliveryFeeConfiguration(
  configurations: readonly unknown[],
  input: { readonly currency: string; readonly at: string },
): DeliveryFeeConfiguration {
  const selection = selectEffectiveDeliveryFeeConfiguration(configurations, input)
  if (selection.status !== "selected") throw configurationMissing(selection.status, "Delivery fee")
  return selection.configuration
}

export function requireEffectiveSellerCommissionConfiguration(
  configurations: readonly unknown[],
  input: { readonly currency: string; readonly at: string },
): SellerCommissionConfiguration {
  const selection = selectEffectiveSellerCommissionConfiguration(configurations, input)
  if (selection.status !== "selected") {
    throw configurationMissing(selection.status, "Seller commission")
  }
  return selection.configuration
}

function ceilExcessUnits(actualThousandths: bigint, includedThousandths: bigint): bigint {
  const excess =
    actualThousandths > includedThousandths ? actualThousandths - includedThousandths : 0n
  return (excess + 999n) / 1000n
}

export interface DeliveryFeeComputation {
  readonly deliveryFee: string
  readonly deliveryFeeMinor: bigint
  readonly baseFeeMinor: bigint
  readonly extraKmUnits: bigint
  readonly extraWeightUnits: bigint
  readonly perKmFeeMinor: bigint
  readonly perKgFeeMinor: bigint
  readonly currency: typeof EP04_NGN_CURRENCY
  readonly roundingPolicy: typeof EP04_ROUNDING_POLICY
}

/**
 * `baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0,
 * ceil(weightKg − includedKg)) × perKgFee`, computed in integer minor units.
 */
function assertKnownKeys(input: unknown, allowed: readonly string[], label: string): void {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_keys",
      `${label} must be an object with documented fields only.`,
    )
  }
  const allowedSet = new Set(allowed)
  if (Object.keys(input as Record<string, unknown>).some((key) => !allowedSet.has(key))) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_keys",
      `${label} carries an undocumented field.`,
    )
  }
}

export function computeDeliveryFee(input: {
  readonly distanceKm: string
  readonly weightKg: string
  readonly configuration: DeliveryFeeConfiguration
}): DeliveryFeeComputation {
  assertKnownKeys(input, ["distanceKm", "weightKg", "configuration"], "Delivery fee input")
  const configParsed = deliveryFeeConfigurationSchema.safeParse(input.configuration)
  if (!configParsed.success) {
    throw configurationMissing("invalid", "Delivery fee")
  }
  const configuration = configParsed.data

  const distanceThousandths = parseMeasureThousandths(input.distanceKm, distanceKmSchema)
  if (distanceThousandths === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_measure",
      "distanceKm must be a non-negative decimal with at most three fractional digits.",
    )
  }
  const weightThousandths = parseMeasureThousandths(input.weightKg, weightKgSchema)
  if (weightThousandths === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_measure",
      "weightKg must be a non-negative decimal with at most three fractional digits.",
    )
  }
  const includedKmThousandths = parseMeasureThousandths(configuration.includedKm, distanceKmSchema)
  const includedKgThousandths = parseMeasureThousandths(configuration.includedKg, weightKgSchema)
  const baseFeeMinor = parseNonNegativeMoneyMinor(configuration.baseFee)
  const perKmFeeMinor = parseNonNegativeMoneyMinor(configuration.perKmFee)
  const perKgFeeMinor = parseNonNegativeMoneyMinor(configuration.perKgFee)
  if (
    includedKmThousandths === null ||
    includedKgThousandths === null ||
    baseFeeMinor === null ||
    perKmFeeMinor === null ||
    perKgFeeMinor === null
  ) {
    throw configurationMissing("invalid", "Delivery fee")
  }

  const extraKmUnits = ceilExcessUnits(distanceThousandths, includedKmThousandths)
  const extraWeightUnits = ceilExcessUnits(weightThousandths, includedKgThousandths)
  const deliveryFeeMinor =
    baseFeeMinor + extraKmUnits * perKmFeeMinor + extraWeightUnits * perKgFeeMinor
  if (deliveryFeeMinor >= MONEY_MINOR_LIMIT) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "overflow",
      "The delivery fee exceeds the representable numeric(20,4) amount.",
    )
  }

  return {
    deliveryFee: minorUnitsToMoney(deliveryFeeMinor),
    deliveryFeeMinor,
    baseFeeMinor,
    extraKmUnits,
    extraWeightUnits,
    perKmFeeMinor,
    perKgFeeMinor,
    currency: configuration.currency,
    roundingPolicy: EP04_ROUNDING_POLICY,
  }
}

/** Integer half-up division for non-negative values. */
export function roundHalfUpDiv(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_amount",
      "Half-up division requires a non-negative numerator and positive denominator.",
    )
  }
  return (numerator + denominator / 2n) / denominator
}

export interface Ep04SplitComputation {
  readonly breakdown: SplitBreakdown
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
  readonly roundingPolicy: typeof EP04_ROUNDING_POLICY
}

function assertBps(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_bps",
      `${label} must be an integer number of basis points between 0 and 10000.`,
    )
  }
}

/**
 * Computes the D-04-05 breakdown:
 * `buyerPayment = itemSubtotal + deliveryFee`;
 * `sellerCommission = roundHalfUp(itemSubtotal × sellerCommissionBps / 10000)`;
 * `sellerPayout = itemSubtotal − sellerCommission`;
 * `riderPayout = roundHalfUp(deliveryFee × riderShareBps / 10000)`;
 * `platformDeliveryMargin = deliveryFee − riderPayout`;
 * `platformFee = sellerCommission + platformDeliveryMargin`;
 * `sellerPayout + riderPayout + platformFee = buyerPayment`.
 */
export function computeSplit(input: {
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly sellerCommissionBps: number
  readonly riderShareBps: number
}): Ep04SplitComputation {
  assertKnownKeys(
    input,
    ["itemSubtotal", "deliveryFee", "sellerCommissionBps", "riderShareBps"],
    "Split input",
  )
  const itemSubtotalMinor = parsePositiveMoneyMinor(input.itemSubtotal)
  if (itemSubtotalMinor === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_amount",
      "itemSubtotal must be a positive numeric(20,4) amount.",
    )
  }
  const deliveryFeeMinor = parseNonNegativeMoneyMinor(input.deliveryFee)
  if (deliveryFeeMinor === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_amount",
      "deliveryFee must be a non-negative numeric(20,4) amount.",
    )
  }
  assertBps(input.sellerCommissionBps, "sellerCommissionBps")
  assertBps(input.riderShareBps, "riderShareBps")

  const sellerCommissionMinor = roundHalfUpDiv(
    itemSubtotalMinor * BigInt(input.sellerCommissionBps),
    EP04_BPS_DENOMINATOR,
  )
  const sellerPayoutMinor = itemSubtotalMinor - sellerCommissionMinor
  const riderPayoutMinor = roundHalfUpDiv(
    deliveryFeeMinor * BigInt(input.riderShareBps),
    EP04_BPS_DENOMINATOR,
  )
  const platformDeliveryMarginMinor = deliveryFeeMinor - riderPayoutMinor
  const platformFeeMinor = sellerCommissionMinor + platformDeliveryMarginMinor
  const buyerPaymentMinor = itemSubtotalMinor + deliveryFeeMinor

  if (buyerPaymentMinor >= MONEY_MINOR_LIMIT) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "overflow",
      "The buyer payment exceeds the representable numeric(20,4) amount.",
    )
  }
  if (sellerPayoutMinor + riderPayoutMinor + platformFeeMinor !== buyerPaymentMinor) {
    throw new Ep04PricingError("VALIDATION_FAILED", "invariant", "Split invariant violation.")
  }

  const breakdown = splitBreakdownSchema.parse({
    itemSubtotal: minorUnitsToMoney(itemSubtotalMinor),
    sellerCommissionBps: input.sellerCommissionBps,
    sellerCommission: minorUnitsToMoney(sellerCommissionMinor),
    sellerPayout: minorUnitsToMoney(sellerPayoutMinor),
    deliveryFee: minorUnitsToMoney(deliveryFeeMinor),
    riderShareBps: input.riderShareBps,
    riderPayout: minorUnitsToMoney(riderPayoutMinor),
    platformDeliveryMargin: minorUnitsToMoney(platformDeliveryMarginMinor),
    platformFee: minorUnitsToMoney(platformFeeMinor),
    buyerPayment: minorUnitsToMoney(buyerPaymentMinor),
    currency: EP04_NGN_CURRENCY,
  })

  return {
    breakdown,
    minor: {
      itemSubtotal: itemSubtotalMinor,
      sellerCommission: sellerCommissionMinor,
      sellerPayout: sellerPayoutMinor,
      deliveryFee: deliveryFeeMinor,
      riderPayout: riderPayoutMinor,
      platformDeliveryMargin: platformDeliveryMarginMinor,
      platformFee: platformFeeMinor,
      buyerPayment: buyerPaymentMinor,
    },
    roundingPolicy: EP04_ROUNDING_POLICY,
  }
}

export interface QuoteDeliveryOrderInput {
  readonly itemSubtotal: string
  readonly distanceKm: string
  readonly weightKg: string
  readonly at: string
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
}

export interface Ep04OrderQuote {
  readonly specVersion: typeof EP04_SPLIT_SPEC_VERSION
  readonly currency: typeof EP04_NGN_CURRENCY
  readonly at: string
  readonly deliveryFee: DeliveryFeeComputation
  readonly split: Ep04SplitComputation
  readonly breakdown: SplitBreakdown
}

/**
 * Selects both effective-dated configurations at `at` for NGN and computes
 * the delivery/errand fee and split. Any missing, ambiguous or malformed
 * configuration denies with `CONFIGURATION_MISSING`; no default is applied.
 */
export function quoteDeliveryOrder(input: QuoteDeliveryOrderInput): Ep04OrderQuote {
  assertKnownKeys(
    input,
    [
      "itemSubtotal",
      "distanceKm",
      "weightKg",
      "at",
      "feeConfigurations",
      "commissionConfigurations",
    ],
    "Quote input",
  )
  if (parsePositiveMoneyMinor(input.itemSubtotal) === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_amount",
      "itemSubtotal must be a positive numeric(20,4) amount.",
    )
  }
  if (parseMeasureThousandths(input.distanceKm, distanceKmSchema) === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_measure",
      "distanceKm must be a non-negative decimal with at most three fractional digits.",
    )
  }
  if (parseMeasureThousandths(input.weightKg, weightKgSchema) === null) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_measure",
      "weightKg must be a non-negative decimal with at most three fractional digits.",
    )
  }

  const feeConfiguration = requireEffectiveDeliveryFeeConfiguration(input.feeConfigurations, {
    currency: EP04_NGN_CURRENCY,
    at: input.at,
  })
  const commissionConfiguration = requireEffectiveSellerCommissionConfiguration(
    input.commissionConfigurations,
    { currency: EP04_NGN_CURRENCY, at: input.at },
  )
  const deliveryFee = computeDeliveryFee({
    distanceKm: input.distanceKm,
    weightKg: input.weightKg,
    configuration: feeConfiguration,
  })
  const split = computeSplit({
    itemSubtotal: input.itemSubtotal,
    deliveryFee: deliveryFee.deliveryFee,
    sellerCommissionBps: commissionConfiguration.sellerCommissionBps,
    riderShareBps: feeConfiguration.riderShareBps,
  })

  return {
    specVersion: EP04_SPLIT_SPEC_VERSION,
    currency: EP04_NGN_CURRENCY,
    at: input.at,
    deliveryFee,
    split,
    breakdown: split.breakdown,
  }
}

export interface Ep04RefundLegs {
  readonly currency: typeof EP04_NGN_CURRENCY
  readonly buyerRefund: string
  readonly sellerPayoutReversal: string
  readonly riderPayoutReversal: string
  readonly platformFeeReversal: string
  readonly minor: {
    readonly buyerRefund: bigint
    readonly sellerPayoutReversal: bigint
    readonly riderPayoutReversal: bigint
    readonly platformFeeReversal: bigint
  }
}

function parseBreakdownComponents(breakdown: SplitBreakdown): {
  readonly parsed: SplitBreakdown
  readonly itemSubtotalMinor: bigint
  readonly sellerCommissionMinor: bigint
  readonly sellerPayoutMinor: bigint
  readonly deliveryFeeMinor: bigint
  readonly riderPayoutMinor: bigint
  readonly platformDeliveryMarginMinor: bigint
  readonly platformFeeMinor: bigint
  readonly buyerPaymentMinor: bigint
} {
  const parsed = splitBreakdownSchema.safeParse(breakdown)
  if (!parsed.success) {
    throw new Ep04PricingError("VALIDATION_FAILED", "invalid_amount", "Split breakdown is invalid.")
  }
  const value = parsed.data
  // Errand breakdowns have a zero item subtotal (the delivery/errand fee is the full buyer
  // payment), so reversal parsing accepts a zero subtotal while still requiring a positive
  // buyer payment and the exact conservation identities below.
  const itemSubtotalMinor = parseNonNegativeMoneyMinor(value.itemSubtotal)
  const sellerCommissionMinor = parseNonNegativeMoneyMinor(value.sellerCommission)
  const sellerPayoutMinor = parseNonNegativeMoneyMinor(value.sellerPayout)
  const deliveryFeeMinor = parseNonNegativeMoneyMinor(value.deliveryFee)
  const riderPayoutMinor = parseNonNegativeMoneyMinor(value.riderPayout)
  const platformDeliveryMarginMinor = parseNonNegativeMoneyMinor(value.platformDeliveryMargin)
  const platformFeeMinor = parseNonNegativeMoneyMinor(value.platformFee)
  const buyerPaymentMinor = parsePositiveMoneyMinor(value.buyerPayment)
  if (
    itemSubtotalMinor === null ||
    sellerCommissionMinor === null ||
    sellerPayoutMinor === null ||
    deliveryFeeMinor === null ||
    riderPayoutMinor === null ||
    platformDeliveryMarginMinor === null ||
    platformFeeMinor === null ||
    buyerPaymentMinor === null ||
    sellerPayoutMinor + riderPayoutMinor + platformFeeMinor !== buyerPaymentMinor ||
    itemSubtotalMinor + deliveryFeeMinor !== buyerPaymentMinor
  ) {
    throw new Ep04PricingError("VALIDATION_FAILED", "invariant", "Split breakdown is unbalanced.")
  }
  return {
    parsed: value,
    itemSubtotalMinor,
    sellerCommissionMinor,
    sellerPayoutMinor,
    deliveryFeeMinor,
    riderPayoutMinor,
    platformDeliveryMarginMinor,
    platformFeeMinor,
    buyerPaymentMinor,
  }
}

/** Pre-dispatch full refund: the held buyer payment returns; no payee receives value. */
export function computeUnreleasedFullRefund(breakdown: SplitBreakdown): Ep04RefundLegs {
  const components = parseBreakdownComponents(breakdown)
  return {
    currency: EP04_NGN_CURRENCY,
    buyerRefund: minorUnitsToMoney(components.buyerPaymentMinor),
    sellerPayoutReversal: "0.0000",
    riderPayoutReversal: "0.0000",
    platformFeeReversal: "0.0000",
    minor: {
      buyerRefund: components.buyerPaymentMinor,
      sellerPayoutReversal: 0n,
      riderPayoutReversal: 0n,
      platformFeeReversal: 0n,
    },
  }
}

/** Exact mirror of a released split: each payee leg is reversed in full. */
export function computeReleasedReversal(breakdown: SplitBreakdown): Ep04RefundLegs {
  const components = parseBreakdownComponents(breakdown)
  const reversed = {
    buyerRefund: components.buyerPaymentMinor,
    sellerPayoutReversal: components.sellerPayoutMinor,
    riderPayoutReversal: components.riderPayoutMinor,
    platformFeeReversal: components.platformFeeMinor,
  }
  if (
    reversed.sellerPayoutReversal + reversed.riderPayoutReversal + reversed.platformFeeReversal !==
    reversed.buyerRefund
  ) {
    throw new Ep04PricingError("VALIDATION_FAILED", "invariant", "Reversal does not balance.")
  }
  return {
    currency: EP04_NGN_CURRENCY,
    buyerRefund: minorUnitsToMoney(reversed.buyerRefund),
    sellerPayoutReversal: minorUnitsToMoney(reversed.sellerPayoutReversal),
    riderPayoutReversal: minorUnitsToMoney(reversed.riderPayoutReversal),
    platformFeeReversal: minorUnitsToMoney(reversed.platformFeeReversal),
    minor: reversed,
  }
}

export interface OutcomeAllocation {
  readonly currency: typeof EP04_NGN_CURRENCY
  readonly buyerPayment: string
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly minor: {
    readonly buyerPayment: bigint
    readonly buyerRefund: bigint
    readonly sellerPayout: bigint
    readonly riderPayout: bigint
    readonly platformFee: bigint
  }
}

/**
 * Validates a dual-control-approved partial/full refund outcome allocation:
 * non-negative amounts in NGN whose sum equals the buyer payment. The rule
 * does not invent how a partial outcome is divided; the approved amounts are
 * checked for conservation only.
 */
export function validateOutcomeAllocation(input: {
  readonly currency: string
  readonly buyerPayment: string
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
}): OutcomeAllocation {
  assertKnownKeys(
    input,
    ["currency", "buyerPayment", "buyerRefund", "sellerPayout", "riderPayout", "platformFee"],
    "Outcome allocation input",
  )
  if (input.currency !== EP04_NGN_CURRENCY) {
    throw new Ep04PricingError("VALIDATION_FAILED", "currency", "Outcome currency must be NGN.")
  }
  const buyerPaymentMinor = parsePositiveMoneyMinor(input.buyerPayment)
  const buyerRefundMinor = parseNonNegativeMoneyMinor(input.buyerRefund)
  const sellerPayoutMinor = parseNonNegativeMoneyMinor(input.sellerPayout)
  const riderPayoutMinor = parseNonNegativeMoneyMinor(input.riderPayout)
  const platformFeeMinor = parseNonNegativeMoneyMinor(input.platformFee)
  if (
    buyerPaymentMinor === null ||
    buyerRefundMinor === null ||
    sellerPayoutMinor === null ||
    riderPayoutMinor === null ||
    platformFeeMinor === null
  ) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_amount",
      "Outcome amounts are invalid.",
    )
  }
  if (
    buyerRefundMinor + sellerPayoutMinor + riderPayoutMinor + platformFeeMinor !==
    buyerPaymentMinor
  ) {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invariant",
      "Outcome allocation must sum to the buyer payment.",
    )
  }
  return {
    currency: EP04_NGN_CURRENCY,
    buyerPayment: minorUnitsToMoney(buyerPaymentMinor),
    buyerRefund: minorUnitsToMoney(buyerRefundMinor),
    sellerPayout: minorUnitsToMoney(sellerPayoutMinor),
    riderPayout: minorUnitsToMoney(riderPayoutMinor),
    platformFee: minorUnitsToMoney(platformFeeMinor),
    minor: {
      buyerPayment: buyerPaymentMinor,
      buyerRefund: buyerRefundMinor,
      sellerPayout: sellerPayoutMinor,
      riderPayout: riderPayoutMinor,
      platformFee: platformFeeMinor,
    },
  }
}

export type ReleaseTimingReason =
  | "CONFIRMED"
  | "AUTO_RELEASE_DUE"
  | "AWAITING_COMPLETION"
  | "AWAITING_WINDOW"
  | "DISPUTE_OPEN"
  | "INVALID_TIMESTAMP"

export interface ReleaseTimingEvaluation {
  readonly eligible: boolean
  readonly reason: ReleaseTimingReason
  readonly autoReleaseAt: string | null
}

/**
 * D-04-06 timing: an open dispute blocks release; buyer/requester confirmation
 * releases immediately; otherwise 48 hours after the stored completion time
 * auto-release becomes due. The cancellation boundary remains G0-10 and is not
 * encoded here.
 */
export function evaluateReleaseTiming(input: {
  readonly deliveredAt: string | null
  readonly confirmedAt: string | null
  readonly disputeOpen: boolean
  readonly now: string
}): ReleaseTimingEvaluation {
  if (input.disputeOpen) {
    return { eligible: false, reason: "DISPUTE_OPEN", autoReleaseAt: null }
  }
  if (input.confirmedAt !== null) {
    const confirmedMs = Date.parse(input.confirmedAt)
    if (!Number.isFinite(confirmedMs)) {
      return { eligible: false, reason: "INVALID_TIMESTAMP", autoReleaseAt: null }
    }
    return { eligible: true, reason: "CONFIRMED", autoReleaseAt: null }
  }
  if (input.deliveredAt === null) {
    return { eligible: false, reason: "AWAITING_COMPLETION", autoReleaseAt: null }
  }
  const deliveredMs = Date.parse(input.deliveredAt)
  if (!Number.isFinite(deliveredMs)) {
    return { eligible: false, reason: "INVALID_TIMESTAMP", autoReleaseAt: null }
  }
  const autoReleaseAt = new Date(deliveredMs + EP04_AUTO_RELEASE_WINDOW_MS).toISOString()
  const nowMs = Date.parse(input.now)
  if (!Number.isFinite(nowMs)) {
    return { eligible: false, reason: "INVALID_TIMESTAMP", autoReleaseAt }
  }
  if (nowMs >= deliveredMs + EP04_AUTO_RELEASE_WINDOW_MS) {
    return { eligible: true, reason: "AUTO_RELEASE_DUE", autoReleaseAt }
  }
  return { eligible: false, reason: "AWAITING_WINDOW", autoReleaseAt }
}

export const EP04_PAYEE_ROLES = ["seller", "rider"] as const

export type Ep04PayeeRole = (typeof EP04_PAYEE_ROLES)[number]

export type Ep04PayeeEligibilityReason =
  | "ACCOUNT_INACTIVE"
  | "ACTIVITY_INACTIVE"
  | "IDENTITY_NOT_APPROVED"
  | "LANE_NOT_APPROVED"
  | "KYC_REQUIRED"
  | "PAYOUT_DESTINATION_REQUIRED"

export interface PayeeEligibilityDecision {
  readonly role: Ep04PayeeRole
  readonly eligible: boolean
  readonly reasons: readonly Ep04PayeeEligibilityReason[]
}

/**
 * D-04-05/07 payee gate: an active account and activity, approved identity and
 * applicable lane (seller or logistics), KYC tier_1+ and a verified bound
 * payout destination are required; `tier_0` receives nothing.
 */
export function evaluatePayeeEligibility(input: {
  readonly role: string
  readonly accountActive: boolean
  readonly activityActive: boolean
  readonly identityApproved: boolean
  readonly laneApproved: boolean
  readonly kycTier: string
  readonly payoutDestinationVerified: boolean
}): PayeeEligibilityDecision {
  if (input.role !== "seller" && input.role !== "rider") {
    throw new Ep04PricingError(
      "VALIDATION_FAILED",
      "invalid_role",
      "Payee role must be seller or rider.",
    )
  }
  const reasons: Ep04PayeeEligibilityReason[] = []
  if (!input.accountActive) reasons.push("ACCOUNT_INACTIVE")
  if (!input.activityActive) reasons.push("ACTIVITY_INACTIVE")
  if (!input.identityApproved) reasons.push("IDENTITY_NOT_APPROVED")
  if (!input.laneApproved) reasons.push("LANE_NOT_APPROVED")
  if (!(FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(input.kycTier)) {
    reasons.push("KYC_REQUIRED")
  }
  if (!input.payoutDestinationVerified) reasons.push("PAYOUT_DESTINATION_REQUIRED")
  return { role: input.role, eligible: reasons.length === 0, reasons }
}
