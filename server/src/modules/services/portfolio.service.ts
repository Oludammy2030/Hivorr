import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type { PortfolioItem, PortfolioItemStatus, PortfolioMediaUpload } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import type { ServicesActor } from "./actor"
import {
  PORTFOLIO_MEDIA_UPLOAD_TTL_SECONDS,
  PortfolioValidationError,
  buildPortfolioMediaKey,
  normalisePortfolioDescription,
  normalisePortfolioProfessionId,
  normalisePortfolioTitle,
  publicMediaObjectKey,
  publicPortfolioMediaKey,
  validatePortfolioMediaKey,
  validatePortfolioMediaUpload,
} from "./domain/portfolio"
import { mapServicesError } from "./errors"
import { assertIfMatch } from "./etag"
import type { PublicPortfolioItemView } from "./listing.service"

export interface PortfolioListInput extends ServicesActor {}

export interface PortfolioCreateInput extends ServicesActor {
  readonly title: string
  readonly description?: string | null | undefined
  readonly mediaKey?: string | null | undefined
  readonly professionId?: string | null | undefined
}

export interface PortfolioReadInput extends ServicesActor {
  readonly portfolioItemId: string
}

export interface PortfolioUpdateInput extends ServicesActor {
  readonly portfolioItemId: string
  readonly title?: string | undefined
  readonly description?: string | null | undefined
  readonly mediaKey?: string | null | undefined
  readonly professionId?: string | null | undefined
  readonly ifMatch?: string | undefined
}

export interface PortfolioActionInput extends ServicesActor {
  readonly portfolioItemId: string
  readonly ifMatch?: string | undefined
}

export interface PortfolioMediaUploadInput extends ServicesActor {
  readonly contentType: string
  readonly sizeBytes: number
}

export interface PublicPortfolioListInput extends ServicesActor {
  readonly professionalAccountId: string
}

export interface PublicPortfolioReadInput extends ServicesActor {
  readonly portfolioItemId: string
}

/** Declared audit actions for portfolio mutations (EP-03-024). */
export const PORTFOLIO_AUDIT_ACTIONS = {
  created: "services.portfolio_created",
  updated: "services.portfolio_updated",
  published: "services.portfolio_published",
  unpublished: "services.portfolio_unpublished",
  archived: "services.portfolio_archived",
  mediaUploadGranted: "services.portfolio_media_upload_granted",
} as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PORTFOLIO_COLUMNS = `id, professional_account_id, title, description, media_key,
  profession_id, status, created_at, updated_at`

