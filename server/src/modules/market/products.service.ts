import { Inject, Injectable } from "@nestjs/common"
import {
  INVENTORY_ADJUSTMENT_REASONS,
  NGN_CURRENCY,
  type Inventory,
  type InventoryAdjustmentReason,
  type Product,
  type ProductMedia,
  type ProductStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit, loadActiveTaxonomy } from "../platform"
import type { MarketActor } from "./actor"
import {
  PRODUCT_TRANSITIONS,
  isUuid,
  normaliseOptionalUuid,
  normaliseProductDescription,
  normaliseProductSku,
  normaliseProductTitle,
  validateProductTaxonomyBinding,
  type ProductAttributeMap,
} from "./domain/catalogue"
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"

export interface CreateProductInput extends MarketActor {
  readonly title: string
  readonly description: string
  readonly categoryId: string
  readonly subcategoryId?: string | null | undefined
  readonly productTypeId?: string | null | undefined
  readonly attributes?: Readonly<Record<string, unknown>> | undefined
  readonly priceAmount: string
  readonly currency: string
  readonly weightKg: string
  readonly sku?: string | null | undefined
}

export interface UpdateProductInput extends MarketActor {
  readonly productId: string
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly categoryId?: string | undefined
  readonly subcategoryId?: string | null | undefined
  readonly productTypeId?: string | null | undefined
  readonly attributes?: Readonly<Record<string, unknown>> | undefined
  readonly priceAmount?: string | undefined
  readonly currency?: string | undefined
  readonly weightKg?: string | undefined
  readonly sku?: string | null | undefined
  readonly ifMatch?: string | undefined
}

export interface ProductReadInput extends MarketActor {
  readonly productId: string
}

export interface ProductActionInput extends MarketActor {
  readonly productId: string
  readonly ifMatch?: string | undefined
}

export interface InventoryReadInput extends MarketActor {
  readonly productId: string
}

export interface InventoryAdjustInput extends MarketActor {
  readonly productId: string
  readonly quantityDelta: number
  readonly reason: InventoryAdjustmentReason
}

export const PRODUCT_AUDIT_ACTIONS = {
  created: "market.product_created",
  updated: "market.product_updated",
  published: "market.product_published",
  paused: "market.product_paused",
  unpublished: "market.product_unpublished",
  archived: "market.product_archived",
  inventoryAdjusted: "market.inventory_adjusted",
} as const

const PRODUCT_COLUMNS = `id, store_id, seller_account_id, title, description, category_id,
  subcategory_id, product_type_id, attributes, price_amount, currency, weight_kg, sku,
  status, published_at, created_at, updated_at`

const MEDIA_COLUMNS = `id, product_id, media_key, content_type, size_bytes, position, created_at`

interface ProductRow {
  id: string
  store_id: string
  seller_account_id: string
  title: string
  description: string
  category_id: string
  subcategory_id: string | null
  product_type_id: string | null
  attributes: Record<string, unknown>
  price_amount: string
  currency: string
  weight_kg: string
  sku: string | null
  status: ProductStatus
  published_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface ProductRowWithStore extends ProductRow {
  store_status: string
}

interface MediaRow {
  id: string
  product_id: string
  media_key: string
  content_type: string
  size_bytes: string | number
  position: number
  created_at: string | Date
}

interface InventoryRow {
  product_id: string
  store_id: string
  available_quantity: number
  reserved_quantity: number
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function toProductMedia(row: MediaRow): ProductMedia {
  return {
    id: row.id,
    productId: row.product_id,
    mediaKey: row.media_key,
    contentType: row.content_type as ProductMedia["contentType"],
    sizeBytes: Number(row.size_bytes),
    position: row.position,
    createdAt: toIso(row.created_at),
  }
}

function toProduct(row: ProductRow, media: readonly ProductMedia[]): Product {
  return {
    id: row.id,
    storeId: row.store_id,
    sellerAccountId: row.seller_account_id,
    title: row.title,
    description: row.description,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id,
    productTypeId: row.product_type_id,
    attributes: (row.attributes ?? {}) as Product["attributes"],
    priceAmount: row.price_amount,
    currency: row.currency as Product["currency"],
    weightKg: row.weight_kg,
    sku: row.sku,
    status: row.status,
    media: [...media].slice(0, 10),
    publishedAt: toIsoNullable(row.published_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function toInventory(row: InventoryRow): Inventory {
  return {
    productId: row.product_id,
    storeId: row.store_id,
    availableQuantity: row.available_quantity,
    reservedQuantity: row.reserved_quantity,
    updatedAt: toIso(row.updated_at),
  }
}

function assertDraftCapability(access: AccessContext, purpose = "create or manage products"): void {
  const decision = evaluateCapability(access, "market.product.draft")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: `Activate Sell before you ${purpose}.`,
    forbidden: `You do not have permission to ${purpose}.`,
  })
}

function assertPublishCapability(
  access: AccessContext,
  messages: { activity: string; verification: string },
): void {
  const decision = evaluateCapability(access, "market.product.publish")
  if (decision.allowed) return
  marketCapabilityDenied(decision, messages)
}

function assertInventoryCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.inventory.manage")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Sell before managing inventory.",
    verification: "Seller verification must be approved before managing inventory.",
    forbidden: "You do not have permission to manage inventory.",
  })
}

