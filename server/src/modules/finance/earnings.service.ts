import { Inject, Injectable } from "@nestjs/common"
import {
  EARNINGS_WITHDRAWAL_REASON_CODES,
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  minorUnitsToMoney,
  moneyAmountSchema,
  type EarningsRole,
  type EarningsSummary,
  type EarningsWithdrawalEligibility,
  type EarningsWithdrawalReasonCode,
  type RiderEarningsEntry,
  type RiderEarningsView,
  type SellerEarningsEntry,
  type SellerEarningsView,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { listAccountKycTiers, listActiveAccountIds, type RequestContext } from "../identity"
import { listAccountLogisticsEligibility, listAccountSellerEligibility } from "../profile"
import { FinanceLimitService } from "./limit.service"
import { listVerifiedPayoutAccountIds } from "./payout-account.service"
import { PayoutExecutionService } from "./payout-execution.service"
import { PayoutRequestService, type PayoutRequestView } from "./payout-request.service"
import { evaluatePayeeEligibility } from "./split-arithmetic"
import { WalletService } from "./wallet.service"

/**
 * Seller and rider earnings read models and KYC-gated withdrawal integration
 * (EP-04-032, D-04-05 / D-04-08).
 *
 * Entries come from reportable (`released` and dual-control `partially_refunded`)
 * `finance.split_settlements` rows and the wallet debit postings on the linked
 * release journal entry; stored split allocation fields are only used for
 * consistency checks. No balance or earnings figure is
 * supplied by a client and no new ledger, payout provider or withdrawal stack
 * exists: withdrawals call the existing EP-02 `PayoutRequestService` and
 * `PayoutExecutionService` with an in-transaction payee-lane/identity/KYC gate.
 */
export const DEFAULT_EARNINGS_LIMIT = 50
export const MAXIMUM_EARNINGS_LIMIT = 100

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MONEY_MINOR_LIMIT = 10n ** 20n
const FACTOR = 10_000n

export interface EarningsListInput {
  readonly accountId: string
  readonly userId: string
  readonly from?: string | undefined
  readonly to?: string | undefined
  readonly before?: string | undefined
  readonly beforeId?: string | undefined
  readonly limit?: number | undefined
}

export interface EarningsReadInput {
  readonly accountId: string
  readonly userId: string
}

export interface EarningsActivityReadInput extends EarningsReadInput {
  readonly orderId?: string | undefined
  readonly activityRef?: string | undefined
}

export interface WithdrawEarningsInput {
  readonly accountId: string
  readonly userId: string
  readonly tier?: string | null
  readonly payoutAccountId: string
  readonly amount: string
  readonly currency: string
  readonly idempotencyKey: string
  readonly context: RequestContext
}

interface NormalisedEarningsQuery {
  readonly from: string | null
  readonly to: string | null
  readonly before: string | null
  readonly beforeId: string | null
  readonly limit: number
}

interface EarningsRow {
  settlement_id: string
  status: "released" | "partially_refunded"
  activity_id: string
  activity_ref: string
  currency: string
  seller_commission_bps: number | null
  rider_share_bps: number | null
  item_subtotal: string
  delivery_fee: string
  buyer_payment: string
  ledger_payout: string
  recorded_seller_commission: string | null
  recorded_seller_payout: string | null
  recorded_rider_payout: string | null
  recorded_platform_delivery_margin: string | null
  recorded_platform_fee: string | null
  release_entry_id: string | null
  release_trigger: string | null
  released_at: string | Date
  refund_outcome: string | null
  buyer_refund: string | null
  refund_release_entry_id: string | null
  refund_seller_payout: string | null
  refund_rider_payout: string | null
  refund_platform_fee: string | null
}

interface PartialSettlementAmounts {
  readonly itemSubtotal: bigint
  readonly deliveryFee: bigint
  readonly buyerPayment: bigint
  readonly sellerCommission: bigint
  readonly sellerPayout: bigint
  readonly riderPayout: bigint
  readonly platformDeliveryMargin: bigint
  readonly platformFee: bigint
  readonly buyerRefund: bigint
  readonly releaseEntryId: string
  readonly releaseTrigger: "DUAL_CONTROL_OUTCOME"
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function parseMoney(value: string): bigint | null {
  if (!moneyAmountSchema.safeParse(value).success) return null
  const [whole = "0", fraction = ""] = value.split(".")
  if (whole.length > 16) return null
  const minor = BigInt(whole) * FACTOR + BigInt(fraction.padEnd(4, "0"))
  if (minor < 0n || minor >= MONEY_MINOR_LIMIT) return null
  return minor
}

function requireMoney(value: string | null | undefined, label: string): bigint {
  if (typeof value !== "string") throw earningsLedgerError(`${label} is missing.`)
  const minor = parseMoney(value)
  if (minor === null) throw earningsLedgerError(`${label} is malformed.`)
  return minor
}

function earningsLedgerError(message: string): never {
  throw new ApiError(
    "INTERNAL_ERROR",
    `Earnings could not be reconciled to the ledger: ${message}`,
    500,
  )
}

function parseDate(value: string, label: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError("VALIDATION_FAILED", `${label} is not a date.`, 400)
  }
  return parsed.toISOString()
}

function normaliseEarningsQuery(input: EarningsListInput): NormalisedEarningsQuery {
  const from = input.from === undefined ? null : parseDate(input.from, "The earnings from time")
  const to = input.to === undefined ? null : parseDate(input.to, "The earnings to time")
  if (from !== null && to !== null && Date.parse(to) <= Date.parse(from)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "The earnings period end must be later than its start.",
      400,
    )
  }

  let before: string | null = null
  let beforeId: string | null = null
  if (input.before !== undefined || input.beforeId !== undefined) {
    if (!input.before || !input.beforeId) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "An earnings cursor needs both the released time and the settlement id.",
        400,
      )
    }
    if (!UUID_PATTERN.test(input.beforeId)) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "The earnings cursor does not name a settlement.",
        400,
      )
    }
    before = parseDate(input.before, "The earnings cursor time")
    beforeId = input.beforeId
  }

  const limit = input.limit ?? DEFAULT_EARNINGS_LIMIT
  if (!Number.isInteger(limit) || limit < 1 || limit > MAXIMUM_EARNINGS_LIMIT) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `An earnings page is between 1 and ${MAXIMUM_EARNINGS_LIMIT} rows.`,
      400,
    )
  }
  return { from, to, before, beforeId, limit }
}

