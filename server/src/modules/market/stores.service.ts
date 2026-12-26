import { Inject, Injectable } from "@nestjs/common"
import type { Store, StorePickupAddress, StoreStatus } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit, loadActiveTaxonomy } from "../platform"
import { getBusinessForAccount } from "../profile"
import type { MarketActor } from "./actor"
import {
  isUuid,
  normaliseStoreCategoryId,
  normaliseStoreDescription,
  normaliseStoreName,
  validateStoreCategoryNode,
} from "./domain/catalogue"
import { normaliseStorePickupAddress } from "./domain/orders"
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"

export interface CreateStoreInput extends MarketActor {
  readonly name: string
  readonly description?: string | null | undefined
  readonly categoryId?: string | null | undefined
  readonly businessId?: string | null | undefined
  readonly pickupAddress?: StorePickupAddress | undefined
}

export interface UpdateStoreInput extends MarketActor {
  readonly storeId: string
  readonly name?: string | undefined
  readonly description?: string | null | undefined
  readonly categoryId?: string | null | undefined
  readonly pickupAddress?: StorePickupAddress | undefined
  readonly ifMatch?: string | undefined
}

export interface StoreReadInput extends MarketActor {
  readonly storeId: string
}

export const STORE_AUDIT_ACTIONS = {
  created: "market.store_created",
  updated: "market.store_updated",
} as const

const STORE_BASE_COLUMNS = `s.id, s.owner_account_id, s.business_id, s.name, s.description,
  s.category_id, s.status, s.created_at, s.updated_at`

const STORE_SELECT_COLUMNS = `${STORE_BASE_COLUMNS},
  l.address_line1 as pickup_address_line1,
  l.address_line2 as pickup_address_line2,
  l.city as pickup_city,
  l.state as pickup_state,
  l.country as pickup_country,
  l.postal_code as pickup_postal_code`

const STORE_RETURNING_COLUMNS = `id, owner_account_id, business_id, name, description, category_id,
  status, created_at, updated_at`

interface StoreBaseRow {
  id: string
  owner_account_id: string
  business_id: string | null
  name: string
  description: string | null
  category_id: string | null
  status: StoreStatus
  created_at: string | Date
  updated_at: string | Date
}

