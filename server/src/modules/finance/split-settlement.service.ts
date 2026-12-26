import { Inject, Injectable } from "@nestjs/common"
import type { PoolClient } from "pg"
import {
  NGN_CURRENCY,
  minorUnitsToMoney,
  type ApiErrorCode,
  type SplitSettlement,
  type SplitSettlementActivity,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  Ep04PricingError,
  evaluatePayeeEligibility,
  evaluateReleaseTiming,
  type PayeeEligibilityDecision,
} from "../../domain/ep04-split"
import { listAccountKycTiers, listActiveAccountIds } from "../identity"
import { appendAudit, appendOutbox } from "../platform"
import { listAccountLogisticsEligibility, listAccountSellerEligibility } from "../profile"
import { EscrowService } from "./escrow.service"
import { LedgerService, type LedgerPostingContext } from "./ledger.service"
import { listVerifiedPayoutAccountIds } from "./payout-account.service"
import {
  SplitReleaseValidationError,
  computeErrandSplitAllocation,
  computeOrderSplitAllocation,
  parseSplitMoney,
  selectSplitRates,
  type SplitAllocation,
} from "./split-arithmetic"
import {
  buildFundingPostings,
  buildSplitReleasePostings,
  normaliseSplitFundingSnapshot,
  splitAggregateType,
  splitFundingReference,
  splitReleaseReference,
  toSplitSettlementView,
  type SplitFundingSnapshot,
  type SplitFundingSnapshotInput,
  type SplitSettlementSummaryRow,
} from "./split-release"
import { WalletService } from "./wallet.service"

/**
 * Multi-party escrow funding and split settlement service (EP-04-030).
 *
 * Runs inside the caller's order/errand transaction so funding/release state,
 * balanced EP-02 ledger entries, escrow state, allocations and audit/outbox
 * commit or roll back together. The caller (market/errands) owns the
 * authoritative activity state and locks its row; this service adds an advisory
 * lock, split-settlement row lock and the existing ledger/escrow invariants so
 * only one funding hold and one release split can ever post for an activity.
 */
const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"
const UUID_ACTIVITY_REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type SplitPayeeRole = "seller" | "rider"

export interface SplitActor {
  readonly accountId: string
  readonly userId: string
  readonly audience: string
  readonly environment: string
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
  readonly system?: boolean | undefined
  readonly capability?: string | undefined
}

export interface SplitFundingInput {
  readonly activity: SplitFundingSnapshotInput
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
  readonly at: string
  readonly actor: SplitActor
}

export interface SplitReleaseInput {
  readonly activity: SplitFundingSnapshotInput
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
  readonly deliveredAt: string | null
  readonly confirmedAt: string | null
  readonly disputeOpen: boolean
  readonly at: string
  readonly actor: SplitActor
}

/**
 * Dual-control full release of a disputed held split: the approved outcome
 * releases the full buyer payment according to the same effective-dated
 * D-04-05 allocation as a confirmation/auto-release, with the escrow required
 * to be in `disputed` and the settlement `funded`. The caller owns the
 * approval/dispute state and activity status transition in the same
 * transaction; this method never creates an approval or moves money twice.
 */
export interface ApprovedFullReleaseInput {
  readonly activityId: SplitSettlementActivity
  readonly activityRef: string
  readonly riderAccountId?: string | null | undefined
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
  readonly approvalRequestId: string
  readonly approvalReference: string
  readonly at: string
  readonly actor: SplitActor
}

export type SplitDenialPhase = "funding" | "release"

export interface SplitSettlementDenial {
  readonly actor: SplitActor
  readonly activityId: SplitSettlementActivity
  readonly activityRef: string
  readonly phase: SplitDenialPhase
  readonly code: ApiErrorCode
  readonly statusCode: number
  readonly message: string
  readonly reasonCode: string
  readonly payeeRoles: readonly SplitPayeeRole[]
  readonly reasons: readonly string[]
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
}

export class SplitSettlementDenialError extends ApiError {
  readonly denial: SplitSettlementDenial

  constructor(denial: SplitSettlementDenial) {
    super(denial.code, denial.message, denial.statusCode)
    this.name = "SplitSettlementDenialError"
    this.denial = denial
  }
}

interface SplitSettlementRow {
  id: string
  activity_id: string
  activity_ref: string
  currency: string
  buyer_account_id: string
  seller_account_id: string | null
  rider_account_id: string | null
  item_subtotal: string | number
  delivery_fee: string | number
  buyer_payment: string | number
  status: string
  funding_entry_id: string
  release_entry_id: string | null
}