function assertCurrency(currency: string): void {
  if (currency !== NGN_CURRENCY) {
    throw new ApiError("VALIDATION_FAILED", "Local Market uses NGN only at launch.", 400)
  }
}

@Injectable()
export class MarketProductsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async create(input: CreateProductInput): Promise<Product> {
    let title: string
    let description: string
    let sku: string | null
    try {
      title = normaliseProductTitle(input.title)
      description = normaliseProductDescription(input.description)
      sku = normaliseProductSku(input.sku)
    } catch (error) {
      marketValidationError(error)
    }
    assertCurrency(input.currency)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertDraftCapability(access)

          const store = await transaction.query<{ id: string }>(
            `select id from market.stores where owner_account_id = $1 limit 1`,
            [input.accountId],
          )
          const storeId = store.rows[0]?.id
          if (!storeId) {
            throw new ApiError("NOT_FOUND", "The seller store was not found.", 404)
          }

          const taxonomy = await loadActiveTaxonomy(transaction.client, { taxonomy: "product" })
          let binding
          try {
            binding = validateProductTaxonomyBinding(
              {
                categoryId: input.categoryId,
                subcategoryId: input.subcategoryId ?? null,
                productTypeId: input.productTypeId ?? null,
                attributes: input.attributes ?? {},
              },
              taxonomy,
            )
          } catch (error) {
            marketValidationError(error)
          }