function isSupportedEarningsReleaseTrigger(
  trigger: string,
): trigger is "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" {
  return (
    trigger === "CONFIRMED" || trigger === "AUTO_RELEASE_DUE" || trigger === "DUAL_CONTROL_OUTCOME"
  )
}

function checkConservation(input: {
  readonly itemSubtotal: bigint
  readonly sellerCommission: bigint
  readonly sellerPayout: bigint
  readonly deliveryFee: bigint
  readonly riderPayout: bigint
  readonly platformDeliveryMargin: bigint
  readonly platformFee: bigint
  readonly buyerPayment: bigint
}): void {
  if (
    input.sellerPayout < 0n ||
    input.sellerCommission < 0n ||
    input.riderPayout < 0n ||
    input.platformDeliveryMargin < 0n ||
    input.platformFee < 0n ||
    input.sellerCommission + input.sellerPayout !== input.itemSubtotal ||
    input.riderPayout + input.platformDeliveryMargin !== input.deliveryFee ||
    input.platformFee !== input.sellerCommission + input.platformDeliveryMargin ||
    input.sellerPayout + input.riderPayout + input.platformFee !== input.buyerPayment ||
    input.itemSubtotal + input.deliveryFee !== input.buyerPayment
  ) {
    earningsLedgerError("the split allocation does not conserve the buyer payment.")
  }
}

function requireValidBps(value: number | null, label: string): number {
  if (value === null || !Number.isInteger(value) || value < 0 || value > 10_000) {
    earningsLedgerError(`${label} are invalid.`)
  }
  return value
}

function requireReleaseEntryId(row: EarningsRow): string {
  if (typeof row.release_entry_id !== "string" || row.release_entry_id.length === 0) {
    earningsLedgerError("the release entry is missing.")
  }
  return row.release_entry_id
}

/**
 * A dual-control partially refunded settlement records an arbitrary conserved
 * payout allocation, not a percentage split: stored commission/share rates are
 * null, seller commission is zero and the escrow release postings must match
 * the recorded payout legs plus the immutable refund record. Reporting uses the
 * realized net-of-refund basis so gross minus fee still equals the ledger net.
 */
function parsePartialSettlement(row: EarningsRow, role: EarningsRole): PartialSettlementAmounts {
  if (row.release_trigger !== "DUAL_CONTROL_OUTCOME") {
    earningsLedgerError("a partially refunded settlement does not have the outcome trigger.")
  }
  const releaseEntryId = requireReleaseEntryId(row)
  if (row.refund_outcome !== "PARTIAL_REFUND") {
    earningsLedgerError("the partial refund record is missing or has the wrong outcome.")
  }
  if (row.refund_release_entry_id !== releaseEntryId) {
    earningsLedgerError("the partial refund payout entry does not match the settlement.")
  }
  if (row.seller_commission_bps !== null || row.rider_share_bps !== null) {
    earningsLedgerError("a partially refunded settlement cannot carry a rate.")
  }
  const itemSubtotal = requireMoney(row.item_subtotal, "item_subtotal")
  const deliveryFee = requireMoney(row.delivery_fee, "delivery_fee")
  const buyerPayment = requireMoney(row.buyer_payment, "buyer_payment")
  const ledgerPayout = requireMoney(
    row.ledger_payout,
    role === "seller" ? "seller payout posting" : "rider payout posting",
  )
  const sellerCommission = requireMoney(
    row.recorded_seller_commission,
    "seller_commission allocation",
  )
  const sellerPayout = requireMoney(row.recorded_seller_payout, "seller_payout allocation")
  const riderPayout = requireMoney(row.recorded_rider_payout, "rider_payout allocation")
  const platformDeliveryMargin = requireMoney(
    row.recorded_platform_delivery_margin,
    "platform_delivery_margin allocation",
  )
  const platformFee = requireMoney(row.recorded_platform_fee, "platform_fee allocation")
  const buyerRefund = requireMoney(row.buyer_refund, "buyer refund")
  const refundSellerPayout = requireMoney(row.refund_seller_payout, "refund seller payout")
  const refundRiderPayout = requireMoney(row.refund_rider_payout, "refund rider payout")
  const refundPlatformFee = requireMoney(row.refund_platform_fee, "refund platform fee")
  if (
    refundSellerPayout !== sellerPayout ||
    refundRiderPayout !== riderPayout ||
    refundPlatformFee !== platformFee
  ) {
    earningsLedgerError("the partial refund record does not match the settlement allocation.")
  }
  if (sellerCommission !== 0n) {
    earningsLedgerError("a partially refunded settlement cannot carry seller commission.")
  }
  if (row.activity_id === "errands.request" && sellerPayout !== 0n) {
    earningsLedgerError("an errand partial refund cannot carry a seller payout.")
  }
  if (sellerPayout + riderPayout + platformFee <= 0n) {
    earningsLedgerError("a partially refunded settlement has no payout legs.")
  }
  if (buyerRefund <= 0n) {
    earningsLedgerError("a partially refunded settlement has no buyer refund.")
  }
  if (itemSubtotal + deliveryFee !== buyerPayment) {
    earningsLedgerError("the original sale terms do not conserve the buyer payment.")
  }
  if (buyerRefund + sellerPayout + riderPayout + platformFee !== buyerPayment) {
    earningsLedgerError("the partial refund outcome does not conserve the buyer payment.")
  }
  if (sellerCommission + platformDeliveryMargin !== platformFee) {
    earningsLedgerError("the partial refund platform allocation does not reconcile.")
  }
  if (role === "seller") {
    if (ledgerPayout !== sellerPayout) {
      earningsLedgerError("the seller release posting does not match the partial refund split.")
    }
  } else if (ledgerPayout !== riderPayout) {
    earningsLedgerError("the rider release posting does not match the partial refund split.")
  }
  return {
    itemSubtotal,
    deliveryFee,
    buyerPayment,
    sellerCommission,
    sellerPayout,
    riderPayout,
    platformDeliveryMargin,
    platformFee,
    buyerRefund,
    releaseEntryId,
    releaseTrigger: "DUAL_CONTROL_OUTCOME",
  }
}