interface PayeeTarget {
  readonly role: SplitPayeeRole
  readonly accountId: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function ledgerContextFor(actor: SplitActor): LedgerPostingContext {
  return {
    accountId: actor.accountId,
    userId: actor.system ? SYSTEM_ACTOR_ID : actor.userId,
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

@Injectable()
export class SplitSettlementService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(EscrowService) private readonly escrow: EscrowService,
    @Inject(WalletService) private readonly wallet: WalletService,
  ) {}

  /**
   * Holds one buyer payment in the existing escrow account for the caller's
   * order/errand transaction. Missing/ambiguous configuration, an ineligible
   * known payee or an existing settlement denies before any posting.
   */
  async fundInTransaction(
    transaction: TransactionContext,
    input: SplitFundingInput,
  ): Promise<SplitSettlement> {
    let snapshot: SplitFundingSnapshot
    try {
      snapshot = normaliseSplitFundingSnapshot(input.activity)
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }
    const at = new Date(input.at)
    if (Number.isNaN(at.getTime())) {
      throw new ApiError("VALIDATION_FAILED", "The funding assessment time is not a date.", 400)
    }

    // Serialise wallet movements per buyer account (EP-02-072 H-01) and the
    // single funding hold per activity. Funding locks buyer then activity.
    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      snapshot.buyerAccountId,
    ])
    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `split-settlement:${snapshot.activityId}:${snapshot.activityRef}`,
    ])

    const existing = await transaction.query<{ id: string; status: string }>(
      `select id, status
         from finance.split_settlements
        where activity_id = $1 and activity_ref = $2
        for update`,
      [snapshot.activityId, snapshot.activityRef],
    )
    if (existing.rows[0]) {
      throw new ApiError(
        "CONFLICT",
        "The buyer payment for this activity is already held in escrow.",
        409,
      )
    }

    try {
      selectSplitRates({
        activityId: snapshot.activityId,
        currency: snapshot.currency,
        at: at.toISOString(),
        feeConfigurations: input.feeConfigurations,
        commissionConfigurations: input.commissionConfigurations,
      })
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "funding", {
          code: "CONFIGURATION_MISSING",
          statusCode: 409,
          message: error.message,
          reasonCode: error.code,
          reasons: [error.detail],
          buyerAccountId: snapshot.buyerAccountId,
          sellerAccountId: snapshot.sellerAccountId,
          riderAccountId: snapshot.riderAccountId,
        })
      }
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }

    const hold = await transaction.query<{ hold: string | null }>(
      "select identity.account_financial_hold($1::uuid) as hold",
      [snapshot.buyerAccountId],
    )
    if (hold.rows[0]?.hold) {
      throw new ApiError(
        "KYC_REQUIRED",
        "Resolve the account's financial hold before funding this payment.",
        403,
      )
    }

    const balance = await this.wallet.balanceInTransaction(
      transaction,
      snapshot.buyerAccountId,
      snapshot.currency,
    )
    let availableMinor: bigint
    try {
      availableMinor = parseSplitMoney(String(balance.available))
    } catch {
      availableMinor = 0n
    }
    const buyerPaymentMinor = parseSplitMoney(snapshot.buyerPayment)
    if (availableMinor < buyerPaymentMinor) {
      throw new ApiError(
        "INSUFFICIENT_FUNDS",
        "The available wallet balance does not cover this buyer payment.",
        409,
      )
    }

    const payees: PayeeTarget[] = []
    if (snapshot.activityId === "market.buy" && snapshot.sellerAccountId) {
      payees.push({ role: "seller", accountId: snapshot.sellerAccountId })
    }
    if (snapshot.riderAccountId) {
      payees.push({ role: "rider", accountId: snapshot.riderAccountId })
    }
    this.assertPayeesEligibleOrDeny(
      input.actor,
      snapshot,
      "funding",
      await this.assessPayeesInTransaction(transaction, payees),
    )

    const ledgerContext = ledgerContextFor(input.actor)
    const buyerWalletAccountId = await this.ledger.ensureWalletAccountInTransaction(
      transaction,
      snapshot.buyerAccountId,
      snapshot.currency,
    )
    const opened = await this.escrow.openEscrowInTransaction(
      transaction,
      {
        activityId: snapshot.activityId,
        activityRef: snapshot.activityRef,
        currency: snapshot.currency,
      },
      ledgerContext,
    )
    const entry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_hold",
        reference: splitFundingReference(snapshot.activityId, snapshot.activityRef),
        currency: snapshot.currency,
        activityId: snapshot.activityId,
        idempotencyKey: `split-fund:${snapshot.activityRef}`,
        postings: buildFundingPostings({
          currency: snapshot.currency,
          buyerWalletAccountId,
          escrowAccountId: opened.ledgerAccountId,
          buyerPayment: snapshot.buyerPayment,
          activityId: snapshot.activityId,
        }),
      },
      ledgerContext,
    )

    const inserted = await transaction.query<{ id: string; funded_at: string | Date }>(
      `insert into finance.split_settlements
         (activity_id, activity_ref, currency, buyer_account_id, seller_account_id,
          rider_account_id, item_subtotal, delivery_fee, buyer_payment, funding_entry_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning id, funded_at`,
      [
        snapshot.activityId,
        snapshot.activityRef,
        snapshot.currency,
        snapshot.buyerAccountId,
        snapshot.sellerAccountId,
        snapshot.riderAccountId,
        snapshot.itemSubtotal,
        snapshot.deliveryFee,
        snapshot.buyerPayment,
        entry.id,
      ],
    )
    const settlement = inserted.rows[0]
    if (!settlement) {
      throw new ApiError("INTERNAL_ERROR", "The split settlement could not be recorded.", 500)
    }

    await appendOutbox(
      transaction.client,
      {
        eventType: "escrow.split_funded",
        aggregateType: splitAggregateType(snapshot.activityId),
        aggregateId: snapshot.activityRef,
        payload: {
          activityId: snapshot.activityId,
          activityRef: snapshot.activityRef,
          settlementId: settlement.id,
          escrowId: opened.id,
          fundingEntryId: entry.id,
          buyerAccountId: snapshot.buyerAccountId,
          sellerAccountId: snapshot.sellerAccountId,
          riderAccountId: snapshot.riderAccountId,
          currency: snapshot.currency,
          itemSubtotal: snapshot.itemSubtotal,
          deliveryFee: snapshot.deliveryFee,
          buyerPayment: snapshot.buyerPayment,
          fundedAt: toIso(settlement.funded_at),
        },
      },
      input.actor.system ? { viaFunction: true } : {},
    )

    const view = await this.statementInTransaction(
      transaction,
      snapshot.activityId,
      snapshot.activityRef,
    )
    if (!view) {
      throw new ApiError("INTERNAL_ERROR", "The funded settlement statement is missing.", 500)
    }
    return view
  }

  /**
   * Releases one funded buyer payment into seller/rider/platform legs inside
   * the caller's transaction. Buyer/requester confirmation or an eligible
   * 48-hour auto-release is required; an open dispute, an ineligible payee,
   * missing configuration or an already-non-held escrow fails closed with no
   * posting. A replay of an already released settlement returns the original
   * statement without a second entry.
   */
  async releaseInTransaction(
    transaction: TransactionContext,
    input: SplitReleaseInput,
  ): Promise<SplitSettlement> {
    let snapshot: SplitFundingSnapshot
    try {
      snapshot = normaliseSplitFundingSnapshot(input.activity)
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }
    const at = new Date(input.at)
    if (Number.isNaN(at.getTime())) {
      throw new ApiError("VALIDATION_FAILED", "The release assessment time is not a date.", 400)
    }

    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `split-settlement:${snapshot.activityId}:${snapshot.activityRef}`,
    ])

    const current = await transaction.query<SplitSettlementRow>(
      `select id, activity_id, activity_ref, currency, buyer_account_id,
              seller_account_id, rider_account_id, item_subtotal, delivery_fee,
              buyer_payment, status, funding_entry_id, release_entry_id
         from finance.split_settlements
        where activity_id = $1 and activity_ref = $2
        for update`,
      [snapshot.activityId, snapshot.activityRef],
    )
    const row = current.rows[0]
    if (!row) {
      throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
        code: "RELEASE_NOT_PERMITTED",
        statusCode: 409,
        message: "The buyer payment has not been funded into escrow.",
        reasonCode: "NOT_FUNDED",
        reasons: ["NOT_FUNDED"],
        buyerAccountId: snapshot.buyerAccountId,
        sellerAccountId: snapshot.sellerAccountId,
        riderAccountId: snapshot.riderAccountId,
      })
    }
    if (row.status === "released") {
      const existing = await this.statementInTransaction(
        transaction,
        snapshot.activityId,
        snapshot.activityRef,
      )
      if (existing) return existing
      throw new ApiError("INTERNAL_ERROR", "The released settlement statement is missing.", 500)
    }

    const storedItem = String(row.item_subtotal)
    const storedDelivery = String(row.delivery_fee)
    const storedPayment = String(row.buyer_payment)
    if (
      row.currency !== snapshot.currency ||
      row.buyer_account_id !== snapshot.buyerAccountId ||
      row.seller_account_id !== snapshot.sellerAccountId ||
      normalizedMoney(storedItem) !== snapshot.itemSubtotal ||
      normalizedMoney(storedDelivery) !== snapshot.deliveryFee ||
      normalizedMoney(storedPayment) !== snapshot.buyerPayment
    ) {
      throw new ApiError("CONFLICT", "The funded payment terms no longer match this activity.", 409)
    }

    const fundedRider = row.rider_account_id
    const riderAccountId = snapshot.riderAccountId ?? fundedRider
    if (snapshot.riderAccountId && fundedRider && snapshot.riderAccountId !== fundedRider) {
      throw new ApiError("CONFLICT", "The assigned rider changed after funding.", 409)
    }

    let adminDisputeOpen = false
    try {
      const dispute = await transaction.query<{ open: boolean }>(
        "select admin.activity_has_open_dispute($1, $2::uuid) as open",
        [snapshot.activityId, snapshot.activityRef],
      )
      adminDisputeOpen = dispute.rows[0]?.open === true
    } catch {
      adminDisputeOpen = false
    }
    const timing = evaluateReleaseTiming({
      deliveredAt: input.deliveredAt,
      confirmedAt: input.confirmedAt,
      disputeOpen: input.disputeOpen || adminDisputeOpen,
      now: at.toISOString(),
    })
    if (!timing.eligible) {
      throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
        code: "RELEASE_NOT_PERMITTED",
        statusCode: 409,
        message: `Release is not permitted: ${timing.reason}.`,
        reasonCode: timing.reason,
        reasons: [timing.reason],
        buyerAccountId: snapshot.buyerAccountId,
        sellerAccountId: snapshot.sellerAccountId,
        riderAccountId,
      })
    }
    const releaseTrigger = timing.reason as "CONFIRMED" | "AUTO_RELEASE_DUE"

    if (!riderAccountId) {
      throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
        code: "RELEASE_NOT_PERMITTED",
        statusCode: 409,
        message: "A rider must be assigned before escrow can be released.",
        reasonCode: "PAYEE_MISSING",
        reasons: ["PAYEE_MISSING"],
        buyerAccountId: snapshot.buyerAccountId,
        sellerAccountId: snapshot.sellerAccountId,
        riderAccountId: null,
      })
    }
    if (riderAccountId === snapshot.buyerAccountId || riderAccountId === snapshot.sellerAccountId) {
      throw new ApiError("SELF_DEALING_FORBIDDEN", "The rider must be a distinct account.", 403)
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      snapshot.activityId,
      snapshot.activityRef,
      snapshot.currency,
    )
    if (
      !reservation ||
      reservation.state !== "held" ||
      reservation.payerAccountId !== snapshot.buyerAccountId
    ) {
      throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
        code: "RELEASE_NOT_PERMITTED",
        statusCode: 409,
        message: "The escrow reservation is not held for this activity.",
        reasonCode: "ESCROW_NOT_HELD",
        reasons: ["ESCROW_NOT_HELD"],
        buyerAccountId: snapshot.buyerAccountId,
        sellerAccountId: snapshot.sellerAccountId,
        riderAccountId,
      })
    }
    const heldMinor = parseSplitMoney(
      await this.escrow.escrowHeldAmountInTransaction(transaction, reservation.id),
    )
    if (heldMinor < parseSplitMoney(snapshot.buyerPayment)) {
      throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
        code: "RELEASE_NOT_PERMITTED",
        statusCode: 409,
        message: "The escrow reservation does not cover the buyer payment.",
        reasonCode: "ESCROW_INSUFFICIENT",
        reasons: ["ESCROW_INSUFFICIENT"],
        buyerAccountId: snapshot.buyerAccountId,
        sellerAccountId: snapshot.sellerAccountId,
        riderAccountId,
      })
    }

    let allocation: SplitAllocation
    try {
      const rates = selectSplitRates({
        activityId: snapshot.activityId,
        currency: snapshot.currency,
        at: at.toISOString(),
        feeConfigurations: input.feeConfigurations,
        commissionConfigurations: input.commissionConfigurations,
      })
      allocation =
        snapshot.activityId === "market.buy"
          ? computeOrderSplitAllocation({
              itemSubtotal: snapshot.itemSubtotal,
              deliveryFee: snapshot.deliveryFee,
              sellerCommissionBps: rates.sellerCommissionBps ?? 0,
              riderShareBps: rates.riderShareBps,
            })
          : computeErrandSplitAllocation({
              deliveryFee: snapshot.deliveryFee,
              riderShareBps: rates.riderShareBps,
            })
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        throw this.denialError(input.actor, snapshot.activityId, snapshot.activityRef, "release", {
          code: "CONFIGURATION_MISSING",
          statusCode: 409,
          message: error.message,
          reasonCode: error.code,
          reasons: [error.detail],
          buyerAccountId: snapshot.buyerAccountId,
          sellerAccountId: snapshot.sellerAccountId,
          riderAccountId,
        })
      }
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }

    const payees: PayeeTarget[] = []
    if (snapshot.activityId === "market.buy" && snapshot.sellerAccountId) {
      payees.push({ role: "seller", accountId: snapshot.sellerAccountId })
    }
    payees.push({ role: "rider", accountId: riderAccountId })
    this.assertPayeesEligibleOrDeny(
      input.actor,
      { ...snapshot, riderAccountId },
      "release",
      await this.assessPayeesInTransaction(transaction, payees),
    )

    const sellerWalletAccountId =
      allocation.minor.sellerPayout > 0n && snapshot.sellerAccountId
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            snapshot.sellerAccountId,
            snapshot.currency,
          )
        : null
    const riderWalletAccountId =
      allocation.minor.riderPayout > 0n
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            riderAccountId,
            snapshot.currency,
          )
        : null
    const feeRevenueAccountId =
      allocation.minor.platformFee > 0n
        ? await this.ledger.ensureFeeRevenueAccountInTransaction(transaction, snapshot.currency)
        : null

    const ledgerContext = ledgerContextFor(input.actor)
    const postings = buildSplitReleasePostings({
      currency: snapshot.currency,
      activityId: snapshot.activityId,
      allocation,
      escrowAccountId: reservation.ledgerAccountId,
      sellerWalletAccountId,
      riderWalletAccountId,
      feeRevenueAccountId,
    })
    const entry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_release",
        reference: splitReleaseReference(snapshot.activityId, snapshot.activityRef),
        currency: snapshot.currency,
        activityId: snapshot.activityId,
        idempotencyKey: `split-release:${snapshot.activityRef}`,
        postings,
      },
      ledgerContext,
    )

    const released = await transaction.query<{ released_at: string | Date }>(
      `update finance.split_settlements
          set status = 'released',
              rider_account_id = $2,
              release_entry_id = $3,
              release_trigger = $4,
              seller_commission_bps = $5,
              rider_share_bps = $6,
              seller_commission = $7,
              seller_payout = $8,
              rider_payout = $9,
              platform_delivery_margin = $10,
              platform_fee = $11,
              released_at = now()
        where id = $1 and status = 'funded'
        returning released_at`,
      [
        row.id,
        riderAccountId,
        entry.id,
        releaseTrigger,
        allocation.sellerCommissionBps,
        allocation.riderShareBps,
        allocation.sellerCommission,
        allocation.sellerPayout,
        allocation.riderPayout,
        allocation.platformDeliveryMargin,
        allocation.platformFee,
      ],
    )
    const releasedRow = released.rows[0]
    if (!releasedRow) {
      throw new ApiError("CONFLICT", "The split settlement was released concurrently.", 409)
    }

    await this.escrow.transitionInTransaction(
      transaction,
      { escrowId: reservation.id, toState: "released", reason: releaseTrigger },
      ledgerContext,
    )

    await appendOutbox(
      transaction.client,
      {
        eventType: "escrow.split_released",
        aggregateType: splitAggregateType(snapshot.activityId),
        aggregateId: snapshot.activityRef,
        payload: {
          activityId: snapshot.activityId,
          activityRef: snapshot.activityRef,
          settlementId: row.id,
          escrowId: reservation.id,
          releaseEntryId: entry.id,
          journalEntryId: entry.id,
          buyerAccountId: snapshot.buyerAccountId,
          sellerAccountId: snapshot.sellerAccountId,
          riderAccountId,
          currency: snapshot.currency,
          itemSubtotal: allocation.itemSubtotal,
          deliveryFee: allocation.deliveryFee,
          buyerPayment: allocation.buyerPayment,
          sellerCommissionBps: allocation.sellerCommissionBps,
          sellerCommission: allocation.sellerCommission,
          sellerPayout: allocation.sellerPayout,
          riderShareBps: allocation.riderShareBps,
          riderPayout: allocation.riderPayout,
          platformDeliveryMargin: allocation.platformDeliveryMargin,
          platformFee: allocation.platformFee,
          releaseTrigger,
          releasedAt: toIso(releasedRow.released_at),
        },
      },
      input.actor.system ? { viaFunction: true } : {},
    )

    const view = await this.statementInTransaction(
      transaction,
      snapshot.activityId,
      snapshot.activityRef,
    )
    if (!view) {
      throw new ApiError("INTERNAL_ERROR", "The released settlement statement is missing.", 500)
    }
    return view
  }

  /**
   * Releases a disputed, held buyer payment in full under an approved
   * dual-control outcome. The allocation is recomputed from the configured
   * D-04-05 rates, payee eligibility is revalidated and the release entry uses
   * the same deterministic ledger reference/key as a normal release so no
   * second posting can exist. Escrow must be `disputed`; a released, refunded
   * or unreserved activity fails closed.
   */
  async releaseApprovedFullOutcomeInTransaction(
    transaction: TransactionContext,
    input: ApprovedFullReleaseInput,
  ): Promise<SplitSettlement> {
    if (
      (input.activityId !== "market.buy" && input.activityId !== "errands.request") ||
      !UUID_ACTIVITY_REF.test(input.activityRef)
    ) {
      throw new ApiError("VALIDATION_FAILED", "The activity reference is not valid.", 400)
    }
    const at = new Date(input.at)
    if (Number.isNaN(at.getTime())) {
      throw new ApiError("VALIDATION_FAILED", "The outcome assessment time is not a date.", 400)
    }

    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `split-settlement:${input.activityId}:${input.activityRef}`,
    ])

    const current = await transaction.query<SplitSettlementRow>(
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
    const row = current.rows[0]
    if (!row) {
      throw new ApiError("CONFLICT", "The split settlement has not been funded.", 409)
    }
    if (row.status !== "funded") {
      throw new ApiError(
        "CONFLICT",
        "The split settlement is not held for an approved full release.",
        409,
      )
    }
    const existingRefund = await transaction.query<{ id: string }>(
      "select id from finance.split_refunds where settlement_id = $1",
      [row.id],
    )
    if (existingRefund.rows[0]) {
      throw new ApiError(
        "CONFLICT",
        "The settlement already has a recorded refund or reversal.",
        409,
      )
    }

    const fundedRider = row.rider_account_id
    if (input.riderAccountId && fundedRider && input.riderAccountId !== fundedRider) {
      throw new ApiError("CONFLICT", "The assigned rider changed after funding.", 409)
    }
    const riderAccountId = input.riderAccountId ?? fundedRider
    if (!riderAccountId) {
      throw new ApiError(
        "CONFLICT",
        "A rider must be assigned before the approved release can execute.",
        409,
      )
    }

    let snapshot: SplitFundingSnapshot
    try {
      snapshot = normaliseSplitFundingSnapshot({
        activityId: input.activityId,
        activityRef: input.activityRef,
        buyerAccountId: row.buyer_account_id,
        sellerAccountId: row.seller_account_id,
        riderAccountId,
        currency: row.currency,
        itemSubtotal: String(row.item_subtotal),
        deliveryFee: String(row.delivery_fee),
        buyerPayment: String(row.buyer_payment),
      })
    } catch (error) {
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("CONFLICT", error.message, 409)
      }
      throw error
    }

    if (riderAccountId === snapshot.buyerAccountId || riderAccountId === snapshot.sellerAccountId) {
      throw new ApiError("SELF_DEALING_FORBIDDEN", "The rider must be a distinct account.", 403)
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      snapshot.activityId,
      snapshot.activityRef,
      snapshot.currency,
    )
    if (
      !reservation ||
      reservation.state !== "disputed" ||
      reservation.payerAccountId !== snapshot.buyerAccountId
    ) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation is not disputed for this approved outcome.",
        409,
      )
    }
    const heldMinor = parseSplitMoney(
      await this.escrow.escrowHeldAmountInTransaction(transaction, reservation.id),
    )
    if (heldMinor !== parseSplitMoney(snapshot.buyerPayment)) {
      throw new ApiError(
        "CONFLICT",
        "The escrow reservation does not cover the approved full release.",
        409,
      )
    }

    let allocation: SplitAllocation
    try {
      const rates = selectSplitRates({
        activityId: snapshot.activityId,
        currency: snapshot.currency,
        at: at.toISOString(),
        feeConfigurations: input.feeConfigurations,
        commissionConfigurations: input.commissionConfigurations,
      })
      allocation =
        snapshot.activityId === "market.buy"
          ? computeOrderSplitAllocation({
              itemSubtotal: snapshot.itemSubtotal,
              deliveryFee: snapshot.deliveryFee,
              sellerCommissionBps: rates.sellerCommissionBps ?? 0,
              riderShareBps: rates.riderShareBps,
            })
          : computeErrandSplitAllocation({
              deliveryFee: snapshot.deliveryFee,
              riderShareBps: rates.riderShareBps,
            })
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        throw new ApiError("CONFLICT", "The split configuration is missing for this outcome.", 409)
      }
      if (error instanceof SplitReleaseValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }

    await this.assertOutcomePayeesEligibleInTransaction(transaction, {
      activityId: snapshot.activityId,
      activityRef: snapshot.activityRef,
      buyerAccountId: snapshot.buyerAccountId,
      sellerAccountId: snapshot.sellerAccountId,
      riderAccountId,
      currency: snapshot.currency,
      itemSubtotal: snapshot.itemSubtotal,
      deliveryFee: snapshot.deliveryFee,
      buyerPayment: snapshot.buyerPayment,
      sellerPayout: allocation.sellerPayout,
      riderPayout: allocation.riderPayout,
      actor: input.actor,
    })

    const sellerWalletAccountId =
      allocation.minor.sellerPayout > 0n && snapshot.sellerAccountId
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            snapshot.sellerAccountId,
            snapshot.currency,
          )
        : null
    const riderWalletAccountId =
      allocation.minor.riderPayout > 0n
        ? await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            riderAccountId,
            snapshot.currency,
          )
        : null
    const feeRevenueAccountId =
      allocation.minor.platformFee > 0n
        ? await this.ledger.ensureFeeRevenueAccountInTransaction(transaction, snapshot.currency)
        : null

    const ledgerContext: LedgerPostingContext = {
      accountId: snapshot.buyerAccountId,
      userId: input.actor.system ? SYSTEM_ACTOR_ID : input.actor.userId,
      audience: input.actor.system ? "system" : input.actor.audience,
      environment: input.actor.environment,
      ...(input.actor.system
        ? { system: true }
        : {
            ip: input.actor.ip,
            userAgent: input.actor.userAgent,
            correlationId: input.actor.correlationId,
          }),
    }
    const postings = buildSplitReleasePostings({
      currency: snapshot.currency,
      activityId: snapshot.activityId,
      allocation,
      escrowAccountId: reservation.ledgerAccountId,
      sellerWalletAccountId,
      riderWalletAccountId,
      feeRevenueAccountId,
    })
    const entry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_release",
        reference: splitReleaseReference(snapshot.activityId, snapshot.activityRef),
        currency: snapshot.currency,
        activityId: snapshot.activityId,
        idempotencyKey: `split-release:${snapshot.activityRef}`,
        postings,
      },
      ledgerContext,
    )

    const released = await transaction.query<{ released_at: string | Date }>(
      `update finance.split_settlements
          set status = 'released',
              rider_account_id = $2,
              release_entry_id = $3,
              release_trigger = 'DUAL_CONTROL_OUTCOME',
              seller_commission_bps = $4,
              rider_share_bps = $5,
              seller_commission = $6,
              seller_payout = $7,
              rider_payout = $8,
              platform_delivery_margin = $9,
              platform_fee = $10,
              released_at = now()
        where id = $1 and status = 'funded'
        returning released_at`,
      [
        row.id,
        riderAccountId,
        entry.id,
        allocation.sellerCommissionBps,
        allocation.riderShareBps,
        allocation.sellerCommission,
        allocation.sellerPayout,
        allocation.riderPayout,
        allocation.platformDeliveryMargin,
        allocation.platformFee,
      ],
    )
    const releasedRow = released.rows[0]
    if (!releasedRow) {
      throw new ApiError("CONFLICT", "The split settlement was released concurrently.", 409)
    }

    await this.escrow.transitionInTransaction(
      transaction,
      { escrowId: reservation.id, toState: "released", reason: "dual_control_outcome" },
      ledgerContext,
    )

    await appendOutbox(
      transaction.client,
      {
        eventType: "escrow.split_released",
        aggregateType: splitAggregateType(snapshot.activityId),
        aggregateId: snapshot.activityRef,
        payload: {
          activityId: snapshot.activityId,
          activityRef: snapshot.activityRef,
          settlementId: row.id,
          escrowId: reservation.id,
          releaseEntryId: entry.id,
          journalEntryId: entry.id,
          buyerAccountId: snapshot.buyerAccountId,
          sellerAccountId: snapshot.sellerAccountId,
          riderAccountId,
          currency: snapshot.currency,
          itemSubtotal: allocation.itemSubtotal,
          deliveryFee: allocation.deliveryFee,
          buyerPayment: allocation.buyerPayment,
          sellerCommissionBps: allocation.sellerCommissionBps,
          sellerCommission: allocation.sellerCommission,
          sellerPayout: allocation.sellerPayout,
          riderShareBps: allocation.riderShareBps,
          riderPayout: allocation.riderPayout,
          platformDeliveryMargin: allocation.platformDeliveryMargin,
          platformFee: allocation.platformFee,
          releaseTrigger: "DUAL_CONTROL_OUTCOME",
          approvalRequestId: input.approvalRequestId,
          approvalReference: input.approvalReference,
          releasedAt: toIso(releasedRow.released_at),
        },
      },
      input.actor.system ? { viaFunction: true } : {},
    )

    const view = await this.statementInTransaction(
      transaction,
      snapshot.activityId,
      snapshot.activityRef,
    )
    if (!view) {
      throw new ApiError("INTERNAL_ERROR", "The released settlement statement is missing.", 500)
    }
    return view
  }

  /**
   * Revalidates payee eligibility for any positive seller/rider payout in a
   * dual-control held-split outcome. `tier_0`, inactive or unapproved payees
   * fail closed before any in-transaction ledger/escrow write.
   */
  async assertOutcomePayeesEligibleInTransaction(
    transaction: TransactionContext,
    input: {
      readonly activityId: SplitSettlementActivity
      readonly activityRef: string
      readonly buyerAccountId: string
      readonly sellerAccountId: string | null
      readonly riderAccountId: string | null
      readonly currency: string
      readonly itemSubtotal: string
      readonly deliveryFee: string
      readonly buyerPayment: string
      readonly sellerPayout: string
      readonly riderPayout: string
      readonly actor: SplitActor
    },
  ): Promise<void> {
    if (input.currency !== NGN_CURRENCY) {
      throw new ApiError("VALIDATION_FAILED", "Split settlement supports NGN only.", 400)
    }
    const sellerMinor = parseSplitMoney(input.sellerPayout)
    const riderMinor = parseSplitMoney(input.riderPayout)
    const payees: PayeeTarget[] = []
    if (sellerMinor > 0n) {
      if (!input.sellerAccountId) {
        throw new ApiError(
          "RELEASE_NOT_PERMITTED",
          "A seller account is required for the approved seller payout.",
          409,
        )
      }
      payees.push({ role: "seller", accountId: input.sellerAccountId })
    }
    if (riderMinor > 0n) {
      if (!input.riderAccountId) {
        throw new ApiError(
          "RELEASE_NOT_PERMITTED",
          "A rider account is required for the approved rider payout.",
          409,
        )
      }
      payees.push({ role: "rider", accountId: input.riderAccountId })
    }
    if (payees.length === 0) return
    const snapshot: SplitFundingSnapshot = {
      activityId: input.activityId,
      activityRef: input.activityRef,
      buyerAccountId: input.buyerAccountId,
      sellerAccountId: input.sellerAccountId,
      riderAccountId: input.riderAccountId,
      currency: NGN_CURRENCY,
      itemSubtotal: normalizedMoney(input.itemSubtotal),
      deliveryFee: normalizedMoney(input.deliveryFee),
      buyerPayment: normalizedMoney(input.buyerPayment),
    }
    this.assertPayeesEligibleOrDeny(
      input.actor,
      snapshot,
      "release",
      await this.assessPayeesInTransaction(transaction, payees),
    )
  }

  /** Participant statement derived from the linked ledger postings. */
  async statementInTransaction(
    transaction: TransactionContext,
    activityId: SplitSettlementActivity,
    activityRef: string,
  ): Promise<SplitSettlement | null> {
    const result = await transaction.query<SplitSettlementSummaryRow>(
      `select activity_id, activity_ref, settlement_id, escrow_id, state, currency,
              status, item_subtotal, delivery_fee, buyer_payment,
              seller_commission_bps, rider_share_bps, seller_commission,
              platform_delivery_margin, seller_payout, rider_payout, platform_fee,
              release_trigger, funded_at, released_at, funding_entry_id,
              release_entry_id, escrow_in, held, released, refunded
         from finance.split_settlement_summary($1, $2::uuid[])`,
      [activityId, [activityRef]],
    )
    const row = result.rows[0]
    return row ? toSplitSettlementView(row) : null
  }

  async hasSettlementInTransaction(
    transaction: TransactionContext,
    activityId: SplitSettlementActivity,
    activityRef: string,
  ): Promise<boolean> {
    const result = await transaction.query<{ id: string }>(
      `select id
         from finance.split_settlements
        where activity_id = $1 and activity_ref = $2`,
      [activityId, activityRef],
    )
    return result.rows.length > 0
  }

  /**
   * Records a denied funding/release attempt in one committed transaction when
   * no state or money changed (the caller's denied transaction rolled back).
   * Audit and outbox commit together and contain only reason codes, never
   * verification evidence or personal data.
   */
  async recordDenial(denial: SplitSettlementDenial): Promise<void> {
    const action =
      denial.activityId === "market.buy"
        ? denial.phase === "funding"
          ? "market.order_funding_denied"
          : "market.order_release_denied"
        : denial.phase === "funding"
          ? "errands.request_funding_denied"
          : "errands.request_release_denied"
    const targetType = denial.activityId === "market.buy" ? "market_order" : "errand_request"
    const eventType =
      denial.phase === "funding" ? "escrow.split_funding_denied" : "escrow.split_release_denied"
    const system = denial.actor.system === true
    const actorId = system ? SYSTEM_ACTOR_ID : denial.actor.userId

    await this.database.withTransaction(
      {
        identity: {
          accountId: denial.actor.accountId,
          userId: actorId,
        },
      },
      async (transaction) => {
        await appendAudit(transaction.client, {
          actorType: system ? "system" : "user",
          actorId,
          actorAudience: system ? "system" : denial.actor.audience,
          environment: denial.actor.environment,
          action,
          targetType,
          targetId: denial.activityRef,
          afterSummary: {
            activityId: denial.activityId,
            phase: denial.phase,
            reasonCode: denial.reasonCode,
            payeeRoles: [...denial.payeeRoles],
            reasons: [...denial.reasons],
          },
          ...(denial.actor.capability && !system ? { capability: denial.actor.capability } : {}),
          ...(system
            ? {}
            : {
                ip: denial.actor.ip,
                userAgent: denial.actor.userAgent,
                correlationId: denial.actor.correlationId,
              }),
        })
        await appendOutbox(
          transaction.client,
          {
            eventType,
            aggregateType: splitAggregateType(denial.activityId),
            aggregateId: denial.activityRef,
            payload: {
              activityId: denial.activityId,
              activityRef: denial.activityRef,
              phase: denial.phase,
              reasonCode: denial.reasonCode,
              payeeRoles: [...denial.payeeRoles],
              reasons: [...denial.reasons],
              buyerAccountId: denial.buyerAccountId,
              sellerAccountId: denial.sellerAccountId,
              riderAccountId: denial.riderAccountId,
            },
          },
          system ? { viaFunction: true } : {},
        )
      },
    )
  }

  private denialError(
    actor: SplitActor,
    activityId: SplitSettlementActivity,
    activityRef: string,
    phase: SplitDenialPhase,
    details: {
      readonly code: ApiErrorCode
      readonly statusCode: number
      readonly message: string
      readonly reasonCode: string
      readonly reasons: readonly string[]
      readonly payeeRoles?: readonly SplitPayeeRole[] | undefined
      readonly buyerAccountId: string
      readonly sellerAccountId: string | null
      readonly riderAccountId: string | null
    },
  ): SplitSettlementDenialError {
    return new SplitSettlementDenialError({
      actor,
      activityId,
      activityRef,
      phase,
      code: details.code,
      statusCode: details.statusCode,
      message: details.message,
      reasonCode: details.reasonCode,
      payeeRoles: details.payeeRoles ?? [],
      reasons: details.reasons,
      buyerAccountId: details.buyerAccountId,
      sellerAccountId: details.sellerAccountId,
      riderAccountId: details.riderAccountId,
    })
  }

  private assertPayeesEligibleOrDeny(
    actor: SplitActor,
    snapshot: SplitFundingSnapshot,
    phase: SplitDenialPhase,
    decisions: readonly PayeeEligibilityDecision[],
  ): void {
    const ineligible = decisions.filter((decision) => !decision.eligible)
    if (ineligible.length === 0) return
    const payeeRoles = ineligible.map((decision) => decision.role as SplitPayeeRole)
    const reasons = ineligible.flatMap((decision) => decision.reasons)
    throw this.denialError(actor, snapshot.activityId, snapshot.activityRef, phase, {
      code: "PAYEE_NOT_ELIGIBLE",
      statusCode: 409,
      message: "The seller or rider payee is not eligible to receive this payout.",
      reasonCode: "PAYEE_NOT_ELIGIBLE",
      reasons,
      payeeRoles,
      buyerAccountId: snapshot.buyerAccountId,
      sellerAccountId: snapshot.sellerAccountId,
      riderAccountId: snapshot.riderAccountId,
    })
  }

  private async assessPayeesInTransaction(
    transaction: TransactionContext,
    targets: readonly PayeeTarget[],
  ): Promise<readonly PayeeEligibilityDecision[]> {
    if (targets.length === 0) return []
    const client: PoolClient = transaction.client
    const sellerIds = targets
      .filter((target) => target.role === "seller")
      .map((target) => target.accountId)
    const riderIds = targets
      .filter((target) => target.role === "rider")
      .map((target) => target.accountId)
    const accountIds = [...new Set([...sellerIds, ...riderIds])]

    const [activeIds, kycTiers, payoutIds, sellerEligibility, logisticsEligibility] =
      await Promise.all([
        listActiveAccountIds(client, accountIds),
        listAccountKycTiers(client, accountIds),
        listVerifiedPayoutAccountIds(client, accountIds),
        listAccountSellerEligibility(client, sellerIds),
        listAccountLogisticsEligibility(client, riderIds),
      ])

    return targets.map((target) => {
      const seller = sellerEligibility.get(target.accountId)
      const logistics = logisticsEligibility.get(target.accountId)
      return evaluatePayeeEligibility({
        role: target.role,
        accountActive: activeIds.has(target.accountId),
        activityActive:
          target.role === "seller"
            ? seller?.sellerActive === true
            : logistics?.logisticsActive === true,
        identityApproved:
          target.role === "seller"
            ? seller?.identityApproved === true
            : logistics?.identityApproved === true,
        laneApproved:
          target.role === "seller"
            ? seller?.sellerApproved === true
            : logistics?.logisticsApproved === true,
        kycTier: kycTiers.get(target.accountId) ?? "tier_0",
        payoutDestinationVerified: payoutIds.has(target.accountId),
      })
    })
  }
}

function normalizedMoney(value: string): string {
  try {
    return minorUnitsToMoney(parseSplitMoney(value))
  } catch {
    return value
  }
}
