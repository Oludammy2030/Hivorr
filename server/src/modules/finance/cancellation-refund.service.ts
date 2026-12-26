import { Inject, Injectable } from "@nestjs/common"
import {
  NGN_CURRENCY,
  minorUnitsToMoney,
  splitRefundDecisionViewSchema,
  splitRefundRequestViewSchema,
  splitRefundViewSchema,
  type SplitBreakdown,
  type SplitRefundDecisionView,
  type SplitRefundOutcome,
  type SplitRefundRequestView,
  type SplitRefundSplitState,
  type SplitRefundView,
  type SplitSettlementActivity,
  type SplitSettlementStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit, appendOutbox } from "../platform"
import { EscrowService } from "./escrow.service"
import { LedgerService, type LedgerPostingContext } from "./ledger.service"
import {
  Ep04PricingError,
  SplitReleaseValidationError,
  computeReleasedReversal,
  computeUnreleasedFullRefund,
  parseSplitMoney,
  validateOutcomeAllocation,
} from "./split-arithmetic"
import {
  buildHeldOutcomeReleasePostings,
  buildHeldRefundPostings,
  buildReleasedReversalPostings,
  splitAggregateType,
  splitOutcomeReleaseReference,
  splitRefundReference,
  splitReversalReference,
  type SplitReversalSourcePosting,
} from "./split-release"
import { SplitSettlementService, type SplitActor } from "./split-settlement.service"

/**
 * Cancellation refunds and dual-control refund/reversal execution (EP-04-033).
 *
 * Pre-dispatch cancellation returns a held buyer payment in full once per
 * settlement without approval (D-04-06/D-04-10). Every other refund/reversal —
 * any partial refund, a full refund outside the cancellation path, or a full
 * reversal of a released split — is requested and decided by two different
 * control operators on the existing admin approval spine. All ledger, escrow,
 * settlement, refund-record, audit and outbox writes share the caller's
 * transaction, so no half-posted state can commit.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type SplitSettlementRow = {
  id: string
  activity_id: SplitSettlementActivity
  activity_ref: string
  currency: string
  buyer_account_id: string
  seller_account_id: string | null
  rider_account_id: string | null
  item_subtotal: string | number
  delivery_fee: string | number
  buyer_payment: string | number
  status: SplitSettlementStatus
  funding_entry_id: string
  release_entry_id: string | null
  release_trigger: string | null
  seller_commission_bps: number | null
  rider_share_bps: number | null
  seller_commission: string | number | null
  seller_payout: string | number | null
  rider_payout: string | number | null
  platform_delivery_margin: string | number | null
  platform_fee: string | number | null
  funded_at: string | Date
  released_at: string | Date | null
}

interface SplitRefundRow {
  id: string
  settlement_id: string
  activity_id: SplitSettlementActivity
  activity_ref: string
  currency: string
  source: SplitRefundView["source"]
  split_state: SplitRefundSplitState
  outcome: SplitRefundOutcome
  buyer_refund: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  seller_reversal: string | number
  rider_reversal: string | number
  platform_reversal: string | number
  refund_entry_id: string
  release_entry_id: string | null
  reversal_entry_id: string | null
  approval_request_id: string | null
  reason: string
  created_at: string | Date
}

interface SplitRefundRequestRow {
  id: string
  reference: string
  status: SplitRefundRequestView["status"]
  reason: string
  requester_user_id: string
  requester_name: string | null
  requester_email: string | null
  created_at: string | Date
  decided_at: string | Date | null
  settlement_id: string
  activity_id: SplitSettlementActivity
  activity_ref: string
  currency: string
  outcome: SplitRefundOutcome
  split_state: SplitRefundSplitState
  buyer_refund: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  seller_reversal: string | number
  rider_reversal: string | number
  platform_reversal: string | number
  settlement_status: SplitSettlementStatus
}

interface SplitRefundDecisionRow {
  request_id: string
  request_reference: string
  request_status: "approved" | "rejected"
  decision: "approve" | "reject"
  settlement_id: string
  activity_id: SplitSettlementActivity
  activity_ref: string
  currency: string
  split_state: SplitRefundSplitState
  outcome: SplitRefundOutcome
  buyer_refund: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  seller_reversal: string | number
  rider_reversal: string | number
  platform_reversal: string | number
  buyer_account_id: string
  seller_account_id: string | null
  rider_account_id: string | null
  settlement_status: SplitSettlementStatus
  requested_by_user_id: string
  request_reason: string
  decided_at: string | Date | null
}

interface ReversalTargetRow {
  currency: string
  ledger_account_id: string
  direction: string
  amount: string | number
  activity_id: string | null
}

export interface PreDispatchRefundInput {
  readonly activityId: SplitSettlementActivity
  readonly activityRef: string
  readonly buyerAccountId: string
  readonly actor: SplitActor
  readonly reason: string
  readonly escrowToState?: "cancelled" | "refunded" | undefined
}

export interface PreDispatchRefundResult {
  readonly refund: SplitRefundView
  readonly settlementStatus: SplitSettlementStatus
}

export interface SplitRefundRequestInput {
  readonly actor: SplitActor
  readonly settlementId: string
  readonly outcome: SplitRefundOutcome
  readonly buyerRefund?: string | undefined
  readonly sellerPayout?: string | undefined
  readonly riderPayout?: string | undefined
  readonly platformFee?: string | undefined
  readonly reason: string
}

export interface SplitRefundDecisionInput {
  readonly actor: SplitActor
  readonly requestId: string
  readonly decision: "approve" | "reject"
  readonly reason: string
}

/**
 * Reusable seam for the later EP-04-034 dispute outcome service. The caller
 * has already obtained dual control approval on the admin spine and supplies
 * the approved allocation plus the resolved rider account (if any) inside its
 * own transaction; this service still revalidates state, payee eligibility,
 * conservation and idempotency before posting.
 */
export interface ApprovedSplitRefundOutcomeInput {
  readonly actor: SplitActor
  readonly settlementId: string
  readonly buyerAccountId: string
  readonly riderAccountId?: string | null | undefined
  readonly outcome: SplitRefundOutcome
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly sellerReversal: string
  readonly riderReversal: string
  readonly platformReversal: string
  readonly approvalRequestId: string
  readonly approvalReference: string
  readonly reason: string
}

export interface ApprovedRefundExecutionResult {
  readonly refund: SplitRefundView
  readonly settlementStatus: SplitSettlementStatus
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function moneyText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "0.0000"
  return minorUnitsToMoney(parseSplitMoney(String(value)))
}