function mapSellerEntry(row: EarningsRow): SellerEarningsEntry {
  if (row.activity_id !== "market.buy" || row.currency !== "NGN") {
    earningsLedgerError("a seller entry is not an NGN order split.")
  }
  if (row.status === "partially_refunded") {
    const partial = parsePartialSettlement(row, "seller")
    return {
      settlementId: row.settlement_id,
      orderId: row.activity_ref,
      ledgerEntryId: partial.releaseEntryId,
      currency: "NGN",
      itemSubtotal: minorUnitsToMoney(partial.sellerPayout + partial.sellerCommission),
      sellerCommissionBps: null,
      sellerCommission: minorUnitsToMoney(partial.sellerCommission),
      sellerPayout: minorUnitsToMoney(partial.sellerPayout),
      releaseTrigger: partial.releaseTrigger,
      releasedAt: toIso(row.released_at),
    }
  }
  if (row.status !== "released") {
    earningsLedgerError("the settlement status is not reportable.")
  }
  if (
    row.refund_outcome !== null ||
    row.buyer_refund !== null ||
    row.refund_release_entry_id !== null
  ) {
    earningsLedgerError("a released settlement has a refund record.")
  }
  const sellerCommissionBps = requireValidBps(
    row.seller_commission_bps,
    "seller commission basis points",
  )
  const releaseEntryId = requireReleaseEntryId(row)
  const itemSubtotal = requireMoney(row.item_subtotal, "item_subtotal")
  const deliveryFee = requireMoney(row.delivery_fee, "delivery_fee")
  const buyerPayment = requireMoney(row.buyer_payment, "buyer_payment")
  const sellerPayout = requireMoney(row.ledger_payout, "seller payout posting")
  const recordedSellerPayout = requireMoney(row.recorded_seller_payout, "seller_payout allocation")
  const recordedSellerCommission = requireMoney(
    row.recorded_seller_commission,
    "seller_commission allocation",
  )
  const recordedRiderPayout = requireMoney(row.recorded_rider_payout, "rider_payout allocation")
  const recordedMargin = requireMoney(
    row.recorded_platform_delivery_margin,
    "platform_delivery_margin allocation",
  )
  const recordedPlatformFee = requireMoney(row.recorded_platform_fee, "platform_fee allocation")
  const sellerCommission = itemSubtotal - sellerPayout
  checkConservation({
    itemSubtotal,
    sellerCommission,
    sellerPayout,
    deliveryFee,
    riderPayout: recordedRiderPayout,
    platformDeliveryMargin: recordedMargin,
    platformFee: recordedPlatformFee,
    buyerPayment,
  })
  if (
    sellerPayout !== recordedSellerPayout ||
    sellerCommission !== recordedSellerCommission ||
    sellerCommission + recordedMargin !== recordedPlatformFee
  ) {
    earningsLedgerError("the seller release posting does not match the recorded split.")
  }
  if (!isSupportedEarningsReleaseTrigger(row.release_trigger ?? "")) {
    earningsLedgerError("the release trigger is invalid.")
  }
  return {
    settlementId: row.settlement_id,
    orderId: row.activity_ref,
    ledgerEntryId: releaseEntryId,
    currency: "NGN",
    itemSubtotal: minorUnitsToMoney(itemSubtotal),
    sellerCommissionBps,
    sellerCommission: minorUnitsToMoney(sellerCommission),
    sellerPayout: minorUnitsToMoney(sellerPayout),
    releaseTrigger: row.release_trigger as
      | "CONFIRMED"
      | "AUTO_RELEASE_DUE"
      | "DUAL_CONTROL_OUTCOME",
    releasedAt: toIso(row.released_at),
  }
}

function mapRiderEntry(row: EarningsRow): RiderEarningsEntry {
  if (
    (row.activity_id !== "market.buy" && row.activity_id !== "errands.request") ||
    row.currency !== "NGN"
  ) {
    earningsLedgerError("a rider entry is not an NGN order/errand split.")
  }
  if (row.status === "partially_refunded") {
    const partial = parsePartialSettlement(row, "rider")
    return {
      settlementId: row.settlement_id,
      activityId: row.activity_id === "market.buy" ? "market.buy" : "errands.request",
      activityRef: row.activity_ref,
      ledgerEntryId: partial.releaseEntryId,
      currency: "NGN",
      deliveryFee: minorUnitsToMoney(partial.riderPayout + partial.platformDeliveryMargin),
      riderShareBps: null,
      riderPayout: minorUnitsToMoney(partial.riderPayout),
      platformDeliveryMargin: minorUnitsToMoney(partial.platformDeliveryMargin),
      releaseTrigger: partial.releaseTrigger,
      releasedAt: toIso(row.released_at),
    }
  }
  if (row.status !== "released") {
    earningsLedgerError("the settlement status is not reportable.")
  }
  if (
    row.refund_outcome !== null ||
    row.buyer_refund !== null ||
    row.refund_release_entry_id !== null
  ) {
    earningsLedgerError("a released settlement has a refund record.")
  }
  const riderShareBps = requireValidBps(row.rider_share_bps, "rider share basis points")
  const releaseEntryId = requireReleaseEntryId(row)
  const itemSubtotal = requireMoney(row.item_subtotal, "item_subtotal")
  const deliveryFee = requireMoney(row.delivery_fee, "delivery_fee")
  const buyerPayment = requireMoney(row.buyer_payment, "buyer_payment")
  const riderPayout = requireMoney(row.ledger_payout, "rider payout posting")
  const recordedSellerPayout = requireMoney(row.recorded_seller_payout, "seller_payout allocation")
  const recordedSellerCommission = requireMoney(
    row.recorded_seller_commission,
    "seller_commission allocation",
  )
  const recordedRiderPayout = requireMoney(row.recorded_rider_payout, "rider_payout allocation")
  const recordedMargin = requireMoney(
    row.recorded_platform_delivery_margin,
    "platform_delivery_margin allocation",
  )
  const recordedPlatformFee = requireMoney(row.recorded_platform_fee, "platform_fee allocation")
  const platformDeliveryMargin = deliveryFee - riderPayout
  checkConservation({
    itemSubtotal,
    sellerCommission: recordedSellerCommission,
    sellerPayout: recordedSellerPayout,
    deliveryFee,
    riderPayout,
    platformDeliveryMargin,
    platformFee: recordedPlatformFee,
    buyerPayment,
  })
  if (
    riderPayout !== recordedRiderPayout ||
    platformDeliveryMargin !== recordedMargin ||
    recordedSellerCommission + platformDeliveryMargin !== recordedPlatformFee
  ) {
    earningsLedgerError("the rider release posting does not match the recorded split.")
  }
  if (!isSupportedEarningsReleaseTrigger(row.release_trigger ?? "")) {
    earningsLedgerError("the release trigger is invalid.")
  }
  return {
    settlementId: row.settlement_id,
    activityId: row.activity_id === "market.buy" ? "market.buy" : "errands.request",
    activityRef: row.activity_ref,
    ledgerEntryId: releaseEntryId,
    currency: "NGN",
    deliveryFee: minorUnitsToMoney(deliveryFee),
    riderShareBps,
    riderPayout: minorUnitsToMoney(riderPayout),
    platformDeliveryMargin: minorUnitsToMoney(platformDeliveryMargin),
    releaseTrigger: row.release_trigger as
      | "CONFIRMED"
      | "AUTO_RELEASE_DUE"
      | "DUAL_CONTROL_OUTCOME",
    releasedAt: toIso(row.released_at),
  }
}

