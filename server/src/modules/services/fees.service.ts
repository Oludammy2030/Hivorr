import { Inject, Injectable } from "@nestjs/common"
import {
  kycTierSchema,
  minorUnitsToMoney,
  SERVICES_LAUNCH_CURRENCY,
  type KycTier,
  type ServicesEarningsEntry,
  type ServicesEarningsSummary,
  type ServicesEngagementEarningsView,
  type ServicesEarningsView,
  type ServicesWithdrawalEligibility,
  type VerificationState,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { hasVerifiedPayoutDestinationInTransaction } from "../finance"
import { assertServicesCurrency } from "./currency"
import {
  computeServiceFee,
  FEE_RATE_BPS_DENOMINATOR,
  FeeValidationError,
  selectEffectiveFeeConfiguration,
  type FeeComputation,
  type FeeConfigurationInput,
} from "./domain/fees"
import { capabilityDenied, mapServicesError } from "./errors"

/**
 * Services fee application and earnings read model (EP-03-031, BD-D02;
 * EP-03 M-10 fee pinning).
 *
 * The effective-dated rate comes from `services.fee_configurations`; missing or
 * ambiguous configuration denies funding. The selected configuration and rate
 * are pinned on the milestone at funding by the authoritative DB trigger, and
 * every release computes from that pinned snapshot rather than selecting a
 * rate at release time. Professional eligibility uses the
 * `services.earnings.receive` capability (active Offer + identity + trade +
 * KYC tier), evaluated from narrow server-side eligibility reads. The release
 * ledger entry carries the balanced fee split and the earnings projection is
 * recorded once per release entry.
 */
export interface FundingFeePinInput {
  readonly currency: string
}

export interface FundingFeePin {
  readonly feeConfigurationId: string
  readonly rateBps: number
  readonly pinnedAt: string
}

export interface ReleaseFeeInput {
  readonly professionalAccountId: string
  readonly currency: string
  readonly gross: string
  readonly feeConfigurationId: string
  readonly pinnedRateBps: number
  readonly environment: string
}

export interface ReleaseFeeAssessment {
  readonly feeConfigurationId: string
  readonly rateBps: number
  readonly computation: FeeComputation
}

export interface RecordEarningsInput {
  readonly engagementId: string
  readonly milestoneId: string
  readonly professionalAccountId: string
  readonly ledgerEntryId: string
  readonly currency: string
  readonly gross: string
  readonly fee: string
  readonly net: string
}

export interface EarningsViewInput {
  readonly accountId: string
  readonly userId: string
}

export interface EngagementEarningsInput extends EarningsViewInput {
  readonly engagementId: string
}

export interface WithdrawalEligibilityInput extends EarningsViewInput {
  readonly tier?: string | null
  readonly environment: string
}

interface FeeConfigurationRow {
  id: string
  rate_bps: number
  currency: string
  effective_from: string | Date
  effective_to: string | Date | null
  created_at: string | Date
}

interface EvaluatedFeeConfigurationRow extends FeeConfigurationRow {
  evaluated_at: string | Date
}

interface EligibilityRow {
  offer_active: boolean
  identity_approved: boolean
  trade_approved: boolean
}

interface EarningsRow {
  id: string
  engagement_id: string
  milestone_id: string | null
  professional_account_id: string
  ledger_entry_id: string | null
  currency: string
  gross_amount: string | number
  fee_amount: string | number
  net_amount: string | number
  activity_id: string
  occurred_at: string | Date
}

const EARNINGS_MESSAGES = {
  activity: "Activate Offer services before earnings can be released.",
  verification: "Identity and trade verification must be approved before earnings can be released.",
  forbidden: "You do not have permission to receive earnings for this engagement.",
}

const ZERO = "0.0000"
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

function toEarningsEntry(row: EarningsRow): ServicesEarningsEntry {
  if (row.currency !== SERVICES_LAUNCH_CURRENCY) {
    throw new ApiError("INTERNAL_ERROR", "An earnings entry carries an unsupported currency.", 500)
  }
  return {
    id: row.id,
    engagementId: row.engagement_id,
    milestoneId: row.milestone_id,
    ledgerEntryId: row.ledger_entry_id,
    currency: row.currency,
    gross: String(row.gross_amount),
    fee: String(row.fee_amount),
    net: String(row.net_amount),
    activityId: "services.offer",
    occurredAt: toIso(row.occurred_at) ?? "",
  }
}

function summariseEarnings(entries: readonly ServicesEarningsEntry[]): ServicesEarningsSummary {
  let grossMinor = 0n
  let feeMinor = 0n
  let netMinor = 0n
  for (const entry of entries) {
    grossMinor += parseUnits(entry.gross)
    feeMinor += parseUnits(entry.fee)
    netMinor += parseUnits(entry.net)
  }
  return {
    currency: entries[0]?.currency ?? SERVICES_LAUNCH_CURRENCY,
    gross: entries.length === 0 ? ZERO : formatUnits(grossMinor),
    fee: entries.length === 0 ? ZERO : formatUnits(feeMinor),
    net: entries.length === 0 ? ZERO : formatUnits(netMinor),
  }
}

@Injectable()
export class ServicesFeesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * Funding preflight: resolves the single effective-dated configuration at
   * database transaction time before any wallet/escrow movement. The milestone
   * trigger independently pins the same selection on the funding update and is
   * authoritative if the configuration changes between calls.
   */
  async prepareFundingFeePinInTransaction(
    transaction: TransactionContext,
    input: FundingFeePinInput,
  ): Promise<FundingFeePin> {
    try {
      assertServicesCurrency(input.currency)
      const result = await transaction.query<EvaluatedFeeConfigurationRow>(
        `select id, rate_bps, currency, effective_from, effective_to, created_at,
                now() as evaluated_at
           from services.fee_configurations
          where currency = $1
            and effective_from <= now()
            and (effective_to is null or effective_to > now())
          order by effective_from asc, id asc`,
        [input.currency],
      )
      const firstRow = result.rows[0]
      const evaluatedAt = firstRow ? toIso(firstRow.evaluated_at) : null
      const configurations: readonly FeeConfigurationInput[] = result.rows.map((row) => ({
        id: row.id,
        rateBps: Number(row.rate_bps),
        currency: row.currency,
        effectiveFrom: toIso(row.effective_from) ?? "",
        effectiveTo: toIso(row.effective_to),
        createdAt: toIso(row.created_at) ?? "",
      }))
      const selection = selectEffectiveFeeConfiguration(configurations, {
        currency: input.currency,
        at: evaluatedAt ?? new Date(0).toISOString(),
      })
      if (selection.status !== "selected") {
        throw new ApiError(
          "CONFIGURATION_MISSING",
          selection.status === "ambiguous"
            ? "Fee configuration is ambiguous for this funding."
            : "No approved fee configuration applies to this funding.",
          409,
        )
      }
      return {
        feeConfigurationId: selection.configuration.id,
        rateBps: selection.configuration.rateBps,
        pinnedAt: evaluatedAt ?? new Date().toISOString(),
      }
    } catch (error) {
      if (error instanceof FeeValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      return mapServicesError(error)
    }
  }

  /**
   * Validates the milestone's pinned fee configuration and professional
   * earnings eligibility for one release, then computes gross/fee/net from the
   * pinned rate. No release-time effective-window selection occurs. Runs on the
   * release transaction; any deny leaves the escrow held.
   */
  async prepareReleaseProceedsInTransaction(
    transaction: TransactionContext,
    input: ReleaseFeeInput,
  ): Promise<ReleaseFeeAssessment> {
    try {
      assertServicesCurrency(input.currency)
      if (!UUID_PATTERN.test(input.feeConfigurationId)) {
        throw new ApiError(
          "CONFIGURATION_MISSING",
          "The pinned fee configuration is unavailable for this release.",
          409,
        )
      }
      const pinnedRateBps = input.pinnedRateBps
      if (
        !Number.isInteger(pinnedRateBps) ||
        pinnedRateBps < 0 ||
        pinnedRateBps > Number(FEE_RATE_BPS_DENOMINATOR)
      ) {
        throw new FeeValidationError(
          "The fee rate must be an integer number of basis points (0–10000).",
        )
      }

      const result = await transaction.query<FeeConfigurationRow>(
        `select id, rate_bps, currency, effective_from, effective_to, created_at
           from services.fee_configurations
          where id = $1::uuid`,
        [input.feeConfigurationId],
      )
      const configuration = result.rows[0]
      if (
        !configuration ||
        configuration.currency !== input.currency ||
        Number(configuration.rate_bps) !== pinnedRateBps
      ) {
        throw new ApiError(
          "CONFIGURATION_MISSING",
          "The pinned fee configuration is unavailable for this release.",
          409,
        )
      }

      const eligibility = await transaction.query<EligibilityRow>(
        `select offer_active, identity_approved, trade_approved
           from profile.public_account_service_eligibility(array[$1::uuid])`,
        [input.professionalAccountId],
      )
      const tierResult = await transaction.query<{ kyc_tier: string | null }>(
        "select identity.public_account_kyc_tier($1::uuid) as kyc_tier",
        [input.professionalAccountId],
      )
      const row = eligibility.rows[0]
      const access: AccessContext = {
        authenticated: true,
        audience: "app",
        environment: input.environment as AccessContext["environment"],
        grants: [],
        activities: row?.offer_active === true ? ["services.offer"] : [],
        verification: {
          identity: (row?.identity_approved === true
            ? "APPROVED"
            : "NOT_STARTED") as VerificationState,
          trade: (row?.trade_approved === true ? "APPROVED" : "NOT_STARTED") as VerificationState,
        },
        kycTier: (tierResult.rows[0]?.kyc_tier ?? "tier_0") as KycTier,
      }
      const decision = evaluateCapability(access, "services.earnings.receive")
      if (!decision.allowed) capabilityDenied(decision, EARNINGS_MESSAGES)

      const computation = computeServiceFee({
        gross: input.gross,
        rateBps: pinnedRateBps,
      })

      return {
        feeConfigurationId: configuration.id,
        rateBps: pinnedRateBps,
        computation,
      }
    } catch (error) {
      if (error instanceof FeeValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      return mapServicesError(error)
    }
  }

  /** Records the append-only earnings projection once per release ledger entry. */
  async recordEarningsEntryInTransaction(
    transaction: TransactionContext,
    input: RecordEarningsInput,
  ): Promise<string> {
    try {
      const result = await transaction.query<{ id: string }>(
        `select services.record_earnings_entry(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::numeric, $7::numeric, $8::numeric
         ) as id`,
        [
          input.ledgerEntryId,
          input.engagementId,
          input.milestoneId,
          input.professionalAccountId,
          input.currency,
          input.gross,
          input.fee,
          input.net,
        ],
      )
      const id = result.rows[0]?.id
      if (!id)
        throw new ApiError("INTERNAL_ERROR", "The earnings entry could not be recorded.", 500)
      return id
    } catch (error) {
      return mapServicesError(error)
    }
  }

  /**
   * Caller's own earnings read model: ledger-backed projection entries and a
   * server-computed summary. No client calculation; RLS and the explicit
   * professional filter return only the caller's rows.
   */
  async getEarningsView(input: EarningsViewInput): Promise<ServicesEarningsView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<EarningsRow>(
            `select id, engagement_id, milestone_id, professional_account_id,
                    ledger_entry_id, currency, gross_amount::text as gross_amount,
                    fee_amount::text as fee_amount, net_amount::text as net_amount,
                    activity_id, occurred_at
               from services.earnings_entries
              where professional_account_id = $1
              order by occurred_at desc, id desc`,
            [input.accountId],
          )
          const entries: ServicesEarningsEntry[] = result.rows.map(toEarningsEntry)
          return {
            summary: summariseEarnings(entries),
            entries,
          }
        },
      )
    } catch (error) {
      return mapServicesError(error)
    }
  }

  /**
   * Per-engagement earnings for the engagement's professional only: the
   * server-computed summary and milestone entries recorded from the release
   * ledger postings. A client or outsider receives not-found.
   */
  async getEngagementEarnings(
    input: EngagementEarningsInput,
  ): Promise<ServicesEngagementEarningsView> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await transaction.query<{ id: string }>(
            `select id from services.engagements
              where id = $1 and professional_account_id = $2`,
            [engagementId, input.accountId],
          )
          if (!engagement.rows[0]) {
            throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          }
          const result = await transaction.query<EarningsRow>(
            `select id, engagement_id, milestone_id, professional_account_id,
                    ledger_entry_id, currency, gross_amount::text as gross_amount,
                    fee_amount::text as fee_amount, net_amount::text as net_amount,
                    activity_id, occurred_at
               from services.earnings_entries
              where engagement_id = $1 and professional_account_id = $2
              order by occurred_at desc, id desc`,
            [engagementId, input.accountId],
          )
          const entries = result.rows.map(toEarningsEntry)
          return {
            engagementId,
            summary: summariseEarnings(entries),
            entries,
          }
        },
      )
    } catch (error) {
      return mapServicesError(error)
    }
  }

  /**
   * Server-side withdrawal eligibility projection for the caller's shared
   * wallet: KYC tier gating, a verified bound payout destination and any
   * active financial hold. Amount-level withdrawal limits and balance checks
   * remain enforced by the EP-02 payout path. No payout destination count is
   * assumed here; binding remains fail-closed while its configuration is unset.
   */
  async getWithdrawalEligibility(
    input: WithdrawalEligibilityInput,
  ): Promise<ServicesWithdrawalEligibility> {
    const parsedTier = kycTierSchema.safeParse(input.tier ?? "tier_0")
    const tier: KycTier = parsedTier.success ? parsedTier.data : "tier_0"
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const bound = await hasVerifiedPayoutDestinationInTransaction(
            transaction,
            input.accountId,
          )
          const hold = await transaction.query<{ hold: string | null }>(
            "select identity.account_financial_hold($1::uuid) as hold",
            [input.accountId],
          )
          const holdActive = Boolean(hold.rows[0]?.hold)
          const access: AccessContext = {
            authenticated: true,
            audience: "app",
            environment: input.environment as AccessContext["environment"],
            grants: [],
            kycTier: tier,
            payoutAccountBound: bound,
          }
          const decision = evaluateCapability(access, "wallet.withdraw")
          const eligible = decision.allowed && !holdActive
          return {
            eligible,
            tier,
            payoutAccountRequired: !bound,
            reasonCode: decision.allowed ? (holdActive ? "FINANCIAL_HOLD" : null) : decision.reason,
          }
        },
      )
    } catch (error) {
      return mapServicesError(error)
    }
  }
}
