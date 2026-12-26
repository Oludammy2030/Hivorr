import { Inject, Injectable } from "@nestjs/common"
import {
  NGN_CURRENCY,
  deliveryFeeConfigurationRecordSchema,
  distanceKmSchema,
  feeConfigurationRegistrySchema,
  moneyAmountSchema,
  sellerCommissionConfigurationRecordSchema,
  weightKgSchema,
  type DeliveryFeeConfiguration,
  type DeliveryFeeConfigurationRecord,
  type FeeConfigurationRegistry,
  type SellerCommissionConfiguration,
  type SellerCommissionConfigurationRecord,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  Ep04PricingError,
  requireEffectiveDeliveryFeeConfiguration,
  requireEffectiveSellerCommissionConfiguration,
} from "../../domain/ep04-split"
import { appendAudit } from "../platform"
import { loadDeliveryFeeConfigurations, loadSellerCommissionConfigurations } from "./pricing-config"

/**
 * Effective-dated fee configuration administration (EP-04-031, D-04-05).
 *
 * The `market` module owns the configuration tables; this service is the
 * fail-closed read path plus the privileged, reason-bearing write path. No fee,
 * rate, rider share or effective date is defaulted here: the database holds
 * every value and a missing, gapped, expired, future, overlapping, wrong
 * currency or malformed selection denies with `CONFIGURATION_MISSING`.
 *
 * Writes append a new history row through a narrow security-definer function
 * that enforces `admin.configuration.write`, a reason and non-overlapping
 * half-open windows. The audit row is appended in the same transaction.
 */
export interface FeeConfigAuditContext {
  readonly audience: string
  readonly environment: string
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
  readonly sessionId?: string | undefined
}

export interface ListFeeConfigurationsInput {
  readonly accountId: string
  readonly userId: string
}

export interface CreateDeliveryFeeConfigurationInput {
  readonly accountId: string
  readonly userId: string
  readonly baseFee: string
  readonly includedKm: string
  readonly perKmFee: string
  readonly includedKg: string
  readonly perKgFee: string
  readonly riderShareBps: number
  readonly effectiveFrom: string
  readonly effectiveTo?: string | null | undefined
  readonly reason: string
  readonly context: FeeConfigAuditContext
}

export interface CreateSellerCommissionConfigurationInput {
  readonly accountId: string
  readonly userId: string
  readonly sellerCommissionBps: number
  readonly effectiveFrom: string
  readonly effectiveTo?: string | null | undefined
  readonly reason: string
  readonly context: FeeConfigAuditContext
}

interface DeliveryFeeConfigurationRow {
  id: string
  currency: string
  base_fee: string | number
  included_km: string | number
  per_km_fee: string | number
  included_kg: string | number
  per_kg_fee: string | number
  rider_share_bps: number
  effective_from: string | Date
  effective_to: string | Date | null
  reason?: string | null
  created_by?: string | null
  created_at: string | Date
}

interface SellerCommissionConfigurationRow {
  id: string
  seller_commission_bps: number
  currency: string
  effective_from: string | Date
  effective_to: string | Date | null
  reason?: string | null
  created_by?: string | null
  created_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function canonicalMoney(value: string | number, label: string): string {
  const text = String(value)
  if (!moneyAmountSchema.safeParse(text).success) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `${label} must be a non-negative numeric(20,4) amount.`,
      400,
    )
  }
  const [whole = "0", fraction = ""] = text.split(".")
  if (whole.length > 16) {
    throw new ApiError("VALIDATION_FAILED", `${label} exceeds the supported range.`, 400)
  }
  return `${whole}.${fraction.padEnd(4, "0")}`
}

function canonicalMeasure(
  value: string,
  schema: typeof distanceKmSchema | typeof weightKgSchema,
  label: string,
): string {
  if (!schema.safeParse(value).success) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `${label} must be a non-negative decimal with at most three fractional digits.`,
      400,
    )
  }
  const [whole = "0", fraction = ""] = value.split(".")
  return `${whole}.${fraction.padEnd(3, "0")}`
}

function assertBps(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `${label} must be an integer between 0 and 10000 basis points.`,
      400,
    )
  }
}

function normaliseEffectiveWindow(input: {
  readonly effectiveFrom: string
  readonly effectiveTo?: string | null | undefined
}): { readonly effectiveFrom: string; readonly effectiveTo: string | null } {
  const fromMs = Date.parse(input.effectiveFrom)
  if (!Number.isFinite(fromMs)) {
    throw new ApiError("VALIDATION_FAILED", "effectiveFrom must be an ISO date-time.", 400)
  }
  const effectiveFrom = new Date(fromMs).toISOString()
  if (input.effectiveTo === undefined || input.effectiveTo === null) {
    return { effectiveFrom, effectiveTo: null }
  }
  const toMs = Date.parse(input.effectiveTo)
  if (!Number.isFinite(toMs)) {
    throw new ApiError("VALIDATION_FAILED", "effectiveTo must be an ISO date-time or null.", 400)
  }
  if (toMs <= fromMs) {
    throw new ApiError("VALIDATION_FAILED", "effectiveTo must be later than effectiveFrom.", 400)
  }
  return { effectiveFrom, effectiveTo: new Date(toMs).toISOString() }
}

