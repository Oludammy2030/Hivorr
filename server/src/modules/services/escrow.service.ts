import { Inject, Injectable } from "@nestjs/common"
import {
  minorUnitsToMoney,
  type EngagementStatus,
  type EscrowState,
  type MilestoneStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability } from "../../domain/capabilities"
import { EscrowService, LedgerService, WalletService, type LedgerPostingContext } from "../finance"
import { IdentityService, loadAccessContext } from "../identity"
import { appendAudit, appendOutbox, claimIdempotency, completeIdempotency } from "../platform"
import type { ServicesActor, ServicesContext } from "./actor"
import { assertServicesCurrency } from "./currency"
import { buildFeeReleasePostings } from "./domain/fees"
import { evaluateMilestoneReleaseEligibility } from "./domain/milestones"
import { capabilityDenied, mapServicesError } from "./errors"
import { ServicesFeesService } from "./fees.service"

/**
 * Services escrow funding and release (EP-03-030, BD-D03).
 *
 * Funding and client-triggered release run inside one transaction with the
 * EP-02 ledger, escrow, wallet and idempotency controls. The scheduled worker
 * uses the same release path with a system actor; every money movement writes
 * audit and outbox in the same transaction and fails closed.
 */
export interface FundEngagementInput extends ServicesActor {
  readonly engagementId: string
  readonly milestoneId?: string | undefined
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface ReleaseMilestoneInput extends ServicesActor {
  readonly engagementId: string
  readonly milestoneId: string
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface EscrowStatementInput {
  readonly accountId: string
  readonly userId: string
  readonly engagementId: string
}

export interface SystemReleaseInput {
  readonly engagementId: string
  readonly milestoneId: string
  readonly clientAccountId: string
  readonly environment: string
}

export interface SystemReleaseResult {
  readonly released: boolean
  readonly reasonCode: string | null
}

export interface EscrowMilestoneView {
  readonly milestoneId: string
  readonly sequence: number
  readonly title: string
  readonly amount: string
  readonly currency: string
  readonly milestoneStatus: MilestoneStatus
  readonly escrowId: string | null
  readonly escrowState: EscrowState | null
  readonly escrowIn: string
  readonly held: string
  readonly released: string
  readonly refunded: string
  readonly platformFee: string
  readonly releasedAt: string | null
}

export interface EscrowStatementView {
  readonly engagementId: string
  readonly currency: string
  readonly escrowIn: string
  readonly held: string
  readonly released: string
  readonly refunded: string
  readonly platformFee: string
  readonly milestones: readonly EscrowMilestoneView[]
}

export const ESCROW_AUDIT_ACTIONS = {
  milestoneFunded: "services.milestone_funded",
  milestoneReleased: "services.milestone_released",
  milestoneAutoReleased: "services.milestone_auto_released",
  earningsRecorded: "services.earnings_recorded",
  engagementStatusChanged: "services.engagement_status_changed",
} as const

const FUND_IDEMPOTENCY_SCOPE = "services.engagement.fund"
const RELEASE_IDEMPOTENCY_SCOPE = "services.engagement.release"
const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"
const ZERO = "0.0000"
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ENGAGEMENT_COLUMNS = `
  id, client_account_id, professional_account_id, status, currency,
  total_amount, completed_at, review_window_closes_at, created_at, updated_at`

const MILESTONE_COLUMNS = `
  id, engagement_id, sequence, title, description, amount, currency, status,
  due_at, submitted_at, approved_at, released_at, created_at, updated_at,
  fee_configuration_id, fee_rate_bps, fee_pinned_at`

const FUND_MESSAGES = {
  activity: "Activate Hire before funding an engagement.",
  verification: "Complete the required verification before funding an engagement.",
  forbidden: "You do not have permission to fund this engagement.",
}

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
  currency: string
  total_amount: string | number
  completed_at: string | Date | null
  review_window_closes_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface MilestoneRow {
  id: string
  engagement_id: string
  sequence: number
  title: string
  description: string | null
  amount: string
  currency: string
  status: MilestoneStatus
  due_at: string | Date | null
  submitted_at: string | Date | null
  approved_at: string | Date | null
  released_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
  fee_configuration_id: string | null
  fee_rate_bps: number | null
  fee_pinned_at: string | Date | null
}

interface ReleaseActor {
  readonly system: boolean
  readonly accountId: string
  readonly userId: string
  readonly environment: string
  readonly context?: ServicesContext | undefined
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function parseUnits(value: string): bigint {
  const trimmed = value.trim()
  if (!/^(0|[1-9]\d{0,19})(\.\d{1,4})?$/.test(trimmed)) {
    throw new Error(`Unreadable money amount: ${value}`)
  }
  const [whole = "0", fraction = ""] = trimmed.split(".")
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"))
}

function formatUnits(minor: bigint): string {
  return minorUnitsToMoney(minor)
}

@Injectable()
export class ServicesEscrowService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(EscrowService) private readonly escrow: EscrowService,
    @Inject(WalletService) private readonly wallet: WalletService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesFeesService) private readonly fees: ServicesFeesService,
  ) {}

