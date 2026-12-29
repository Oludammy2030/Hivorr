import type { Pool } from "pg"

export type EngineeringReleaseEvidenceType =
  | "staging_verification"
  | "release_candidate"
  | "founder_approval"
  | "production_deployment"

export type EngineeringReleaseEnvironment = "staging" | "production" | "release"

export interface EngineeringReleaseEvidenceDraft {
  readonly repository: string
  readonly releaseSha: string
  readonly environment: EngineeringReleaseEnvironment
  readonly evidenceType: EngineeringReleaseEvidenceType
  readonly sourceId: string
  readonly fingerprint: string
  readonly status: string
  readonly title: string
  readonly summary: string
  readonly url: string | null
  readonly occurredAt: string
  readonly payload: Record<string, unknown>
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "23505"
  )
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

/**
 * Durable worker access for Phase 4 read-only GitHub release evidence.
 *
 * The worker can claim the evidence job lease and append immutable bounded
 * snapshots. It cannot update or delete evidence rows, and holds no GitHub
 * write authority.
 */
export class EngineeringReleaseEvidenceRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claimJob(): Promise<boolean> {
    const result = await this.pool.query(
      `insert into engineering.job_leases
         (job_key, next_run_at, lease_owner, lease_until, updated_at)
       values ('engineering_release_evidence', now(), $1,
               now() + ($2 * interval '1 millisecond'), now())
       on conflict (job_key) do update
         set lease_owner = excluded.lease_owner,
             lease_until = excluded.lease_until,
             updated_at = now()
       where (engineering.job_leases.lease_until is null
              or engineering.job_leases.lease_until <= now())
         and engineering.job_leases.next_run_at <= now()
       returning job_key`,
      [this.workerId, this.leaseMs],
    )
    return result.rowCount === 1
  }

  async completeJob(
    status: "succeeded" | "failed",
    nextRunAt: Date,
    errorCode: string | null,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `update engineering.job_leases
          set lease_owner = null,
              lease_until = null,
              next_run_at = $2,
              last_run_at = now(),
              last_status = $1,
              last_error_code = $3,
              updated_at = now()
        where job_key = 'engineering_release_evidence'
          and lease_owner = $4`,
      [status, nextRunAt.toISOString(), errorCode, this.workerId],
    )
    return result.rowCount === 1
  }

  async insertEvidence(drafts: readonly EngineeringReleaseEvidenceDraft[]): Promise<number> {
    let inserted = 0
    for (const batch of chunks(drafts, 200)) {
      const records = batch.map((draft) => ({
        repository: draft.repository,
        release_sha: draft.releaseSha,
        environment: draft.environment,
        evidence_type: draft.evidenceType,
        source_id: draft.sourceId,
        fingerprint: draft.fingerprint,
        status: draft.status,
        title: draft.title,
        summary: draft.summary,
        url: draft.url,
        occurred_at: draft.occurredAt,
        payload: draft.payload,
      }))
      try {
        const result = await this.pool.query(
          `insert into engineering.release_evidence
             (repository, release_sha, environment, evidence_type, source_id,
              fingerprint, status, title, summary, url, occurred_at, payload)
           select x.repository, x.release_sha, x.environment, x.evidence_type,
                  x.source_id, x.fingerprint, x.status, x.title, x.summary,
                  x.url, x.occurred_at, x.payload
             from jsonb_to_recordset($1::jsonb) as x(
               repository text, release_sha text, environment text,
               evidence_type text, source_id text, fingerprint text,
               status text, title text, summary text, url text,
               occurred_at timestamptz, payload jsonb
             )`,
          [JSON.stringify(records)],
        )
        inserted += result.rowCount ?? 0
        continue
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
      }
      for (const record of records) {
        try {
          const result = await this.pool.query(
            `insert into engineering.release_evidence
               (repository, release_sha, environment, evidence_type, source_id,
                fingerprint, status, title, summary, url, occurred_at, payload)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
            [
              record.repository,
              record.release_sha,
              record.environment,
              record.evidence_type,
              record.source_id,
              record.fingerprint,
              record.status,
              record.title,
              record.summary,
              record.url,
              record.occurred_at,
              JSON.stringify(record.payload),
            ],
          )
          inserted += result.rowCount ?? 0
        } catch (error) {
          if (!isUniqueViolation(error)) throw error
        }
      }
    }
    return inserted
  }
}
