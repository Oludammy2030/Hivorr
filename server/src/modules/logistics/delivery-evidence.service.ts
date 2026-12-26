import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import {
  PROOF_OF_DELIVERY_MAX_FILES,
  PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS,
  proofOfDeliveryEvidenceSchema,
  proofOfDeliveryViewSchema,
  type EvidenceScanState,
  type ProofOfDeliveryView,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import type { LogisticsActor } from "./actor"
import { validateProofOfDeliveryFile } from "./domain/delivery"
import { isUuid } from "./domain/logistics"
import { mapLogisticsError } from "./errors"

export const PROOF_OF_DELIVERY_UPLOAD_TTL_SECONDS = 600
export const PROOF_OF_DELIVERY_READ_TTL_SECONDS = 300
export const MAX_PROOF_OF_DELIVERY_FILES = PROOF_OF_DELIVERY_MAX_FILES

export const LOGISTICS_DELIVERY_EVIDENCE_AUDIT_ACTIONS = {
  uploadGranted: "logistics.proof_of_delivery_upload_granted",
  readGranted: "logistics.proof_of_delivery_read_granted",
} as const

interface DeliveryParticipantRow {
  id: string
  requester_account_id: string
  provider_account_id: string
  status: string
  proof_note: string | null
  proof_recorded_at: string | Date | null
}

interface EvidenceRow {
  id: string
  delivery_id: string
  uploader_account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  scan_state: EvidenceScanState
}

export interface ProofOfDeliveryUploadInput extends LogisticsActor {
  readonly deliveryId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface ProofOfDeliveryReadInput extends LogisticsActor {
  readonly deliveryId: string
  readonly evidenceId: string
}

export interface ProofOfDeliveryViewInput extends LogisticsActor {
  readonly deliveryId: string
}

export interface ProofOfDeliveryUploadView {
  readonly evidenceId: string
  readonly uploadUrl: string
  readonly headers: Readonly<Record<string, string>>
  readonly expiresAt: string
  readonly scanState: "PENDING"
}

export interface ProofOfDeliveryReadView {
  readonly url: string
  readonly expiresAt: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function deliveryNotFound(): never {
  throw new ApiError("NOT_FOUND", "The delivery was not found.", 404)
}

function evidenceNotFound(): never {
  throw new ApiError("NOT_FOUND", "Proof of delivery evidence was not found.", 404)
}

/**
 * Private proof-of-delivery evidence upload, metadata view and signed audited
 * read (EP-04-021). Mirrors the existing private-documents evidence controls:
 * metadata only in the database, pre-signed upload, asynchronous malware scan,
 * CLEAN-only signed reads and audit on every grant. No object key, bucket URL
 * or file bytes are ever projected.
 */
@Injectable()
export class LogisticsDeliveryEvidenceService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async beginUpload(input: ProofOfDeliveryUploadInput): Promise<ProofOfDeliveryUploadView> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      const file = validateProofOfDeliveryFile({
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
      })
      this.requireStorage()
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const participant = await this.loadParticipantDelivery(
            transaction,
            deliveryId,
            input.accountId,
          )
          if (!participant) return deliveryNotFound()
          if (participant.provider_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the assigned rider can upload proof of delivery.",
              403,
            )
          }
          const capability = await this.assertCompleteCapability(transaction, input)
          const delivery = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
          if (
            delivery.status === "DELIVERED" ||
            delivery.status === "FAILED" ||
            delivery.status === "CANCELLED"
          ) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Proof of delivery cannot be added after the delivery is closed.",
              409,
            )
          }
          const totalAttempts = await transaction.query<{ count: number }>(
            `select count(*)::int as count
               from logistics.delivery_evidence
              where delivery_id = $1
                and content_type in ('image/jpeg', 'image/png')`,
            [deliveryId],
          )
          if ((totalAttempts.rows[0]?.count ?? 0) >= PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS) {
            throw new ApiError(
              "VALIDATION_FAILED",
              `At most ${PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS} proof-of-delivery upload attempts are allowed per delivery.`,
              400,
            )
          }
          const count = await transaction.query<{ count: number }>(
            `select count(*)::int as count
               from logistics.delivery_evidence
              where delivery_id = $1
                and content_type in ('image/jpeg', 'image/png')
                and scan_state in ('PENDING', 'CLEAN')`,
            [deliveryId],
          )
          if ((count.rows[0]?.count ?? 0) >= MAX_PROOF_OF_DELIVERY_FILES) {
            throw new ApiError(
              "VALIDATION_FAILED",
              `At most ${MAX_PROOF_OF_DELIVERY_FILES} active or clean proof-of-delivery photos are allowed per delivery.`,
              400,
            )
          }
          const objectKey = `logistics/${deliveryId}/${input.accountId}/${randomUUID()}`
          const inserted = await transaction.query<{ id: string }>(
            `insert into logistics.delivery_evidence
               (delivery_id, uploader_account_id, bucket, object_key,
                content_type, size_bytes, sha256)
             values ($1, $2, 'private-documents', $3, $4, $5, $6)
             returning id`,
            [deliveryId, input.accountId, objectKey, file.contentType, file.sizeBytes, file.sha256],
          )
          const evidenceId = inserted.rows[0]?.id
          if (!evidenceId) {
            throw new ApiError(
              "INTERNAL_ERROR",
              "The proof-of-delivery reference could not be created.",
              500,
            )
          }
          const upload = this.storage.presignUpload({
            key: objectKey,
            contentType: file.contentType,
            expiresIn: PROOF_OF_DELIVERY_UPLOAD_TTL_SECONDS,
          })
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: LOGISTICS_DELIVERY_EVIDENCE_AUDIT_ACTIONS.uploadGranted,
            targetType: "delivery_evidence",
            targetId: evidenceId,
            afterSummary: {
              deliveryId,
              contentType: file.contentType,
              sizeBytes: file.sizeBytes,
              scanState: "PENDING",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            ...(capability === undefined ? {} : { capability }),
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
      mapLogisticsError(error)
    }
  }

  async signedRead(input: ProofOfDeliveryReadInput): Promise<ProofOfDeliveryReadView> {
    const deliveryId = input.deliveryId.trim()
    const evidenceId = input.evidenceId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    if (!isUuid(evidenceId)) evidenceNotFound()
    try {
      this.requireStorage()
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const delivery = await this.loadParticipantDelivery(
            transaction,
            deliveryId,
            input.accountId,
          )
          if (!delivery) return deliveryNotFound()
          const result = await transaction.query<EvidenceRow>(
            `select id, delivery_id, uploader_account_id, object_key,
                    content_type, size_bytes, sha256, scan_state
               from logistics.delivery_evidence
              where id = $1
                and delivery_id = $2
                and content_type in ('image/jpeg', 'image/png')`,
            [evidenceId, deliveryId],
          )
          const row = result.rows[0]
          if (!row) return evidenceNotFound()
          if (row.scan_state !== "CLEAN") {
            throw new ApiError(
              "CONFLICT",
              "Evidence is not available until its scan is clean.",
              409,
            )
          }
          const download = this.storage.presignDownload({
            key: row.object_key,
            expiresIn: PROOF_OF_DELIVERY_READ_TTL_SECONDS,
            contentType: row.content_type,
            contentDisposition: "attachment",
          })
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: LOGISTICS_DELIVERY_EVIDENCE_AUDIT_ACTIONS.readGranted,
            targetType: "delivery_evidence",
            targetId: row.id,
            afterSummary: {
              deliveryId,
              scanState: "CLEAN",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          return { url: download.url, expiresAt: download.expiresAt }
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async getProofView(input: ProofOfDeliveryViewInput): Promise<ProofOfDeliveryView> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const delivery = await this.loadParticipantDelivery(
            transaction,
            deliveryId,
            input.accountId,
          )
          if (!delivery) return deliveryNotFound()
          const result = await transaction.query<EvidenceRow>(
            `select id, delivery_id, uploader_account_id, object_key,
                    content_type, size_bytes, sha256, scan_state
               from logistics.delivery_evidence
              where delivery_id = $1
                and content_type in ('image/jpeg', 'image/png')
              order by uploaded_at asc, id asc`,
            [deliveryId],
          )
          const evidence = result.rows.map((row) =>
            proofOfDeliveryEvidenceSchema.parse({
              evidenceId: row.id,
              contentType: row.content_type,
              sizeBytes: Number(row.size_bytes),
              sha256: row.sha256,
              scanState: row.scan_state,
            }),
          )
          return proofOfDeliveryViewSchema.parse({
            deliveryId,
            note: delivery.proof_note,
            evidence,
            recordedAt: toIsoNullable(delivery.proof_recorded_at),
          })
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private async loadParticipantDelivery(
    transaction: TransactionContext,
    deliveryId: string,
    accountId: string,
  ): Promise<DeliveryParticipantRow | null> {
    const result = await transaction.query<DeliveryParticipantRow>(
      `select id, requester_account_id, provider_account_id, status,
              proof_note, proof_recorded_at
         from logistics.deliveries
        where id = $1
          and (requester_account_id = $2 or provider_account_id = $2)`,
      [deliveryId, accountId],
    )
    return result.rows[0] ?? null
  }

  private async lockRiderDelivery(
    transaction: TransactionContext,
    deliveryId: string,
    providerAccountId: string,
  ): Promise<DeliveryParticipantRow> {
    const result = await transaction.query<DeliveryParticipantRow>(
      `select id, requester_account_id, provider_account_id, status,
              proof_note, proof_recorded_at
         from logistics.deliveries
        where id = $1 and provider_account_id = $2
        for update`,
      [deliveryId, providerAccountId],
    )
    const row = result.rows[0]
    if (!row) return deliveryNotFound()
    return row
  }

  private async assertCompleteCapability(
    transaction: TransactionContext,
    input: LogisticsActor,
  ): Promise<string | undefined> {
    const access = await loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
    const decision = evaluateCapability(access, "logistics.delivery.complete")
    if (decision.allowed) return "logistics.delivery.complete"
    if (decision.reason === "ACTIVITY_INACTIVE") {
      const lanesAccess: AccessContext = {
        ...access,
        activities: [...(access.activities ?? []), "logistics.provide"],
      }
      const laneDecision = evaluateCapability(lanesAccess, "logistics.delivery.complete")
      if (laneDecision.allowed) return undefined
      if (laneDecision.reason === "VERIFICATION_REQUIRED") {
        throw new ApiError(
          "VERIFICATION_REQUIRED",
          "Identity and logistics verification must be approved to upload proof of delivery.",
          403,
        )
      }
    }
    if (decision.reason === "VERIFICATION_REQUIRED") {
      throw new ApiError(
        "VERIFICATION_REQUIRED",
        "Identity and logistics verification must be approved to upload proof of delivery.",
        403,
      )
    }
    throw new ApiError("FORBIDDEN", "You do not have permission to upload proof of delivery.", 403)
  }

  private requireStorage(): void {
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
  }
}
