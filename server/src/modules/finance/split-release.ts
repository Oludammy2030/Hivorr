import {
  NGN_CURRENCY,
  minorUnitsToMoney,
  splitSettlementSchema,
  type SplitReleaseTrigger,
  type SplitSettlement,
  type SplitSettlementActivity,
  type SplitSettlementStatus,
} from "@hivorr/shared"

import {
  SplitReleaseValidationError,
  parseSplitMoney,
  type SplitAllocation,
} from "./split-arithmetic"

/**
 * Pure multi-party split settlement postings and view rules (EP-04-030).
 *
 * Arithmetic, rounding, rate selection and allocations come from the single
 * EP-04-031 `split-arithmetic` facade over the `ep04-v1` engine. This module
 * validates the server-owned funding snapshot, builds balanced funding/release
 * postings and maps ledger-derived summary rows to the strict settlement view.
 * No database, clock, client input or I/O lives here.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function assertUuid(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new SplitReleaseValidationError(`${label} must be an identifier.`)
  }
}

export interface SplitFundingSnapshotInput {
  readonly activityId: string
  readonly activityRef: string
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
  readonly currency: string
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly buyerPayment: string
}

export interface SplitFundingSnapshot {
  readonly activityId: SplitSettlementActivity
  readonly activityRef: string
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
  readonly currency: typeof NGN_CURRENCY
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly buyerPayment: string
}

export interface SplitPosting {
  readonly accountId: string
  readonly direction: "debit" | "credit"
  readonly amount: string
  readonly currency: string
  readonly activityId: SplitSettlementActivity
}

function canonicalMoney(minor: bigint): string {
  return minorUnitsToMoney(minor)
}

/**
 * Validates the server-owned order/errand snapshot before any posting. The
 * buyer payment must equal item subtotal plus delivery fee; an errand has no
 * seller and no item subtotal; the three parties are distinct when present.
 */
export function normaliseSplitFundingSnapshot(
  input: SplitFundingSnapshotInput,
): SplitFundingSnapshot {
  if (input.activityId !== "market.buy" && input.activityId !== "errands.request") {
    throw new SplitReleaseValidationError("Split settlement is reserved for Buy or Errand.")
  }
  const activityId = input.activityId as SplitSettlementActivity
  assertUuid(input.activityRef, "activityRef")
  assertUuid(input.buyerAccountId, "buyerAccountId")
  if (input.currency !== NGN_CURRENCY) {
    throw new SplitReleaseValidationError("Split settlement supports NGN only.")
  }
  if (input.sellerAccountId !== null) assertUuid(input.sellerAccountId, "sellerAccountId")
  if (input.riderAccountId !== null) assertUuid(input.riderAccountId, "riderAccountId")

  if (activityId === "market.buy") {
    if (input.sellerAccountId === null) {
      throw new SplitReleaseValidationError("A Buy order requires exactly one seller payee.")
    }
  } else if (input.sellerAccountId !== null) {
    throw new SplitReleaseValidationError("An errand has no seller payee.")
  }
  if (input.sellerAccountId === input.buyerAccountId) {
    throw new SplitReleaseValidationError("The buyer and seller must be distinct accounts.")
  }
  if (
    input.riderAccountId !== null &&
    (input.riderAccountId === input.buyerAccountId ||
      input.riderAccountId === input.sellerAccountId)
  ) {
    throw new SplitReleaseValidationError("The rider must be distinct from buyer and seller.")
  }

  const itemSubtotalMinor = parseSplitMoney(input.itemSubtotal)
  const deliveryFeeMinor = parseSplitMoney(input.deliveryFee)
  const buyerPaymentMinor = parseSplitMoney(input.buyerPayment)
  if (buyerPaymentMinor <= 0n) {
    throw new SplitReleaseValidationError("The buyer payment must be positive.")
  }
  if (buyerPaymentMinor !== itemSubtotalMinor + deliveryFeeMinor) {
    throw new SplitReleaseValidationError("buyerPayment must equal itemSubtotal + deliveryFee.")
  }
  if (activityId === "market.buy" && itemSubtotalMinor <= 0n) {
    throw new SplitReleaseValidationError("A Buy order requires a positive item subtotal.")
  }
  if (activityId === "errands.request" && itemSubtotalMinor !== 0n) {
    throw new SplitReleaseValidationError("An errand has no item subtotal.")
  }

  return {
    activityId,
    activityRef: input.activityRef,
    buyerAccountId: input.buyerAccountId,
    sellerAccountId: input.sellerAccountId,
    riderAccountId: input.riderAccountId,
    currency: NGN_CURRENCY,
    itemSubtotal: canonicalMoney(itemSubtotalMinor),
    deliveryFee: canonicalMoney(deliveryFeeMinor),
    buyerPayment: canonicalMoney(buyerPaymentMinor),
  }
}

