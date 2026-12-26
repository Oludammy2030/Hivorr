import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type { ProductMedia, ProductMediaUpload } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import type { MarketActor } from "./actor"
import {
  PRODUCT_MEDIA_UPLOAD_TTL_SECONDS,
  buildProductMediaKey,
  isUuid,
  publicMediaObjectKey,
  validateProductMediaKey,
  validateProductMediaUpload,
} from "./domain/catalogue"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"

export interface BeginProductMediaUploadInput extends MarketActor {
  readonly contentType: string
  readonly sizeBytes: number
}

export interface AddProductMediaInput extends MarketActor {
  readonly productId: string
  readonly mediaKey: string
  readonly position?: number | undefined
}

export interface AddProductMediaResult {
  readonly media: ProductMedia
  readonly productUpdatedAt: string
}

export const PRODUCT_MEDIA_AUDIT_ACTIONS = {
  uploadGranted: "market.product_media_upload_granted",
  added: "market.product_media_added",
} as const

const MEDIA_COLUMNS = `id, product_id, media_key, content_type, size_bytes, position, created_at`

const MAX_PRODUCT_MEDIA = 10

interface MediaRow {
  id: string
  product_id: string
  media_key: string
  content_type: string
  size_bytes: string | number
  position: number
  created_at: string | Date
}

interface ProductOwnerRow {
  id: string
  store_id: string
  status: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toMedia(row: MediaRow): ProductMedia {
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

function assertDraftCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.product.draft")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Sell before managing product media.",
    forbidden: "You do not have permission to manage product media.",
  })
}

function assertPublishedEditCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.product.publish")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Sell before editing a published product.",
    verification: "Seller verification must be approved before editing published products.",
    forbidden: "You do not have permission to edit this product.",
  })
}

@Injectable()
export class MarketMediaService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /**
   * Validate a declared public image and issue a pre-signed PUT to the
   * `public-media` bucket under the caller's owned product upload prefix.
   */
  async beginProductMediaUpload(input: BeginProductMediaUploadInput): Promise<ProductMediaUpload> {
    let file: ReturnType<typeof validateProductMediaUpload>
    try {
      file = validateProductMediaUpload({
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
    } catch (error) {
      marketValidationError(error)
    }
    if (!this.storage.configured || this.storage.publicMediaConfigured === false) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Product media storage is not configured.", 503)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertDraftCapability(access)

          const mediaKey = buildProductMediaKey(randomUUID(), file.contentType)
          const objectKey = publicMediaObjectKey(mediaKey)
          await transaction.query(
            `insert into market.product_media_uploads
               (owner_account_id, media_key, content_type, size_bytes)
             values ($1, $2, $3, $4)`,
            [input.accountId, mediaKey, file.contentType, file.sizeBytes],
          )
          let upload
          try {
            upload = this.storage.presignUpload({
              key: objectKey,
              contentType: file.contentType,
              expiresIn: PRODUCT_MEDIA_UPLOAD_TTL_SECONDS,
              bucket: "public",
            })
          } catch {
            throw new ApiError(
              "SERVICE_UNAVAILABLE",
              "Product media storage is not configured.",
              503,
            )
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: PRODUCT_MEDIA_AUDIT_ACTIONS.uploadGranted,
            targetType: "market_product_media",
            targetId: mediaKey,
            afterSummary: {
              bucket: "public-media",
              mediaKey,
              contentType: file.contentType,
              sizeBytes: file.sizeBytes,
              expiresAt: upload.expiresAt,
              hasPublicUrl: Boolean(upload.publicUrl),
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability: "market.product.draft",
          })

          return {
            mediaKey,
            bucket: "public-media" as const,
            uploadUrl: upload.url,
            headers: upload.headers,
            expiresAt: upload.expiresAt,
            publicUrl: upload.publicUrl ?? null,
          }
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /** Attach an owned registered public-media upload to one owned product. */
  async addProductMedia(input: AddProductMediaInput): Promise<AddProductMediaResult> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    let mediaKey: string | null
    try {
      mediaKey = validateProductMediaKey(input.mediaKey)
    } catch (error) {
      marketValidationError(error)
    }
    if (!mediaKey) {
      throw new ApiError("VALIDATION_FAILED", "The product media key is required.", 400)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertDraftCapability(access)

          const current = await transaction.query<ProductOwnerRow>(
            `select p.id, p.store_id, p.status
               from market.products p
               join market.stores s on s.id = p.store_id
              where p.id = $1 and s.owner_account_id = $2
              for update of p`,
            [productId, input.accountId],
          )
          const product = current.rows[0]
          if (!product) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
          if (product.status === "ARCHIVED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An archived product cannot receive media.",
              409,
            )
          }
          const editingPublished = product.status !== "DRAFT"
          if (editingPublished) assertPublishedEditCapability(access)

          const upload = await transaction.query<{
            content_type: string
            size_bytes: string | number
          }>(
            `select content_type, size_bytes
               from market.product_media_uploads
              where media_key = $1 and owner_account_id = $2`,
            [mediaKey, input.accountId],
          )
          const file = upload.rows[0]
          if (!file) {
            throw new ApiError(
              "VALIDATION_FAILED",
              "The product media key must be a public-media image owned by this account.",
              400,
            )
          }

          const existing = await transaction.query<{
            count: number
            max_position: number
          }>(
            `select count(*)::int as count,
                    coalesce(max(position), -1)::int as max_position
               from market.product_media
              where product_id = $1`,
            [productId],
          )
          const stats = existing.rows[0]
          if (!stats || stats.count >= MAX_PRODUCT_MEDIA) {
            throw new ApiError("CONFLICT", "A product can have at most 10 media items.", 409)
          }
          const duplicate = await transaction.query(
            `select 1 from market.product_media where product_id = $1 and media_key = $2 limit 1`,
            [productId, mediaKey],
          )
          if (duplicate.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "That media key is already attached to this product.",
              409,
            )
          }

          const position = input.position ?? stats.max_position + 1
          if (position < 0 || position > 20) {
            throw new ApiError("VALIDATION_FAILED", "The product media position is invalid.", 400)
          }
          const occupied = await transaction.query(
            `select 1 from market.product_media where product_id = $1 and position = $2 limit 1`,
            [productId, position],
          )
          if (occupied.rows[0]) {
            throw new ApiError("CONFLICT", "That product media position is already used.", 409)
          }

          const inserted = await transaction.query<MediaRow>(
            `insert into market.product_media
               (product_id, media_key, content_type, size_bytes, position)
             values ($1, $2, $3, $4, $5)
             returning ${MEDIA_COLUMNS}`,
            [productId, mediaKey, file.content_type, Number(file.size_bytes), position],
          )
          const row = inserted.rows[0]
          if (!row)
            throw new ApiError("INTERNAL_ERROR", "The product media could not be added.", 500)

          const touched = await transaction.query<{ updated_at: string | Date }>(
            `update market.products
                set title = title
              where id = $1 and store_id = $2
              returning updated_at`,
            [productId, product.store_id],
          )
          const updatedAt = touched.rows[0]?.updated_at
          if (!updatedAt) throw new ApiError("NOT_FOUND", "The product was not found.", 404)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: PRODUCT_MEDIA_AUDIT_ACTIONS.added,
            targetType: "market_product_media",
            targetId: row.id,
            afterSummary: {
              productId: row.product_id,
              mediaKey: row.media_key,
              contentType: row.content_type,
              sizeBytes: Number(row.size_bytes),
              position: row.position,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability: editingPublished ? "market.product.publish" : "market.product.draft",
          })

          return { media: toMedia(row), productUpdatedAt: toIso(updatedAt) }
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
}
