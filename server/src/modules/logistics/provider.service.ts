import { Inject, Injectable } from "@nestjs/common"
import {
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  providerProfileSchema,
  type ProviderAvailabilityState,
  type ProviderProfile,
  type ProviderTransportType,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { hasVerifiedPayoutDestinationInTransaction } from "../finance"
import { appendAudit } from "../platform"
import type { LogisticsActor } from "./actor"
import {
  evaluateProviderAcceptanceEligibility,
  normaliseProviderAvailability,
  normaliseProviderDisplayName,
  normaliseProviderServiceArea,
  normaliseProviderTransportType,
  type ProviderAcceptanceEligibility,
} from "./domain/logistics"
import { assertIfMatch } from "./etag"
import { logisticsCapabilityDenied, mapLogisticsError } from "./errors"

export interface CreateProviderProfileInput extends LogisticsActor {
  readonly displayName: string
  readonly serviceAreaText: string
  readonly transportType: ProviderTransportType
  readonly availability: ProviderAvailabilityState
}

export interface UpdateProviderProfileInput extends CreateProviderProfileInput {
  readonly ifMatch?: string | undefined
}

export interface UpdateProviderAvailabilityInput extends LogisticsActor {
  readonly availability: ProviderAvailabilityState
  readonly ifMatch?: string | undefined
}

export type ProviderProfileReadInput = LogisticsActor

export const LOGISTICS_AUDIT_ACTIONS = {
  profileCreated: "logistics.provider_profile_created",
  profileUpdated: "logistics.provider_profile_updated",
  availabilityUpdated: "logistics.provider_availability_updated",
} as const

const PROVIDER_PROFILE_COLUMNS = `id, account_id, display_name, service_area_text,
  transport_type, availability, active, availability_changed_at, created_at, updated_at`

const PROFILE_ACTIVITY_MESSAGES = {
  activity: "Activate Provide logistics before managing your provider profile.",
  forbidden: "You do not have permission to manage this provider profile.",
} as const

interface ProviderProfileRow {
  id: string
  account_id: string
  display_name: string
  service_area_text: string
  transport_type: ProviderTransportType
  availability: ProviderAvailabilityState
  active: boolean
  availability_changed_at: string | Date
  created_at: string | Date
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toProviderProfile(row: ProviderProfileRow): ProviderProfile {
  return providerProfileSchema.parse({
    id: row.id,
    accountId: row.account_id,
    displayName: row.display_name,
    serviceAreaText: row.service_area_text,
    transportType: row.transport_type,
    availability: row.availability,
    active: row.active,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  })
}

function profileSummary(row: {
  readonly display_name: string
  readonly transport_type: string
  readonly availability: string
  readonly active: boolean
}): Record<string, unknown> {
  return {
    displayName: row.display_name,
    transportType: row.transport_type,
    availability: row.availability,
    active: row.active,
    hasServiceArea: true,
  }
}

@Injectable()
export class LogisticsProviderService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async getProfile(input: ProviderProfileReadInput): Promise<ProviderProfile | null> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          this.assertProviderActivity(access)
          const row = await this.loadOwnedProfile(transaction, input.accountId, false)
          return row ? toProviderProfile(row) : null
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async createProfile(input: CreateProviderProfileInput): Promise<ProviderProfile> {
    let displayName: string
    let serviceAreaText: string
    let transportType: ProviderTransportType
    let availability: ProviderAvailabilityState
    try {
      displayName = normaliseProviderDisplayName(input.displayName)
      serviceAreaText = normaliseProviderServiceArea(input.serviceAreaText)
      transportType = normaliseProviderTransportType(input.transportType)
      availability = normaliseProviderAvailability(input.availability)
    } catch (error) {
      mapLogisticsError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertProviderActivity(access)

          const existing = await transaction.query<{ id: string }>(
            `select id from logistics.provider_profiles where account_id = $1`,
            [input.accountId],
          )
          if (existing.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "A provider profile already exists for this account.",
              409,
            )
          }

          const inserted = await transaction.query<ProviderProfileRow>(
            `insert into logistics.provider_profiles
               (account_id, display_name, service_area_text, transport_type, availability)
             values ($1, $2, $3, $4, $5)
             returning ${PROVIDER_PROFILE_COLUMNS}`,
            [input.accountId, displayName, serviceAreaText, transportType, availability],
          )
          const row = inserted.rows[0]
          if (!row)
            throw new ApiError("INTERNAL_ERROR", "The provider profile could not be created.", 500)

          await transaction.query(
            `insert into logistics.provider_availability_events
               (provider_profile_id, provider_account_id, availability,
                previous_availability, actor_account_id)
             values ($1, $2, $3, null, $2)`,
            [row.id, input.accountId, row.availability],
          )
          await this.audit(
            transaction,
            input,
            LOGISTICS_AUDIT_ACTIONS.profileCreated,
            row.id,
            undefined,
            profileSummary(row),
            capability,
          )
          return toProviderProfile(row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async updateProfile(input: UpdateProviderProfileInput): Promise<ProviderProfile> {
    let displayName: string
    let serviceAreaText: string
    let transportType: ProviderTransportType
    let availability: ProviderAvailabilityState
    try {
      displayName = normaliseProviderDisplayName(input.displayName)
      serviceAreaText = normaliseProviderServiceArea(input.serviceAreaText)
      transportType = normaliseProviderTransportType(input.transportType)
      availability = normaliseProviderAvailability(input.availability)
    } catch (error) {
      mapLogisticsError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertProviderActivity(access)
          const current = await this.loadOwnedProfile(transaction, input.accountId, true)
          if (!current) {
            throw new ApiError("NOT_FOUND", "The provider profile was not found.", 404)
          }
          assertIfMatch(input.ifMatch, toIso(current.updated_at))

          const updated = await transaction.query<ProviderProfileRow>(
            `update logistics.provider_profiles
                set display_name = $2,
                    service_area_text = $3,
                    transport_type = $4,
                    availability = $5
              where id = $1 and account_id = $6
              returning ${PROVIDER_PROFILE_COLUMNS}`,
            [
              current.id,
              displayName,
              serviceAreaText,
              transportType,
              availability,
              input.accountId,
            ],
          )
          const row = updated.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The provider profile was not found.", 404)
          }

          if (row.availability !== current.availability) {
            await transaction.query(
              `insert into logistics.provider_availability_events
                 (provider_profile_id, provider_account_id, availability,
                  previous_availability, actor_account_id)
               values ($1, $2, $3, $4, $2)`,
              [row.id, input.accountId, row.availability, current.availability],
            )
          }

          await this.audit(
            transaction,
            input,
            LOGISTICS_AUDIT_ACTIONS.profileUpdated,
            row.id,
            profileSummary(current),
            {
              ...profileSummary(row),
              serviceAreaChanged: row.service_area_text !== current.service_area_text,
            },
            capability,
          )
          return toProviderProfile(row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async updateAvailability(input: UpdateProviderAvailabilityInput): Promise<ProviderProfile> {
    let availability: ProviderAvailabilityState
    try {
      availability = normaliseProviderAvailability(input.availability)
    } catch (error) {
      mapLogisticsError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const capability = this.assertProviderActivity(access)
          const current = await this.loadOwnedProfile(transaction, input.accountId, true)
          if (!current) {
            throw new ApiError("NOT_FOUND", "The provider profile was not found.", 404)
          }
          assertIfMatch(input.ifMatch, toIso(current.updated_at))
          if (current.availability === availability) return toProviderProfile(current)

          const updated = await transaction.query<ProviderProfileRow>(
            `update logistics.provider_profiles
                set availability = $2
              where id = $1 and account_id = $3
              returning ${PROVIDER_PROFILE_COLUMNS}`,
            [current.id, availability, input.accountId],
          )
          const row = updated.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The provider profile was not found.", 404)
          }
          await transaction.query(
            `insert into logistics.provider_availability_events
               (provider_profile_id, provider_account_id, availability,
                previous_availability, actor_account_id)
             values ($1, $2, $3, $4, $2)`,
            [row.id, input.accountId, row.availability, current.availability],
          )
          await this.audit(
            transaction,
            input,
            LOGISTICS_AUDIT_ACTIONS.availabilityUpdated,
            row.id,
            profileSummary(current),
            profileSummary(row),
            capability,
          )
          return toProviderProfile(row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  /**
   * Acceptance eligibility read for EP-04-020 and provider UI (R-03/TG-03):
   * active `logistics.provide`, approved identity and logistics lanes, KYC
   * `tier_1`+ and a verified bound payout destination. Read-only; no state
   * change or audit row.
   */
  async getAcceptanceEligibility(
    input: ProviderProfileReadInput,
  ): Promise<ProviderAcceptanceEligibility> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const payoutDestinationVerified = await hasVerifiedPayoutDestinationInTransaction(
            transaction,
            input.accountId,
          )
          return evaluateProviderAcceptanceEligibility({
            activityActive: access.activities?.includes("logistics.provide") === true,
            identityApproved: access.verification?.identity === "APPROVED",
            logisticsApproved: access.verification?.logistics === "APPROVED",
            kycEligible: (FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(
              access.kycTier ?? "tier_0",
            ),
            payoutDestinationVerified,
          })
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private assertProviderActivity(access: AccessContext): string {
    const decision = evaluateCapability(access, "logistics.pool.browse")
    if (decision.allowed) return "logistics.pool.browse"
    logisticsCapabilityDenied(decision, PROFILE_ACTIVITY_MESSAGES)
  }

  private async loadOwnedProfile(
    transaction: TransactionContext,
    accountId: string,
    forUpdate: boolean,
  ): Promise<ProviderProfileRow | null> {
    const result = await transaction.query<ProviderProfileRow>(
      `select ${PROVIDER_PROFILE_COLUMNS}
         from logistics.provider_profiles
        where account_id = $1${forUpdate ? " for update" : ""}`,
      [accountId],
    )
    return result.rows[0] ?? null
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: LogisticsActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }

  private async audit(
    transaction: TransactionContext,
    input: LogisticsActor,
    action: string,
    profileId: string,
    beforeSummary: Record<string, unknown> | undefined,
    afterSummary: Record<string, unknown>,
    capability: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "provider_profile",
      targetId: profileId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      capability,
    })
  }
}