export function buildFundingPostings(input: {
  readonly currency: string
  readonly buyerWalletAccountId: string
  readonly escrowAccountId: string
  readonly buyerPayment: string
  readonly activityId: SplitSettlementActivity
}): readonly SplitPosting[] {
  assertUuid(input.buyerWalletAccountId, "buyerWalletAccountId")
  assertUuid(input.escrowAccountId, "escrowAccountId")
  const amountMinor = parseSplitMoney(input.buyerPayment)
  if (amountMinor <= 0n) {
    throw new SplitReleaseValidationError("The funding amount must be positive.")
  }
  const amount = canonicalMoney(amountMinor)
  return [
    {
      accountId: input.buyerWalletAccountId,
      direction: "credit",
      amount,
      currency: input.currency,
      activityId: input.activityId,
    },
    {
      accountId: input.escrowAccountId,
      direction: "debit",
      amount,
      currency: input.currency,
      activityId: input.activityId,
    },
  ]
}

/**
 * Builds the balanced release postings: debit each positive payee/fee leg and
 * credit the escrow account for the full buyer payment. Zero legs are omitted;
 * an absent account for a positive leg fails closed. The sum invariant is
 * checked in integer minor units before returning.
 */
export function buildSplitReleasePostings(input: {
  readonly currency: string
  readonly activityId: SplitSettlementActivity
  readonly allocation: SplitAllocation
  readonly escrowAccountId: string
  readonly sellerWalletAccountId?: string | null
  readonly riderWalletAccountId?: string | null
  readonly feeRevenueAccountId?: string | null
}): readonly SplitPosting[] {
  const { allocation } = input
  if (allocation.activityId !== input.activityId) {
    throw new SplitReleaseValidationError("The allocation does not match the activity.")
  }
  assertUuid(input.escrowAccountId, "escrowAccountId")
  if (allocation.currency !== input.currency) {
    throw new SplitReleaseValidationError(
      "The allocation currency differs from the entry currency.",
    )
  }
  if (
    allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee !==
    allocation.minor.buyerPayment
  ) {
    throw new SplitReleaseValidationError("The split does not conserve the buyer payment.")
  }

  const postings: SplitPosting[] = []
  if (allocation.minor.sellerPayout > 0n) {
    if (!input.sellerWalletAccountId) {
      throw new SplitReleaseValidationError(
        "A seller wallet account is required for seller payout.",
      )
    }
    assertUuid(input.sellerWalletAccountId, "sellerWalletAccountId")
    postings.push({
      accountId: input.sellerWalletAccountId,
      direction: "debit",
      amount: allocation.sellerPayout,
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  if (allocation.minor.riderPayout > 0n) {
    if (!input.riderWalletAccountId) {
      throw new SplitReleaseValidationError("A rider wallet account is required for rider payout.")
    }
    assertUuid(input.riderWalletAccountId, "riderWalletAccountId")
    postings.push({
      accountId: input.riderWalletAccountId,
      direction: "debit",
      amount: allocation.riderPayout,
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  if (allocation.minor.platformFee > 0n) {
    if (!input.feeRevenueAccountId) {
      throw new SplitReleaseValidationError(
        "A fee revenue account is required for the platform fee.",
      )
    }
    assertUuid(input.feeRevenueAccountId, "feeRevenueAccountId")
    postings.push({
      accountId: input.feeRevenueAccountId,
      direction: "debit",
      amount: allocation.platformFee,
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  postings.push({
    accountId: input.escrowAccountId,
    direction: "credit",
    amount: allocation.buyerPayment,
    currency: input.currency,
    activityId: input.activityId,
  })

  let debits = 0n
  let credits = 0n
  for (const posting of postings) {
    const minor = parseSplitMoney(posting.amount)
    if (posting.direction === "debit") debits += minor
    else credits += minor
  }
  if (debits !== credits || postings.length < 2) {
    throw new SplitReleaseValidationError("The split release postings do not balance.")
  }
  return postings
}

/**
 * Builds the balanced held-escrow refund postings: credit escrow and debit
 * the buyer wallet for the refunded amount (full or partial).
 */
export function buildHeldRefundPostings(input: {
  readonly currency: string
  readonly activityId: SplitSettlementActivity
  readonly buyerWalletAccountId: string
  readonly escrowAccountId: string
  readonly amount: string
}): readonly SplitPosting[] {
  if (input.currency !== NGN_CURRENCY) {
    throw new SplitReleaseValidationError("Split refunds support NGN only.")
  }
  assertUuid(input.buyerWalletAccountId, "buyerWalletAccountId")
  assertUuid(input.escrowAccountId, "escrowAccountId")
  const amountMinor = parseSplitMoney(input.amount)
  if (amountMinor <= 0n) {
    throw new SplitReleaseValidationError("The refund amount must be positive.")
  }
  const amount = canonicalMoney(amountMinor)
  return [
    {
      accountId: input.buyerWalletAccountId,
      direction: "debit",
      amount,
      currency: input.currency,
      activityId: input.activityId,
    },
    {
      accountId: input.escrowAccountId,
      direction: "credit",
      amount,
      currency: input.currency,
      activityId: input.activityId,
    },
  ]
}

/**
 * Builds the payout half of a held-split outcome allocation (dual-control
 * partial refund): debit positive seller/rider/platform legs and credit the
 * escrow account for their sum. Zero legs are omitted and every positive leg
 * requires its account; the sum invariant is checked in integer minor units.
 */
export function buildHeldOutcomeReleasePostings(input: {
  readonly currency: string
  readonly activityId: SplitSettlementActivity
  readonly escrowAccountId: string
  readonly sellerWalletAccountId?: string | null
  readonly riderWalletAccountId?: string | null
  readonly feeRevenueAccountId?: string | null
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
}): readonly SplitPosting[] {
  if (input.currency !== NGN_CURRENCY) {
    throw new SplitReleaseValidationError("Split refunds support NGN only.")
  }
  assertUuid(input.escrowAccountId, "escrowAccountId")
  const sellerMinor = parseSplitMoney(input.sellerPayout)
  const riderMinor = parseSplitMoney(input.riderPayout)
  const platformMinor = parseSplitMoney(input.platformFee)
  const totalMinor = sellerMinor + riderMinor + platformMinor
  if (totalMinor <= 0n) {
    throw new SplitReleaseValidationError("An outcome release requires a positive payout.")
  }
  const postings: SplitPosting[] = []
  if (sellerMinor > 0n) {
    if (!input.sellerWalletAccountId) {
      throw new SplitReleaseValidationError(
        "A seller wallet account is required for seller payout.",
      )
    }
    assertUuid(input.sellerWalletAccountId, "sellerWalletAccountId")
    postings.push({
      accountId: input.sellerWalletAccountId,
      direction: "debit",
      amount: canonicalMoney(sellerMinor),
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  if (riderMinor > 0n) {
    if (!input.riderWalletAccountId) {
      throw new SplitReleaseValidationError("A rider wallet account is required for rider payout.")
    }
    assertUuid(input.riderWalletAccountId, "riderWalletAccountId")
    postings.push({
      accountId: input.riderWalletAccountId,
      direction: "debit",
      amount: canonicalMoney(riderMinor),
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  if (platformMinor > 0n) {
    if (!input.feeRevenueAccountId) {
      throw new SplitReleaseValidationError(
        "A fee revenue account is required for the platform fee.",
      )
    }
    assertUuid(input.feeRevenueAccountId, "feeRevenueAccountId")
    postings.push({
      accountId: input.feeRevenueAccountId,
      direction: "debit",
      amount: canonicalMoney(platformMinor),
      currency: input.currency,
      activityId: input.activityId,
    })
  }
  postings.push({
    accountId: input.escrowAccountId,
    direction: "credit",
    amount: canonicalMoney(totalMinor),
    currency: input.currency,
    activityId: input.activityId,
  })

  let debits = 0n
  let credits = 0n
  for (const posting of postings) {
    const minor = parseSplitMoney(posting.amount)
    if (posting.direction === "debit") debits += minor
    else credits += minor
  }
  if (debits !== credits || postings.length < 2) {
    throw new SplitReleaseValidationError("The outcome release postings do not balance.")
  }
  return postings
}

export interface SplitReversalSourcePosting {
  readonly accountId: string
  readonly direction: "debit" | "credit"
  readonly amount: string
  readonly currency: string
  readonly activityId: SplitSettlementActivity
}

/**
 * Mirrors the recorded release postings exactly for a full released-split
 * reversal: every posting becomes its opposite direction with the same
 * account, amount, currency and activity. No extra leg is invented.
 */
export function buildReleasedReversalPostings(input: {
  readonly currency: string
  readonly activityId: SplitSettlementActivity
  readonly postings: readonly SplitReversalSourcePosting[]
}): readonly SplitPosting[] {
  if (input.currency !== NGN_CURRENCY) {
    throw new SplitReleaseValidationError("Split reversals support NGN only.")
  }
  if (input.postings.length < 2) {
    throw new SplitReleaseValidationError("A release entry needs at least two postings.")
  }
  const postings: SplitPosting[] = input.postings.map((posting) => {
    if (posting.currency !== input.currency) {
      throw new SplitReleaseValidationError("A reversal posting currency differs from the entry.")
    }
    if (posting.activityId !== input.activityId) {
      throw new SplitReleaseValidationError("A reversal posting activity differs from the entry.")
    }
    assertUuid(posting.accountId, "reversal accountId")
    const amountMinor = parseSplitMoney(posting.amount)
    if (amountMinor <= 0n) {
      throw new SplitReleaseValidationError("A reversal posting amount must be positive.")
    }
    return {
      accountId: posting.accountId,
      direction: posting.direction === "debit" ? "credit" : "debit",
      amount: canonicalMoney(amountMinor),
      currency: input.currency,
      activityId: input.activityId,
    }
  })
  let debits = 0n
  let credits = 0n
  for (const posting of postings) {
    const minor = parseSplitMoney(posting.amount)
    if (posting.direction === "debit") debits += minor
    else credits += minor
  }
  if (debits !== credits) {
    throw new SplitReleaseValidationError("The reversal postings do not balance.")
  }
  return postings
}

export function splitFundingReference(
  activityId: SplitSettlementActivity,
  activityRef: string,
): string {
  return activityId === "market.buy" ? `ORD-FUND-${activityRef}` : `ERR-FUND-${activityRef}`
}

export function splitReleaseReference(
  activityId: SplitSettlementActivity,
  activityRef: string,
): string {
  return activityId === "market.buy" ? `ORD-REL-${activityRef}` : `ERR-REL-${activityRef}`
}

export function splitRefundReference(
  activityId: SplitSettlementActivity,
  activityRef: string,
): string {
  return activityId === "market.buy" ? `ORD-REF-${activityRef}` : `ERR-REF-${activityRef}`
}

export function splitOutcomeReleaseReference(
  activityId: SplitSettlementActivity,
  activityRef: string,
): string {
  return activityId === "market.buy" ? `ORD-OUT-${activityRef}` : `ERR-OUT-${activityRef}`
}

export function splitReversalReference(
  activityId: SplitSettlementActivity,
  activityRef: string,
): string {
  return activityId === "market.buy" ? `ORD-REV-${activityRef}` : `ERR-REV-${activityRef}`
}

export function splitAggregateType(activityId: SplitSettlementActivity): string {
  return activityId === "market.buy" ? "market_order" : "errand_request"
}

export interface SplitSettlementSummaryRow {
  activity_id: string
  activity_ref: string
  settlement_id: string
  escrow_id: string
  state: string
  currency: string
  status: string
  item_subtotal: string | number
  delivery_fee: string | number
  buyer_payment: string | number
  seller_commission_bps: number | null
  rider_share_bps: number | null
  seller_commission: string | number
  platform_delivery_margin: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  release_trigger: string | null
  funded_at: string | Date
  released_at: string | Date | null
  funding_entry_id: string
  release_entry_id: string | null
  escrow_in: string | number
  held: string | number
  released: string | number
  refunded: string | number
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function moneyText(value: string | number): string {
  const parsed = parseSplitMoney(String(value))
  return canonicalMoney(parsed)
}

export function toSplitSettlementView(row: SplitSettlementSummaryRow): SplitSettlement {
  return splitSettlementSchema.parse({
    id: row.settlement_id,
    activityId: row.activity_id,
    activityRef: row.activity_ref,
    escrowId: row.escrow_id,
    escrowState: row.state,
    status: row.status as SplitSettlementStatus,
    currency: row.currency,
    itemSubtotal: moneyText(row.item_subtotal),
    deliveryFee: moneyText(row.delivery_fee),
    buyerPayment: moneyText(row.buyer_payment),
    escrowIn: moneyText(row.escrow_in),
    held: moneyText(row.held),
    released: moneyText(row.released),
    refunded: moneyText(row.refunded),
    sellerCommissionBps:
      row.seller_commission_bps === null ? null : Number(row.seller_commission_bps),
    sellerCommission: moneyText(row.seller_commission),
    sellerPayout: moneyText(row.seller_payout),
    riderShareBps: row.rider_share_bps === null ? null : Number(row.rider_share_bps),
    riderPayout: moneyText(row.rider_payout),
    platformDeliveryMargin: moneyText(row.platform_delivery_margin),
    platformFee: moneyText(row.platform_fee),
    releaseTrigger: row.release_trigger as SplitReleaseTrigger | null,
    fundedAt: toIso(row.funded_at),
    releasedAt: toIsoNullable(row.released_at),
    fundingEntryId: row.funding_entry_id,
    releaseEntryId: row.release_entry_id,
  })
}