interface StoreRow extends StoreBaseRow {
  pickup_address_line1: string | null
  pickup_address_line2: string | null
  pickup_city: string | null
  pickup_state: string | null
  pickup_country: string | null
  pickup_postal_code: string | null
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toStore(row: StoreRow): Store {
  const pickupAddress: StorePickupAddress | null =
    row.pickup_address_line1 === null ||
    row.pickup_city === null ||
    row.pickup_state === null ||
    row.pickup_country === null
      ? null
      : {
          addressLine1: row.pickup_address_line1,
          ...(row.pickup_address_line2 ? { addressLine2: row.pickup_address_line2 } : {}),
          city: row.pickup_city,
          state: row.pickup_state,
          country: row.pickup_country,
          ...(row.pickup_postal_code ? { postalCode: row.pickup_postal_code } : {}),
        }
  return {
    id: row.id,
    ownerAccountId: row.owner_account_id,
    businessId: row.business_id,
    name: row.name,
    description: row.description,
    categoryId: row.category_id,
    status: row.status,
    ...(pickupAddress ? { pickupAddress } : {}),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

async function loadStoreRow(
  transaction: TransactionContext,
  input: { readonly storeId: string; readonly ownerAccountId: string },
): Promise<StoreRow | null> {
  const result = await transaction.query<StoreRow>(
    `select ${STORE_SELECT_COLUMNS}
       from market.stores s
       left join market.store_pickup_locations l on l.store_id = s.id
      where s.id = $1 and s.owner_account_id = $2`,
    [input.storeId, input.ownerAccountId],
  )
  return result.rows[0] ?? null
}

async function writePickupAddress(
  transaction: TransactionContext,
  storeId: string,
  pickupAddress: StorePickupAddress,
  updatedAt: string,
): Promise<void> {
  await transaction.query(
    `insert into market.store_pickup_locations
       (store_id, address_line1, address_line2, city, state, country, postal_code)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (store_id) do update
       set address_line1 = excluded.address_line1,
           address_line2 = excluded.address_line2,
           city = excluded.city,
           state = excluded.state,
           country = excluded.country,
           postal_code = excluded.postal_code,
           updated_at = $8::timestamptz`,
    [
      storeId,
      pickupAddress.addressLine1,
      pickupAddress.addressLine2 ?? null,
      pickupAddress.city,
      pickupAddress.state,
      pickupAddress.country,
      pickupAddress.postalCode ?? null,
      updatedAt,
    ],
  )
}

@Injectable()
export class MarketStoresService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async getMine(input: MarketActor): Promise<Store | null> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<StoreRow>(
            `select ${STORE_SELECT_COLUMNS}
               from market.stores s
               left join market.store_pickup_locations l on l.store_id = s.id
              where s.owner_account_id = $1
              limit 1`,
            [input.accountId],
          )
          const row = result.rows[0]
          return row ? toStore(row) : null
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getOwned(input: StoreReadInput): Promise<Store> {
    const storeId = input.storeId.trim()
    if (!isUuid(storeId)) {
      throw new ApiError("NOT_FOUND", "The store was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<StoreRow>(
            `select ${STORE_SELECT_COLUMNS}
               from market.stores s
               left join market.store_pickup_locations l on l.store_id = s.id
              where s.id = $1 and s.owner_account_id = $2`,
            [storeId, input.accountId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
          return toStore(row)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async create(input: CreateStoreInput): Promise<Store> {
    let name: string
    let description: string | null
    let categoryId: string | null
    let pickupAddress: StorePickupAddress | undefined
    try {
      name = normaliseStoreName(input.name)
      description = normaliseStoreDescription(input.description)
      categoryId = normaliseStoreCategoryId(input.categoryId)
      if (input.pickupAddress !== undefined) {
        pickupAddress = normaliseStorePickupAddress(input.pickupAddress)
      }
    } catch (error) {
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertStoreManagementCapability(access)

          if (input.businessId !== undefined && input.businessId !== null) {
            if (access.verification?.business !== "APPROVED") {
              throw new ApiError(
                "VERIFICATION_REQUIRED",
                "Business verification must be approved before linking a business-backed store.",
                403,
              )
            }
            if (access.member !== true) {
              throw new ApiError(
                "REPRESENTATIVE_REQUIRED",
                "An authorised representative membership is required for a business-backed store.",
                403,
              )
            }
            const business = await getBusinessForAccount(transaction.client, input.accountId)
            if (
              !business ||
              business.accountId !== input.accountId ||
              business.id !== input.businessId
            ) {
              throw new ApiError("NOT_FOUND", "The business profile was not found.", 404)
            }
          }

          if (categoryId !== null) {
            const taxonomy = await loadActiveTaxonomy(transaction.client, { taxonomy: "product" })
            try {
              validateStoreCategoryNode(categoryId, taxonomy)
            } catch (error) {
              marketValidationError(error)
            }
          }

          const inserted = await transaction.query<StoreBaseRow>(
            `insert into market.stores
               (owner_account_id, business_id, name, description, category_id)
             values ($1, $2, $3, $4, $5)
             returning ${STORE_RETURNING_COLUMNS}`,
            [input.accountId, input.businessId ?? null, name, description, categoryId],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The store could not be created.", 500)
          if (pickupAddress !== undefined) {
            await writePickupAddress(transaction, row.id, pickupAddress, toIso(row.updated_at))
          }
          const stored = await loadStoreRow(transaction, {
            storeId: row.id,
            ownerAccountId: input.accountId,
          })
          if (!stored) throw new ApiError("INTERNAL_ERROR", "The store could not be created.", 500)

          await this.audit(transaction, input, STORE_AUDIT_ACTIONS.created, row.id, undefined, {
            name: row.name,
            description: row.description,
            categoryId: row.category_id,
            status: row.status,
            businessBacked: row.business_id !== null,
            pickupAddressConfigured: pickupAddress !== undefined,
          })
          return toStore(stored)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async update(input: UpdateStoreInput): Promise<Store> {
    const storeId = input.storeId.trim()
    if (!isUuid(storeId)) {
      throw new ApiError("NOT_FOUND", "The store was not found.", 404)
    }
    let name: string | undefined
    let description: string | null | undefined
    let categoryId: string | null | undefined
    let pickupAddress: StorePickupAddress | undefined
    try {
      if (input.name !== undefined) name = normaliseStoreName(input.name)
      if (input.description !== undefined) {
        description = normaliseStoreDescription(input.description)
      }
      if (input.categoryId !== undefined) {
        categoryId = normaliseStoreCategoryId(input.categoryId)
      }
      if (input.pickupAddress !== undefined) {
        pickupAddress = normaliseStorePickupAddress(input.pickupAddress)
      }
    } catch (error) {
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertStoreManagementCapability(access)

          const current = await transaction.query<StoreBaseRow>(
            `select id, owner_account_id, business_id, name, description, category_id,
                    status, created_at, updated_at
               from market.stores
              where id = $1 and owner_account_id = $2
              for update`,
            [storeId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at),
            "The store changed since it was read.",
          )
          const before = await loadStoreRow(transaction, {
            storeId,
            ownerAccountId: input.accountId,
          })
          if (!before) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
          const beforePickupConfigured = before.pickup_address_line1 !== null

          if (categoryId !== undefined && categoryId !== null) {
            const taxonomy = await loadActiveTaxonomy(transaction.client, { taxonomy: "product" })
            try {
              validateStoreCategoryNode(categoryId, taxonomy)
            } catch (error) {
              marketValidationError(error)
            }
          }

          const assignments: string[] = []
          const values: unknown[] = []
          const setField = (column: string, value: unknown): void => {
            values.push(value)
            assignments.push(`${column} = $${values.length + 2}`)
          }
          if (name !== undefined) setField("name", name)
          if (description !== undefined) setField("description", description)
          if (categoryId !== undefined) setField("category_id", categoryId)
          if (assignments.length === 0 && pickupAddress === undefined) return toStore(before)

          assignments.push("updated_at = now()")
          const updated = await transaction.query<StoreBaseRow>(
            `update market.stores
                set ${assignments.join(", ")}
              where id = $1 and owner_account_id = $2
              returning ${STORE_RETURNING_COLUMNS}`,
            [storeId, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
          if (pickupAddress !== undefined) {
            await writePickupAddress(transaction, storeId, pickupAddress, toIso(next.updated_at))
          }
          const after = await loadStoreRow(transaction, {
            storeId,
            ownerAccountId: input.accountId,
          })
          if (!after) throw new ApiError("NOT_FOUND", "The store was not found.", 404)

          await this.audit(
            transaction,
            input,
            STORE_AUDIT_ACTIONS.updated,
            next.id,
            {
              name: before.name,
              description: before.description,
              categoryId: before.category_id,
              status: before.status,
              pickupAddressConfigured: beforePickupConfigured,
            },
            {
              name: after.name,
              description: after.description,
              categoryId: after.category_id,
              status: after.status,
              pickupAddressConfigured: after.pickup_address_line1 !== null,
            },
          )
          return toStore(after)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: MarketActor,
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
    input: MarketActor,
    action: string,
    targetId: string,
    beforeSummary: Record<string, unknown> | undefined,
    afterSummary: Record<string, unknown>,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "market_store",
      targetId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      capability: "market.product.draft",
    })
  }
}

function assertStoreManagementCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.product.draft")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Sell before creating or managing a store.",
    forbidden: "You do not have permission to manage a store.",
  })
}