function summariseEntries(
  entries: readonly (SellerEarningsEntry | RiderEarningsEntry)[],
): EarningsSummary {
  let gross = 0n
  let fee = 0n
  let net = 0n
  for (const entry of entries) {
    if ("itemSubtotal" in entry) {
      gross += requireMoney(entry.itemSubtotal, "itemSubtotal")
      fee += requireMoney(entry.sellerCommission, "sellerCommission")
      net += requireMoney(entry.sellerPayout, "sellerPayout")
    } else {
      gross += requireMoney(entry.deliveryFee, "deliveryFee")
      fee += requireMoney(entry.platformDeliveryMargin, "platformDeliveryMargin")
      net += requireMoney(entry.riderPayout, "riderPayout")
    }
  }
  return {
    currency: "NGN",
    gross: minorUnitsToMoney(gross),
    fee: minorUnitsToMoney(fee),
    net: minorUnitsToMoney(net),
  }
}

export interface SellerSalesLedgerSummary {
  readonly orderIds: readonly string[]
  /**
   * Realized seller gross on the reportable settlements (released item subtotal;
   * partially refunded `seller_payout + seller_commission`).
   */
  readonly grossSales: string
  /** Sum of immutable original `item_subtotal` values for best-seller reconciliation. */
  readonly orderItemGross: string
  /** Recorded seller commission (zero for a partially refunded outcome). */
  readonly sellerFees: string
  /** Recorded seller payout, reconciled to the release-entry wallet debits. */
  readonly netPayout: string
}

export interface RiderPerformanceLedgerSummary {
  readonly totalEarnings: string
}

function analyticsLedgerError(message: string): never {
  throw new ApiError(
    "INTERNAL_ERROR",
    `Analytics could not be reconciled to the ledger: ${message}`,
    500,
  )
}

function requireAnalyticsMoney(value: string | null | undefined, label: string): bigint {
  if (typeof value !== "string" || !moneyAmountSchema.safeParse(value).success) {
    analyticsLedgerError(`${label} is malformed.`)
  }
  const [whole = "0", fraction = ""] = value.split(".")
  if (whole.length > 16) analyticsLedgerError(`${label} is malformed.`)
  const minor = BigInt(whole) * FACTOR + BigInt(fraction.padEnd(4, "0"))
  if (minor < 0n || minor >= MONEY_MINOR_LIMIT) analyticsLedgerError(`${label} is malformed.`)
  return minor
}

interface SellerSalesLedgerRow {
  reportable_count: number | string
  gross_sales: string
  order_item_gross: string
  seller_fees: string
  net_payout: string
  ledger_net_payout: string
  invalid_partial_count: number | string
  invalid_released_count: number | string
  order_ids: unknown
}

interface RiderPerformanceLedgerRow {
  reportable_count: number | string
  recorded_payout: string
  ledger_payout: string
  invalid_partial_count: number | string
  invalid_released_count: number | string
}

function assertNoInvalidAnalyticsSettlements(row: {
  readonly invalid_partial_count: number | string
  readonly invalid_released_count: number | string
}): void {
  const invalidPartial = Number(row.invalid_partial_count)
  const invalidReleased = Number(row.invalid_released_count)
  if (
    !Number.isInteger(invalidPartial) ||
    !Number.isInteger(invalidReleased) ||
    invalidPartial < 0 ||
    invalidReleased < 0
  ) {
    analyticsLedgerError("the settlement validity counts are malformed.")
  }
  if (invalidPartial > 0) {
    analyticsLedgerError("a partially refunded settlement does not reconcile to its refund.")
  }
  if (invalidReleased > 0) {
    analyticsLedgerError("a released settlement does not reconcile to its split allocation.")
  }
}

function readReason(value: string): EarningsWithdrawalReasonCode {
  if (value === "PAYOUT_DESTINATION_REQUIRED") return "PAYOUT_ACCOUNT_REQUIRED"
  if ((EARNINGS_WITHDRAWAL_REASON_CODES as readonly string[]).includes(value)) {
    return value as EarningsWithdrawalReasonCode
  }
  return "KYC_REQUIRED"
}

