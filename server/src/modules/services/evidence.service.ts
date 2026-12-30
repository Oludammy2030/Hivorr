import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type { EvidenceScanState } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { evaluateCapability } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import {
  EVIDENCE_CONTENT_TYPES,
  MAX_EVIDENCE_BYTES,
  isAllowedEvidenceContentType,
} from "../profile"
import type { ServicesActor } from "./actor"
import { capabilityDenied, mapServicesError } from "./errors"

export const SERVICE_EVIDENCE_UPLOAD_TTL_SECONDS = 600
export const SERVICE_EVIDENCE_READ_TTL_SECONDS = 300

const CONTENT_TYPE = /^[a-z0-9][a-z0-9.+-]{0,60}\/[a-z0-9][a-z0-9.+-]{0,60}$/i
const SHA256 = /^[a-f0-9]{64}$/

export interface ServiceEvidenceFileInput {
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

/** Validates the declared private evidence metadata used by delivery and dispute evidence. */
export function validateServiceEvidenceFile(input: ServiceEvidenceFileInput): {
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
} {
  const contentType = input.contentType.trim().toLowerCase()
  if (!CONTENT_TYPE.test(contentType)) {
    throw new ApiError("VALIDATION_FAILED", "The evidence content type is not a media type.", 400)
  }
  if (!isAllowedEvidenceContentType(contentType)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `Evidence must be ${EVIDENCE_CONTENT_TYPES.join(", ")}.`,
      400,
    )
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > MAX_EVIDENCE_BYTES
  ) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `An evidence file must be between 1 byte and ${MAX_EVIDENCE_BYTES}.`,
      400,
    )
  }
  if (!SHA256.test(input.sha256)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "The evidence SHA-256 must be 64 lowercase hex characters.",
      400,
    )
  }
  return { contentType, sizeBytes: input.sizeBytes, sha256: input.sha256 }
}

const EVIDENCE_MESSAGES = {
  activity: "Activate Offer services before uploading delivery evidence.",
  verification:
    "Identity and trade verification must be approved before uploading delivery evidence.",
  forbidden: "Only the engagement professional can upload delivery evidence.",
}

export interface ServiceEvidenceUploadInput extends ServicesActor {
  readonly engagementId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface ServiceEvidenceUploadView {
  readonly evidenceId: string
  readonly uploadUrl: string
  readonly headers: Readonly<Record<string, string>>
  readonly expiresAt: string
  readonly scanState: EvidenceScanState
}

export interface ServiceEvidenceReadInput extends ServicesActor {
  readonly engagementId: string
  readonly evidenceId: string
}

export interface ServiceEvidenceReadView {
  readonly url: string
  readonly expiresAt: string
}

interface EngagementRow {
  id: string
  professional_account_id: string
}

interface EvidenceReadRow {
  owner_account_id: string
  object_key: string
  content_type: string
  scan_state: EvidenceScanState
}

@Injectable()
export class ServicesEvidenceService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async beginUpload(input: ServiceEvidenceUploadInput): Promise<ServiceEvidenceUploadView> {
    this.assertDeclaredFile(input)
    this.requireStorage()

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await transaction.query<EngagementRow>(
            `select id, professional_account_id
               from services.engagements
              where id = $1
                and (client_account_id = $2 or professional_account_id = $2)`,
            [input.engagementId, input.accountId],
          )
          const row = engagement.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          if (row.professional_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the engagement professional can upload delivery evidence.",
              403,
            )
          }

          const access = await loadAccessContext(transaction.client, {
            accountId: input.accountId,
            userId: input.userId,
            audience: input.context.audience,
            environment: input.context.environment,
          })
          const decision = evaluateCapability(access, "services.engagement.deliver")
          if (!decision.allowed) capabilityDenied(decision, EVIDENCE_MESSAGES)

          const objectKey = `services/${input.engagementId}/${input.accountId}/${randomUUID()}`
          const inserted = await transaction.query<{ id: string }>(
            `insert into services.evidence_references
               (owner_account_id, bucket, object_key, content_type, size_bytes, sha256)
             values ($1, 'private-documents', $2, $3, $4, $5)
             returning id`,
            [
              input.accountId,
              objectKey,
              input.contentType.trim().toLowerCase(),
              input.sizeBytes,
              input.sha256,
            ],
          )
          const evidenceId = inserted.rows[0]?.id
          if (!evidenceId) {
            throw new ApiError(
              "INTERNAL_ERROR",
              "The evidence reference could not be created.",
              500,
            )
          }

          const upload = this.storage.presignUpload({
            key: objectKey,
            contentType: input.contentType.trim().toLowerCase(),
            expiresIn: SERVICE_EVIDENCE_UPLOAD_TTL_SECONDS,
          })

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "services.evidence_upload_granted",
            targetType: "service_evidence",
            targetId: evidenceId,
            afterSummary: {
              engagementId: input.engagementId,
              contentType: input.contentType.trim().toLowerCase(),
              sizeBytes: input.sizeBytes,
              scanState: "PENDING",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return {
            evidenceId,
            uploadUrl: upload.url,
            headers: upload.headers,
            expiresAt: upload.expiresAt,
            scanState: "PENDING" as const,
          }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async signedRead(input: ServiceEvidenceReadInput): Promise<ServiceEvidenceReadView> {
    this.requireStorage()

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<EvidenceReadRow>(
            `select owner_account_id, object_key, content_type, scan_state
               from services.evidence_read_for_participant($1, $2)`,
            [input.engagementId, input.evidenceId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
          }
          if (row.scan_state !== "CLEAN") {
            throw new ApiError(
              "CONFLICT",
              "Evidence is not available until its scan is clean.",
              409,
            )
          }

          const download = this.storage.presignDownload({
            key: row.object_key,
            expiresIn: SERVICE_EVIDENCE_READ_TTL_SECONDS,
            contentType: row.content_type.trim().toLowerCase(),
            contentDisposition: "attachment",
          })

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "services.evidence_read_granted",
            targetType: "service_evidence",
            targetId: input.evidenceId,
            afterSummary: {
              engagementId: input.engagementId,
              scanState: row.scan_state,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return { url: download.url, expiresAt: download.expiresAt }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private assertDeclaredFile(input: {
    readonly contentType: string
    readonly sizeBytes: number
    readonly sha256: string
  }): void {
    validateServiceEvidenceFile(input)
  }

  private requireStorage(): void {
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
  }
}