function ledgerContextFor(accountId: string, actor: SplitActor): LedgerPostingContext {
  return {
    accountId,
    userId: actor.userId,
    audience: actor.system ? "system" : actor.audience,
    environment: actor.environment,
    ...(actor.system ? { system: true } : {}),
    ...(actor.system
      ? {}
      : {
          ip: actor.ip,
          userAgent: actor.userAgent,
          correlationId: actor.correlationId,
        }),
  }
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : ""
}

function mapRefundError(error: unknown): never {
  if (error instanceof ApiError) throw error
  const message = messageOf(error)
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError(
        "FORBIDDEN",
        message.includes("self_decision")
          ? "You cannot decide your own refund request."
          : "You do not have permission to perform this refund action.",
        403,
      )
    case "P0002":
      throw new ApiError("NOT_FOUND", "The settlement or refund request was not found.", 404)
    case "23505":
      throw new ApiError(
        "CONFLICT",
        "A refund request is already pending for this settlement.",
        409,
      )
    case "23514":
      throw new ApiError(
        "CONFLICT",
        "The settlement cannot be refunded or reversed in its current state.",
        409,
      )
    case "22023":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The refund request or outcome is not valid for this settlement.",
        400,
      )
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The settlement identifier is not valid.", 400)
    default:
      throw error instanceof Error ? error : new Error("The refund operation failed.")
  }
}

function toSplitRefundView(row: SplitRefundRow): SplitRefundView {
  return splitRefundViewSchema.parse({
    id: row.id,
    settlementId: row.settlement_id,
    activityId: row.activity_id,
    activityRef: row.activity_ref,
    currency: row.currency,
    source: row.source,
    splitState: row.split_state,
    outcome: row.outcome,
    buyerRefund: moneyText(row.buyer_refund),
    sellerPayout: moneyText(row.seller_payout),
    riderPayout: moneyText(row.rider_payout),
    platformFee: moneyText(row.platform_fee),
    sellerReversal: moneyText(row.seller_reversal),
    riderReversal: moneyText(row.rider_reversal),
    platformReversal: moneyText(row.platform_reversal),
    refundEntryId: row.refund_entry_id,
    releaseEntryId: row.release_entry_id,
    reversalEntryId: row.reversal_entry_id,
    approvalRequestId: row.approval_request_id,
    reason: row.reason,
    createdAt: toIso(row.created_at),
  })
}

function toRefundRequestView(row: SplitRefundRequestRow): SplitRefundRequestView {
  return splitRefundRequestViewSchema.parse({
    id: row.id,
    reference: row.reference,
    status: row.status,
    settlementId: row.settlement_id,
    activityId: row.activity_id,
    activityRef: row.activity_ref,
    currency: row.currency,
    splitState: row.split_state,
    outcome: row.outcome,
    buyerRefund: moneyText(row.buyer_refund),
    sellerPayout: moneyText(row.seller_payout),
    riderPayout: moneyText(row.rider_payout),
    platformFee: moneyText(row.platform_fee),
    sellerReversal: moneyText(row.seller_reversal),
    riderReversal: moneyText(row.rider_reversal),
    platformReversal: moneyText(row.platform_reversal),
    reason: row.reason,
    requesterUserId: row.requester_user_id,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    createdAt: toIso(row.created_at),
    decidedAt: toIsoNullable(row.decided_at),
  })
}

/**
 * Held settlements have no stored allocation until release; the full-refund
 * helper only needs a balanced conservation shape. Assign the refundable
 * payment across the existing item/delivery components and derive the refund.
 */
function heldFullRefundBreakdown(row: SplitSettlementRow): SplitBreakdown {
  return {
    itemSubtotal: moneyText(row.item_subtotal),
    sellerCommissionBps: 0,
    sellerCommission: "0.0000",
    sellerPayout: moneyText(row.item_subtotal),
    deliveryFee: moneyText(row.delivery_fee),
    riderShareBps: 0,
    riderPayout: moneyText(row.delivery_fee),
    platformDeliveryMargin: "0.0000",
    platformFee: "0.0000",
    buyerPayment: moneyText(row.buyer_payment),
    currency: NGN_CURRENCY,
  }
}

function releasedBreakdown(row: SplitSettlementRow): SplitBreakdown {
  if (
    row.seller_commission === null ||
    row.seller_payout === null ||
    row.rider_payout === null ||
    row.platform_delivery_margin === null ||
    row.platform_fee === null
  ) {
    throw new ApiError(
      "CONFLICT",
      "The released split does not carry a complete allocation for reversal.",
      409,
    )
  }
  return {
    itemSubtotal: moneyText(row.item_subtotal),
    sellerCommissionBps: row.seller_commission_bps ?? 0,
    sellerCommission: moneyText(row.seller_commission),
    sellerPayout: moneyText(row.seller_payout),
    deliveryFee: moneyText(row.delivery_fee),
    riderShareBps: row.rider_share_bps ?? 0,
    riderPayout: moneyText(row.rider_payout),
    platformDeliveryMargin: moneyText(row.platform_delivery_margin),
    platformFee: moneyText(row.platform_fee),
    buyerPayment: moneyText(row.buyer_payment),
    currency: NGN_CURRENCY,
  }
}

function normalizeOptionalAmount(value: string | undefined, label: string): string | null {
  if (value === undefined) return null
  try {
    return moneyText(value)
  } catch {
    throw new ApiError("VALIDATION_FAILED", `${label} is not a valid NGN amount.`, 400)
  }
}

