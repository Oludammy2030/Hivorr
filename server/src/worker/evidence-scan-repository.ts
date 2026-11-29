import type { Pool } from "pg"

import type { EvidenceScanState } from "@hivorr/shared"

/**
 * The scanner's queue (EP-02-012).
 *
 * All three operations are database functions, not table access: the API role
 * holds no UPDATE on `profile.verification_evidence`, and the worker inherits the
 * same rule. The functions own the claim, the lease and the transition, so a bug
 * in this file can decide a file wrongly but cannot rewrite a decided one.
 */

export interface ClaimedEvidence {
  readonly id: string
  readonly submissionId: string
  readonly accountId: string
  readonly objectKey: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly attempts: number
  readonly uploadedAt: string
}

interface ClaimRow {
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

function toClaimed(row: ClaimRow): ClaimedEvidence {
  return {
    id: row.id,
    submissionId: row.submission_id,
    accountId: row.account_id,
    objectKey: row.object_key,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    attempts: row.attempts,
    uploadedAt: row.uploaded_at instanceof Date ? row.uploaded_at.toISOString() : row.uploaded_at,
  }
}

export class EvidenceScanRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claim(limit: number): Promise<readonly ClaimedEvidence[]> {
    const result = await this.pool.query<ClaimRow>(
      "select * from profile.claim_evidence_for_scan($1, $2, $3)",
      [this.workerId, limit, this.leaseMs],
    )
    return result.rows.map(toClaimed)
  }

  async record(
    id: string,
    state: Exclude<EvidenceScanState, "PENDING">,
    detail: string,
  ): Promise<void> {
    await this.pool.query("select profile.record_evidence_scan($1, $2, $3, $4)", [
      id,
      this.workerId,
      state,
      detail,
    ])
  }

  /** Keeps the file pending and retryable after a transient failure. */
  async release(id: string, detail: string): Promise<void> {
    await this.pool.query("select profile.release_evidence_scan($1, $2, $3)", [
      id,
      this.workerId,
      detail,
    ])
  }
}