interface PortfolioRow {
  id: string
  professional_account_id: string
  title: string
  description: string | null
  media_key: string | null
  profession_id: string | null
  status: PortfolioItemStatus
  created_at: string | Date
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toView(row: PortfolioRow): PortfolioItem {
  return {
    id: row.id,
    professionalAccountId: row.professional_account_id,
    title: row.title,
    description: row.description,
    mediaKey: row.media_key,
    professionId: row.profession_id,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function toPublicView(row: PortfolioRow): PublicPortfolioItemView {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    mediaKey: publicPortfolioMediaKey(row.media_key),
    professionId: row.profession_id,
    status: row.status,
  }
}

function validationError(error: unknown): never {
  if (error instanceof PortfolioValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  throw error
}

function assertOfferActivity(access: AccessContext): void {
  if (!(access.activities ?? []).includes("services.offer")) {
    throw new ApiError(
      "ACTIVITY_INACTIVE",
      "Activate Offer services before managing a portfolio item.",
      403,
    )
  }
}

function requirePublishCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "services.service.publish")
  if (decision.allowed) return
  if (decision.reason === "ACTIVITY_INACTIVE") {
    throw new ApiError("ACTIVITY_INACTIVE", "Activate Offer services before publishing.", 403)
  }
  if (decision.reason === "VERIFICATION_REQUIRED") {
    throw new ApiError(
      "VERIFICATION_REQUIRED",
      "Identity and trade verification must be approved before publishing portfolio work.",
      403,
    )
  }
  if (decision.reason === "KYC_REQUIRED") {
    throw new ApiError("KYC_REQUIRED", "A verified KYC tier is required to publish.", 403)
  }
  throw new ApiError("FORBIDDEN", "You do not have permission to publish this portfolio item.", 403)
}

@Injectable()
export class ServicesPortfolioService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** Owner-only list of all portfolio items (including drafts and archived). */
  async listMine(input: PortfolioListInput): Promise<readonly PortfolioItem[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<PortfolioRow>(
            `select ${PORTFOLIO_COLUMNS}
               from services.portfolio_items
              where professional_account_id = $1
              order by updated_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return result.rows.map(toView)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Owner-only private read; outsiders receive not-found. */
  async getMine(input: PortfolioReadInput): Promise<PortfolioItem> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwned(transaction, portfolioItemId, input.accountId, false)
          return toView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Create a private draft for an active Offer account. */
  async create(input: PortfolioCreateInput): Promise<PortfolioItem> {
    let title: string
    let description: string | null
    let mediaKey: string | null
    let professionId: string | null
    try {
      title = normalisePortfolioTitle(input.title)
      description = normalisePortfolioDescription(input.description)
      mediaKey = validatePortfolioMediaKey(input.mediaKey)
      professionId = normalisePortfolioProfessionId(input.professionId)
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)
          if (mediaKey !== null) {
            await this.assertOwnedMediaKey(transaction, mediaKey, input.accountId)
          }

          const inserted = await transaction.query<PortfolioRow>(
            `insert into services.portfolio_items
               (professional_account_id, title, description, media_key, profession_id)
             values ($1, $2, $3, $4, $5)
             returning ${PORTFOLIO_COLUMNS}`,
            [input.accountId, title, description, mediaKey, professionId],
          )
          const row = inserted.rows[0]
          if (!row) {
            throw new ApiError("INTERNAL_ERROR", "The portfolio item could not be created.", 500)
          }

          await this.audit(transaction, input, PORTFOLIO_AUDIT_ACTIONS.created, row.id, undefined, {
            status: row.status,
            title: row.title,
            professionId: row.profession_id,
            hasDescription: row.description !== null,
            mediaKey: row.media_key,
          })
          return toView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Edit an owned draft or published item; archived items are immutable. */
  async update(input: PortfolioUpdateInput): Promise<PortfolioItem> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    let title: string | undefined
    let description: string | null | undefined
    let mediaKey: string | null | undefined
    let professionId: string | null | undefined
    try {
      if (input.title !== undefined) title = normalisePortfolioTitle(input.title)
      if (input.description !== undefined) {
        description = normalisePortfolioDescription(input.description)
      }
      if (input.mediaKey !== undefined) {
        mediaKey = validatePortfolioMediaKey(input.mediaKey)
      }
      if (input.professionId !== undefined) {
        professionId = normalisePortfolioProfessionId(input.professionId)
      }
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.loadOwned(transaction, portfolioItemId, input.accountId, true)
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)
          if (current.status === "PUBLISHED") requirePublishCapability(access)
          assertIfMatch(
            input.ifMatch,
            toIso(current.updated_at),
            "The portfolio item changed since it was read.",
          )
          if (current.status === "ARCHIVED") {
            throw new ApiError("CONFLICT", "An archived portfolio item cannot be edited.", 409)
          }
          if (mediaKey !== undefined && mediaKey !== null) {
            await this.assertOwnedMediaKey(transaction, mediaKey, input.accountId)
          }

          const assignments: string[] = []
          const values: unknown[] = []
          const setField = (column: string, value: unknown): void => {
            values.push(value)
            assignments.push(`${column} = $${values.length + 2}`)
          }
          if (title !== undefined) setField("title", title)
          if (description !== undefined) setField("description", description)
          if (mediaKey !== undefined) setField("media_key", mediaKey)
          if (professionId !== undefined) setField("profession_id", professionId)
          if (assignments.length === 0) return toView(current)

          const updated = await transaction.query<PortfolioRow>(
            `update services.portfolio_items
                set ${assignments.join(", ")}
              where id = $1 and professional_account_id = $2
              returning ${PORTFOLIO_COLUMNS}`,
            [portfolioItemId, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)

          await this.audit(
            transaction,
            input,
            PORTFOLIO_AUDIT_ACTIONS.updated,
            next.id,
            {
              status: current.status,
              title: current.title,
              professionId: current.profession_id,
              hasDescription: current.description !== null,
              mediaKey: current.media_key,
            },
            {
              status: next.status,
              title: next.title,
              professionId: next.profession_id,
              hasDescription: next.description !== null,
              mediaKey: next.media_key,
            },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Publish an owned portfolio item; requires active Offer + identity + trade. */
  async publish(input: PortfolioActionInput): Promise<PortfolioItem> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.loadOwned(transaction, portfolioItemId, input.accountId, true)
          const access = await this.loadAccess(transaction, input)
          requirePublishCapability(access)
          assertIfMatch(
            input.ifMatch,
            toIso(current.updated_at),
            "The portfolio item changed since it was read.",
          )
          if (current.status === "PUBLISHED") return toView(current)
          if (current.status === "ARCHIVED") {
            throw new ApiError("CONFLICT", "An archived portfolio item cannot be published.", 409)
          }

          const updated = await transaction.query<PortfolioRow>(
            `update services.portfolio_items
                set status = 'PUBLISHED'
              where id = $1 and professional_account_id = $2
              returning ${PORTFOLIO_COLUMNS}`,
            [portfolioItemId, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)

          await this.audit(
            transaction,
            input,
            PORTFOLIO_AUDIT_ACTIONS.published,
            next.id,
            { status: current.status },
            { status: next.status, title: next.title, mediaKey: next.media_key },
            "services.service.publish",
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Unpublish returns a published item to DRAFT. */
  async unpublish(input: PortfolioActionInput): Promise<PortfolioItem> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.loadOwned(transaction, portfolioItemId, input.accountId, true)
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)
          assertIfMatch(
            input.ifMatch,
            toIso(current.updated_at),
            "The portfolio item changed since it was read.",
          )
          if (current.status === "DRAFT") return toView(current)
          if (current.status === "ARCHIVED") {
            throw new ApiError("CONFLICT", "An archived portfolio item cannot be unpublished.", 409)
          }

          const updated = await transaction.query<PortfolioRow>(
            `update services.portfolio_items
                set status = 'DRAFT'
              where id = $1 and professional_account_id = $2
              returning ${PORTFOLIO_COLUMNS}`,
            [portfolioItemId, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)

          await this.audit(
            transaction,
            input,
            PORTFOLIO_AUDIT_ACTIONS.unpublished,
            next.id,
            { status: current.status },
            { status: next.status, title: next.title, mediaKey: next.media_key },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Archive an owned portfolio item; ARCHIVED is terminal. */
  async archive(input: PortfolioActionInput): Promise<PortfolioItem> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.loadOwned(transaction, portfolioItemId, input.accountId, true)
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)
          assertIfMatch(
            input.ifMatch,
            toIso(current.updated_at),
            "The portfolio item changed since it was read.",
          )
          if (current.status === "ARCHIVED") return toView(current)

          const updated = await transaction.query<PortfolioRow>(
            `update services.portfolio_items
                set status = 'ARCHIVED'
              where id = $1 and professional_account_id = $2
              returning ${PORTFOLIO_COLUMNS}`,
            [portfolioItemId, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)

          await this.audit(
            transaction,
            input,
            PORTFOLIO_AUDIT_ACTIONS.archived,
            next.id,
            { status: current.status },
            { status: next.status, title: next.title, mediaKey: next.media_key },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /**
   * Validate a declared public image and issue a pre-signed PUT to the
   * `public-media` bucket under the caller's owned portfolio prefix.
   */
  async beginMediaUpload(input: PortfolioMediaUploadInput): Promise<PortfolioMediaUpload> {
    let file: ReturnType<typeof validatePortfolioMediaUpload>
    try {
      file = validatePortfolioMediaUpload({
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      })
    } catch (error) {
      validationError(error)
    }
    if (!this.storage.configured || this.storage.publicMediaConfigured === false) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Portfolio media storage is not configured.", 503)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const mediaKey = buildPortfolioMediaKey(randomUUID(), file.contentType)
          const objectKey = publicMediaObjectKey(mediaKey)
          await transaction.query(
            `insert into services.portfolio_media_uploads
               (owner_account_id, media_key, content_type, size_bytes)
             values ($1, $2, $3, $4)`,
            [input.accountId, mediaKey, file.contentType, file.sizeBytes],
          )
          let upload
          try {
            upload = this.storage.presignUpload({
              key: objectKey,
              contentType: file.contentType,
              expiresIn: PORTFOLIO_MEDIA_UPLOAD_TTL_SECONDS,
              bucket: "public",
            })
          } catch {
            throw new ApiError(
              "SERVICE_UNAVAILABLE",
              "Portfolio media storage is not configured.",
              503,
            )
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: PORTFOLIO_AUDIT_ACTIONS.mediaUploadGranted,
            targetType: "service_portfolio_media",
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
      mapServicesError(error)
    }
  }

  /** Public published portfolio item projection; drafts/archived are not found. */
  async getPublicItem(input: PublicPortfolioReadInput): Promise<PublicPortfolioItemView> {
    const portfolioItemId = input.portfolioItemId.trim()
    if (!UUID_PATTERN.test(portfolioItemId)) {
      throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<PortfolioRow>(
            `select ${PORTFOLIO_COLUMNS}
               from services.portfolio_items
              where id = $1 and status = 'PUBLISHED'`,
            [portfolioItemId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
          return toPublicView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Public published portfolio list for one professional; explicit allowlist only. */
  async listPublicForProfessional(
    input: PublicPortfolioListInput,
  ): Promise<readonly PublicPortfolioItemView[]> {
    const professionalAccountId = input.professionalAccountId.trim()
    if (!UUID_PATTERN.test(professionalAccountId)) {
      throw new ApiError("NOT_FOUND", "The professional portfolio was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<PortfolioRow>(
            `select ${PORTFOLIO_COLUMNS}
               from services.portfolio_items
              where professional_account_id = $1 and status = 'PUBLISHED'
              order by created_at desc, id asc
              limit 20`,
            [professionalAccountId],
          )
          return result.rows.map(toPublicView)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async assertOwnedMediaKey(
    transaction: TransactionContext,
    mediaKey: string,
    accountId: string,
  ): Promise<void> {
    const result = await transaction.query<{ id: string }>(
      `select id
         from services.portfolio_media_uploads
        where media_key = $1 and owner_account_id = $2`,
      [mediaKey, accountId],
    )
    if (!result.rows[0]) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "The portfolio media key must be a public-media image owned by this account.",
        400,
      )
    }
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: ServicesActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }

  private async loadOwned(
    transaction: TransactionContext,
    portfolioItemId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<PortfolioRow> {
    const result = await transaction.query<PortfolioRow>(
      `select ${PORTFOLIO_COLUMNS}
         from services.portfolio_items
        where id = $1 and professional_account_id = $2${forUpdate ? "\n        for update" : ""}`,
      [portfolioItemId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The portfolio item was not found.", 404)
    return row
  }

  private async audit(
    transaction: TransactionContext,
    input: ServicesActor,
    action: string,
    targetId: string,
    beforeSummary: Readonly<Record<string, unknown>> | undefined,
    afterSummary: Readonly<Record<string, unknown>>,
    capability?: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "service_portfolio_item",
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability ? { capability } : {}),
    })
  }
}
