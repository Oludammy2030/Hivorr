import { minorUnitsToMoney, moneyToMinorUnits } from "@hivorr/shared"

/**
 * Services fee computation (EP-03-031, BD-D02).
 *
 * The rate comes from effective-dated `services.fee_configurations` rows
 * (basis points; 100 = 1%). No rate is hard-coded. Escrow funding selects and
 * pins the single effective row on the milestone (EP-03 M-10); releases validate
 * and compute from that pinned snapshot instead of re-selecting at release.
 * Missing or ambiguous configuration denies funding, and an unpinned milestone
 * denies release, rather than assuming zero.
 *
 * Rounding policy: **half-up to the nearest minor unit (0.0001)** using integer
 * minor units. The fee is never negative and never exceeds gross; net is
 * gross − fee. `rateBps = 0` and `rateBps = 10_000` are representable only by
 * explicit configuration rows.
 */
export const FEE_RATE_BPS_DENOMINATOR = 10_000n
export const FEE_ROUNDING_POLICY = "half_up_minor_unit"

export interface FeeConfigurationInput {
  readonly id: string
  readonly rateBps: number
  readonly currency: string
  readonly effectiveFrom: string
  readonly effectiveTo: string | null
  readonly createdAt: string
}

export type FeeConfigurationSelection =
  | { readonly status: "selected"; readonly configuration: FeeConfigurationInput }
  | { readonly status: "missing" }
  | { readonly status: "ambiguous"; readonly count: number }

/**
 * Selects the one configuration active for the currency at `at`. Used at
 * funding time (with database `now()`) to preflight the snapshot that the
 * milestone trigger then authoritatively pins. Effective windows are half-open
 * `[effective_from, effective_to)`; a future, expired or wrong-currency row
 * does not apply. More than one applicable row is ambiguous and denies.
 */
export function selectEffectiveFeeConfiguration(
  configurations: readonly FeeConfigurationInput[],
  input: { readonly currency: string; readonly at: string },
): FeeConfigurationSelection {
  const at = Date.parse(input.at)
  if (!Number.isFinite(at)) return { status: "missing" }
  const applicable = configurations.filter((configuration) => {
    if (configuration.currency !== input.currency) return false
    const from = Date.parse(configuration.effectiveFrom)
    if (!Number.isFinite(from) || from > at) return false
    if (configuration.effectiveTo === null) return true
    const to = Date.parse(configuration.effectiveTo)
    return Number.isFinite(to) && to > at
  })
  if (applicable.length === 0) return { status: "missing" }
  if (applicable.length > 1) return { status: "ambiguous", count: applicable.length }
  return { status: "selected", configuration: applicable[0]! }
}

export class FeeValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "FeeValidationError"
  }
}

export interface FeeComputation {
  readonly gross: string
  readonly fee: string
  readonly net: string
  readonly grossMinor: bigint
  readonly feeMinor: bigint
  readonly netMinor: bigint
  readonly rateBps: number
  readonly roundingPolicy: typeof FEE_ROUNDING_POLICY
}

/** Computes gross/fee/net in integer minor units with explicit half-up rounding. */
export function computeServiceFee(input: {
  readonly gross: string
  readonly rateBps: number
}): FeeComputation {
  const grossMinor = moneyToMinorUnits(input.gross)
  if (grossMinor === null) {
    throw new FeeValidationError("The gross amount must be a positive numeric(20,4) value.")
  }
  if (
    !Number.isInteger(input.rateBps) ||
    input.rateBps < 0 ||
    input.rateBps > Number(FEE_RATE_BPS_DENOMINATOR)
  ) {
    throw new FeeValidationError(
      "The fee rate must be an integer number of basis points (0–10000).",
    )
  }
  const rateBps = BigInt(input.rateBps)
  const feeMinor = (grossMinor * rateBps + FEE_RATE_BPS_DENOMINATOR / 2n) / FEE_RATE_BPS_DENOMINATOR
  const netMinor = grossMinor - feeMinor
  return {
    gross: minorUnitsToMoney(grossMinor),
    fee: minorUnitsToMoney(feeMinor),
    net: minorUnitsToMoney(netMinor),
    grossMinor,
    feeMinor,
    netMinor,
    rateBps: input.rateBps,
    roundingPolicy: FEE_ROUNDING_POLICY,
  }
}

export interface FeeReleasePostingInput {
  readonly accountId: string
  readonly direction: "debit" | "credit"
  readonly amount: string
  readonly currency: string
  readonly activityId: string
}

/**
 * Builds the balanced release postings for a fee-split release:
 *   debit professional wallet net, debit fee revenue fee, credit escrow gross.
 * A zero net or zero fee omits that posting; the entry always balances.
 */
export function buildFeeReleasePostings(input: {
  readonly currency: string
  readonly computation: FeeComputation
  readonly escrowAccountId: string
  readonly professionalWalletAccountId: string
  readonly feeRevenueAccountId?: string | null
  readonly activityId?: string
}): readonly FeeReleasePostingInput[] {
  const { computation } = input
  const activityId = input.activityId ?? "services.hire"
  if (computation.grossMinor <= 0n) {
    throw new FeeValidationError("A release gross must be positive.")
  }
  if (computation.feeMinor + computation.netMinor !== computation.grossMinor) {
    throw new FeeValidationError("Fee and net must sum to gross.")
  }
  if (computation.feeMinor > 0n && !input.feeRevenueAccountId) {
    throw new FeeValidationError("A fee revenue account is required when the fee is positive.")
  }
  const postings: FeeReleasePostingInput[] = []
  if (computation.netMinor > 0n) {
    postings.push({
      accountId: input.professionalWalletAccountId,
      direction: "debit",
      amount: computation.net,
      currency: input.currency,
      activityId,
    })
  }
  if (computation.feeMinor > 0n) {
    postings.push({
      accountId: input.feeRevenueAccountId!,
      direction: "debit",
      amount: computation.fee,
      currency: input.currency,
      activityId,
    })
  }
  postings.push({
    accountId: input.escrowAccountId,
    direction: "credit",
    amount: computation.gross,
    currency: input.currency,
    activityId,
  })
  return postings
}