          const inserted = await transaction.query<ProductRow>(
            `insert into market.products
               (store_id, title, description, category_id, subcategory_id, product_type_id,
                attributes, price_amount, currency, weight_kg, sku)
             values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
             returning ${PRODUCT_COLUMNS}`,
            [
              storeId,
              title,
              description,
              binding.categoryId,
              binding.subcategoryId,
              binding.productTypeId,
              JSON.stringify(binding.attributes),
              input.priceAmount,
              input.currency,
              input.weightKg,
              sku,
            ],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The product could not be created.", 500)

          await transaction.query(
            `insert into market.inventory (product_id, available_quantity)
             values ($1, 0)`,
            [row.id],
          )

          await this.audit(transaction, input, PRODUCT_AUDIT_ACTIONS.created, row.id, undefined, {
            status: row.status,
            title: row.title,
            storeId: row.store_id,
            categoryId: row.category_id,
            subcategoryId: row.subcategory_id,
            productTypeId: row.product_type_id,
            priceAmount: row.price_amount,
            currency: row.currency,
            weightKg: row.weight_kg,
            sku: row.sku,
            attributeKeys: Object.keys(binding.attributes).sort(),
          })
          return toProduct(row, [])
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async update(input: UpdateProductInput): Promise<Product> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    if (input.currency !== undefined) assertCurrency(input.currency)

    let title: string | undefined
    let description: string | undefined
    let sku: string | null | undefined
    let categoryId: string | undefined
    let subcategoryId: string | null | undefined
    let productTypeId: string | null | undefined
    try {
      if (input.title !== undefined) title = normaliseProductTitle(input.title)
      if (input.description !== undefined) {
        description = normaliseProductDescription(input.description)
      }
      if (input.sku !== undefined) sku = normaliseProductSku(input.sku)
      if (input.categoryId !== undefined) {
        const normalised = normaliseOptionalUuid(input.categoryId, "product category")
        if (normalised === null) {
          throw new ApiError("VALIDATION_FAILED", "The product category is required.", 400)
        }
        categoryId = normalised
      }
      if (input.subcategoryId !== undefined) {
        subcategoryId =
          input.subcategoryId === null
            ? null
            : normaliseOptionalUuid(input.subcategoryId, "product subcategory")
      }
      if (input.productTypeId !== undefined) {
        productTypeId =
          input.productTypeId === null
            ? null
            : normaliseOptionalUuid(input.productTypeId, "product type")
      }
    } catch (error) {
      if (error instanceof ApiError) throw error
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertDraftCapability(access)

          const current = await transaction.query<ProductRow>(
            `select p.*
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2
              for update of p`,
            [productId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at),
            "The product changed since it was read.",
          )
          if (row.status === "ARCHIVED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An archived product cannot be edited.",
              409,
            )
          }
          if (row.status !== "DRAFT") {
            assertPublishCapability(access, {
              activity: "Activate Sell before editing a published product.",
              verification:
                "Seller verification must be approved before editing published products.",
            })
          }

          const taxonomyInputTouched =
            input.categoryId !== undefined ||
            input.subcategoryId !== undefined ||
            input.productTypeId !== undefined ||
            input.attributes !== undefined
          let validatedAttributes: ProductAttributeMap | undefined
          if (taxonomyInputTouched) {
            const taxonomy = await loadActiveTaxonomy(transaction.client, { taxonomy: "product" })
            try {
              const binding = validateProductTaxonomyBinding(
                {
                  categoryId: categoryId ?? row.category_id,
                  subcategoryId: subcategoryId !== undefined ? subcategoryId : row.subcategory_id,
                  productTypeId: productTypeId !== undefined ? productTypeId : row.product_type_id,
                  attributes:
                    input.attributes !== undefined
                      ? input.attributes
                      : (row.attributes as Record<string, unknown>),
                },
                taxonomy,
              )
              validatedAttributes = binding.attributes
              if (input.subcategoryId !== undefined) subcategoryId = binding.subcategoryId
              if (input.productTypeId !== undefined) productTypeId = binding.productTypeId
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
          if (title !== undefined) setField("title", title)
          if (description !== undefined) setField("description", description)
          if (categoryId !== undefined) setField("category_id", categoryId)
          if (input.subcategoryId !== undefined) setField("subcategory_id", subcategoryId ?? null)
          if (input.productTypeId !== undefined) setField("product_type_id", productTypeId ?? null)
          if (input.attributes !== undefined) {
            setField("attributes", JSON.stringify(validatedAttributes ?? {}))
          }
          if (input.priceAmount !== undefined) setField("price_amount", input.priceAmount)
          if (input.currency !== undefined) setField("currency", input.currency)
          if (input.weightKg !== undefined) setField("weight_kg", input.weightKg)
          if (input.sku !== undefined) setField("sku", sku ?? null)

          if (assignments.length === 0) {
            return this.loadProductView(transaction, row)
          }

          const updated = await transaction.query<ProductRow>(
            `update market.products
                set ${assignments.join(", ")}
              where id = $1 and store_id = $2
              returning ${PRODUCT_COLUMNS}`,
            [productId, row.store_id, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The product was not found.", 404)

          await this.audit(
            transaction,
            input,
            PRODUCT_AUDIT_ACTIONS.updated,
            next.id,
            {
              status: row.status,
              title: row.title,
              description: row.description,
              categoryId: row.category_id,
              subcategoryId: row.subcategory_id,
              productTypeId: row.product_type_id,
              priceAmount: row.price_amount,
              currency: row.currency,
              weightKg: row.weight_kg,
              sku: row.sku,
            },
            {
              status: next.status,
              title: next.title,
              description: next.description,
              categoryId: next.category_id,
              subcategoryId: next.subcategory_id,
              productTypeId: next.product_type_id,
              priceAmount: next.price_amount,
              currency: next.currency,
              weightKg: next.weight_kg,
              sku: next.sku,
            },
            row.status === "DRAFT" ? "market.product.draft" : "market.product.publish",
          )
          return this.loadProductView(transaction, next)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getMine(input: MarketActor & { readonly productId: string }): Promise<Product> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<ProductRow>(
            `select ${PRODUCT_COLUMNS}
               from market.products
              where id = $1 and seller_account_id = $2`,
            [productId, input.accountId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          return this.loadProductView(transaction, row)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async listMine(input: MarketActor): Promise<readonly Product[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<ProductRow>(
            `select ${PRODUCT_COLUMNS}
               from market.products
              where seller_account_id = $1
              order by updated_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return this.loadProducts(transaction, rows.rows)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async publish(input: ProductActionInput): Promise<Product> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertPublishCapability(access, {
            activity: "Activate Sell before publishing products.",
            verification: "Seller verification must be approved before publishing products.",
          })

          const current = await transaction.query<ProductRowWithStore>(
            `select p.*, s.status as store_status
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2
              for update of p`,
            [productId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at),
            "The product changed since it was read.",
          )
          if (row.status === "PUBLISHED") return this.loadProductView(transaction, row)
          if (row.status === "ARCHIVED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An archived product cannot be published.",
              409,
            )
          }
          if (row.store_status !== "ACTIVE") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The store must be active to publish products.",
              409,
            )
          }
          const taxonomy = await loadActiveTaxonomy(transaction.client, { taxonomy: "product" })
          try {
            validateProductTaxonomyBinding(
              {
                categoryId: row.category_id,
                subcategoryId: row.subcategory_id,
                productTypeId: row.product_type_id,
                attributes: row.attributes,
              },
              taxonomy,
            )
          } catch (error) {
            marketValidationError(error)
          }

          const updated = await transaction.query<ProductRow>(
            `update market.products
                set status = 'PUBLISHED'
              where id = $1 and store_id = $2
              returning ${PRODUCT_COLUMNS}`,
            [productId, row.store_id],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The product was not found.", 404)

          await this.audit(
            transaction,
            input,
            PRODUCT_AUDIT_ACTIONS.published,
            next.id,
            { status: row.status, publishedAt: toIsoNullable(row.published_at) },
            { status: next.status, publishedAt: toIsoNullable(next.published_at) },
            "market.product.publish",
          )
          return this.loadProductView(transaction, next)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async pause(input: ProductActionInput): Promise<Product> {
    return this.transition(input, "PAUSED", PRODUCT_AUDIT_ACTIONS.paused, {
      allowedFrom: ["PUBLISHED"],
      conflictMessage: "Only a published product can be paused.",
      requirePublish: true,
      capability: "market.product.publish",
      activityMessage: "Activate Sell before pausing products.",
      verificationMessage: "Seller verification must be approved before pausing products.",
    })
  }

  async unpublish(input: ProductActionInput): Promise<Product> {
    return this.transition(input, "DRAFT", PRODUCT_AUDIT_ACTIONS.unpublished, {
      allowedFrom: ["PUBLISHED", "PAUSED"],
      conflictMessage: "Only a published or paused product can be unpublished.",
      requirePublish: true,
      capability: "market.product.publish",
      activityMessage: "Activate Sell before unpublishing products.",
      verificationMessage: "Seller verification must be approved before unpublishing products.",
    })
  }

  async archive(input: ProductActionInput): Promise<Product> {
    return this.transition(input, "ARCHIVED", PRODUCT_AUDIT_ACTIONS.archived, {
      allowedFrom: ["DRAFT", "PUBLISHED", "PAUSED"],
      conflictMessage: "The product cannot be archived from its current state.",
      requirePublish: false,
      capability: "market.product.draft",
      activityMessage: "Activate Sell before archiving products.",
      verificationMessage: "Seller verification must be approved before archiving products.",
    })
  }

  async getInventory(input: InventoryReadInput): Promise<Inventory> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const owned = await transaction.query<{ id: string }>(
            `select p.id
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2`,
            [productId, input.accountId],
          )
          if (!owned.rows[0]) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          const inventory = await transaction.query<InventoryRow>(
            `select product_id, store_id, available_quantity, reserved_quantity, updated_at
               from market.inventory
              where product_id = $1`,
            [productId],
          )
          const row = inventory.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The inventory record was not found.", 404)
          return toInventory(row)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async adjustInventory(input: InventoryAdjustInput): Promise<Inventory> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    if (
      !Number.isInteger(input.quantityDelta) ||
      input.quantityDelta < -1_000_000 ||
      input.quantityDelta > 1_000_000
    ) {
      throw new ApiError("VALIDATION_FAILED", "The stock adjustment is invalid.", 400)
    }
    if (!(INVENTORY_ADJUSTMENT_REASONS as readonly string[]).includes(input.reason)) {
      throw new ApiError("VALIDATION_FAILED", "The inventory adjustment reason is invalid.", 400)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertInventoryCapability(access)

          const owned = await transaction.query<{ id: string; status: ProductStatus }>(
            `select p.id, p.status
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2
              for update of p`,
            [productId, input.accountId],
          )
          const product = owned.rows[0]
          if (!product) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          if (product.status === "ARCHIVED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Archived product stock cannot be changed.",
              409,
            )
          }

          const inventory = await transaction.query<InventoryRow>(
            `select i.product_id, i.store_id, i.available_quantity, i.reserved_quantity, i.updated_at
               from market.inventory i
               join market.products p on p.id = i.product_id
               join market.stores s on s.id = p.store_id
              where i.product_id = $1 and s.owner_account_id = $2
              for update of i`,
            [productId, input.accountId],
          )
          const current = inventory.rows[0]
          if (!current) throw new ApiError("NOT_FOUND", "The inventory record was not found.", 404)

          const nextAvailable = current.available_quantity + input.quantityDelta
          if (nextAvailable < 0) {
            throw new ApiError("CONFLICT", "Insufficient available stock for this adjustment.", 409)
          }

          const updated = await transaction.query<InventoryRow>(
            `update market.inventory
                set available_quantity = $2
              where product_id = $1
              returning product_id, store_id, available_quantity, reserved_quantity, updated_at`,
            [productId, nextAvailable],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The inventory record was not found.", 404)

          await this.audit(
            transaction,
            input,
            PRODUCT_AUDIT_ACTIONS.inventoryAdjusted,
            productId,
            {
              availableQuantity: current.available_quantity,
              reservedQuantity: current.reserved_quantity,
            },
            {
              availableQuantity: next.available_quantity,
              reservedQuantity: next.reserved_quantity,
              quantityDelta: input.quantityDelta,
              reason: input.reason,
            },
            "market.inventory.manage",
            "market_inventory",
          )
          return toInventory(next)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async transition(
    input: ProductActionInput,
    target: ProductStatus,
    action: string,
    options: {
      readonly allowedFrom: readonly ProductStatus[]
      readonly conflictMessage: string
      readonly requirePublish: boolean
      readonly capability: string
      readonly activityMessage: string
      readonly verificationMessage: string
    },
  ): Promise<Product> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          if (options.requirePublish) {
            assertPublishCapability(access, {
              activity: options.activityMessage,
              verification: options.verificationMessage,
            })
          } else {
            assertDraftCapability(access, "archive products")
          }

          const current = await transaction.query<ProductRow>(
            `select p.*
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2
              for update of p`,
            [productId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at),
            "The product changed since it was read.",
          )
          if (row.status === target) return this.loadProductView(transaction, row)
          if (
            !options.allowedFrom.includes(row.status) ||
            !PRODUCT_TRANSITIONS[row.status].includes(target)
          ) {
            throw new ApiError("INVALID_STATE_TRANSITION", options.conflictMessage, 409)
          }

          const updated = await transaction.query<ProductRow>(
            `update market.products
                set status = $3
              where id = $1 and store_id = $2
              returning ${PRODUCT_COLUMNS}`,
            [productId, row.store_id, target],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The product was not found.", 404)

          await this.audit(
            transaction,
            input,
            action,
            next.id,
            {
              status: row.status,
              publishedAt: toIsoNullable(row.published_at),
            },
            { status: next.status, publishedAt: toIsoNullable(next.published_at) },
            options.capability,
          )
          return this.loadProductView(transaction, next)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadProductView(
    transaction: TransactionContext,
    row: ProductRow,
  ): Promise<Product> {
    const media = await transaction.query<MediaRow>(
      `select ${MEDIA_COLUMNS}
         from market.product_media
        where product_id = $1
        order by position asc, id asc`,
      [row.id],
    )
    return toProduct(row, media.rows.map(toProductMedia))
  }

  private async loadProducts(
    transaction: TransactionContext,
    rows: readonly ProductRow[],
  ): Promise<readonly Product[]> {
    if (rows.length === 0) return []
    const ids = rows.map((row) => row.id)
    const media = await transaction.query<MediaRow>(
      `select ${MEDIA_COLUMNS}
         from market.product_media
        where product_id = any($1::uuid[])
        order by product_id, position asc, id asc`,
      [ids],
    )
    const byProduct = new Map<string, ProductMedia[]>()
    for (const mediaRow of media.rows) {
      const list = byProduct.get(mediaRow.product_id) ?? []
      list.push(toProductMedia(mediaRow))
      byProduct.set(mediaRow.product_id, list)
    }
    return rows.map((row) => toProduct(row, byProduct.get(row.id) ?? []))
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
    capability = "market.product.draft",
    targetType = "market_product",
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType,
      targetId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      capability,
    })
  }
}