function normaliseReason(reason: string): string {
  const trimmed = reason.trim()
  if (trimmed.length < 5 || trimmed.length > 500) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "A fee configuration change needs a reason of at least five characters.",
      400,
    )
  }
  return trimmed
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function mapFeeConfigError(error: unknown): never {
  const code = codeOf(error)
  const message = error instanceof Error ? error.message : String(error)
  switch (code) {
    case "42501":
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to change fee configuration.",
        403,
      )
    case "23514":
      if (message.includes("_overlap")) {
        throw new ApiError(
          "CONFLICT",
          "That effective window overlaps an existing fee configuration window.",
          409,
        )
      }
      throw new ApiError(
        "VALIDATION_FAILED",
        "The fee configuration does not satisfy its database constraints.",
        400,
      )
    case "23505":
      throw new ApiError(
        "CONFLICT",
        "A fee configuration with that effective start already exists.",
        409,
      )
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The fee configuration values are not valid.", 400)
    case "23503":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The fee configuration actor or referenced record does not exist.",
        400,
      )
    default:
      if (error instanceof ApiError) throw error
      throw error instanceof Error ? error : new Error("The fee configuration operation failed.")
  }
}

function toDeliveryFeeRecord(row: DeliveryFeeConfigurationRow): DeliveryFeeConfigurationRecord {
  return deliveryFeeConfigurationRecordSchema.parse({
    id: row.id,
    currency: row.currency,
    baseFee: canonicalMoney(row.base_fee, "baseFee"),
    includedKm: String(row.included_km),
    perKmFee: canonicalMoney(row.per_km_fee, "perKmFee"),
    includedKg: String(row.included_kg),
    perKgFee: canonicalMoney(row.per_kg_fee, "perKgFee"),
    riderShareBps: Number(row.rider_share_bps),
    effectiveFrom: toIso(row.effective_from),
    effectiveTo: toIsoNullable(row.effective_to),
    reason: row.reason ?? null,
    createdBy: row.created_by ?? null,
    createdAt: toIso(row.created_at),
  })
}

function toSellerCommissionRecord(
  row: SellerCommissionConfigurationRow,
): SellerCommissionConfigurationRecord {
  return sellerCommissionConfigurationRecordSchema.parse({
    id: row.id,
    sellerCommissionBps: Number(row.seller_commission_bps),
    currency: row.currency,
    effectiveFrom: toIso(row.effective_from),
    effectiveTo: toIsoNullable(row.effective_to),
    reason: row.reason ?? null,
    createdBy: row.created_by ?? null,
    createdAt: toIso(row.created_at),
  })
}