  /** Funds the engagement's pending milestones (or one named milestone). */
  async fundEngagement(input: FundEngagementInput): Promise<EscrowStatementView> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    const requestedMilestoneId = input.milestoneId?.trim()
    if (requestedMilestoneId !== undefined && !UUID_PATTERN.test(requestedMilestoneId)) {
      throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    }
    const idempotencyKey = `${FUND_IDEMPOTENCY_SCOPE}:${input.accountId}:${input.idempotencyKey}`

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: FUND_IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as EscrowStatementView
          }

          // Serialise wallet movements per account so two concurrent funding or
          // payout requests cannot both pass the balance check (EP-02-072 H-01).
          await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
            input.accountId,
          ])

          const engagement = await this.loadParticipantEngagement(
            transaction,
            engagementId,
            input.accountId,
            true,
          )
          if (engagement.client_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the engagement client can fund this engagement.",
              403,
            )
          }

          const access = await loadAccessContext(transaction.client, {
            accountId: input.accountId,
            userId: input.userId,
            audience: input.context.audience,
            environment: input.context.environment,
          })
          const decision = evaluateCapability(access, "services.engagement.fund")
          if (!decision.allowed) capabilityDenied(decision, FUND_MESSAGES)

          const hold = await this.identity.readFinancialHoldInTransaction(
            transaction,
            input.accountId,
          )
          if (hold !== null) {
            throw new ApiError(
              "KYC_REQUIRED",
              "Resolve the account's KYC hold before funding an engagement.",
              403,
            )
          }

          if (engagement.status !== "PENDING_FUNDING" && engagement.status !== "ACTIVE") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The engagement cannot be funded in its current state.",
              409,
            )
          }
          assertServicesCurrency(engagement.currency)

          const milestoneResult = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where engagement_id = $1
              order by sequence asc, id asc
              for update`,
            [engagementId],
          )
          const milestones = milestoneResult.rows
          let targets: readonly MilestoneRow[]
          if (requestedMilestoneId !== undefined) {
            const found = milestones.find((milestone) => milestone.id === requestedMilestoneId)
            if (!found) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
            if (found.status !== "PENDING_FUNDING") {
              throw new ApiError("CONFLICT", "That milestone is not open for funding.", 409)
            }
            targets = [found]
          } else {
            targets = milestones.filter((milestone) => milestone.status === "PENDING_FUNDING")
            if (targets.length === 0) {
              throw new ApiError("CONFLICT", "Every milestone is already funded.", 409)
            }
          }

          let totalMinor = 0n
          for (const milestone of targets) {
            assertServicesCurrency(milestone.currency)
            if (milestone.currency !== engagement.currency) {
              throw new ApiError(
                "VALIDATION_FAILED",
                "The milestone currency differs from the engagement currency.",
                400,
              )
            }
            const amountMinor = parseUnits(milestone.amount)
            if (amountMinor <= 0n) {
              throw new ApiError("VALIDATION_FAILED", "The milestone amount is not positive.", 400)
            }
            totalMinor += amountMinor
          }

          // Fee pin preflight (EP-03 M-10): fail closed before any wallet or
          // escrow movement when no single effective configuration applies.
          // The milestone trigger independently pins the authoritative
          // snapshot on the funding update below.
          await this.fees.prepareFundingFeePinInTransaction(transaction, {
            currency: engagement.currency,
          })

          const balance = await this.wallet.balanceInTransaction(
            transaction,
            input.accountId,
            engagement.currency,
          )
          if (parseUnits(balance.available) < totalMinor) {
            throw new ApiError(
              "INSUFFICIENT_FUNDS",
              "The available wallet balance does not cover this funding.",
              409,
            )
          }

          const walletAccountId = await this.ledger.ensureWalletAccountInTransaction(
            transaction,
            input.accountId,
            engagement.currency,
          )
          const ledgerContext: LedgerPostingContext = {
            accountId: input.accountId,
            userId: input.userId,
            audience: input.context.audience,
            environment: input.context.environment,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          }

          for (const milestone of targets) {
            const opened = await this.escrow.openEscrowInTransaction(
              transaction,
              {
                activityId: "services.hire",
                activityRef: milestone.id,
                currency: milestone.currency,
              },
              ledgerContext,
            )
            const entry = await this.ledger.postEntryInTransaction(
              transaction,
              {
                kind: "escrow_hold",
                reference: `SVC-FUND-${milestone.id}`,
                currency: milestone.currency,
                activityId: "services.hire",
                idempotencyKey: `services-fund:${milestone.id}:${input.idempotencyKey}`,
                postings: [
                  {
                    accountId: walletAccountId,
                    direction: "credit",
                    amount: milestone.amount,
                    currency: milestone.currency,
                    activityId: "services.hire",
                  },
                  {
                    accountId: opened.ledgerAccountId,
                    direction: "debit",
                    amount: milestone.amount,
                    currency: milestone.currency,
                    activityId: "services.hire",
                  },
                ],
              },
              ledgerContext,
            )

            const updated = await transaction.query<MilestoneRow>(
              `update services.milestones
                  set status = 'FUNDED'
                where id = $1 and engagement_id = $2
                returning ${MILESTONE_COLUMNS}`,
              [milestone.id, engagementId],
            )
            const next = updated.rows[0]
            if (!next) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
            if (
              next.fee_configuration_id === null ||
              next.fee_rate_bps === null ||
              next.fee_pinned_at === null
            ) {
              throw new ApiError(
                "CONFIGURATION_MISSING",
                "The fee configuration could not be pinned for this milestone.",
                409,
              )
            }

            await this.audit(transaction, this.userActor(input), {
              action: ESCROW_AUDIT_ACTIONS.milestoneFunded,
              targetType: "service_milestone",
              targetId: milestone.id,
              beforeSummary: { status: milestone.status },
              afterSummary: {
                status: next.status,
                engagementId,
                amount: milestone.amount,
                currency: milestone.currency,
                escrowId: opened.id,
                journalEntryId: entry.id,
                feeConfigurationId: next.fee_configuration_id,
                rateBps: next.fee_rate_bps,
                feePinnedAt: toIso(next.fee_pinned_at),
              },
              capability: "services.engagement.fund",
            })

            await appendOutbox(transaction.client, {
              eventType: "escrow.funded",
              aggregateType: "milestone",
              aggregateId: milestone.id,
              payload: {
                engagementId,
                milestoneId: milestone.id,
                escrowId: opened.id,
                journalEntryId: entry.id,
                amount: milestone.amount,
                currency: milestone.currency,
                clientAccountId: input.accountId,
                professionalAccountId: engagement.professional_account_id,
                feeConfigurationId: next.fee_configuration_id,
                rateBps: next.fee_rate_bps,
                feePinnedAt: toIso(next.fee_pinned_at),
              },
            })
          }

          if (engagement.status === "PENDING_FUNDING") {
            const activated = await transaction.query<EngagementRow>(
              `update services.engagements
                  set status = 'ACTIVE'
                where id = $1
                returning ${ENGAGEMENT_COLUMNS}`,
              [engagementId],
            )
            if (!activated.rows[0]) {
              throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
            }
            await this.audit(transaction, this.userActor(input), {
              action: ESCROW_AUDIT_ACTIONS.engagementStatusChanged,
              targetType: "service_engagement",
              targetId: engagementId,
              beforeSummary: { status: "PENDING_FUNDING" },
              afterSummary: { status: "ACTIVE", reason: "milestone_funded" },
            })
          }

          const statement = await this.statementWithin(
            transaction,
            engagementId,
            engagement.currency,
          )
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 201,
            responseBody: statement,
          })
          return statement
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Releases one BD-D03-eligible milestone at the client's request. */
  async releaseMilestone(input: ReleaseMilestoneInput): Promise<EscrowStatementView> {
    const engagementId = input.engagementId.trim()
    const milestoneId = input.milestoneId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    if (!UUID_PATTERN.test(milestoneId)) {
      throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    }
    const idempotencyKey = `${RELEASE_IDEMPOTENCY_SCOPE}:${input.accountId}:${input.idempotencyKey}`

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: RELEASE_IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as EscrowStatementView
          }

          await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
            `services-release:${milestoneId}`,
          ])

          const engagement = await this.loadParticipantEngagement(
            transaction,
            engagementId,
            input.accountId,
            true,
          )
          if (engagement.client_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the engagement client can release a milestone.",
              403,
            )
          }
          const milestone = await this.loadMilestone(transaction, engagementId, milestoneId, true)

          if (milestone.status !== "RELEASED") {
            const eligibility = evaluateMilestoneReleaseEligibility({
              milestoneStatus: milestone.status,
              engagementStatus: engagement.status,
              submittedAt: toIso(milestone.submitted_at),
              now: new Date().toISOString(),
            })
            if (!eligibility.eligible) {
              throw new ApiError(
                "RELEASE_NOT_PERMITTED",
                `Release is not permitted: ${eligibility.reasonCode}.`,
                409,
              )
            }
            await this.releaseWithin(
              transaction,
              this.userActor(input),
              engagement,
              milestone,
              eligibility.reasonCode,
            )
          }

          const statement = await this.statementWithin(
            transaction,
            engagementId,
            engagement.currency,
          )
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 200,
            responseBody: statement,
          })
          return statement
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /**
   * Releases one due milestone for the scheduled worker. The due list is only a
   * hint: state, escrow and eligibility are re-read under lock before posting,
   * so a concurrent client release or another worker is a safe no-op.
   */
  async releaseDueMilestoneAsSystem(input: SystemReleaseInput): Promise<SystemReleaseResult> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.clientAccountId, userId: SYSTEM_ACTOR_ID } },
        async (transaction) => {
          await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
            `services-release:${input.milestoneId}`,
          ])

          const engagementResult = await transaction.query<EngagementRow>(
            `select ${ENGAGEMENT_COLUMNS}
               from services.engagements
              where id = $1 and client_account_id = $2
              for update`,
            [input.engagementId, input.clientAccountId],
          )
          const engagement = engagementResult.rows[0]
          if (!engagement) {
            return { released: false, reasonCode: "ENGAGEMENT_NOT_FOUND" }
          }
          const milestoneResult = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where id = $1 and engagement_id = $2
              for update`,
            [input.milestoneId, input.engagementId],
          )
          const milestone = milestoneResult.rows[0]
          if (!milestone) {
            return { released: false, reasonCode: "MILESTONE_NOT_FOUND" }
          }
          if (milestone.status === "RELEASED") {
            return { released: false, reasonCode: "ALREADY_TERMINAL" }
          }

          const eligibility = evaluateMilestoneReleaseEligibility({
            milestoneStatus: milestone.status,
            engagementStatus: engagement.status,
            submittedAt: toIso(milestone.submitted_at),
            now: new Date().toISOString(),
          })
          if (
            !eligibility.eligible ||
            (eligibility.reasonCode !== "CLIENT_ACCEPTED" &&
              eligibility.reasonCode !== "AUTO_RELEASE_WINDOW_ELAPSED")
          ) {
            return { released: false, reasonCode: eligibility.reasonCode }
          }

          await this.releaseWithin(
            transaction,
            {
              system: true,
              accountId: engagement.client_account_id,
              userId: SYSTEM_ACTOR_ID,
              environment: input.environment,
            },
            engagement,
            milestone,
            eligibility.reasonCode,
          )
          return { released: true, reasonCode: eligibility.reasonCode }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Participant-only escrow/reconciliation statement for one engagement. */
  async getEscrowStatement(input: EscrowStatementInput): Promise<EscrowStatementView> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            engagementId,
            input.accountId,
            false,
          )
          return this.statementWithin(transaction, engagementId, engagement.currency)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async releaseWithin(
    transaction: TransactionContext,
    actor: ReleaseActor,
    engagement: EngagementRow,
    milestone: MilestoneRow,
    triggerReason: string,
  ): Promise<void> {
    assertServicesCurrency(milestone.currency)
    if (milestone.currency !== engagement.currency) {
      throw new ApiError(
        "RELEASE_NOT_PERMITTED",
        "The milestone currency differs from the engagement currency.",
        409,
      )
    }
    const hold = await transaction.query<{ hold: string | null }>(
      "select identity.account_financial_hold($1::uuid) as hold",
      [engagement.client_account_id],
    )
    if (hold.rows[0]?.hold) {
      throw new ApiError(
        "RELEASE_NOT_PERMITTED",
        "The client account has an active financial hold; release is blocked.",
        409,
      )
    }

    const amountMinor = parseUnits(milestone.amount)
    if (amountMinor <= 0n) {
      throw new ApiError("RELEASE_NOT_PERMITTED", "The milestone amount is not positive.", 409)
    }

    const reservation = await this.escrow.findActivityEscrowInTransaction(
      transaction,
      "services.hire",
      milestone.id,
      milestone.currency,
    )
    if (
      !reservation ||
      reservation.state !== "held" ||
      reservation.payerAccountId !== engagement.client_account_id
    ) {
      throw new ApiError(
        "RELEASE_NOT_PERMITTED",
        "The milestone escrow reservation is not held for this engagement.",
        409,
      )
    }

    const held = await this.escrow.escrowHeldAmountInTransaction(transaction, reservation.id)
    if (parseUnits(held) < amountMinor) {
      throw new ApiError(
        "RELEASE_NOT_PERMITTED",
        "The escrow reservation does not cover this milestone.",
        409,
      )
    }

    if (
      milestone.fee_configuration_id === null ||
      milestone.fee_rate_bps === null ||
      milestone.fee_pinned_at === null
    ) {
      throw new ApiError(
        "CONFIGURATION_MISSING",
        "The milestone has no pinned fee configuration; release is blocked.",
        409,
      )
    }
    const feeAssessment = await this.fees.prepareReleaseProceedsInTransaction(transaction, {
      professionalAccountId: engagement.professional_account_id,
      currency: milestone.currency,
      gross: milestone.amount,
      feeConfigurationId: milestone.fee_configuration_id,
      pinnedRateBps: Number(milestone.fee_rate_bps),
      environment: actor.environment,
    })
    const computation = feeAssessment.computation
    const professionalWalletId = await this.ledger.ensureWalletAccountInTransaction(
      transaction,
      engagement.professional_account_id,
      milestone.currency,
    )
    const feeRevenueAccountId =
      computation.feeMinor > 0n
        ? await this.ledger.ensureFeeRevenueAccountInTransaction(transaction, milestone.currency)
        : null
    const ledgerContext: LedgerPostingContext = actor.system
      ? {
          accountId: actor.accountId,
          userId: SYSTEM_ACTOR_ID,
          audience: "system",
          environment: actor.environment,
          system: true,
        }
      : {
          accountId: actor.accountId,
          userId: actor.userId,
          audience: actor.context?.audience ?? "app",
          environment: actor.environment,
          ip: actor.context?.ip,
          userAgent: actor.context?.userAgent,
          correlationId: actor.context?.correlationId,
        }

    const postings = buildFeeReleasePostings({
      currency: milestone.currency,
      computation,
      escrowAccountId: reservation.ledgerAccountId,
      professionalWalletAccountId: professionalWalletId,
      feeRevenueAccountId,
      activityId: "services.hire",
    })
    const entry = await this.ledger.postEntryInTransaction(
      transaction,
      {
        kind: "escrow_release",
        reference: `SVC-REL-${milestone.id}`,
        currency: milestone.currency,
        activityId: "services.hire",
        idempotencyKey: `services-release:${milestone.id}`,
        postings,
      },
      ledgerContext,
    )

    const releasedEscrow = await this.escrow.transitionInTransaction(
      transaction,
      { escrowId: reservation.id, toState: "released", reason: triggerReason },
      ledgerContext,
    )

    const updated = await transaction.query<MilestoneRow>(
      `update services.milestones
          set status = 'RELEASED'
        where id = $1 and engagement_id = $2
        returning ${MILESTONE_COLUMNS}`,
      [milestone.id, engagement.id],
    )
    const next = updated.rows[0]
    if (!next) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)

    await this.audit(transaction, actor, {
      action: actor.system
        ? ESCROW_AUDIT_ACTIONS.milestoneAutoReleased
        : ESCROW_AUDIT_ACTIONS.milestoneReleased,
      targetType: "service_milestone",
      targetId: milestone.id,
      beforeSummary: { status: milestone.status, escrowState: reservation.state },
      afterSummary: {
        status: next.status,
        escrowState: releasedEscrow.state,
        engagementId: engagement.id,
        amount: computation.gross,
        fee: computation.fee,
        net: computation.net,
        currency: milestone.currency,
        escrowId: reservation.id,
        journalEntryId: entry.id,
        rateBps: feeAssessment.rateBps,
        feeConfigurationId: feeAssessment.feeConfigurationId,
        feePinnedAt: toIso(milestone.fee_pinned_at),
        triggerReason,
      },
    })

    const earningsEntryId = await this.fees.recordEarningsEntryInTransaction(transaction, {
      engagementId: engagement.id,
      milestoneId: milestone.id,
      professionalAccountId: engagement.professional_account_id,
      ledgerEntryId: entry.id,
      currency: milestone.currency,
      gross: computation.gross,
      fee: computation.fee,
      net: computation.net,
    })
    await this.audit(transaction, actor, {
      action: ESCROW_AUDIT_ACTIONS.earningsRecorded,
      targetType: "service_earnings_entry",
      targetId: earningsEntryId,
      afterSummary: {
        engagementId: engagement.id,
        milestoneId: milestone.id,
        professionalAccountId: engagement.professional_account_id,
        ledgerEntryId: entry.id,
        currency: milestone.currency,
        gross: computation.gross,
        fee: computation.fee,
        net: computation.net,
        rateBps: feeAssessment.rateBps,
        feeConfigurationId: feeAssessment.feeConfigurationId,
        feePinnedAt: toIso(milestone.fee_pinned_at),
      },
    })

    await appendOutbox(
      transaction.client,
      {
        eventType: "escrow.released",
        aggregateType: "milestone",
        aggregateId: milestone.id,
        payload: {
          engagementId: engagement.id,
          milestoneId: milestone.id,
          escrowId: reservation.id,
          journalEntryId: entry.id,
          earningsEntryId,
          amount: computation.gross,
          fee: computation.fee,
          net: computation.net,
          rateBps: feeAssessment.rateBps,
          feeConfigurationId: feeAssessment.feeConfigurationId,
          feePinnedAt: toIso(milestone.fee_pinned_at),
          currency: milestone.currency,
          clientAccountId: engagement.client_account_id,
          professionalAccountId: engagement.professional_account_id,
          triggerReason,
        },
      },
      actor.system ? { viaFunction: true } : {},
    )

    const siblingStatuses = await transaction.query<{ status: MilestoneStatus }>(
      "select status from services.milestones where engagement_id = $1",
      [engagement.id],
    )
    const allReleased =
      siblingStatuses.rows.length > 0 &&
      siblingStatuses.rows.every((row) => row.status === "RELEASED")
    if (allReleased && engagement.status === "ACTIVE") {
      const completed = await transaction.query<EngagementRow>(
        `update services.engagements
            set status = 'COMPLETED'
          where id = $1
          returning ${ENGAGEMENT_COLUMNS}`,
        [engagement.id],
      )
      const completedRow = completed.rows[0]
      if (completedRow) {
        await this.audit(transaction, actor, {
          action: ESCROW_AUDIT_ACTIONS.engagementStatusChanged,
          targetType: "service_engagement",
          targetId: engagement.id,
          beforeSummary: { status: "ACTIVE" },
          afterSummary: {
            status: completedRow.status,
            completedAt: toIso(completedRow.completed_at),
            reviewWindowClosesAt: toIso(completedRow.review_window_closes_at),
            reason: "all_milestones_released",
          },
        })
      }
    }
  }

  private async statementWithin(
    transaction: TransactionContext,
    engagementId: string,
    currency: string,
  ): Promise<EscrowStatementView> {
    const milestoneResult = await transaction.query<MilestoneRow>(
      `select ${MILESTONE_COLUMNS}
         from services.milestones
        where engagement_id = $1
        order by sequence asc, id asc`,
      [engagementId],
    )
    const milestones = milestoneResult.rows
    const summaries = await this.escrow.activitySummariesInTransaction(
      transaction,
      "services.hire",
      milestones.map((milestone) => milestone.id),
    )
    const summaryByRef = new Map(summaries.map((summary) => [summary.activityRef, summary]))

    let escrowIn = 0n
    let held = 0n
    let released = 0n
    let refunded = 0n
    let platformFee = 0n
    const views: EscrowMilestoneView[] = milestones.map((milestone) => {
      const summary = summaryByRef.get(milestone.id)
      const escrowInMinor = parseUnits(summary?.escrowIn ?? ZERO)
      const heldMinor = parseUnits(summary?.held ?? ZERO)
      const releasedMinor = parseUnits(summary?.released ?? ZERO)
      const refundedMinor = parseUnits(summary?.refunded ?? ZERO)
      const feeMinor = parseUnits(summary?.platformFee ?? ZERO)
      escrowIn += escrowInMinor
      held += heldMinor
      released += releasedMinor
      refunded += refundedMinor
      platformFee += feeMinor
      return {
        milestoneId: milestone.id,
        sequence: milestone.sequence,
        title: milestone.title,
        amount: milestone.amount,
        currency: milestone.currency,
        milestoneStatus: milestone.status,
        escrowId: summary?.escrowId ?? null,
        escrowState: summary?.state ?? null,
        escrowIn: formatUnits(escrowInMinor),
        held: formatUnits(heldMinor),
        released: formatUnits(releasedMinor),
        refunded: formatUnits(refundedMinor),
        platformFee: formatUnits(feeMinor),
        releasedAt: toIso(milestone.released_at),
      }
    })

    return {
      engagementId,
      currency,
      escrowIn: formatUnits(escrowIn),
      held: formatUnits(held),
      released: formatUnits(released),
      refunded: formatUnits(refunded),
      platformFee: formatUnits(platformFee),
      milestones: views,
    }
  }

  private async loadParticipantEngagement(
    transaction: TransactionContext,
    engagementId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select ${ENGAGEMENT_COLUMNS}
         from services.engagements
        where id = $1
          and (client_account_id = $2 or professional_account_id = $2)${forUpdate ? "\n        for update" : ""}`,
      [engagementId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async loadMilestone(
    transaction: TransactionContext,
    engagementId: string,
    milestoneId: string,
    forUpdate: boolean,
  ): Promise<MilestoneRow> {
    const result = await transaction.query<MilestoneRow>(
      `select ${MILESTONE_COLUMNS}
         from services.milestones
        where id = $1 and engagement_id = $2${forUpdate ? "\n        for update" : ""}`,
      [milestoneId, engagementId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    return row
  }

  private userActor(input: ServicesActor): ReleaseActor {
    return {
      system: false,
      accountId: input.accountId,
      userId: input.userId,
      environment: input.context.environment,
      context: input.context,
    }
  }

  private async audit(
    transaction: TransactionContext,
    actor: ReleaseActor,
    entry: {
      readonly action: string
      readonly targetType: string
      readonly targetId: string
      readonly beforeSummary?: Record<string, unknown> | undefined
      readonly afterSummary: Record<string, unknown>
      readonly capability?: string | undefined
      readonly reason?: string | undefined
    },
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: actor.system ? "system" : "user",
      actorId: actor.system ? SYSTEM_ACTOR_ID : actor.userId,
      actorAudience: actor.system ? "system" : (actor.context?.audience ?? "app"),
      environment: actor.environment,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      ...(entry.beforeSummary ? { beforeSummary: entry.beforeSummary } : {}),
      afterSummary: entry.afterSummary,
      ...(entry.capability ? { capability: entry.capability } : {}),
      ...(entry.reason ? { reason: entry.reason } : {}),
      ip: actor.system ? undefined : actor.context?.ip,
      userAgent: actor.system ? undefined : actor.context?.userAgent,
      correlationId: actor.context?.correlationId,
    })
  }
}