@Injectable()
export class CancellationRefundService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(EscrowService) private readonly escrow: EscrowService,
    @Inject(SplitSettlementService) private readonly split: SplitSettlementService,
  ) {}

  /**
   * Pre-dispatch cancellation full refunds the held buyer payment to the
   * buyer/requester wallet and moves nothing to seller, rider or platform.
   * Returns null when the activity was never funded (for example a
   * PENDING_PAYMENT order or DRAFT errand), and returns the original record on
   * an idempotent replay. The caller's cancellation transaction rolls back
   * every state change if this method throws.
   */
  async refundPreDispatchInTransaction(
    transaction: TransactionContext,
    input: PreDispatchRefundInput,
  ): Promise<PreDispatchRefundResult | null> {
    if (!UUID_PATTERN.test(input.activityRef)) {
      throw new ApiError("VALIDATION_FAILED", "The activity reference is not valid.", 400)
    }
    if (!UUID_PATTERN.test(input.buyerAccountId)) {
      throw new ApiError("VALIDATION_FAILED", "The buyer account is not valid.", 400)
    }
    const reason = input.reason.trim()
    if (reason.length < 3) {
      throw new ApiError("VALIDATION_FAILED", "A cancellation reason is required.", 400)
    }
    const escrowToState = input.escrowToState ?? "cancelled"

    // Finance RLS is participant/buyer-scoped; a seller-initiated cancellation
    // switches the transaction identity to the buyer for these finance writes.
    await transaction.setIdentity({ accountId: input.buyerAccountId, userId: input.actor.userId })

    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `split-settlement:${input.activityId}:${input.activityRef}`,
    ])
    const loaded = await transaction.query<SplitSettlementRow>(
      `select id, activity_id, activity_ref, currency, buyer_account_id,
              seller_account_id, rider_account_id, item_subtotal, delivery_fee,
              buyer_payment, status, funding_entry_id, release_entry_id,
              release_trigger, seller_commission_bps, rider_share_bps,
              seller_commission, seller_payout, rider_payout,
              platform_delivery_margin, platform_fee, funded_at, released_at
         from finance.split_settlements
        where activity_id = $1 and activity_ref = $2
        for update`,
      [input.activityId, input.activityRef],
    )
    const row = loaded.rows[0]
    if (!row) return null
    if (row.currency !== NGN_CURRENCY || row.buyer_account_id !== input.buyerAccountId) {
      throw new ApiError("CONFLICT", "The funded payment terms no longer match this activity.", 409)
    }

    const existingRefund = await this.loadRefundForSettlement(transaction, row.id)
    if (existingRefund) {
      if (
        existingRefund.source === "PRE_DISPATCH_CANCELLATION" &&
        existingRefund.outcome === "FULL_REFUND" &&
        existingRefund.split_state === "held"
      ) {
        return {
          refund: toSplitRefundView(existingRefund),
          settlementStatus: row.status,
        }
      }
      throw new ApiError(
        "CONFLICT",
        "The settlement already has a recorded refund or reversal.",
        409,
      )
    }
    if (row.status !== "funded") {
      throw new ApiError(
        "CONFLICT",
        "Only a held, unreleased settlement can be refunded on cancellation.",
        409,
      )
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      input.activityId,
      input.activityRef,
      row.currency,
    )
    if (
      !reservation ||
      reservation.state !== "held" ||
      reservation.payerAccountId !== input.buyerAccountId
    ) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation is not held for this cancellation.",
        409,
      )
    }
    const buyerPaymentMinor = parseSplitMoney(moneyText(row.buyer_payment))
    const heldMinor = parseSplitMoney(
      await this.escrow.escrowHeldAmountInTransaction(transaction, reservation.id),
    )
    if (heldMinor !== buyerPaymentMinor) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation does not cover the full buyer payment.",
        409,
      )
    }

    let refundLegs
    try {
      refundLegs = computeUnreleasedFullRefund(heldFullRefundBreakdown(row))
    } catch (error) {
      if (error instanceof Ep04PricingError || error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", "The settlement cannot be fully refunded.", 409)
      }
      throw error
    }

    const ledgerContext = ledgerContextFor(input.buyerAccountId, input.actor)
    const buyerWalletAccountId = await this.ledger.ensureWalletAccountInTransaction(
      transaction,
      input.buyerAccountId,
      row.currency,
    )
    let postings
    try {
      postings = buildHeldRefundPostings({
        currency: row.currency,
        activityId: input.activityId,
        buyerWalletAccountId,
        escrowAccountId: reservation.ledgerAccountId,
        amount: refundLegs.buyerRefund,
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }
    const entry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_refund",
        reference: splitRefundReference(input.activityId, input.activityRef),
        currency: row.currency,
        activityId: input.activityId,
        idempotencyKey: `split-refund:${input.activityId}:${input.activityRef}`,
        postings,
      },
      ledgerContext,
    )

    const updated = await transaction.query<{ status: SplitSettlementStatus }>(
      `update finance.split_settlements
          set status = 'refunded'
        where id = $1 and status = 'funded'
        returning status`,
      [row.id],
    )
    if (!updated.rows[0]) {
      throw new ApiError("CONFLICT", "The split settlement changed during cancellation.", 409)
    }

    await this.escrow.transitionInTransaction(
      transaction,
      {
        escrowId: reservation.id,
        toState: escrowToState,
        reason: "pre_dispatch_cancellation",
      },
      ledgerContext,
    )

    const refundRow = await this.insertRefund(transaction, {
      settlementId: row.id,
      activityId: input.activityId,
      activityRef: input.activityRef,
      currency: row.currency,
      source: "PRE_DISPATCH_CANCELLATION",
      splitState: "held",
      outcome: "FULL_REFUND",
      buyerRefund: refundLegs.buyerRefund,
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
      sellerReversal: "0.0000",
      riderReversal: "0.0000",
      platformReversal: "0.0000",
      refundEntryId: entry.id,
      releaseEntryId: null,
      reversalEntryId: null,
      approvalRequestId: null,
      reason,
      createdByUserId: input.actor.userId,
    })
    const refund = toSplitRefundView(refundRow)

    await appendOutbox(transaction.client, {
      eventType: "escrow.split_refunded",
      aggregateType: splitAggregateType(input.activityId),
      aggregateId: input.activityRef,
      payload: {
        activityId: input.activityId,
        activityRef: input.activityRef,
        settlementId: row.id,
        refundId: refund.id,
        escrowId: reservation.id,
        journalEntryId: entry.id,
        refundEntryId: entry.id,
        releaseEntryId: null,
        reversalEntryId: null,
        outcome: "FULL_REFUND",
        splitState: "held",
        trigger: "PRE_DISPATCH_CANCELLATION",
        buyerAccountId: input.buyerAccountId,
        sellerAccountId: row.seller_account_id,
        riderAccountId: row.rider_account_id,
        currency: row.currency,
        buyerPayment: moneyText(row.buyer_payment),
        buyerRefund: refund.buyerRefund,
        sellerPayout: refund.sellerPayout,
        riderPayout: refund.riderPayout,
        platformFee: refund.platformFee,
        sellerReversal: refund.sellerReversal,
        riderReversal: refund.riderReversal,
        platformReversal: refund.platformReversal,
        refundedAt: refund.createdAt,
      },
    })

    return { refund, settlementStatus: updated.rows[0].status }
  }

  /** Control request for a dual-control held refund or released reversal. */
  async requestSplitRefund(input: SplitRefundRequestInput): Promise<SplitRefundRequestView> {
    const settlementId = input.settlementId.trim()
    if (!UUID_PATTERN.test(settlementId)) {
      throw new ApiError("NOT_FOUND", "The settlement was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5 || reason.length > 1000) {
      throw new ApiError("VALIDATION_FAILED", "A refund reason must be 5 to 1000 characters.", 400)
    }
    const buyerRefund = normalizeOptionalAmount(input.buyerRefund, "buyerRefund")
    const sellerPayout = normalizeOptionalAmount(input.sellerPayout, "sellerPayout")
    const riderPayout = normalizeOptionalAmount(input.riderPayout, "riderPayout")
    const platformFee = normalizeOptionalAmount(input.platformFee, "platformFee")
    if (input.outcome === "PARTIAL_REFUND") {
      if (
        buyerRefund === null ||
        sellerPayout === null ||
        riderPayout === null ||
        platformFee === null
      ) {
        throw new ApiError(
          "VALIDATION_FAILED",
          "A partial refund requires buyerRefund, sellerPayout, riderPayout and platformFee.",
          400,
        )
      }
    } else if (
      buyerRefund !== null ||
      sellerPayout !== null ||
      riderPayout !== null ||
      platformFee !== null
    ) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "Full refunds and reversals derive their amounts on the server.",
        400,
      )
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.actor.accountId, userId: input.actor.userId } },
        async (transaction) => {
          const result = await transaction.query<SplitRefundRequestRow>(
            `select * from admin.request_split_refund(
               $1::uuid, $2::uuid, $3, $4::numeric, $5::numeric,
               $6::numeric, $7::numeric, $8
             )`,
            [
              input.actor.userId,
              settlementId,
              input.outcome,
              buyerRefund,
              sellerPayout,
              riderPayout,
              platformFee,
              reason,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The refund request returned no row.")
          const view = toRefundRequestView(row)
          const parties = await transaction.query<{
            buyer_account_id: string
            seller_account_id: string | null
            rider_account_id: string | null
          }>(
            `select buyer_account_id, seller_account_id, rider_account_id
               from finance.split_settlement_notification_parties($1::uuid)`,
            [settlementId],
          )
          const party = parties.rows[0]
          if (!party) throw new Error("The refund settlement parties were not found.")

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.actor.userId,
            actorAudience: input.actor.audience,
            environment: input.actor.environment,
            action: "finance.split_refund_requested",
            targetType: "split_settlement",
            targetId: settlementId,
            beforeSummary: {
              status: row.settlement_status,
              outcome: null,
            },
            afterSummary: {
              requestId: view.id,
              reference: view.reference,
              outcome: view.outcome,
              splitState: view.splitState,
              buyerRefund: view.buyerRefund,
              sellerPayout: view.sellerPayout,
              riderPayout: view.riderPayout,
              platformFee: view.platformFee,
              sellerReversal: view.sellerReversal,
              riderReversal: view.riderReversal,
              platformReversal: view.platformReversal,
            },
            reason,
            capability: "admin.dispute.resolve",
            ip: input.actor.ip,
            userAgent: input.actor.userAgent,
            correlationId: input.actor.correlationId,
          })
          await appendOutbox(transaction.client, {
            eventType: "escrow.split_refund_requested",
            aggregateType: splitAggregateType(view.activityId),
            aggregateId: view.activityRef,
            payload: {
              requestId: view.id,
              reference: view.reference,
              settlementId: view.settlementId,
              activityId: view.activityId,
              activityRef: view.activityRef,
              currency: view.currency,
              outcome: view.outcome,
              splitState: view.splitState,
              buyerRefund: view.buyerRefund,
              sellerPayout: view.sellerPayout,
              riderPayout: view.riderPayout,
              platformFee: view.platformFee,
              sellerReversal: view.sellerReversal,
              riderReversal: view.riderReversal,
              platformReversal: view.platformReversal,
              buyerAccountId: party.buyer_account_id,
              sellerAccountId: party.seller_account_id,
              riderAccountId: party.rider_account_id,
              requestedByUserId: view.requesterUserId,
              requestedAt: view.createdAt,
            },
          })
          return view
        },
      )
    } catch (error) {
      mapRefundError(error)
    }
  }

  /**
   * Second-control-operator decision. Approval executes the atomic outcome in
   * the same transaction; rejection records the decision with no money move.
   * Self-decision and missing permissions are refused in the database.
   */
  async decideSplitRefund(input: SplitRefundDecisionInput): Promise<SplitRefundDecisionView> {
    const requestId = input.requestId.trim()
    if (!UUID_PATTERN.test(requestId)) {
      throw new ApiError("NOT_FOUND", "The refund request was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5 || reason.length > 1000) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "A decision reason must be 5 to 1000 characters.",
        400,
      )
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.actor.accountId, userId: input.actor.userId } },
        async (transaction) => {
          const result = await transaction.query<SplitRefundDecisionRow>(
            `select * from admin.decide_split_refund($1::uuid, $2::uuid, $3, $4)`,
            [input.actor.userId, requestId, input.decision, reason],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The refund decision returned no row.")

          if (row.request_status === "rejected") {
            await appendAudit(transaction.client, {
              actorType: "user",
              actorId: input.actor.userId,
              actorAudience: input.actor.audience,
              environment: input.actor.environment,
              action: "finance.split_refund_rejected",
              targetType: "split_settlement",
              targetId: row.settlement_id,
              beforeSummary: {
                status: row.settlement_status,
                outcome: row.outcome,
              },
              afterSummary: {
                requestId: row.request_id,
                reference: row.request_reference,
                decision: "reject",
                outcome: row.outcome,
              },
              reason,
              capability: "admin.case.approve",
              ip: input.actor.ip,
              userAgent: input.actor.userAgent,
              correlationId: input.actor.correlationId,
            })
            await appendOutbox(transaction.client, {
              eventType: "escrow.split_refund_rejected",
              aggregateType: splitAggregateType(row.activity_id),
              aggregateId: row.activity_ref,
              payload: {
                requestId: row.request_id,
                reference: row.request_reference,
                settlementId: row.settlement_id,
                activityId: row.activity_id,
                activityRef: row.activity_ref,
                currency: row.currency,
                outcome: row.outcome,
                decision: "reject",
                buyerAccountId: row.buyer_account_id,
                sellerAccountId: row.seller_account_id,
                riderAccountId: row.rider_account_id,
                decidedByUserId: input.actor.userId,
                decidedAt: toIsoNullable(row.decided_at),
              },
            })
            return splitRefundDecisionViewSchema.parse({
              requestId: row.request_id,
              requestReference: row.request_reference,
              requestStatus: "rejected",
              decision: "reject",
              settlementId: row.settlement_id,
              activityId: row.activity_id,
              activityRef: row.activity_ref,
              currency: row.currency,
              settlementStatus: row.settlement_status,
              outcome: row.outcome,
              refund: null,
            })
          }

          const execution = await this.executeApprovedRefundInTransaction(transaction, row, {
            actor: input.actor,
            reason,
          })

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.actor.userId,
            actorAudience: input.actor.audience,
            environment: input.actor.environment,
            action: "finance.split_refunded",
            targetType: "split_settlement",
            targetId: row.settlement_id,
            beforeSummary: {
              status: row.settlement_status,
              outcome: null,
            },
            afterSummary: {
              requestId: row.request_id,
              reference: row.request_reference,
              refundId: execution.refund.id,
              outcome: execution.refund.outcome,
              splitState: execution.refund.splitState,
              settlementStatus: execution.settlementStatus,
              buyerRefund: execution.refund.buyerRefund,
              sellerPayout: execution.refund.sellerPayout,
              riderPayout: execution.refund.riderPayout,
              platformFee: execution.refund.platformFee,
              sellerReversal: execution.refund.sellerReversal,
              riderReversal: execution.refund.riderReversal,
              platformReversal: execution.refund.platformReversal,
              refundEntryId: execution.refund.refundEntryId,
              releaseEntryId: execution.refund.releaseEntryId,
              reversalEntryId: execution.refund.reversalEntryId,
            },
            reason,
            capability: "admin.case.approve",
            ip: input.actor.ip,
            userAgent: input.actor.userAgent,
            correlationId: input.actor.correlationId,
          })

          return splitRefundDecisionViewSchema.parse({
            requestId: row.request_id,
            requestReference: row.request_reference,
            requestStatus: "approved",
            decision: "approve",
            settlementId: row.settlement_id,
            activityId: row.activity_id,
            activityRef: row.activity_ref,
            currency: row.currency,
            settlementStatus: execution.settlementStatus,
            outcome: execution.refund.outcome,
            refund: execution.refund,
          })
        },
      )
    } catch (error) {
      mapRefundError(error)
    }
  }

  /**
   * Executes an already-approved dispute/refund outcome on the caller's
   * transaction for the future EP-04-034 dispute adapter. Approval itself is
   * owned by the admin spine; this method never creates an approval and never
   * moves money without revalidating the locked settlement and payees.
   */
  async executeApprovedOutcomeInTransaction(
    transaction: TransactionContext,
    input: ApprovedSplitRefundOutcomeInput,
  ): Promise<ApprovedRefundExecutionResult> {
    if (!UUID_PATTERN.test(input.settlementId) || !UUID_PATTERN.test(input.buyerAccountId)) {
      throw new ApiError("VALIDATION_FAILED", "The settlement or buyer account is not valid.", 400)
    }
    const reason = input.reason.trim()
    if (reason.length < 5) {
      throw new ApiError("VALIDATION_FAILED", "An approved outcome reason is required.", 400)
    }
    await transaction.setIdentity({
      accountId: input.buyerAccountId,
      userId: input.actor.userId,
    })
    const loaded = await transaction.query<{
      id: string
      activity_id: SplitSettlementActivity
      activity_ref: string
      currency: string
      buyer_account_id: string
    }>(
      `select id, activity_id, activity_ref, currency, buyer_account_id
         from finance.split_settlements
        where id = $1`,
      [input.settlementId],
    )
    const context = loaded.rows[0]
    if (!context) throw new ApiError("NOT_FOUND", "The settlement was not found.", 404)
    if (context.buyer_account_id !== input.buyerAccountId) {
      throw new ApiError("CONFLICT", "The settlement no longer belongs to this buyer.", 409)
    }
    const decision: SplitRefundDecisionRow = {
      request_id: input.approvalRequestId,
      request_reference: input.approvalReference,
      request_status: "approved",
      decision: "approve",
      settlement_id: context.id,
      activity_id: context.activity_id,
      activity_ref: context.activity_ref,
      currency: context.currency,
      split_state: input.outcome === "FULL_REVERSAL" ? "released" : "held",
      outcome: input.outcome,
      buyer_refund: input.buyerRefund,
      seller_payout: input.sellerPayout,
      rider_payout: input.riderPayout,
      platform_fee: input.platformFee,
      seller_reversal: input.sellerReversal,
      rider_reversal: input.riderReversal,
      platform_reversal: input.platformReversal,
      buyer_account_id: input.buyerAccountId,
      seller_account_id: null,
      rider_account_id: input.riderAccountId ?? null,
      settlement_status: "funded",
      requested_by_user_id: input.actor.userId,
      request_reason: reason,
      decided_at: new Date().toISOString(),
    }
    return this.executeApprovedRefundInTransaction(transaction, decision, {
      actor: input.actor,
      reason,
    })
  }

  private async executeApprovedRefundInTransaction(
    transaction: TransactionContext,
    decision: SplitRefundDecisionRow,
    options: { readonly actor: SplitActor; readonly reason: string },
  ): Promise<ApprovedRefundExecutionResult> {
    // Control operators are not settlement parties; switch the RLS identity to
    // the buyer account for finance/escrow writes while keeping the control
    // user for permission, audit and ledger attribution.
    await transaction.setIdentity({
      accountId: decision.buyer_account_id,
      userId: options.actor.userId,
    })
    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `split-settlement:${decision.activity_id}:${decision.activity_ref}`,
    ])

    const loaded = await transaction.query<SplitSettlementRow>(
      `select id, activity_id, activity_ref, currency, buyer_account_id,
              seller_account_id, rider_account_id, item_subtotal, delivery_fee,
              buyer_payment, status, funding_entry_id, release_entry_id,
              release_trigger, seller_commission_bps, rider_share_bps,
              seller_commission, seller_payout, rider_payout,
              platform_delivery_margin, platform_fee, funded_at, released_at
         from finance.split_settlements
        where id = $1
        for update`,
      [decision.settlement_id],
    )
    const row = loaded.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The settlement was not found.", 404)
    if (row.activity_id !== decision.activity_id || row.activity_ref !== decision.activity_ref) {
      throw new ApiError("CONFLICT", "The refund request no longer matches this settlement.", 409)
    }
    if (row.currency !== NGN_CURRENCY || decision.currency !== NGN_CURRENCY) {
      throw new ApiError("VALIDATION_FAILED", "Split settlement supports NGN only.", 400)
    }
    const existingRefund = await this.loadRefundForSettlement(transaction, row.id)
    if (existingRefund) {
      throw new ApiError(
        "CONFLICT",
        "The settlement already has a recorded refund or reversal.",
        409,
      )
    }

    const ledgerContext = ledgerContextFor(decision.buyer_account_id, options.actor)

    if (decision.outcome === "FULL_REVERSAL") {
      return this.executeReleasedReversal(transaction, row, decision, ledgerContext, options)
    }
    return this.executeHeldOutcome(transaction, row, decision, ledgerContext, options)
  }

  private async executeHeldOutcome(
    transaction: TransactionContext,
    row: SplitSettlementRow,
    decision: SplitRefundDecisionRow,
    ledgerContext: LedgerPostingContext,
    options: { readonly actor: SplitActor; readonly reason: string },
  ): Promise<ApprovedRefundExecutionResult> {
    if (row.status !== "funded") {
      throw new ApiError(
        "CONFLICT",
        "The settlement is no longer held for this refund outcome.",
        409,
      )
    }

    let allocation
    try {
      allocation = validateOutcomeAllocation({
        currency: decision.currency,
        buyerPayment: moneyText(row.buyer_payment),
        buyerRefund: moneyText(decision.buyer_refund),
        sellerPayout: moneyText(decision.seller_payout),
        riderPayout: moneyText(decision.rider_payout),
        platformFee: moneyText(decision.platform_fee),
      })
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        throw new ApiError(
          "CONFLICT",
          "The approved outcome allocation is invalid for this settlement.",
          409,
        )
      }
      throw error
    }
    if (allocation.minor.buyerRefund <= 0n) {
      throw new ApiError("VALIDATION_FAILED", "The approved outcome has no buyer refund.", 400)
    }
    if (
      decision.outcome === "FULL_REFUND" &&
      (allocation.minor.buyerRefund !== allocation.minor.buyerPayment ||
        allocation.minor.sellerPayout !== 0n ||
        allocation.minor.riderPayout !== 0n ||
        allocation.minor.platformFee !== 0n)
    ) {
      throw new ApiError("CONFLICT", "The approved full refund allocation is incomplete.", 409)
    }
    if (
      decision.outcome === "PARTIAL_REFUND" &&
      (allocation.minor.buyerRefund >= allocation.minor.buyerPayment ||
        allocation.minor.sellerPayout +
          allocation.minor.riderPayout +
          allocation.minor.platformFee <=
          0n)
    ) {
      throw new ApiError(
        "CONFLICT",
        "The approved partial refund must leave a positive payout leg.",
        409,
      )
    }
    if (row.activity_id === "errands.request" && allocation.minor.sellerPayout !== 0n) {
      throw new ApiError("CONFLICT", "An errand outcome cannot pay a seller.", 409)
    }

    const resolvedRiderAccountId = row.rider_account_id ?? decision.rider_account_id ?? null
    if (
      row.rider_account_id !== null &&
      decision.rider_account_id !== null &&
      row.rider_account_id !== decision.rider_account_id
    ) {
      throw new ApiError("CONFLICT", "The rider account changed for this settlement.", 409)
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      row.activity_id,
      row.activity_ref,
      row.currency,
    )
    if (
      !reservation ||
      reservation.payerAccountId !== row.buyer_account_id ||
      (reservation.state !== "held" && reservation.state !== "disputed")
    ) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation is not held or disputed for this refund outcome.",
        409,
      )
    }
    const heldMinor = parseSplitMoney(
      await this.escrow.escrowHeldAmountInTransaction(transaction, reservation.id),
    )
    if (heldMinor !== allocation.minor.buyerPayment) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation does not cover the approved outcome.",
        409,
      )
    }

    await this.split.assertOutcomePayeesEligibleInTransaction(transaction, {
      activityId: row.activity_id,
      activityRef: row.activity_ref,
      buyerAccountId: row.buyer_account_id,
      sellerAccountId: row.seller_account_id,
      riderAccountId: resolvedRiderAccountId,
      currency: row.currency,
      itemSubtotal: moneyText(row.item_subtotal),
      deliveryFee: moneyText(row.delivery_fee),
      buyerPayment: moneyText(row.buyer_payment),
      sellerPayout: allocation.sellerPayout,
      riderPayout: allocation.riderPayout,
      actor: options.actor,
    })

    const buyerWalletAccountId = await this.ledger.ensureWalletAccountInTransaction(
      transaction,
      row.buyer_account_id,
      row.currency,
    )
    const sellerWalletAccountId =
      allocation.minor.sellerPayout > 0n && row.seller_account_id
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            row.seller_account_id,
            row.currency,
          )
        : null
    const riderWalletAccountId =
      allocation.minor.riderPayout > 0n && resolvedRiderAccountId
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            resolvedRiderAccountId,
            row.currency,
          )
        : null
    const feeRevenueAccountId =
      allocation.minor.platformFee > 0n
        ? await this.ledger.ensureFeeRevenueAccountInTransaction(transaction, row.currency)
        : null

    const hasPayouts =
      allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee >
      0n
    let releaseEntryId: string | null = null
    if (hasPayouts) {
      let payoutPostings
      try {
        payoutPostings = buildHeldOutcomeReleasePostings({
          currency: row.currency,
          activityId: row.activity_id,
          escrowAccountId: reservation.ledgerAccountId,
          sellerWalletAccountId,
          riderWalletAccountId,
          feeRevenueAccountId,
          sellerPayout: allocation.sellerPayout,
          riderPayout: allocation.riderPayout,
          platformFee: allocation.platformFee,
        })
      } catch (error) {
        if (error instanceof SplitReleaseValidationError) {
          throw new ApiError("CONFLICT", error.message, 409)
        }
        throw error
      }
      const releaseEntry = await this.ledger.postEntryInTransaction(
        transaction,
        {
          kind: "escrow_release",
          reference: splitOutcomeReleaseReference(row.activity_id, row.activity_ref),
          currency: row.currency,
          activityId: row.activity_id,
          idempotencyKey: `split-refund-release:${row.activity_id}:${row.activity_ref}`,
          postings: payoutPostings,
        },
        ledgerContext,
      )
      releaseEntryId = releaseEntry.id
    }

    let refundPostings
    try {
      refundPostings = buildHeldRefundPostings({
        currency: row.currency,
        activityId: row.activity_id,
        buyerWalletAccountId,
        escrowAccountId: reservation.ledgerAccountId,
        amount: allocation.buyerRefund,
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }
    const refundEntry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_refund",
        reference: splitRefundReference(row.activity_id, row.activity_ref),
        currency: row.currency,
        activityId: row.activity_id,
        idempotencyKey: `split-refund:${row.activity_id}:${row.activity_ref}`,
        postings: refundPostings,
      },
      ledgerContext,
    )

    let updatedStatus: SplitSettlementStatus
    if (hasPayouts) {
      const updated = await transaction.query<{ status: SplitSettlementStatus }>(
        `update finance.split_settlements
            set status = 'partially_refunded',
                rider_account_id = coalesce(rider_account_id, $2::uuid),
                release_entry_id = $3,
                release_trigger = 'DUAL_CONTROL_OUTCOME',
                released_at = coalesce(released_at, now()),
                seller_commission_bps = null,
                rider_share_bps = null,
                seller_commission = 0,
                seller_payout = $4::numeric,
                rider_payout = $5::numeric,
                platform_delivery_margin = $6::numeric,
                platform_fee = $6::numeric
          where id = $1 and status = 'funded'
          returning status`,
        [
          row.id,
          resolvedRiderAccountId,
          releaseEntryId,
          allocation.sellerPayout,
          allocation.riderPayout,
          allocation.platformFee,
        ],
      )
      if (!updated.rows[0]) {
        throw new ApiError("CONFLICT", "The split settlement changed during refund execution.", 409)
      }
      updatedStatus = updated.rows[0].status
    } else {
      const updated = await transaction.query<{ status: SplitSettlementStatus }>(
        `update finance.split_settlements
            set status = 'refunded'
          where id = $1 and status = 'funded'
          returning status`,
        [row.id],
      )
      if (!updated.rows[0]) {
        throw new ApiError("CONFLICT", "The split settlement changed during refund execution.", 409)
      }
      updatedStatus = updated.rows[0].status
    }

    await this.escrow.transitionInTransaction(
      transaction,
      {
        escrowId: reservation.id,
        toState: hasPayouts ? "released" : "refunded",
        reason: hasPayouts ? "dual_control_outcome" : "dual_control_refund",
      },
      ledgerContext,
    )

    const refundRow = await this.insertRefund(transaction, {
      settlementId: row.id,
      activityId: row.activity_id,
      activityRef: row.activity_ref,
      currency: row.currency,
      source: "DUAL_CONTROL",
      splitState: "held",
      outcome: decision.outcome,
      buyerRefund: allocation.buyerRefund,
      sellerPayout: allocation.sellerPayout,
      riderPayout: allocation.riderPayout,
      platformFee: allocation.platformFee,
      sellerReversal: "0.0000",
      riderReversal: "0.0000",
      platformReversal: "0.0000",
      refundEntryId: refundEntry.id,
      releaseEntryId,
      reversalEntryId: null,
      approvalRequestId: decision.request_id,
      reason: options.reason,
      createdByUserId: options.actor.userId,
    })
    const refund = toSplitRefundView(refundRow)

    await appendOutbox(transaction.client, {
      eventType: "escrow.split_refunded",
      aggregateType: splitAggregateType(row.activity_id),
      aggregateId: row.activity_ref,
      payload: {
        activityId: row.activity_id,
        activityRef: row.activity_ref,
        settlementId: row.id,
        refundId: refund.id,
        escrowId: reservation.id,
        journalEntryId: refundEntry.id,
        refundEntryId: refundEntry.id,
        releaseEntryId,
        reversalEntryId: null,
        outcome: refund.outcome,
        splitState: "held",
        trigger: "DUAL_CONTROL",
        approvalRequestId: decision.request_id,
        approvalReference: decision.request_reference,
        buyerAccountId: row.buyer_account_id,
        sellerAccountId: row.seller_account_id,
        riderAccountId: resolvedRiderAccountId,
        currency: row.currency,
        buyerPayment: moneyText(row.buyer_payment),
        buyerRefund: refund.buyerRefund,
        sellerPayout: refund.sellerPayout,
        riderPayout: refund.riderPayout,
        platformFee: refund.platformFee,
        sellerReversal: refund.sellerReversal,
        riderReversal: refund.riderReversal,
        platformReversal: refund.platformReversal,
        refundedAt: refund.createdAt,
      },
    })

    return { refund, settlementStatus: updatedStatus }
  }

  private async executeReleasedReversal(
    transaction: TransactionContext,
    row: SplitSettlementRow,
    decision: SplitRefundDecisionRow,
    ledgerContext: LedgerPostingContext,
    options: { readonly actor: SplitActor; readonly reason: string },
  ): Promise<ApprovedRefundExecutionResult> {
    if (row.status !== "released" || !row.release_entry_id) {
      throw new ApiError("CONFLICT", "The settlement is not released for reversal.", 409)
    }

    let legs
    try {
      legs = computeReleasedReversal(releasedBreakdown(row))
    } catch (error) {
      if (error instanceof Ep04PricingError || error instanceof SplitReleaseValidationError) {
        throw new ApiError(
          "CONFLICT",
          "The released split cannot be reversed from its recorded allocation.",
          409,
        )
      }
      throw error
    }
    if (
      moneyText(decision.buyer_refund) !== legs.buyerRefund ||
      moneyText(decision.seller_reversal) !== legs.sellerPayoutReversal ||
      moneyText(decision.rider_reversal) !== legs.riderPayoutReversal ||
      moneyText(decision.platform_reversal) !== legs.platformFeeReversal
    ) {
      throw new ApiError("CONFLICT", "The approved reversal amounts changed.", 409)
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      row.activity_id,
      row.activity_ref,
      row.currency,
    )
    if (
      !reservation ||
      reservation.payerAccountId !== row.buyer_account_id ||
      reservation.state !== "released"
    ) {
      throw new ApiError("CONFLICT", "The escrow reservation is not released for reversal.", 409)
    }

    const targetRows = await transaction.query<ReversalTargetRow>(
      `select currency, ledger_account_id, direction, amount, activity_id
         from finance.split_release_reversal_target($1::uuid)`,
      [row.id],
    )
    if (targetRows.rows.length < 2) {
      throw new ApiError(
        "CONFLICT",
        "The recorded release entry is missing for this reversal.",
        409,
      )
    }
    let sourcePostings: readonly SplitReversalSourcePosting[]
    try {
      sourcePostings = targetRows.rows.map((target) => {
        if (target.currency !== row.currency) {
          throw new SplitReleaseValidationError("The reversal target currency differs.")
        }
        if (target.activity_id !== row.activity_id) {
          throw new SplitReleaseValidationError("The reversal target activity differs.")
        }
        if (target.direction !== "debit" && target.direction !== "credit") {
          throw new SplitReleaseValidationError("The reversal target direction is invalid.")
        }
        return {
          accountId: target.ledger_account_id,
          direction: target.direction,
          amount: moneyText(target.amount),
          currency: target.currency,
          activityId: row.activity_id,
        }
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }

    let reversedPostings
    try {
      reversedPostings = buildReleasedReversalPostings({
        currency: row.currency,
        activityId: row.activity_id,
        postings: sourcePostings,
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }

    const reversalEntry = await this.ledger.postReversalInTransaction(
      transaction,
      {
        kind: "reversal",
        reference: splitReversalReference(row.activity_id, row.activity_ref),
        currency: row.currency,
        activityId: row.activity_id,
        idempotencyKey: `split-reversal:${row.activity_id}:${row.activity_ref}`,
        reversesEntryId: row.release_entry_id,
        postings: reversedPostings,
      },
      {
        currency: row.currency,
        postings: sourcePostings,
      },
      ledgerContext,
    )

    const buyerWalletAccountId = await this.ledger.ensureWalletAccountInTransaction(
      transaction,
      row.buyer_account_id,
      row.currency,
    )
    let refundPostings
    try {
      refundPostings = buildHeldRefundPostings({
        currency: row.currency,
        activityId: row.activity_id,
        buyerWalletAccountId,
        escrowAccountId: reservation.ledgerAccountId,
        amount: legs.buyerRefund,
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }
    const refundEntry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_refund",
        reference: splitRefundReference(row.activity_id, row.activity_ref),
        currency: row.currency,
        activityId: row.activity_id,
        idempotencyKey: `split-refund:${row.activity_id}:${row.activity_ref}`,
        postings: refundPostings,
      },
      ledgerContext,
    )

    const updated = await transaction.query<{ status: SplitSettlementStatus }>(
      `update finance.split_settlements
          set status = 'refunded'
        where id = $1 and status = 'released'
        returning status`,
      [row.id],
    )
    if (!updated.rows[0]) {
      throw new ApiError("CONFLICT", "The split settlement changed during reversal.", 409)
    }

    const refundRow = await this.insertRefund(transaction, {
      settlementId: row.id,
      activityId: row.activity_id,
      activityRef: row.activity_ref,
      currency: row.currency,
      source: "DUAL_CONTROL",
      splitState: "released",
      outcome: "FULL_REVERSAL",
      buyerRefund: legs.buyerRefund,
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
      sellerReversal: legs.sellerPayoutReversal,
      riderReversal: legs.riderPayoutReversal,
      platformReversal: legs.platformFeeReversal,
      refundEntryId: refundEntry.id,
      releaseEntryId: null,
      reversalEntryId: reversalEntry.id,
      approvalRequestId: decision.request_id,
      reason: options.reason,
      createdByUserId: options.actor.userId,
    })
    const refund = toSplitRefundView(refundRow)

    await appendOutbox(transaction.client, {
      eventType: "escrow.split_reversed",
      aggregateType: splitAggregateType(row.activity_id),
      aggregateId: row.activity_ref,
      payload: {
        activityId: row.activity_id,
        activityRef: row.activity_ref,
        settlementId: row.id,
        refundId: refund.id,
        escrowId: reservation.id,
        journalEntryId: reversalEntry.id,
        refundEntryId: refundEntry.id,
        reversalEntryId: reversalEntry.id,
        originalReleaseEntryId: row.release_entry_id,
        outcome: "FULL_REVERSAL",
        splitState: "released",
        trigger: "DUAL_CONTROL",
        approvalRequestId: decision.request_id,
        approvalReference: decision.request_reference,
        buyerAccountId: row.buyer_account_id,
        sellerAccountId: row.seller_account_id,
        riderAccountId: row.rider_account_id,
        currency: row.currency,
        buyerPayment: moneyText(row.buyer_payment),
        buyerRefund: refund.buyerRefund,
        sellerPayout: refund.sellerPayout,
        riderPayout: refund.riderPayout,
        platformFee: refund.platformFee,
        sellerReversal: refund.sellerReversal,
        riderReversal: refund.riderReversal,
        platformReversal: refund.platformReversal,
        reversedAt: refund.createdAt,
      },
    })

    return { refund, settlementStatus: updated.rows[0].status }
  }

  private async loadRefundForSettlement(
    transaction: TransactionContext,
    settlementId: string,
  ): Promise<SplitRefundRow | null> {
    const result = await transaction.query<SplitRefundRow>(
      `select id, settlement_id, activity_id, activity_ref, currency, source,
              split_state, outcome, buyer_refund, seller_payout, rider_payout,
              platform_fee, seller_reversal, rider_reversal, platform_reversal,
              refund_entry_id, release_entry_id, reversal_entry_id,
              approval_request_id, reason, created_at
         from finance.split_refunds
        where settlement_id = $1`,
      [settlementId],
    )
    return result.rows[0] ?? null
  }

  private async insertRefund(
    transaction: TransactionContext,
    input: {
      readonly settlementId: string
      readonly activityId: SplitSettlementActivity
      readonly activityRef: string
      readonly currency: string
      readonly source: SplitRefundView["source"]
      readonly splitState: SplitRefundSplitState
      readonly outcome: SplitRefundOutcome
      readonly buyerRefund: string
      readonly sellerPayout: string
      readonly riderPayout: string
      readonly platformFee: string
      readonly sellerReversal: string
      readonly riderReversal: string
      readonly platformReversal: string
      readonly refundEntryId: string
      readonly releaseEntryId: string | null
      readonly reversalEntryId: string | null
      readonly approvalRequestId: string | null
      readonly reason: string
      readonly createdByUserId: string
    },
  ): Promise<SplitRefundRow> {
    const result = await transaction.query<SplitRefundRow>(
      `insert into finance.split_refunds
         (settlement_id, activity_id, activity_ref, currency, source,
          split_state, outcome, buyer_refund, seller_payout, rider_payout,
          platform_fee, seller_reversal, rider_reversal, platform_reversal,
          refund_entry_id, release_entry_id, reversal_entry_id,
          approval_request_id, reason, created_by_user_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9::numeric,
               $10::numeric, $11::numeric, $12::numeric, $13::numeric,
               $14::numeric, $15, $16, $17, $18, $19, $20)
       returning id, settlement_id, activity_id, activity_ref, currency, source,
                 split_state, outcome, buyer_refund, seller_payout, rider_payout,
                 platform_fee, seller_reversal, rider_reversal, platform_reversal,
                 refund_entry_id, release_entry_id, reversal_entry_id,
                 approval_request_id, reason, created_at`,
      [
        input.settlementId,
        input.activityId,
        input.activityRef,
        input.currency,
        input.source,
        input.splitState,
        input.outcome,
        input.buyerRefund,
        input.sellerPayout,
        input.riderPayout,
        input.platformFee,
        input.sellerReversal,
        input.riderReversal,
        input.platformReversal,
        input.refundEntryId,
        input.releaseEntryId,
        input.reversalEntryId,
        input.approvalRequestId,
        input.reason,
        input.createdByUserId,
      ],
    )
    const row = result.rows[0]
    if (!row) throw new Error("The split refund record returned no row.")
    return row
  }
}
