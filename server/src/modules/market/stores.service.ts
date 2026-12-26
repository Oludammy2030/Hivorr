import { Inject, Injectable } from "@nestjs/common"
import type { Store, StoreStatus } from "@hivorr/shared"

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
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"

export interface CreateStoreInput extends MarketActor {
  readonly name: string
  readonly description?: string | null | undefined
  readonly categoryId?: string | null | undefined
  readonly businessId?: string | null | undefined
}

export interface UpdateStoreInput extends MarketActor {
  readonly storeId: string
  readonly name?: string | undefined
  readonly description?: string | null | undefined
  readonly categoryId?: string | null | undefined
  readonly ifMatch?: string | undefined
}

export interface StoreReadInput extends MarketActor {
  readonly storeId: string
}

export const STORE_AUDIT_ACTIONS = {
  created: "market.store_created",
  updated: "market.store_updated",
} as const

const STORE_COLUMNS = `id, owner_account_id, business_id, name, description, category_id,
  status, created_at, updated_at`

interface StoreRow {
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

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toStore(row: StoreRow): Store {
  return {
    id: row.id,
    ownerAccountId: row.owner_account_id,
    businessId: row.business_id,
    name: row.name,
    description: row.description,
    categoryId: row.category_id,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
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
            `select ${STORE_COLUMNS}
               from market.stores
              where owner_account_id = $1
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
            `select ${STORE_COLUMNS}
               from market.stores
              where id = $1 and owner_account_id = $2`,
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
    try {
      name = normaliseStoreName(input.name)
      description = normaliseStoreDescription(input.description)
      categoryId = normaliseStoreCategoryId(input.categoryId)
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

          const inserted = await transaction.query<StoreRow>(
            `insert into market.stores
               (owner_account_id, business_id, name, description, category_id)
             values ($1, $2, $3, $4, $5)
             returning ${STORE_COLUMNS}`,
            [input.accountId, input.businessId ?? null, name, description, categoryId],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The store could not be created.", 500)

          await this.audit(transaction, input, STORE_AUDIT_ACTIONS.created, row.id, undefined, {
            name: row.name,
            description: row.description,
            categoryId: row.category_id,
            status: row.status,
            businessBacked: row.business_id !== null,
          })
          return toStore(row)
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
    try {
      if (input.name !== undefined) name = normaliseStoreName(input.name)
      if (input.description !== undefined) {
        description = normaliseStoreDescription(input.description)
      }
      if (input.categoryId !== undefined) {
        categoryId = normaliseStoreCategoryId(input.categoryId)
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

          const current = await transaction.query<StoreRow>(
            `select ${STORE_COLUMNS}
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
          if (assignments.length === 0) return toStore(row)

          const updated = await transaction.query<StoreRow>(
            `update market.stores
                set ${assignments.join(", ")}
              where id = $1 and owner_account_id = $2
              returning ${STORE_COLUMNS}`,
            [storeId, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The store was not found.", 404)

          await this.audit(
            transaction,
            input,
            STORE_AUDIT_ACTIONS.updated,
            next.id,
            {
              name: row.name,
              description: row.description,
              categoryId: row.category_id,
              status: row.status,
            },
            {
              name: next.name,
              description: next.description,
              categoryId: next.category_id,
              status: next.status,
            },
          )
          return toStore(next)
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
