import { Inject, Injectable, Optional } from "@nestjs/common"
import {
  NGN_CURRENCY,
  errandEventSchema,
  errandPageSchema,
  errandRequestSchema,
  errandReviewSchema,
  errandSummarySchema,
  isErrandStatus,
  moneyAmountSchema,
  postalAddressSchema,
  type ErrandEvent,
  type ErrandOutboxEventType,
  type ErrandPage,
  type ErrandRequest,
  type ErrandReview,
  type ErrandStatus,
  type ErrandSummary,
  type PostalAddress,
  type SharedRequestPoolItem,
  type SplitSettlement,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import {
  CancellationRefundService,
  Ep04PricingError,
  SplitSettlementDenialError,
  SplitSettlementService,
  computeDeliveryFee,
  computeRiderPayout,
  requireEffectiveDeliveryFeeConfiguration,
  type SplitActor,
} from "../finance"
import { loadAccessContext } from "../identity"
import { loadDeliveryFeeConfigurations } from "../market"
import {
  appendAudit,
  appendOutbox,
  claimIdempotency,
  completeIdempotency,
  GeoService,
} from "../platform"
import type { ErrandActor } from "./actor"
import {
  ErrandValidationError,
  canRequesterCancelErrand,
  deriveErrandArea,
  distanceKmFromMetres,
  encodeErrandListCursor,
  minimalErrandGeocodingQuery,
  normaliseErrandAddress,
  normaliseErrandCancelReason,
  normaliseErrandDescription,
  normaliseErrandTitle,
  normaliseErrandWeight,
  parseErrandListCursor,
  refundRouteForCancellation,
} from "./domain/errands"
import { assertIfMatch } from "./etag"
import { errandCapabilityDenied, mapErrandError } from "./errors"
import { listErrandPoolCandidates } from "./pool-read"

export interface CreateErrandInput extends ErrandActor {
  readonly title: string
  readonly description: string
  readonly pickupAddress: PostalAddress
  readonly dropoffAddress: PostalAddress
  readonly weightKg: string
}

export interface UpdateErrandDraftInput extends ErrandActor {
  readonly errandId: string
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly pickupAddress?: PostalAddress | undefined
  readonly dropoffAddress?: PostalAddress | undefined
  readonly weightKg?: string | undefined
  readonly ifMatch?: string | undefined
}

export interface ErrandReadInput extends ErrandActor {
  readonly errandId: string
}

export interface ErrandActionInput extends ErrandReadInput {
  readonly ifMatch?: string | undefined
}

export interface CancelErrandInput extends ErrandActionInput {
  readonly reason: string
}

export interface FundErrandInput extends ErrandActor {
  readonly errandId: string
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface SystemErrandReleaseInput {
  readonly errandId: string
  readonly requesterAccountId: string
  readonly environment: string
}

export interface SystemErrandReleaseResult {
  readonly released: boolean
  readonly reasonCode: string | null
}

export interface ListErrandsInput extends ErrandActor {
  readonly status?: ErrandStatus | undefined
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

export interface ErrandPoolReadInput extends ErrandActor {
  readonly limit?: number | undefined
}

export const ERRAND_AUDIT_ACTIONS = {
  created: "errands.request_created",
  updated: "errands.request_updated",
  submitted: "errands.request_submitted",
  cancelled: "errands.request_cancelled",
  completed: "errands.request_completed",
  funded: "errands.request_funded",
  autoReleased: "errands.request_auto_released",
} as const

const FUND_IDEMPOTENCY_SCOPE = "errands.request.fund"
const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"

export const ERRAND_OUTBOX_EVENTS: Readonly<Record<string, ErrandOutboxEventType>> = {
  draftCreated: "errand.draft_created",
  draftUpdated: "errand.draft_updated",
  submitted: "errand.submitted",
  cancelled: "errand.cancelled",
  completed: "errand.completed",
}

export const ERRAND_CANCELLATION_NOTE =
  "Errand cancellation before provider assignment posts the D-04-06 full refund of any held escrow to the requester wallet and moves nothing to seller, rider or platform."

interface ErrandMainRow {
  id: string
  requester_account_id: string
  assigned_provider_account_id: string | null
  title: string
  pickup_area: string
  dropoff_area: string
  weight_kg: string | number
  distance_km: string | number | null
  quoted_fee_amount: string | number | null
  quoted_rider_payout: string | number | null
  currency: string
  status: ErrandStatus
  refund_route: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null
  submitted_at: string | Date | null
  delivered_at: string | Date | null
  confirmed_at: string | Date | null
  completed_at: string | Date | null
  cancelled_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
  created_at_key?: string | null
}

interface ErrandOwnedRow extends ErrandMainRow {
  description: string
  pickup_address: unknown
  dropoff_address: unknown
  cancellation_reason: string | null
}

interface ErrandEventRow {
  id: string
  errand_id: string
  status: ErrandStatus
  summary: string
  occurred_at: string | Date
}

const OWNED_SELECT = `
  select r.id, r.requester_account_id, r.assigned_provider_account_id, r.title,
         r.pickup_area, r.dropoff_area, r.weight_kg, r.distance_km,
         r.quoted_fee_amount, r.quoted_rider_payout, r.currency, r.status,
         r.refund_route, r.submitted_at, r.delivered_at, r.confirmed_at,
         r.completed_at, r.cancelled_at, r.created_at, r.updated_at,
         d.description, d.pickup_address, d.dropoff_address, d.cancellation_reason
    from errands.errand_requests r
    join errands.errand_request_details d on d.errand_id = r.id
   where r.id = $1 and r.requester_account_id = $2`

const SUMMARY_COLUMNS = `id, title, status, pickup_area, dropoff_area, weight_kg,
  quoted_fee_amount, currency, created_at, updated_at`

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function moneyText(value: string | number): string {
  const text = String(value)
  return moneyAmountSchema.safeParse(text).success ? text : Number(text).toFixed(4)
}

function moneyTextNullable(value: string | number | null): string | null {
  return value === null ? null : moneyText(value)
}

function measureText(value: string | number): string {
  return String(value)
}

function measureTextNullable(value: string | number | null): string | null {
  return value === null ? null : measureText(value)
}

function parseStoredAddress(value: unknown): PostalAddress {
  let parsedValue = value
  if (typeof value === "string") {
    try {
      parsedValue = JSON.parse(value)
    } catch {
      throw new ApiError("INTERNAL_ERROR", "The stored errand address is unreadable.", 500)
    }
  }
  const parsed = postalAddressSchema.safeParse(parsedValue)
  if (!parsed.success) {
    throw new ApiError("INTERNAL_ERROR", "The stored errand address is invalid.", 500)
  }
  return parsed.data
}

function toErrandRequest(row: ErrandOwnedRow): ErrandRequest {
  return errandRequestSchema.parse({
    id: row.id,
    requesterAccountId: row.requester_account_id,
    title: row.title,
    description: row.description,
    pickupAddress: parseStoredAddress(row.pickup_address),
    dropoffAddress: parseStoredAddress(row.dropoff_address),
    weightKg: measureText(row.weight_kg),
    status: row.status,
    quotedFeeAmount: moneyTextNullable(row.quoted_fee_amount),
    currency: row.currency,
    assignedProviderAccountId: row.assigned_provider_account_id,
    submittedAt: toIsoNullable(row.submitted_at),
    completedAt: toIsoNullable(row.completed_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    distanceKm: measureTextNullable(row.distance_km),
    quotedRiderPayout: moneyTextNullable(row.quoted_rider_payout),
    refundRoute: row.refund_route,
    cancelledAt: toIsoNullable(row.cancelled_at),
  })
}

function toErrandSummary(row: ErrandMainRow): ErrandSummary {
  return errandSummarySchema.parse({
    id: row.id,
    title: row.title,
    status: row.status,
    pickupArea: row.pickup_area,
    dropoffArea: row.dropoff_area,
    weightKg: measureText(row.weight_kg),
    quotedFeeAmount: moneyTextNullable(row.quoted_fee_amount),
    currency: row.currency,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  })
}

function toErrandEvent(row: ErrandEventRow): ErrandEvent {
  return errandEventSchema.parse({
    id: row.id,
    errandId: row.errand_id,
    status: row.status,
    summary: row.summary,
    occurredAt: toIso(row.occurred_at),
  })
}

function normaliseErrandId(value: string): string {
  const trimmed = value.trim()
  if (!UUID_PATTERN.test(trimmed)) {
    throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
  }
  return trimmed
}

function splitActorFor(input: ErrandActor, capability?: string): SplitActor {
  return {
    accountId: input.accountId,
    userId: input.userId,
    audience: input.context.audience,
    environment: input.context.environment,
    ip: input.context.ip,
    userAgent: input.context.userAgent,
    correlationId: input.context.correlationId,
    ...(capability === undefined ? {} : { capability }),
  }
}

@Injectable()
export class ErrandsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    // Required by Nest DI for API routes (provider always registered); typed
    // as possibly undefined only so the worker can construct a release-only
    // instance without a geo dependency.
    @Inject(GeoService)
    private readonly geo: GeoService | undefined,
    @Optional()
    @Inject(SplitSettlementService)
    private readonly splitSettlement?: SplitSettlementService,
    @Optional()
    @Inject(CancellationRefundService)
    private readonly cancellationRefund?: CancellationRefundService,
  ) {}

  private requireGeo(): GeoService {
    if (!this.geo) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Geo is not configured for this errands service instance.",
        500,
      )
    }
    return this.geo
  }

  async create(input: CreateErrandInput): Promise<ErrandRequest> {
    try {
      const title = normaliseErrandTitle(input.title)
      const description = normaliseErrandDescription(input.description)
      const pickupAddress = normaliseErrandAddress(input.pickupAddress)
      const dropoffAddress = normaliseErrandAddress(input.dropoffAddress)
      const weightKg = normaliseErrandWeight(input.weightKg)
      const pickupArea = deriveErrandArea(pickupAddress)
      const dropoffArea = deriveErrandArea(dropoffAddress)

      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertCreateCapability(access)

          const inserted = await transaction.query<{ id: string }>(
            `insert into errands.errand_requests
               (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
             values ($1, $2, $3, $4, $5, 'NGN')
             returning id`,
            [input.accountId, title, pickupArea, dropoffArea, weightKg],
          )
          const errandId = inserted.rows[0]?.id
          if (!errandId) {
            throw new ApiError("INTERNAL_ERROR", "The errand could not be created.", 500)
          }

          await transaction.query(
            `insert into errands.errand_request_details
               (errand_id, requester_account_id, description, pickup_address, dropoff_address)
             values ($1, $2, $3, $4::jsonb, $5::jsonb)`,
            [
              errandId,
              input.accountId,
              description,
              JSON.stringify(pickupAddress),
              JSON.stringify(dropoffAddress),
            ],
          )

          await this.insertEvent(
            transaction,
            errandId,
            "DRAFT",
            "Errand draft created",
            input.accountId,
          )
          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.created,
            errandId,
            undefined,
            {
              status: "DRAFT",
              weightKg,
              hasPickupAddress: true,
              hasDropoffAddress: true,
            },
            capability,
          )
          await this.emitOutbox(transaction, ERRAND_OUTBOX_EVENTS.draftCreated!, errandId, {
            errandId,
            requesterAccountId: input.accountId,
            status: "DRAFT",
          })

          return await this.loadOwnedRequest(transaction, errandId, input.accountId)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async updateDraft(input: UpdateErrandDraftInput): Promise<ErrandRequest> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      const title = input.title === undefined ? undefined : normaliseErrandTitle(input.title)
      const description =
        input.description === undefined ? undefined : normaliseErrandDescription(input.description)
      const pickupAddress =
        input.pickupAddress === undefined ? undefined : normaliseErrandAddress(input.pickupAddress)
      const dropoffAddress =
        input.dropoffAddress === undefined
          ? undefined
          : normaliseErrandAddress(input.dropoffAddress)
      const weightKg =
        input.weightKg === undefined ? undefined : normaliseErrandWeight(input.weightKg)
      if (
        title === undefined &&
        description === undefined &&
        pickupAddress === undefined &&
        dropoffAddress === undefined &&
        weightKg === undefined
      ) {
        throw new ApiError("VALIDATION_FAILED", "No errand draft fields were supplied.", 400)
      }
      const pickupArea = pickupAddress ? deriveErrandArea(pickupAddress) : undefined
      const dropoffArea = dropoffAddress ? deriveErrandArea(dropoffAddress) : undefined

      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, true)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at))
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertCreateCapability(access)
          if (row.status !== "DRAFT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a draft errand can be edited.",
              409,
            )
          }

          const mainAssignments: string[] = []
          const mainValues: unknown[] = []
          const setMain = (column: string, value: unknown): void => {
            mainValues.push(value)
            mainAssignments.push(`${column} = $${mainValues.length + 2}`)
          }
          if (title !== undefined) setMain("title", title)
          if (pickupArea !== undefined) setMain("pickup_area", pickupArea)
          if (dropoffArea !== undefined) setMain("dropoff_area", dropoffArea)
          if (weightKg !== undefined) setMain("weight_kg", weightKg)
          if (mainAssignments.length > 0) {
            await transaction.query(
              `update errands.errand_requests
                  set ${mainAssignments.join(", ")}
                where id = $1 and requester_account_id = $2`,
              [errandId, input.accountId, ...mainValues],
            )
          }

          const detailAssignments: string[] = []
          const detailValues: unknown[] = []
          const setDetail = (column: string, value: unknown): void => {
            detailValues.push(value)
            detailAssignments.push(`${column} = $${detailValues.length + 2}`)
          }
          if (description !== undefined) setDetail("description", description)
          if (pickupAddress !== undefined) {
            setDetail("pickup_address", JSON.stringify(pickupAddress))
          }
          if (dropoffAddress !== undefined) {
            setDetail("dropoff_address", JSON.stringify(dropoffAddress))
          }
          if (detailAssignments.length > 0) {
            await transaction.query(
              `update errands.errand_request_details
                  set ${detailAssignments.join(", ")}
                where errand_id = $1 and requester_account_id = $2`,
              [errandId, input.accountId, ...detailValues],
            )
          }

          // Keep the main-record ETag advancing even when only private details changed.
          await transaction.query(
            `update errands.errand_requests
                set updated_at = now()
              where id = $1 and requester_account_id = $2`,
            [errandId, input.accountId],
          )

          const changedFields = [
            title !== undefined ? "title" : null,
            description !== undefined ? "description" : null,
            pickupAddress !== undefined ? "pickupAddress" : null,
            dropoffAddress !== undefined ? "dropoffAddress" : null,
            weightKg !== undefined ? "weightKg" : null,
          ].filter((value): value is string => value !== null)

          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.updated,
            errandId,
            { status: row.status, weightKg: measureText(row.weight_kg) },
            {
              status: "DRAFT",
              weightKg: weightKg ?? measureText(row.weight_kg),
              changedFields,
            },
            capability,
          )
          await this.emitOutbox(transaction, ERRAND_OUTBOX_EVENTS.draftUpdated!, errandId, {
            errandId,
            requesterAccountId: input.accountId,
            status: "DRAFT",
            changedFields,
          })
          return await this.loadOwnedRequest(transaction, errandId, input.accountId)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async getDetail(input: ErrandReadInput): Promise<ErrandRequest> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, false)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          this.assertReadCapability(access)
          return toErrandRequest(row)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async review(input: ErrandReadInput): Promise<ErrandReview> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, false)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          this.assertReadCapability(access)
          if (row.status !== "DRAFT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a draft errand can be reviewed.",
              409,
            )
          }
          const quote = await this.resolveQuote(transaction, {
            pickupAddress: parseStoredAddress(row.pickup_address),
            dropoffAddress: parseStoredAddress(row.dropoff_address),
            weightKg: measureText(row.weight_kg),
          })
          return errandReviewSchema.parse({
            errandId: row.id,
            status: row.status,
            title: row.title,
            pickupArea: row.pickup_area,
            dropoffArea: row.dropoff_area,
            weightKg: measureText(row.weight_kg),
            ...quote,
            currency: NGN_CURRENCY,
          })
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async submit(input: ErrandActionInput): Promise<ErrandRequest> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, true)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at))
          if (row.status === "SUBMITTED") return toErrandRequest(row)
          if (row.status !== "DRAFT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a draft errand can be submitted.",
              409,
            )
          }
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertCreateCapability(access)

          const quote = await this.resolveQuote(transaction, {
            pickupAddress: parseStoredAddress(row.pickup_address),
            dropoffAddress: parseStoredAddress(row.dropoff_address),
            weightKg: measureText(row.weight_kg),
          })
          const updated = await transaction.query<{ id: string }>(
            `update errands.errand_requests
                set status = 'SUBMITTED',
                    distance_km = $2,
                    quoted_fee_amount = $3,
                    quoted_rider_payout = $4
              where id = $1 and requester_account_id = $5 and status = 'DRAFT'
              returning id`,
            [
              errandId,
              quote.distanceKm,
              quote.quotedFeeAmount,
              quote.quotedRiderPayout,
              input.accountId,
            ],
          )
          if (!updated.rows[0]) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The errand could not be submitted.",
              409,
            )
          }

          await this.insertEvent(
            transaction,
            errandId,
            "SUBMITTED",
            "Errand submitted to the shared request pool",
            input.accountId,
          )
          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.submitted,
            errandId,
            { status: "DRAFT" },
            {
              status: "SUBMITTED",
              distanceKm: quote.distanceKm,
              quotedFeeAmount: quote.quotedFeeAmount,
              quotedRiderPayout: quote.quotedRiderPayout,
              currency: NGN_CURRENCY,
            },
            capability,
          )
          await this.emitOutbox(transaction, ERRAND_OUTBOX_EVENTS.submitted!, errandId, {
            errandId,
            requesterAccountId: input.accountId,
            itemSummary: row.title,
            pickupArea: row.pickup_area,
            dropoffArea: row.dropoff_area,
            weightKg: measureText(row.weight_kg),
            distanceKm: quote.distanceKm,
            quotedDeliveryFee: quote.quotedFeeAmount,
            quotedRiderPayout: quote.quotedRiderPayout,
            currency: NGN_CURRENCY,
          })
          return await this.loadOwnedRequest(transaction, errandId, input.accountId)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async cancel(input: CancelErrandInput): Promise<ErrandRequest> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      const reason = normaliseErrandCancelReason(input.reason)
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, true)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at))
          if (row.status === "CANCELLED") return toErrandRequest(row)
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertObligationCapability(
            access,
            "errands.request.cancel",
            {
              activity: "Activate Errand before cancelling an errand.",
              forbidden: "You do not have permission to cancel this errand.",
            },
            row.status !== "DRAFT",
          )
          if (!canRequesterCancelErrand(row.status)) {
            throw new ApiError(
              "CANCELLATION_NOT_PERMITTED",
              "An assigned or completed errand can only be cancelled through a dispute.",
              409,
            )
          }
          const refundRoute = refundRouteForCancellation(row.status)
          const updated = await transaction.query<{ id: string }>(
            `update errands.errand_requests
                set status = 'CANCELLED', refund_route = $2
              where id = $1 and requester_account_id = $3 and status = $4
              returning id`,
            [errandId, refundRoute, input.accountId, row.status],
          )
          if (!updated.rows[0]) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The errand could not be cancelled.",
              409,
            )
          }
          await transaction.query(
            `update errands.errand_request_details
                set cancellation_reason = $2
              where errand_id = $1 and requester_account_id = $3`,
            [errandId, reason, input.accountId],
          )
          await this.insertEvent(
            transaction,
            errandId,
            "CANCELLED",
            row.status === "SUBMITTED"
              ? "Errand cancelled before provider assignment"
              : "Errand draft cancelled",
            input.accountId,
          )
          const refund = this.cancellationRefund
            ? await this.cancellationRefund.refundPreDispatchInTransaction(transaction, {
                activityId: "errands.request",
                activityRef: errandId,
                buyerAccountId: row.requester_account_id,
                actor: splitActorFor(input, capability),
                reason,
                escrowToState: "cancelled",
              })
            : null
          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.cancelled,
            errandId,
            { status: row.status },
            {
              status: "CANCELLED",
              previousStatus: row.status,
              refundRoute,
              beforeProviderAssignment: true,
              note: ERRAND_CANCELLATION_NOTE,
              refundId: refund?.refund.id ?? null,
              refundEntryId: refund?.refund.refundEntryId ?? null,
              refundedAmount: refund?.refund.buyerRefund ?? null,
              settlementStatus: refund?.settlementStatus ?? null,
            },
            capability,
            reason,
          )
          const cancelled = await this.loadOwnedRequest(transaction, errandId, input.accountId)
          await this.emitOutbox(transaction, ERRAND_OUTBOX_EVENTS.cancelled!, errandId, {
            errandId,
            requesterAccountId: input.accountId,
            previousStatus: row.status,
            refundRoute,
            refundId: refund?.refund.id ?? null,
            refundEntryId: refund?.refund.refundEntryId ?? null,
            refundedAmount: refund?.refund.buyerRefund ?? null,
            settlementStatus: refund?.settlementStatus ?? null,
            cancelledAt: cancelled.cancelledAt ?? null,
          })
          return cancelled
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  /**
   * Funds one submitted/active errand's quoted fee into the EP-02 escrow
   * account from the requester's wallet. Idempotent replay returns the
   * original statement; no client fee, split, amount or payee is accepted.
   */
  async fundErrand(input: FundErrandInput): Promise<SplitSettlement> {
    const errandId = normaliseErrandId(input.errandId)
    const rawKey = input.idempotencyKey.trim()
    if (rawKey.length === 0) {
      throw new ApiError("VALIDATION_FAILED", "An Idempotency-Key header is required.", 400)
    }
    const idempotencyKey = `${FUND_IDEMPOTENCY_SCOPE}:${input.accountId}:${rawKey}`
    const split = this.requireSplitSettlement()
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
            return claim.responseBody as SplitSettlement
          }

          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, true)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertObligationCapability(
            access,
            "errands.request.track",
            {
              activity: "Activate Errand before funding an errand.",
              forbidden: "You do not have permission to fund this errand.",
            },
            row.status !== "DRAFT",
          )
          if (row.status === "DRAFT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Submit the errand before funding it.",
              409,
            )
          }
          if (!["SUBMITTED", "ASSIGNED", "IN_PROGRESS", "DELIVERED"].includes(row.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The errand cannot be funded in its current state.",
              409,
            )
          }
          const fee = moneyTextNullable(row.quoted_fee_amount)
          if (!fee) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The errand has no server quote to fund.",
              409,
            )
          }
          const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const atRaw = clock.rows[0]?.at
          if (!atRaw) {
            throw new ApiError("INTERNAL_ERROR", "The funding clock could not be resolved.", 500)
          }
          const at = toIso(atRaw)
          const view = await split.fundInTransaction(transaction, {
            activity: {
              activityId: "errands.request",
              activityRef: row.id,
              buyerAccountId: row.requester_account_id,
              sellerAccountId: null,
              riderAccountId: row.assigned_provider_account_id,
              currency: row.currency,
              itemSubtotal: "0.0000",
              deliveryFee: fee,
              buyerPayment: fee,
            },
            feeConfigurations,
            commissionConfigurations: [],
            at,
            actor: splitActorFor(input, capability),
          })

          await this.insertEvent(
            transaction,
            row.id,
            row.status,
            "Errand funded into escrow",
            input.accountId,
          )
          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.funded,
            row.id,
            { status: row.status, funded: false },
            {
              status: row.status,
              settlementId: view.id,
              escrowId: view.escrowId,
              fundingEntryId: view.fundingEntryId,
              buyerPayment: view.buyerPayment,
              escrowIn: view.escrowIn,
              held: view.held,
              currency: view.currency,
            },
            capability,
          )
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 201,
            responseBody: view,
          })
          return view
        },
      )
    } catch (error) {
      if (error instanceof SplitSettlementDenialError) {
        await split.recordDenial(error.denial)
      }
      mapErrandError(error)
    }
  }

  /**
   * Requester confirmation of a delivered errand. An unfunded legacy errand
   * completes as before with no money movement; a funded errand releases its
   * split immediately and completes atomically under the same row/advisory
   * locks (D-04-06). Replay on COMPLETED is idempotent.
   */
  async confirmCompletion(input: ErrandActionInput): Promise<ErrandRequest> {
    const errandId = normaliseErrandId(input.errandId)
    const split = this.splitSettlement
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedRow(transaction, errandId, input.accountId, true)
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at))
          if (row.status === "COMPLETED") return toErrandRequest(row)
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertObligationCapability(
            access,
            "errands.request.track",
            {
              activity: "Activate Errand before confirming errand completion.",
              forbidden: "You do not have permission to confirm this errand.",
            },
            row.status !== "DRAFT",
          )

          if (row.status === "DISPUTED") {
            if (
              split &&
              (await split.hasSettlementInTransaction(transaction, "errands.request", errandId))
            ) {
              const clock = await transaction.query<{ at: string | Date }>("select now() as at")
              const atRaw = clock.rows[0]?.at
              if (!atRaw) {
                throw new ApiError(
                  "INTERNAL_ERROR",
                  "The release clock could not be resolved.",
                  500,
                )
              }
              const at = toIso(atRaw)
              await this.releaseErrandInTransaction(
                transaction,
                row,
                splitActorFor(input, capability),
                { confirmedAt: at, disputeOpen: true, at },
              )
            }
            throw new ApiError(
              "RELEASE_NOT_PERMITTED",
              "An open dispute blocks escrow release.",
              409,
            )
          }
          if (row.status !== "DELIVERED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An errand can only be confirmed after delivery.",
              409,
            )
          }

          let settlement: SplitSettlement | null = null
          if (
            split &&
            (await split.hasSettlementInTransaction(transaction, "errands.request", errandId))
          ) {
            const clock = await transaction.query<{ at: string | Date }>("select now() as at")
            const atRaw = clock.rows[0]?.at
            if (!atRaw) {
              throw new ApiError("INTERNAL_ERROR", "The release clock could not be resolved.", 500)
            }
            const at = toIso(atRaw)
            settlement = await this.releaseErrandInTransaction(
              transaction,
              row,
              splitActorFor(input, capability),
              { confirmedAt: at, disputeOpen: false, at },
            )
          }

          const updated = await transaction.query<{ id: string }>(
            `update errands.errand_requests
                set status = 'COMPLETED'
              where id = $1 and requester_account_id = $2 and status = 'DELIVERED'
              returning id`,
            [errandId, input.accountId],
          )
          if (!updated.rows[0]) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The errand could not be confirmed.",
              409,
            )
          }
          await this.insertEvent(
            transaction,
            errandId,
            "COMPLETED",
            "Requester confirmed errand completion",
            input.accountId,
          )
          await this.audit(
            transaction,
            input,
            ERRAND_AUDIT_ACTIONS.completed,
            errandId,
            { status: "DELIVERED" },
            settlement
              ? {
                  status: "COMPLETED",
                  releaseRoute: "IMMEDIATE",
                  moneyMoved: true,
                  settlementId: settlement.id,
                  releaseEntryId: settlement.releaseEntryId,
                  releaseTrigger: settlement.releaseTrigger,
                  buyerPayment: settlement.buyerPayment,
                  sellerPayout: settlement.sellerPayout,
                  riderPayout: settlement.riderPayout,
                  platformFee: settlement.platformFee,
                  currency: settlement.currency,
                }
              : {
                  status: "COMPLETED",
                  releaseRoute: "IMMEDIATE",
                  moneyMoved: false,
                  note: "Requester confirmation; release execution belongs to EP-04-030/033.",
                },
            capability,
          )
          const completed = await this.loadOwnedRequest(transaction, errandId, input.accountId)
          await this.emitOutbox(transaction, ERRAND_OUTBOX_EVENTS.completed!, errandId, {
            errandId,
            requesterAccountId: input.accountId,
            assignedProviderAccountId: completed.assignedProviderAccountId,
            completedAt: completed.completedAt,
            releaseRoute: "IMMEDIATE",
            ...(settlement
              ? {
                  settlementId: settlement.id,
                  releaseEntryId: settlement.releaseEntryId,
                  releaseTrigger: settlement.releaseTrigger,
                  moneyMoved: true,
                }
              : {}),
          })
          return completed
        },
      )
    } catch (error) {
      if (error instanceof SplitSettlementDenialError && split) {
        await split.recordDenial(error.denial)
      }
      mapErrandError(error)
    }
  }

  /** Participant-only ledger-derived settlement statement for one errand. */
  async getSettlement(input: ErrandReadInput): Promise<SplitSettlement> {
    const errandId = normaliseErrandId(input.errandId)
    const split = this.requireSplitSettlement()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const participant = await transaction.query<{ id: string }>(
            "select id from errands.errand_participant_lifecycle($1::uuid)",
            [errandId],
          )
          if (!participant.rows[0]) {
            throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          }
          const view = await split.statementInTransaction(transaction, "errands.request", errandId)
          if (!view) {
            throw new ApiError("NOT_FOUND", "No escrow settlement exists for this errand.", 404)
          }
          return view
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  /**
   * Owner-side status transition for a party-opened errand dispute, called in
   * the caller's transaction after the admin case/dispute rows are created.
   * The caller sets the RLS identity to the requester for finance/escrow and
   * errand updates.
   */
  async markErrandDisputedInTransaction(
    transaction: TransactionContext,
    input: {
      readonly errandId: string
      readonly requesterAccountId: string
      readonly actorAccountId: string
      readonly actorUserId: string
    },
  ): Promise<{ readonly id: string; readonly status: string }> {
    const updated = await transaction.query<{ id: string; status: string }>(
      `update errands.errand_requests
          set status = 'DISPUTED'
        where id = $1
          and requester_account_id = $2
          and status in ('ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED')
        returning id, status`,
      [input.errandId, input.requesterAccountId],
    )
    const row = updated.rows[0]
    if (!row) {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The errand cannot be disputed in its current state.",
        409,
      )
    }
    await transaction.query(
      `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
       values ($1, 'DISPUTED', 'Errand dispute opened', $2)`,
      [input.errandId, input.actorAccountId],
    )
    return row
  }

  /** Completes or refunds an errand atomically after an approved dispute outcome. */
  async resolveErrandDisputeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly errandId: string
      readonly requesterAccountId: string
      readonly resolution: "COMPLETED" | "REFUNDED"
      readonly outcome: string
      readonly actorAccountId: string
      readonly actorUserId: string
    },
  ): Promise<{ readonly id: string; readonly status: string }> {
    const updated = await transaction.query<{ id: string; status: string }>(
      `update errands.errand_requests
          set status = $3,
              refund_route = case
                when $3 = 'REFUNDED' then 'FULL_REFUND'
                else refund_route
              end
        where id = $1
          and requester_account_id = $2
          and status = 'DISPUTED'
        returning id, status`,
      [input.errandId, input.requesterAccountId, input.resolution],
    )
    const row = updated.rows[0]
    if (!row) {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The errand is not disputed for this outcome.",
        409,
      )
    }
    await transaction.query(
      `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
       values ($1, $2, $3, $4)`,
      [
        input.errandId,
        input.resolution,
        input.resolution === "REFUNDED"
          ? "Dispute resolved: full refund"
          : `Dispute resolved: ${input.outcome}`,
        input.actorAccountId,
      ],
    )
    return row
  }

  /**
   * Worker/service seam for the D-04-06 48-hour errand auto-release (worker
   * execution is EP-04-033). Re-reads the locked delivered errand, requires no
   * open dispute and revalidates rider eligibility/config before releasing.
   * The errand remains DELIVERED; requester confirmation can still complete it
   * later without a second posting.
   */
  async releaseErrandAsSystem(input: SystemErrandReleaseInput): Promise<SystemErrandReleaseResult> {
    const errandId = normaliseErrandId(input.errandId)
    const split = this.requireSplitSettlement()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.requesterAccountId, userId: SYSTEM_ACTOR_ID } },
        async (transaction) => {
          const loaded = await transaction.query<ErrandMainRow>(
            `select id, requester_account_id, assigned_provider_account_id, title,
                    pickup_area, dropoff_area, weight_kg, distance_km,
                    quoted_fee_amount, quoted_rider_payout, currency, status,
                    refund_route, submitted_at, delivered_at, confirmed_at,
                    completed_at, cancelled_at, created_at, updated_at
               from errands.errand_release_context($1::uuid, $2::uuid)`,
            [errandId, input.requesterAccountId],
          )
          const row = loaded.rows[0]
          if (!row) return { released: false, reasonCode: "ERRAND_NOT_FOUND" }
          if (row.status === "COMPLETED") {
            return { released: false, reasonCode: "ALREADY_TERMINAL" }
          }
          if (row.status === "DISPUTED") {
            return { released: false, reasonCode: "DISPUTE_OPEN" }
          }
          if (row.status !== "DELIVERED") {
            return { released: false, reasonCode: "AWAITING_COMPLETION" }
          }
          if (!(await split.hasSettlementInTransaction(transaction, "errands.request", errandId))) {
            return { released: false, reasonCode: "NOT_FUNDED" }
          }
          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const atRaw = clock.rows[0]?.at
          if (!atRaw) {
            throw new ApiError("INTERNAL_ERROR", "The release clock could not be resolved.", 500)
          }
          const at = toIso(atRaw)
          const actor: SplitActor = {
            accountId: row.requester_account_id,
            userId: SYSTEM_ACTOR_ID,
            audience: "system",
            environment: input.environment,
            system: true,
          }
          const settlement = await this.releaseErrandInTransaction(transaction, row, actor, {
            confirmedAt: null,
            disputeOpen: false,
            at,
          })
          await appendAudit(transaction.client, {
            actorType: "system",
            actorId: SYSTEM_ACTOR_ID,
            actorAudience: "system",
            environment: input.environment,
            action: ERRAND_AUDIT_ACTIONS.autoReleased,
            targetType: "errand_request",
            targetId: row.id,
            beforeSummary: { status: row.status },
            afterSummary: {
              status: row.status,
              settlementId: settlement.id,
              releaseEntryId: settlement.releaseEntryId,
              releaseTrigger: settlement.releaseTrigger,
              buyerPayment: settlement.buyerPayment,
              sellerPayout: settlement.sellerPayout,
              riderPayout: settlement.riderPayout,
              platformFee: settlement.platformFee,
              currency: settlement.currency,
            },
          })
          return { released: true, reasonCode: settlement.releaseTrigger }
        },
      )
    } catch (error) {
      if (error instanceof SplitSettlementDenialError) {
        if (
          error.denial.reasonCode === "AWAITING_WINDOW" ||
          error.denial.reasonCode === "AWAITING_COMPLETION"
        ) {
          return { released: false, reasonCode: error.denial.reasonCode }
        }
        await split.recordDenial(error.denial)
        return { released: false, reasonCode: error.denial.reasonCode }
      }
      mapErrandError(error)
    }
  }

  private async releaseErrandInTransaction(
    transaction: TransactionContext,
    row: Pick<
      ErrandMainRow,
      | "id"
      | "requester_account_id"
      | "assigned_provider_account_id"
      | "quoted_fee_amount"
      | "currency"
      | "delivered_at"
    >,
    actor: SplitActor,
    options: {
      readonly confirmedAt: string | null
      readonly disputeOpen: boolean
      readonly at: string
    },
  ): Promise<SplitSettlement> {
    const split = this.requireSplitSettlement()
    const fee = moneyTextNullable(row.quoted_fee_amount)
    if (!fee) {
      throw new ApiError("RELEASE_NOT_PERMITTED", "The errand has no server quote to release.", 409)
    }
    const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
    return split.releaseInTransaction(transaction, {
      activity: {
        activityId: "errands.request",
        activityRef: row.id,
        buyerAccountId: row.requester_account_id,
        sellerAccountId: null,
        riderAccountId: row.assigned_provider_account_id,
        currency: row.currency,
        itemSubtotal: "0.0000",
        deliveryFee: fee,
        buyerPayment: fee,
      },
      feeConfigurations,
      commissionConfigurations: [],
      deliveredAt: toIsoNullable(row.delivered_at),
      confirmedAt: options.confirmedAt,
      disputeOpen: options.disputeOpen,
      at: options.at,
      actor,
    })
  }

  private requireSplitSettlement(): SplitSettlementService {
    if (!this.splitSettlement) {
      throw new ApiError("INTERNAL_ERROR", "Split settlement is not available.", 500)
    }
    return this.splitSettlement
  }

  async listMine(input: ListErrandsInput): Promise<ErrandPage> {
    const limit = input.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    if (input.status !== undefined && !isErrandStatus(input.status)) {
      throw new ApiError("VALIDATION_FAILED", "The errand status filter is invalid.", 400)
    }
    try {
      const cursor = input.cursor ? parseErrandListCursor(input.cursor) : null
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          this.assertReadCapability(access)
          const rows = await transaction.query<ErrandMainRow>(
            `select ${SUMMARY_COLUMNS},
                    to_char(
                      created_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                    ) as created_at_key
               from errands.errand_requests
              where requester_account_id = $1
                and ($2::text is null or status = $2)
                and (
                  $3::timestamptz is null
                  or created_at < $3::timestamptz
                  or (created_at = $3::timestamptz and id < $4::uuid)
                )
              order by created_at desc, id desc
              limit $5`,
            [
              input.accountId,
              input.status ?? null,
              cursor?.createdAtKey ?? null,
              cursor?.id ?? null,
              limit + 1,
            ],
          )
          const hasMore = rows.rows.length > limit
          const pageRows = rows.rows.slice(0, limit)
          const last = pageRows[pageRows.length - 1]
          return errandPageSchema.parse({
            data: pageRows.map(toErrandSummary),
            page: {
              hasMore,
              nextCursor:
                hasMore && last && last.created_at_key
                  ? encodeErrandListCursor({ createdAtKey: last.created_at_key, id: last.id })
                  : null,
            },
          })
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async listEvents(input: ErrandReadInput): Promise<readonly ErrandEvent[]> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const owned = await transaction.query<{ id: string }>(
            `select id from errands.errand_requests where id = $1 and requester_account_id = $2`,
            [errandId, input.accountId],
          )
          if (!owned.rows[0]) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          this.assertReadCapability(access)
          const rows = await transaction.query<ErrandEventRow>(
            `select id, errand_id, status, summary, occurred_at
               from errands.errand_events
              where errand_id = $1
              order by occurred_at asc, id asc`,
            [errandId],
          )
          return rows.rows.map(toErrandEvent)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  /**
   * Safe, provider-facing shared-pool projection from errands (EP-04-015
   * consumes this through the public interface; it applies the logistics
   * capability/lane/KYC eligibility gate before exposing any item). This query
   * touches only pool-safe columns in `errand_requests`, excludes the viewer's
   * own errands and never joins owner-only details/addresses.
   */
  async listPoolCandidates(input: ErrandPoolReadInput): Promise<readonly SharedRequestPoolItem[]> {
    const limit = input.limit ?? 100
    if (!Number.isInteger(limit) || limit < 1 || limit > 101) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) =>
          listErrandPoolCandidates(transaction, {
            viewerAccountId: input.accountId,
            limit,
          }),
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  private async resolveQuote(
    transaction: TransactionContext,
    input: {
      readonly pickupAddress: PostalAddress
      readonly dropoffAddress: PostalAddress
      readonly weightKg: string
    },
  ): Promise<{
    readonly distanceKm: string
    readonly quotedFeeAmount: string
    readonly quotedRiderPayout: string
  }> {
    const pickup = await this.geocodeAddress(input.pickupAddress, "pickup")
    const dropoff = await this.geocodeAddress(input.dropoffAddress, "drop-off")
    let metres: number
    try {
      const result = await this.requireGeo().distance({ from: pickup, to: dropoff })
      metres = result.distanceMetres
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError("GEO_PROVIDER_UNAVAILABLE", "Errand distance could not be computed.", 503)
    }
    let distanceKm: string
    try {
      distanceKm = distanceKmFromMetres(metres)
    } catch (error) {
      if (error instanceof ErrandValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }

    const configurations = await loadDeliveryFeeConfigurations(transaction)
    const clock = await transaction.query<{ at: string | Date }>("select now() as at")
    const atRaw = clock.rows[0]?.at
    if (!atRaw) {
      throw new ApiError("INTERNAL_ERROR", "The pricing clock could not be resolved.", 500)
    }
    const at = toIso(atRaw)
    try {
      const configuration = requireEffectiveDeliveryFeeConfiguration(configurations, {
        currency: NGN_CURRENCY,
        at,
      })
      const fee = computeDeliveryFee({
        distanceKm,
        weightKg: input.weightKg,
        configuration,
      })
      return {
        distanceKm,
        quotedFeeAmount: fee.deliveryFee,
        quotedRiderPayout: computeRiderPayout({
          deliveryFee: fee.deliveryFee,
          riderShareBps: configuration.riderShareBps,
        }),
      }
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        if (error.code === "CONFIGURATION_MISSING") {
          throw new ApiError("CONFIGURATION_MISSING", error.message, 409)
        }
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }
  }

  private async geocodeAddress(
    address: PostalAddress,
    label: "pickup" | "drop-off",
  ): Promise<{ readonly latitude: number; readonly longitude: number }> {
    let query: string
    try {
      query = minimalErrandGeocodingQuery(address)
    } catch (error) {
      if (error instanceof ErrandValidationError) {
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }
    let response: Awaited<ReturnType<GeoService["geocode"]>>
    try {
      response = await this.requireGeo().geocode({ address: query })
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        `The ${label} address could not be resolved.`,
        503,
      )
    }
    const first = response.results[0]
    if (!first) {
      throw new ApiError("VALIDATION_FAILED", `The ${label} address could not be resolved.`, 400)
    }
    return first.coordinate
  }

  private async loadOwnedRow(
    transaction: TransactionContext,
    errandId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<ErrandOwnedRow | null> {
    const result = await transaction.query<ErrandOwnedRow>(
      `${OWNED_SELECT}${forUpdate ? " for update of r, d" : ""}`,
      [errandId, accountId],
    )
    return result.rows[0] ?? null
  }

  private async loadOwnedRequest(
    transaction: TransactionContext,
    errandId: string,
    accountId: string,
  ): Promise<ErrandRequest> {
    const row = await this.loadOwnedRow(transaction, errandId, accountId, false)
    if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
    return toErrandRequest(row)
  }

  private async insertEvent(
    transaction: TransactionContext,
    errandId: string,
    status: ErrandStatus,
    summary: string,
    actorAccountId: string,
  ): Promise<void> {
    await transaction.query(
      `insert into errands.errand_events
         (errand_id, status, summary, actor_account_id)
       values ($1, $2, $3, $4)`,
      [errandId, status, summary, actorAccountId],
    )
  }

  private async audit(
    transaction: TransactionContext,
    input: ErrandActor,
    action: string,
    errandId: string,
    beforeSummary: Record<string, unknown> | undefined,
    afterSummary: Record<string, unknown>,
    capability: string | undefined,
    reason?: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "errand_request",
      targetId: errandId,
      beforeSummary,
      afterSummary,
      ...(reason === undefined ? {} : { reason }),
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability === undefined ? {} : { capability }),
    })
  }

  private async emitOutbox(
    transaction: TransactionContext,
    eventType: ErrandOutboxEventType,
    errandId: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    await appendOutbox(transaction.client, {
      eventType,
      aggregateType: "errand_request",
      aggregateId: errandId,
      payload,
    })
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: ErrandActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }

  private assertCreateCapability(access: AccessContext): string {
    const decision = evaluateCapability(access, "errands.request.create")
    if (decision.allowed) return "errands.request.create"
    errandCapabilityDenied(decision, {
      activity: "Activate Errand before creating or submitting an errand.",
      forbidden: "You do not have permission to manage this errand.",
    })
  }

  private assertReadCapability(access: AccessContext): void {
    const decision = evaluateCapability(access, "errands.request.track")
    if (decision.allowed || decision.reason === "ACTIVITY_INACTIVE") return
    errandCapabilityDenied(decision, {
      activity: "Activate Errand before reading errands.",
      forbidden: "You do not have permission to read this errand.",
    })
  }

  /**
   * G0-09 obligations remain actionable after activity deactivation. New draft
   * work requires the active capability; existing submitted/delivered errands
   * allow the owner continuation on an ACTIVITY_INACTIVE decision only.
   */
  private assertObligationCapability(
    access: AccessContext,
    capability: "errands.request.cancel" | "errands.request.track",
    messages: { readonly activity: string; readonly forbidden?: string },
    allowObligationContinuation: boolean,
  ): string | undefined {
    const decision = evaluateCapability(access, capability)
    if (decision.allowed) return capability
    if (allowObligationContinuation && decision.reason === "ACTIVITY_INACTIVE") {
      return undefined
    }
    errandCapabilityDenied(decision, messages)
  }
}
