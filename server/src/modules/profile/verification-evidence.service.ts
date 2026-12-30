import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import {
  evidenceDocKindSchema,
  isVerificationLane,
  type EvidenceScanState,
  type VerificationLane,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { appendAudit } from "../platform"
import { EVIDENCE_CONTENT_TYPES, isAllowedEvidenceContentType } from "./domain/evidence"
import type { ActivityContext } from "./profile.service"

/**
 * Evidence upload and private read (EP-02-012).
 *
 * The API never handles bytes. It validates the declared file, records a
 * `PENDING` reference, and issues a pre-signed `PUT` scoped to one key and one
 * content type. A read is a short-lived pre-signed `GET`, and issuing it is the
 * audited access event — the bucket cannot report the actual download.
 */

export const MAX_EVIDENCE_BYTES = 25 * 1024 * 1024
export const MAX_EVIDENCE_PER_SUBMISSION = 20
export const UPLOAD_URL_TTL_SECONDS = 600
export const DOWNLOAD_URL_TTL_SECONDS = 300

const CONTENT_TYPE = /^[a-z0-9][a-z0-9.+-]{0,60}\/[a-z0-9][a-z0-9.+-]{0,60}$/i
const SHA256 = /^[a-f0-9]{64}$/

export interface EvidenceInput {
  readonly accountId: string
  readonly userId: string
  readonly lane: string
  readonly context: ActivityContext
}

export interface EvidenceUploadView {
  readonly evidenceId: string
  readonly uploadUrl: string
  readonly headers: Readonly<Record<string, string>>
  readonly expiresAt: string
  readonly scanState: EvidenceScanState
}

export interface EvidenceReadView {
  readonly url: string
  readonly expiresAt: string
}

function assertLane(value: string): VerificationLane {
  if (!isVerificationLane(value)) {
    throw new ApiError("VALIDATION_FAILED", "The verification lane is not valid.", 400)
  }
  return value
}

@Injectable()
export class VerificationEvidenceService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async beginUpload(
    input: EvidenceInput & {
      readonly contentType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly docKind?: string
    },
  ): Promise<EvidenceUploadView> {
    const lane = assertLane(input.lane)
    const docKind = evidenceDocKindSchema.safeParse(input.docKind ?? "supporting")
    if (!docKind.success) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "The document kind is not one this lane accepts.",
        400,
      )
    }
    this.assertDeclaredFile(input)
    this.requireStorage()

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const submission = await transaction.query<{ id: string }>(
          `select id from profile.verification_submissions
            where account_id = $1 and lane = $2 and state = 'DRAFT'
            for update`,
          [input.accountId, lane],
        )
        const submissionId = submission.rows[0]?.id
        if (!submissionId) {
          throw new ApiError("CONFLICT", "Start an attempt before attaching evidence.", 409)
        }

        const count = await transaction.query<{ count: number }>(
          `select count(*)::int as count from profile.verification_evidence
            where submission_id = $1`,
          [submissionId],
        )
        if ((count.rows[0]?.count ?? 0) >= MAX_EVIDENCE_PER_SUBMISSION) {
          throw new ApiError(
            "VALIDATION_FAILED",
            `An attempt accepts at most ${MAX_EVIDENCE_PER_SUBMISSION} files.`,
            400,
          )
        }

        const objectKey = `verification/${input.accountId}/${submissionId}/${randomUUID()}`
        const inserted = await transaction.query<{ id: string }>(
          `insert into profile.verification_evidence
             (submission_id, account_id, object_key, doc_kind, content_type, size_bytes, sha256)
           values ($1, $2, $3, $4, $5, $6, $7)
           returning id`,
          [
            submissionId,
            input.accountId,
            objectKey,
            input.docKind ?? "supporting",
            input.contentType,
            input.sizeBytes,
            input.sha256,
          ],
        )
        const evidenceId = inserted.rows[0]?.id
        if (!evidenceId) {
          throw new ApiError("INTERNAL_ERROR", "The evidence reference could not be created.", 500)
        }

        const upload = this.storage.presignUpload({
          key: objectKey,
          contentType: input.contentType,
          expiresIn: UPLOAD_URL_TTL_SECONDS,
        })

        await appendAudit(transaction.client, {
          actorType: "user",
          actorId: input.userId,
          actorAudience: input.context.audience,
          environment: input.context.environment,
          action: "verification.evidence_upload_granted",
          targetType: "verification_evidence",
          targetId: evidenceId,
          afterSummary: {
            lane,
            contentType: input.contentType,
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
  }

  async signedRead(
    input: EvidenceInput & { readonly evidenceId: string },
  ): Promise<EvidenceReadView> {
    const lane = assertLane(input.lane)
    this.requireStorage()

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<{
          id: string
          object_key: string
          content_type: string
          scan_state: string
        }>(
          `select e.id, e.object_key, e.content_type, e.scan_state
             from profile.verification_evidence e
             join profile.verification_submissions s on s.id = e.submission_id
            where e.id = $1 and e.account_id = $2 and s.lane = $3`,
          [input.evidenceId, input.accountId, lane],
        )
        const row = result.rows[0]
        if (!row) {
          throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
        }

        const download = this.storage.presignDownload({
          key: row.object_key,
          expiresIn: DOWNLOAD_URL_TTL_SECONDS,
          contentType: row.content_type.trim().toLowerCase(),
          contentDisposition: "attachment",
        })

        await appendAudit(transaction.client, {
          actorType: "user",
          actorId: input.userId,
          actorAudience: input.context.audience,
          environment: input.context.environment,
          action: "verification.evidence_read_granted",
          targetType: "verification_evidence",
          targetId: row.id,
          afterSummary: { lane, scanState: row.scan_state },
          ip: input.context.ip,
          userAgent: input.context.userAgent,
          correlationId: input.context.correlationId,
        })

        return { url: download.url, expiresAt: download.expiresAt }
      },
    )
  }

  private assertDeclaredFile(input: {
    readonly contentType: string
    readonly sizeBytes: number
    readonly sha256: string
  }): void {
    if (!CONTENT_TYPE.test(input.contentType.trim())) {
      throw new ApiError("VALIDATION_FAILED", "The evidence content type is not a media type.", 400)
    }
    if (!isAllowedEvidenceContentType(input.contentType)) {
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
  }

  private requireStorage(): void {
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
  }
}
