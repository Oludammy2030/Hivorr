import type { Pool } from "pg"

import type { EvidenceScanState } from "@hivorr/shared"

/**
 * The scanner's queue (EP-02-012, extended to services delivery evidence in
 * EP-03-021).
 *
 * All operations are database functions, not table access: the API role holds
 * no UPDATE on `profile.verification_evidence` or
 * `services.evidence_references`, and the worker inherits the same rule. The
 * functions own the claim, the lease and the transition, so a bug in this file
 * can decide a file wrongly but cannot rewrite a decided one.
 */

export type EvidenceScanSource =
  | "profile"
  | "services"
  | "messaging"
  | "logistics"
  | "admin"
  | "security"

export interface ClaimedEvidence {
  readonly id: string
  readonly submissionId?: string
  readonly accountId: string
  readonly objectKey: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly attempts: number
  readonly uploadedAt: string
  readonly source?: EvidenceScanSource
}

interface ProfileClaimRow {
  id: string
  submission_id: string
  account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

interface ServicesClaimRow {
  id: string
  owner_account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

interface MessagingClaimRow {
  id: string
  owner_account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

interface LogisticsClaimRow {
  id: string
  delivery_id: string
  uploader_account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

interface AdminClaimRow {
  id: string
  account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

interface SecurityClaimRow {
  id: string
  account_id: string
  object_key: string
  content_type: string
  size_bytes: string | number
  sha256: string
  attempts: number
  uploaded_at: string | Date
}

function uploadedIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

const MISSING_SECURITY_SCAN_SOURCE_CODES = new Set(["42883", "42P01", "3F000"])

/**
 * During a rollout where the worker image is deployed before the security
 * migration, the security scan functions do not exist yet. Treat that one
 * source as empty so existing evidence sources keep scanning; once migrated,
 * real errors still surface.
 */
export function isMissingSecurityScanSource(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false
  const code = (error as { code?: unknown }).code
  return typeof code === "string" && MISSING_SECURITY_SCAN_SOURCE_CODES.has(code)
}

function toProfileClaimed(row: ProfileClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    submissionId: row.submission_id,
    accountId: row.account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "profile",
  }
}

function toServicesClaimed(row: ServicesClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    accountId: row.owner_account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "services",
  }
}

function toMessagingClaimed(row: MessagingClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    accountId: row.owner_account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "messaging",
  }
}

function toLogisticsClaimed(row: LogisticsClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    accountId: row.uploader_account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "logistics",
  }
}

function toAdminClaimed(row: AdminClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    accountId: row.account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "admin",
  }
}

function toSecurityClaimed(row: SecurityClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    accountId: row.account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: uploadedIso(row.uploaded_at),
    source: "security",
  }
}

export class EvidenceScanRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claim(limit: number): Promise<readonly ClaimedEvidence[]> {
    const profile = await this.pool.query<ProfileClaimRow>(
      "select * from profile.claim_evidence_for_scan($1, $2, $3)",
      [this.workerId, limit, this.leaseMs],
    )
    const claimed = profile.rows.map(toProfileClaimed)
    if (claimed.length < limit) {
      const services = await this.pool.query<ServicesClaimRow>(
        "select * from services.claim_evidence_for_scan($1, $2, $3)",
        [this.workerId, limit - claimed.length, this.leaseMs],
      )
      claimed.push(...services.rows.map(toServicesClaimed))
    }
    if (claimed.length < limit) {
      const messaging = await this.pool.query<MessagingClaimRow>(
        "select * from messaging.claim_attachments_for_scan($1, $2, $3)",
        [this.workerId, limit - claimed.length, this.leaseMs],
      )
      claimed.push(...messaging.rows.map(toMessagingClaimed))
    }
    if (claimed.length < limit) {
      const logistics = await this.pool.query<LogisticsClaimRow>(
        "select * from logistics.claim_evidence_for_scan($1, $2, $3)",
        [this.workerId, limit - claimed.length, this.leaseMs],
      )
      claimed.push(...logistics.rows.map(toLogisticsClaimed))
    }
    if (claimed.length < limit) {
      const disputeEvidence = await this.pool.query<AdminClaimRow>(
        "select * from admin.claim_dispute_evidence_for_scan($1, $2, $3)",
        [this.workerId, limit - claimed.length, this.leaseMs],
      )
      claimed.push(...disputeEvidence.rows.map(toAdminClaimed))
    }
    if (claimed.length < limit) {
      try {
        const securityEvidence = await this.pool.query<SecurityClaimRow>(
          "select * from security.claim_evidence_for_scan($1, $2, $3)",
          [this.workerId, limit - claimed.length, this.leaseMs],
        )
        claimed.push(...securityEvidence.rows.map(toSecurityClaimed))
      } catch (error) {
        if (!isMissingSecurityScanSource(error)) throw error
      }
    }
    return claimed.sort((left, right) => left.uploadedAt.localeCompare(right.uploadedAt))
  }

  async record(
    id: string,
    state: Exclude<EvidenceScanState, "PENDING">,
    detail: string,
    source: EvidenceScanSource = "profile",
  ): Promise<void> {
    const fn =
      source === "services"
        ? "services.record_evidence_scan"
        : source === "messaging"
          ? "messaging.record_attachment_scan"
          : source === "logistics"
            ? "logistics.record_evidence_scan"
            : source === "admin"
              ? "admin.record_dispute_evidence_scan"
              : source === "security"
                ? "security.record_evidence_scan"
                : "profile.record_evidence_scan"
    await this.pool.query(`select ${fn}($1, $2, $3, $4)`, [id, this.workerId, state, detail])
  }

  /** Keeps the file pending and retryable after a transient failure. */
  async release(id: string, detail: string, source: EvidenceScanSource = "profile"): Promise<void> {
    const fn =
      source === "services"
        ? "services.release_evidence_scan"
        : source === "messaging"
          ? "messaging.release_attachment_scan"
          : source === "logistics"
            ? "logistics.release_evidence_scan"
            : source === "admin"
              ? "admin.release_dispute_evidence_scan"
              : source === "security"
                ? "security.release_evidence_scan"
                : "profile.release_evidence_scan"
    await this.pool.query(`select ${fn}($1, $2, $3)`, [id, this.workerId, detail])
  }
}