@Injectable()
export class FeeConfigService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * Lists every NGN delivery-fee and seller-commission row for a control
   * reader holding `admin.configuration.read`. This is configuration history,
   * not effective-rate selection; no row is created or defaulted.
   */
  async listConfigurations(input: ListFeeConfigurationsInput): Promise<FeeConfigurationRegistry> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const permission = await transaction.query<{ allowed: boolean }>(
            "select admin.actor_holds_platform_permission($1, $2) as allowed",
            [input.userId, "admin.configuration.read"],
          )
          if (permission.rows[0]?.allowed !== true) {
            throw new ApiError(
              "FORBIDDEN",
              "You do not have permission to read fee configuration.",
              403,
            )
          }

          const feeRows = await transaction.query<DeliveryFeeConfigurationRow>(
            `select id, currency, base_fee::text as base_fee,
                    included_km::text as included_km, per_km_fee::text as per_km_fee,
                    included_kg::text as included_kg, per_kg_fee::text as per_kg_fee,
                    rider_share_bps, effective_from, effective_to, reason,
                    created_by, created_at
               from market.delivery_fee_configurations
              where currency = $1
              order by effective_from asc, id asc`,
            [NGN_CURRENCY],
          )
          const commissionRows = await transaction.query<SellerCommissionConfigurationRow>(
            `select id, seller_commission_bps, currency, effective_from,
                    effective_to, reason, created_by, created_at
               from market.seller_commission_configurations
              where currency = $1
              order by effective_from asc, id asc`,
            [NGN_CURRENCY],
          )
          return feeConfigurationRegistrySchema.parse({
            deliveryFeeConfigurations: feeRows.rows.map(toDeliveryFeeRecord),
            sellerCommissionConfigurations: commissionRows.rows.map(toSellerCommissionRecord),
          })
        },
      )
    } catch (error) {
      mapFeeConfigError(error)
    }
  }

  /**
   * Appends one delivery/errand fee configuration row. Requires
   * `admin.configuration.write` in both service/database paths, a reason, valid
   * NGN parameters and a non-overlapping half-open effective window; the audit
   * row carries the reason and commits or rolls back with the row.
   */
  async createDeliveryFeeConfiguration(
    input: CreateDeliveryFeeConfigurationInput,
  ): Promise<DeliveryFeeConfigurationRecord> {
    const baseFee = canonicalMoney(input.baseFee, "baseFee")
    const includedKm = canonicalMeasure(input.includedKm, distanceKmSchema, "includedKm")
    const perKmFee = canonicalMoney(input.perKmFee, "perKmFee")
    const includedKg = canonicalMeasure(input.includedKg, weightKgSchema, "includedKg")
    const perKgFee = canonicalMoney(input.perKgFee, "perKgFee")
    assertBps(input.riderShareBps, "riderShareBps")
    const window = normaliseEffectiveWindow(input)
    const reason = normaliseReason(input.reason)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DeliveryFeeConfigurationRow>(
            `select * from market.create_delivery_fee_configuration(
               $1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric,
               $6::numeric, $7::integer, $8::timestamptz, $9::timestamptz, $10::text
             )`,
            [
              input.userId,
              baseFee,
              includedKm,
              perKmFee,
              includedKg,
              perKgFee,
              input.riderShareBps,
              window.effectiveFrom,
              window.effectiveTo,
              reason,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The fee configuration insert returned no row.")
          const view = toDeliveryFeeRecord(row)

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "finance.delivery_fee_configuration_created",
            targetType: "delivery_fee_configuration",
            targetId: view.id,
            afterSummary: {
              currency: view.currency,
              baseFee: view.baseFee,
              includedKm: view.includedKm,
              perKmFee: view.perKmFee,
              includedKg: view.includedKg,
              perKgFee: view.perKgFee,
              riderShareBps: view.riderShareBps,
              effectiveFrom: view.effectiveFrom,
              effectiveTo: view.effectiveTo,
            },
            reason,
            capability: "admin.configuration.write",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            sessionId: input.context.sessionId,
          })
          return view
        },
      )
    } catch (error) {
      mapFeeConfigError(error)
    }
  }

  /**
   * Appends one seller-commission schedule row. The launch 0 bps period and
   * later 500 bps period are explicit rows; no default rate is applied.
   */
  async createSellerCommissionConfiguration(
    input: CreateSellerCommissionConfigurationInput,
  ): Promise<SellerCommissionConfigurationRecord> {
    assertBps(input.sellerCommissionBps, "sellerCommissionBps")
    const window = normaliseEffectiveWindow(input)
    const reason = normaliseReason(input.reason)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<SellerCommissionConfigurationRow>(
            `select * from market.create_seller_commission_configuration(
               $1::uuid, $2::integer, $3::timestamptz, $4::timestamptz, $5::text
             )`,
            [
              input.userId,
              input.sellerCommissionBps,
              window.effectiveFrom,
              window.effectiveTo,
              reason,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The commission configuration insert returned no row.")
          const view = toSellerCommissionRecord(row)

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "finance.seller_commission_configuration_created",
            targetType: "seller_commission_configuration",
            targetId: view.id,
            afterSummary: {
              currency: view.currency,
              sellerCommissionBps: view.sellerCommissionBps,
              effectiveFrom: view.effectiveFrom,
              effectiveTo: view.effectiveTo,
            },
            reason,
            capability: "admin.configuration.write",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            sessionId: input.context.sessionId,
          })
          return view
        },
      )
    } catch (error) {
      mapFeeConfigError(error)
    }
  }

  /** Resolves the effective delivery-fee row at `at`, or denies fail-closed. */
  async resolveEffectiveDeliveryFeeConfiguration(
    transaction: TransactionContext,
    at: string,
  ): Promise<DeliveryFeeConfiguration> {
    const configurations = await loadDeliveryFeeConfigurations(transaction)
    try {
      return requireEffectiveDeliveryFeeConfiguration(configurations, {
        currency: NGN_CURRENCY,
        at,
      })
    } catch (error) {
      if (error instanceof Ep04PricingError && error.code === "CONFIGURATION_MISSING") {
        throw new ApiError("CONFIGURATION_MISSING", error.message, 409)
      }
      throw error
    }
  }

  /** Resolves the effective seller-commission row at `at`, or denies fail-closed. */
  async resolveEffectiveSellerCommissionConfiguration(
    transaction: TransactionContext,
    at: string,
  ): Promise<SellerCommissionConfiguration> {
    const configurations = await loadSellerCommissionConfigurations(transaction)
    try {
      return requireEffectiveSellerCommissionConfiguration(configurations, {
        currency: NGN_CURRENCY,
        at,
      })
    } catch (error) {
      if (error instanceof Ep04PricingError && error.code === "CONFIGURATION_MISSING") {
        throw new ApiError("CONFIGURATION_MISSING", error.message, 409)
      }
      throw error
    }
  }
}
