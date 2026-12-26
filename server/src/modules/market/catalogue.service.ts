import { Inject, Injectable } from "@nestjs/common"
import type {
  CatalogueProductQuery,
  CatalogueStoreQuery,
  ProductStatus,
  PublicProduct,
  PublicStore,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import type { MarketActor } from "./actor"
import {
  encodeProductCatalogueCursor,
  encodeStoreCatalogueCursor,
  isUuid,
  parseProductCatalogueCursor,
  parseStoreCatalogueCursor,
  publicProductMediaKey,
} from "./domain/catalogue"
import { mapMarketError, marketValidationError } from "./errors"

export interface BrowseCatalogueProductsInput extends MarketActor {
  readonly query: CatalogueProductQuery
}

export interface BrowseCatalogueStoresInput extends MarketActor {
  readonly query: CatalogueStoreQuery
}

export interface PublicCatalogueReadInput extends MarketActor {
  readonly id: string
}

export interface PublicProductPage {
  readonly data: readonly PublicProduct[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

export interface PublicStorePage {
  readonly data: readonly PublicStore[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

interface PublicProductRow {
  id: string
  store_id: string
  title: string
  description: string
  category_id: string
  subcategory_id: string | null
  product_type_id: string | null
  attributes: Record<string, unknown>
  price_amount: string
  currency: string
  status: ProductStatus
  published_at: string | Date | null
  published_at_key: string | null
  available_quantity: number | null
}

interface MediaKeyRow {
  product_id: string
  media_key: string
}

interface PublicStoreRow {
  id: string
  name: string
  description: string | null
  category_id: string | null
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function toPublicProduct(row: PublicProductRow, mediaKeys: readonly string[]): PublicProduct {
  return {
    id: row.id,
    storeId: row.store_id,
    title: row.title,
    description: row.description,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id,
    productTypeId: row.product_type_id,
    attributes: (row.attributes ?? {}) as PublicProduct["attributes"],
    priceAmount: row.price_amount,
    currency: row.currency as PublicProduct["currency"],
    mediaKeys: mediaKeys.slice(0, 10),
    inStock: Number(row.available_quantity ?? 0) > 0,
    status: row.status,
    publishedAt: toIso(row.published_at),
  }
}

function toPublicStore(row: PublicStoreRow): PublicStore {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    categoryId: row.category_id,
  }
}

function parseLimit(value: number | undefined): number {
  const limit = value ?? 20
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
  }
  return limit
}

@Injectable()
export class MarketCatalogueService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async browseProducts(input: BrowseCatalogueProductsInput): Promise<PublicProductPage> {
    const limit = parseLimit(input.query.limit)
    const text = input.query.q?.trim() || null
    if (input.query.q !== undefined && text === null) {
      throw new ApiError("VALIDATION_FAILED", "The search query must not be blank.", 400)
    }
    let cursor: { publishedAtKey: string; id: string } | null = null
    try {
      cursor = input.query.cursor ? parseProductCatalogueCursor(input.query.cursor) : null
    } catch (error) {
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<PublicProductRow>(
            `select p.id, p.store_id, p.title, p.description, p.category_id,
                    p.subcategory_id, p.product_type_id, p.attributes,
                    p.price_amount, p.currency, p.status, p.published_at,
                    to_char(
                      p.published_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                    ) as published_at_key,
                    i.available_quantity
               from market.products p
               join market.stores s on s.id = p.store_id and s.status = 'ACTIVE'
               left join market.inventory i on i.product_id = p.id
              where p.status = 'PUBLISHED'
                and (
                  $1::text is null
                  or strpos(lower(p.title), lower($1)) > 0
                  or strpos(lower(p.description), lower($1)) > 0
                )
                and ($2::uuid is null or p.store_id = $2::uuid)
                and ($3::uuid is null or p.category_id = $3::uuid)
                and ($4::uuid is null or p.subcategory_id = $4::uuid)
                and ($5::uuid is null or p.product_type_id = $5::uuid)
                and (
                  $6::timestamptz is null
                  or p.published_at < $6::timestamptz
                  or (p.published_at = $6::timestamptz and p.id > $7::uuid)
                )
              order by p.published_at desc, p.id asc
              limit $8`,
            [
              text,
              input.query.storeId ?? null,
              input.query.categoryId ?? null,
              input.query.subcategoryId ?? null,
              input.query.productTypeId ?? null,
              cursor?.publishedAtKey ?? null,
              cursor?.id ?? null,
              limit + 1,
            ],
          )
          const hasMore = rows.rows.length > limit
          const pageRows = rows.rows.slice(0, limit)
          const mediaByProduct = await this.loadMediaKeys(
            transaction,
            pageRows.map((row) => row.id),
          )
          const data = pageRows.map((row) => toPublicProduct(row, mediaByProduct.get(row.id) ?? []))
          const last = pageRows[pageRows.length - 1]
          const nextCursor =
            hasMore && last && last.published_at_key
              ? encodeProductCatalogueCursor({
                  publishedAtKey: last.published_at_key,
                  id: last.id,
                })
              : null
          return { data, page: { hasMore, nextCursor } }
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getPublicProduct(input: PublicCatalogueReadInput): Promise<PublicProduct> {
    const id = input.id.trim()
    if (!isUuid(id)) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<PublicProductRow>(
            `select p.id, p.store_id, p.title, p.description, p.category_id,
                    p.subcategory_id, p.product_type_id, p.attributes,
                    p.price_amount, p.currency, p.status, p.published_at,
                    null::text as published_at_key,
                    i.available_quantity
               from market.products p
               join market.stores s on s.id = p.store_id and s.status = 'ACTIVE'
               left join market.inventory i on i.product_id = p.id
              where p.id = $1 and p.status = 'PUBLISHED'`,
            [id],
          )
          const row = rows.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          const mediaByProduct = await this.loadMediaKeys(transaction, [row.id])
          return toPublicProduct(row, mediaByProduct.get(row.id) ?? [])
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async browseStores(input: BrowseCatalogueStoresInput): Promise<PublicStorePage> {
    const limit = parseLimit(input.query.limit)
    const text = input.query.q?.trim() || null
    if (input.query.q !== undefined && text === null) {
      throw new ApiError("VALIDATION_FAILED", "The search query must not be blank.", 400)
    }
    let cursor: { id: string } | null = null
    try {
      cursor = input.query.cursor ? parseStoreCatalogueCursor(input.query.cursor) : null
    } catch (error) {
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<PublicStoreRow>(
            `select s.id, s.name, s.description, s.category_id
               from market.stores s
              where s.status = 'ACTIVE'
                and (
                  $1::text is null
                  or strpos(lower(s.name), lower($1)) > 0
                  or strpos(lower(coalesce(s.description, '')), lower($1)) > 0
                )
                and ($2::uuid is null or s.category_id = $2::uuid)
                and ($3::uuid is null or s.id < $3::uuid)
              order by s.id desc
              limit $4`,
            [text, input.query.categoryId ?? null, cursor?.id ?? null, limit + 1],
          )
          const hasMore = rows.rows.length > limit
          const pageRows = rows.rows.slice(0, limit)
          const last = pageRows[pageRows.length - 1]
          return {
            data: pageRows.map(toPublicStore),
            page: {
              hasMore,
              nextCursor: hasMore && last ? encodeStoreCatalogueCursor({ id: last.id }) : null,
            },
          }
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getPublicStore(input: PublicCatalogueReadInput): Promise<PublicStore> {
    const id = input.id.trim()
    if (!isUuid(id)) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<PublicStoreRow>(
            `select id, name, description, category_id
               from market.stores
              where id = $1 and status = 'ACTIVE'`,
            [id],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The store was not found.", 404)
          return toPublicStore(row)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadMediaKeys(
    transaction: TransactionContext,
    productIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const byProduct = new Map<string, string[]>()
    if (productIds.length === 0) return byProduct
    const rows = await transaction.query<MediaKeyRow>(
      `select product_id, media_key
         from market.product_media
        where product_id = any($1::uuid[])
        order by product_id asc, position asc, id asc`,
      [productIds],
    )
    for (const row of rows.rows) {
      const key = publicProductMediaKey(row.media_key)
      if (!key) continue
      const list = byProduct.get(row.product_id) ?? []
      if (list.length < 10) list.push(key)
      byProduct.set(row.product_id, list)
    }
    return byProduct
  }
}