@Injectable()
export class FinanceEarningsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(FinanceLimitService) private readonly limits: FinanceLimitService,
    @Inject(WalletService) private readonly wallet: WalletService,
    @Inject(PayoutRequestService) private readonly requests: PayoutRequestService,
    @Inject(PayoutExecutionService) private readonly execution: PayoutExecutionService,
  ) {}

  /** Seller earnings attributed to the caller's own seller account, newest first. */
  async listSellerEarnings(input: EarningsListInput): Promise<SellerEarningsView> {
    const query = normaliseEarningsQuery(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.loadEarningsRows(transaction, {
          role: "seller",
          accountId: input.accountId,
          query,
        })
        const entries = rows.map(mapSellerEntry)
        return { summary: summariseEntries(entries), entries }
      },
    )
  }

  /** Rider earnings attributed to the caller's own rider account, newest first. */
  async listRiderEarnings(input: EarningsListInput): Promise<RiderEarningsView> {
    const query = normaliseEarningsQuery(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.loadEarningsRows(transaction, {
          role: "rider",
          accountId: input.accountId,
          query,
        })
        const entries = rows.map(mapRiderEntry)
        return { summary: summariseEntries(entries), entries }
      },
    )
  }

  /** One order's seller earnings; a missing or foreign order is not found. */
  async getSellerOrderEarnings(input: {
    readonly accountId: string
    readonly userId: string
    readonly orderId: string
  }): Promise<SellerEarningsEntry> {
    if (!UUID_PATTERN.test(input.orderId)) {
      throw new ApiError("NOT_FOUND", "The order earnings were not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.loadEarningsRows(transaction, {
          role: "seller",
          accountId: input.accountId,
          activityId: "market.buy",
          activityRef: input.orderId,
          limit: 1,
        })
        const row = rows[0]
        if (!row) throw new ApiError("NOT_FOUND", "The order earnings were not found.", 404)
        return mapSellerEntry(row)
      },
    )
  }

  /** One order/errand's rider earnings; a missing or foreign activity is not found. */
  async getRiderActivityEarnings(input: {
    readonly accountId: string
    readonly userId: string
    readonly activityRef: string
  }): Promise<RiderEarningsEntry> {
    if (!UUID_PATTERN.test(input.activityRef)) {
      throw new ApiError("NOT_FOUND", "The delivery earnings were not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.loadEarningsRows(transaction, {
          role: "rider",
          accountId: input.accountId,
          activityRef: input.activityRef,
          limit: 1,
        })
        const row = rows[0]
        if (!row) throw new ApiError("NOT_FOUND", "The delivery earnings were not found.", 404)
        return mapRiderEntry(row)
      },
    )
  }

  async getSellerWithdrawalEligibility(
    input: EarningsReadInput,
  ): Promise<EarningsWithdrawalEligibility> {
    return this.eligibilityForRole("seller", input)
  }

  async getRiderWithdrawalEligibility(
    input: EarningsReadInput,
  ): Promise<EarningsWithdrawalEligibility> {
    return this.eligibilityForRole("rider", input)
  }

  /** Seller earnings withdrawal through the existing EP-02 payout path. */
  async withdrawSellerEarnings(input: WithdrawEarningsInput): Promise<PayoutRequestView> {
    return this.withdrawForRole("seller", input)
  }

  /** Rider earnings withdrawal through the existing EP-02 payout path. */
  async withdrawRiderEarnings(input: WithdrawEarningsInput): Promise<PayoutRequestView> {
    return this.withdrawForRole("rider", input)
  }

  private async withdrawForRole(
    role: EarningsRole,
    input: WithdrawEarningsInput,
  ): Promise<PayoutRequestView> {
    const authorize = (transaction: TransactionContext) =>
      this.assertPayeeWithdrawEligibleInTransaction(transaction, role, input.accountId)
    const created = await this.requests.request({
      accountId: input.accountId,
      userId: input.userId,
      tier: input.tier,
      payoutAccountId: input.payoutAccountId,
      amount: input.amount,
      currency: input.currency,
      idempotencyKey: input.idempotencyKey,
      context: input.context,
      authorizeInTransaction: authorize,
    })
    return this.execution.execute({
      accountId: input.accountId,
      userId: input.userId,
      tier: input.tier,
      requestId: created.id,
      context: input.context,
      authorizeInTransaction: authorize,
    })
  }

  private async eligibilityForRole(
    role: EarningsRole,
    input: EarningsReadInput,
  ): Promise<EarningsWithdrawalEligibility> {
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const client = transaction.client
        const activeIds = await listActiveAccountIds(client, [input.accountId])
        const tiers = await listAccountKycTiers(client, [input.accountId])
        const payoutIds = await listVerifiedPayoutAccountIds(client, [input.accountId])
        const sellerEligibility =
          role === "seller"
            ? await listAccountSellerEligibility(client, [input.accountId])
            : new Map()
        const logisticsEligibility =
          role === "rider"
            ? await listAccountLogisticsEligibility(client, [input.accountId])
            : new Map()
        const hold = await transaction.query<{ hold: string | null }>(
          "select identity.account_financial_hold($1::uuid) as hold",
          [input.accountId],
        )
        const balance = await this.wallet.balanceInTransaction(transaction, input.accountId, "NGN")
        const tier = tiers.get(input.accountId) ?? "tier_0"
        const limitConfigured = await this.limits.hasEffectiveRuleInTransaction(transaction, {
          accountId: input.accountId,
          tier,
          limitType: "withdrawal",
          currency: "NGN",
        })

        const seller = sellerEligibility.get(input.accountId)
        const logistics = logisticsEligibility.get(input.accountId)
        const activityActive =
          role === "seller" ? seller?.sellerActive === true : logistics?.logisticsActive === true
        const identityApproved =
          role === "seller"
            ? seller?.identityApproved === true
            : logistics?.identityApproved === true
        const laneApproved =
          role === "seller"
            ? seller?.sellerApproved === true
            : logistics?.logisticsApproved === true
        const accountActive = activeIds.has(input.accountId)
        const payoutDestinationVerified = payoutIds.has(input.accountId)
        const financialHold = Boolean(hold.rows[0]?.hold)
        const decision = evaluatePayeeEligibility({
          role,
          accountActive,
          activityActive,
          identityApproved,
          laneApproved,
          kycTier: tier,
          payoutDestinationVerified,
        })
        const reasons = new Set<EarningsWithdrawalReasonCode>()
        for (const reason of decision.reasons) reasons.add(readReason(reason))
        if (financialHold) reasons.add("KYC_REQUIRED")
        const withdrawableMinor = requireMoney(balance.withdrawable, "withdrawable balance")
        if (withdrawableMinor <= 0n) reasons.add("INSUFFICIENT_FUNDS")
        if (!limitConfigured) reasons.add("LIMIT_NOT_CONFIGURED")
        const orderedReasons = EARNINGS_WITHDRAWAL_REASON_CODES.filter((code) => reasons.has(code))
        return {
          role,
          eligible: orderedReasons.length === 0,
          tier,
          accountActive,
          activityActive,
          identityApproved,
          laneApproved,
          payoutDestinationVerified,
          payoutAccountRequired: !payoutDestinationVerified,
          financialHold,
          withdrawableBalance: minorUnitsToMoney(withdrawableMinor),
          withdrawalLimitConfigured: limitConfigured,
          reasons: orderedReasons,
        }
      },
    )
  }

  private async assertPayeeWithdrawEligibleInTransaction(
    transaction: TransactionContext,
    role: EarningsRole,
    accountId: string,
  ): Promise<void> {
    const client = transaction.client
    const activeIds = await listActiveAccountIds(client, [accountId])
    const tiers = await listAccountKycTiers(client, [accountId])
    const payoutIds = await listVerifiedPayoutAccountIds(client, [accountId])
    const tier = tiers.get(accountId) ?? "tier_0"
    if (!(FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(tier)) {
      throw new ApiError("KYC_REQUIRED", "Withdrawing earnings requires KYC tier_1 or above.", 403)
    }
    const seller =
      role === "seller"
        ? (await listAccountSellerEligibility(client, [accountId])).get(accountId)
        : undefined
    const logistics =
      role === "rider"
        ? (await listAccountLogisticsEligibility(client, [accountId])).get(accountId)
        : undefined
    const decision = evaluatePayeeEligibility({
      role,
      accountActive: activeIds.has(accountId),
      activityActive:
        role === "seller" ? seller?.sellerActive === true : logistics?.logisticsActive === true,
      identityApproved:
        role === "seller"
          ? seller?.identityApproved === true
          : logistics?.identityApproved === true,
      laneApproved:
        role === "seller" ? seller?.sellerApproved === true : logistics?.logisticsApproved === true,
      kycTier: tier,
      payoutDestinationVerified: payoutIds.has(accountId),
    })
    if (decision.eligible) return
    if (decision.reasons.includes("KYC_REQUIRED")) {
      throw new ApiError("KYC_REQUIRED", "Withdrawing earnings requires KYC tier_1 or above.", 403)
    }
    if (decision.reasons.length === 1 && decision.reasons.includes("PAYOUT_DESTINATION_REQUIRED")) {
      throw new ApiError(
        "PAYOUT_ACCOUNT_REQUIRED",
        "Bind and verify a payout destination before withdrawing earnings.",
        403,
      )
    }
    throw new ApiError(
      "PAYEE_NOT_ELIGIBLE",
      "The seller or rider is not eligible to withdraw earnings right now.",
      403,
    )
  }

  /**
   * Ledger-reconciled seller sales totals and reportable (released or
   * partially refunded) order references for a period. Used by the market
   * merchant analytics read model through the public finance interface; no
   * client supplies these figures.
   *
   * Basis: merchant summary metrics use the realized net-of-refund basis for
   * partially refunded outcomes (gross = `seller_payout + seller_commission`,
   * fees = recorded `seller_commission` which is zero, net = `seller_payout`),
   * windowed by `released_at`. `orderItemGross` separately returns the original
   * immutable `item_subtotal` so best-seller order-item reconciliation remains
   * exact; best-seller gross can therefore exceed realized summary gross after
   * a partial refund.
   */
  async readSellerAnalyticsSummaryInTransaction(
    transaction: TransactionContext,
    input: { readonly accountId: string; readonly from: string; readonly to: string },
  ): Promise<SellerSalesLedgerSummary> {
    const result = await transaction.query<SellerSalesLedgerRow>(
      `with reportable as (
         select ss.id,
                ss.activity_ref,
                ss.released_at,
                ss.status,
                ss.activity_id,
                ss.item_subtotal,
                ss.delivery_fee,
                ss.buyer_payment,
                ss.seller_commission,
                ss.seller_payout,
                ss.rider_payout,
                ss.platform_delivery_margin,
                ss.platform_fee,
                ss.seller_commission_bps,
                ss.rider_share_bps,
                ss.release_entry_id,
                ss.release_trigger,
                sr.outcome as refund_outcome,
                sr.buyer_refund,
                sr.release_entry_id as refund_release_entry_id,
                sr.seller_payout as refund_seller_payout,
                sr.rider_payout as refund_rider_payout,
                sr.platform_fee as refund_platform_fee,
                case when ss.status = 'partially_refunded'
                     then ss.seller_payout + ss.seller_commission
                     else ss.item_subtotal end as gross_item,
                coalesce((
                  select sum(p.amount)
                    from finance.postings p
                    join finance.ledger_accounts la on la.id = p.ledger_account_id
                   where p.entry_id = ss.release_entry_id
                     and p.direction = 'debit'
                     and la.kind = 'user_wallet'
                     and la.owner_type = 'account'
                     and la.owner_id = ss.seller_account_id
                ), 0)::numeric(20, 4) as ledger_payout
           from finance.split_settlements ss
           left join finance.split_refunds sr on sr.settlement_id = ss.id
          where ss.status in ('released', 'partially_refunded')
            and ss.activity_id = 'market.buy'
            and ss.seller_account_id = $1::uuid
            and ss.released_at >= $2::timestamptz
            and ss.released_at < $3::timestamptz
       )
       select count(*)::int as reportable_count,
              coalesce(sum(gross_item), 0)::numeric(20, 4)::text as gross_sales,
              coalesce(sum(item_subtotal), 0)::numeric(20, 4)::text as order_item_gross,
              coalesce(sum(seller_commission), 0)::numeric(20, 4)::text as seller_fees,
              coalesce(sum(seller_payout), 0)::numeric(20, 4)::text as net_payout,
              coalesce(sum(ledger_payout), 0)::numeric(20, 4)::text as ledger_net_payout,
              count(*) filter (
                where status = 'partially_refunded'
                  and (
                    release_trigger = 'DUAL_CONTROL_OUTCOME'
                    and release_entry_id is not null
                    and refund_outcome is not distinct from 'PARTIAL_REFUND'
                    and refund_release_entry_id is not distinct from release_entry_id
                    and refund_seller_payout = seller_payout
                    and refund_rider_payout = rider_payout
                    and refund_platform_fee = platform_fee
                    and seller_commission_bps is null
                    and rider_share_bps is null
                    and seller_commission = 0
                    and seller_payout >= 0
                    and rider_payout >= 0
                    and platform_delivery_margin >= 0
                    and platform_fee >= 0
                    and seller_payout + rider_payout + platform_fee > 0
                    and buyer_refund > 0
                    and seller_commission + platform_delivery_margin = platform_fee
                    and item_subtotal + delivery_fee = buyer_payment
                    and buyer_refund + seller_payout + rider_payout + platform_fee
                      = buyer_payment
                    and (
                      activity_id = 'market.buy'
                      or (activity_id = 'errands.request' and seller_payout = 0)
                    )
                  ) is not true
              )::int as invalid_partial_count,
              count(*) filter (
                where status = 'released'
                  and (
                    release_trigger in ('CONFIRMED', 'AUTO_RELEASE_DUE', 'DUAL_CONTROL_OUTCOME')
                    and release_entry_id is not null
                    and refund_outcome is null
                    and buyer_refund is null
                    and refund_release_entry_id is null
                    and seller_commission_bps between 0 and 10000
                    and rider_share_bps between 0 and 10000
                    and seller_commission >= 0
                    and seller_payout >= 0
                    and rider_payout >= 0
                    and platform_delivery_margin >= 0
                    and platform_fee >= 0
                    and seller_commission + seller_payout = item_subtotal
                    and rider_payout + platform_delivery_margin = delivery_fee
                    and seller_commission + platform_delivery_margin = platform_fee
                    and seller_payout + rider_payout + platform_fee = buyer_payment
                    and item_subtotal + delivery_fee = buyer_payment
                  ) is not true
              )::int as invalid_released_count,
              coalesce(
                jsonb_agg(activity_ref order by released_at asc, id asc),
                '[]'::jsonb
              ) as order_ids
         from reportable`,
      [input.accountId, input.from, input.to],
    )
    const row = result.rows[0]
    if (!row) analyticsLedgerError("the seller summary is missing.")
    assertNoInvalidAnalyticsSettlements(row)
    const gross = requireAnalyticsMoney(row.gross_sales, "gross sales")
    const orderItemGross = requireAnalyticsMoney(row.order_item_gross, "order item gross")
    const sellersFees = requireAnalyticsMoney(row.seller_fees, "seller fees")
    const net = requireAnalyticsMoney(row.net_payout, "net payout")
    const ledgerNet = requireAnalyticsMoney(row.ledger_net_payout, "ledger net payout")
    if (orderItemGross < 0n || gross - sellersFees !== net || net !== ledgerNet) {
      analyticsLedgerError("the seller split allocation and ledger payout do not reconcile.")
    }
    const reportableCount = Number(row.reportable_count)
    if (
      !Array.isArray(row.order_ids) ||
      row.order_ids.length !== reportableCount ||
      !row.order_ids.every((value) => typeof value === "string" && UUID_PATTERN.test(value))
    ) {
      analyticsLedgerError("the reportable order references are malformed.")
    }
    return {
      orderIds: row.order_ids as string[],
      grossSales: minorUnitsToMoney(gross),
      orderItemGross: minorUnitsToMoney(orderItemGross),
      sellerFees: minorUnitsToMoney(sellersFees),
      netPayout: minorUnitsToMoney(net),
    }
  }

  /**
   * Ledger-reconciled rider earnings total for a `released_at` period across
   * released and partially refunded settlements. Used by the logistics rider
   * performance read model through the public finance interface.
   */
  async readRiderPerformanceEarningsInTransaction(
    transaction: TransactionContext,
    input: { readonly accountId: string; readonly from: string; readonly to: string },
  ): Promise<RiderPerformanceLedgerSummary> {
    const result = await transaction.query<RiderPerformanceLedgerRow>(
      `with reportable as (
         select ss.id,
                ss.status,
                ss.activity_id,
                ss.item_subtotal,
                ss.delivery_fee,
                ss.buyer_payment,
                ss.seller_commission,
                ss.seller_payout,
                ss.rider_payout,
                ss.platform_delivery_margin,
                ss.platform_fee,
                ss.seller_commission_bps,
                ss.rider_share_bps,
                ss.release_entry_id,
                ss.release_trigger,
                sr.outcome as refund_outcome,
                sr.buyer_refund,
                sr.release_entry_id as refund_release_entry_id,
                sr.seller_payout as refund_seller_payout,
                sr.rider_payout as refund_rider_payout,
                sr.platform_fee as refund_platform_fee,
                coalesce((
                  select sum(p.amount)
                    from finance.postings p
                    join finance.ledger_accounts la on la.id = p.ledger_account_id
                   where p.entry_id = ss.release_entry_id
                     and p.direction = 'debit'
                     and la.kind = 'user_wallet'
                     and la.owner_type = 'account'
                     and la.owner_id = ss.rider_account_id
                ), 0)::numeric(20, 4) as ledger_payout
           from finance.split_settlements ss
           left join finance.split_refunds sr on sr.settlement_id = ss.id
          where ss.status in ('released', 'partially_refunded')
            and ss.rider_account_id = $1::uuid
            and ss.released_at >= $2::timestamptz
            and ss.released_at < $3::timestamptz
       )
       select count(*)::int as reportable_count,
              coalesce(sum(rider_payout), 0)::numeric(20, 4)::text as recorded_payout,
              coalesce(sum(ledger_payout), 0)::numeric(20, 4)::text as ledger_payout,
              count(*) filter (
                where status = 'partially_refunded'
                  and (
                    release_trigger = 'DUAL_CONTROL_OUTCOME'
                    and release_entry_id is not null
                    and refund_outcome is not distinct from 'PARTIAL_REFUND'
                    and refund_release_entry_id is not distinct from release_entry_id
                    and refund_seller_payout = seller_payout
                    and refund_rider_payout = rider_payout
                    and refund_platform_fee = platform_fee
                    and seller_commission_bps is null
                    and rider_share_bps is null
                    and seller_commission = 0
                    and seller_payout >= 0
                    and rider_payout >= 0
                    and platform_delivery_margin >= 0
                    and platform_fee >= 0
                    and seller_payout + rider_payout + platform_fee > 0
                    and buyer_refund > 0
                    and seller_commission + platform_delivery_margin = platform_fee
                    and item_subtotal + delivery_fee = buyer_payment
                    and buyer_refund + seller_payout + rider_payout + platform_fee
                      = buyer_payment
                    and (
                      activity_id = 'market.buy'
                      or (activity_id = 'errands.request' and seller_payout = 0)
                    )
                  ) is not true
              )::int as invalid_partial_count,
              count(*) filter (
                where status = 'released'
                  and (
                    release_trigger in ('CONFIRMED', 'AUTO_RELEASE_DUE', 'DUAL_CONTROL_OUTCOME')
                    and release_entry_id is not null
                    and refund_outcome is null
                    and buyer_refund is null
                    and refund_release_entry_id is null
                    and rider_share_bps between 0 and 10000
                    and (
                      (
                        activity_id = 'market.buy'
                        and seller_commission_bps between 0 and 10000
                        and seller_payout >= 0
                      )
                      or (
                        activity_id = 'errands.request'
                        and seller_commission_bps is null
                        and seller_commission = 0
                        and seller_payout = 0
                      )
                    )
                    and seller_commission >= 0
                    and rider_payout >= 0
                    and platform_delivery_margin >= 0
                    and platform_fee >= 0
                    and seller_commission + seller_payout = item_subtotal
                    and rider_payout + platform_delivery_margin = delivery_fee
                    and seller_commission + platform_delivery_margin = platform_fee
                    and seller_payout + rider_payout + platform_fee = buyer_payment
                    and item_subtotal + delivery_fee = buyer_payment
                  ) is not true
              )::int as invalid_released_count
         from reportable`,
      [input.accountId, input.from, input.to],
    )
    const row = result.rows[0]
    if (!row) analyticsLedgerError("the rider summary is missing.")
    assertNoInvalidAnalyticsSettlements(row)
    const recorded = requireAnalyticsMoney(row.recorded_payout, "rider payout")
    const ledger = requireAnalyticsMoney(row.ledger_payout, "ledger rider payout")
    if (recorded !== ledger) {
      analyticsLedgerError("the rider split allocation and ledger payout do not reconcile.")
    }
    return { totalEarnings: minorUnitsToMoney(ledger) }
  }

  private async loadEarningsRows(
    transaction: TransactionContext,
    input: {
      readonly role: EarningsRole
      readonly accountId: string
      readonly query?: NormalisedEarningsQuery
      readonly activityId?: string | undefined
      readonly activityRef?: string | undefined
      readonly limit?: number | undefined
    },
  ): Promise<EarningsRow[]> {
    const query = input.query
    const limit = input.limit ?? query?.limit ?? DEFAULT_EARNINGS_LIMIT
    const result = await transaction.query<EarningsRow>(
      `select ss.id as settlement_id,
              ss.status,
              ss.activity_id,
              ss.activity_ref,
              ss.currency,
              ss.seller_commission_bps,
              ss.rider_share_bps,
              ss.item_subtotal::text as item_subtotal,
              ss.delivery_fee::text as delivery_fee,
              ss.buyer_payment::text as buyer_payment,
              coalesce((
                select sum(p.amount)
                  from finance.postings p
                  join finance.ledger_accounts la on la.id = p.ledger_account_id
                 where p.entry_id = ss.release_entry_id
                   and p.direction = 'debit'
                   and la.kind = 'user_wallet'
                   and la.owner_type = 'account'
                   and la.owner_id = case
                     when $1::text = 'seller' then ss.seller_account_id
                     else ss.rider_account_id
                   end
              ), 0)::numeric(20, 4)::text as ledger_payout,
              ss.seller_commission::text as recorded_seller_commission,
              ss.seller_payout::text as recorded_seller_payout,
              ss.rider_payout::text as recorded_rider_payout,
              ss.platform_delivery_margin::text as recorded_platform_delivery_margin,
              ss.platform_fee::text as recorded_platform_fee,
              ss.release_entry_id,
              ss.release_trigger,
              ss.released_at,
              sr.outcome as refund_outcome,
              sr.buyer_refund::text as buyer_refund,
              sr.release_entry_id as refund_release_entry_id,
              sr.seller_payout::text as refund_seller_payout,
              sr.rider_payout::text as refund_rider_payout,
              sr.platform_fee::text as refund_platform_fee
         from finance.split_settlements ss
         left join finance.split_refunds sr on sr.settlement_id = ss.id
        where ss.status in ('released', 'partially_refunded')
          and (
            ($1::text = 'seller' and ss.seller_account_id = $2::uuid
             and ss.activity_id = 'market.buy')
            or ($1::text = 'rider' and ss.rider_account_id = $2::uuid)
          )
          and ($3::text is null or ss.activity_id = $3::text)
          and ($4::uuid is null or ss.activity_ref = $4::uuid)
          and ($5::timestamptz is null or ss.released_at >= $5::timestamptz)
          and ($6::timestamptz is null or ss.released_at < $6::timestamptz)
          and ($7::timestamptz is null
               or (ss.released_at, ss.id) < ($7::timestamptz, $8::uuid))
        order by ss.released_at desc, ss.id desc
        limit $9::integer`,
      [
        input.role,
        input.accountId,
        input.activityId ?? null,
        input.activityRef ?? null,
        query?.from ?? null,
        query?.to ?? null,
        query?.before ?? null,
        query?.beforeId ?? null,
        limit,
      ],
    )
    return result.rows
  }
}
