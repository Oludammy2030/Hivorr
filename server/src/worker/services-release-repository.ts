import type { Pool } from "pg"

/**
 * Due-milestone lookup for the BD-D03 auto-release loop (EP-03-030).
 *
 * The query is a worker-only security-definer function: it returns only the
 * milestone/engagement identifiers needed to re-check eligibility under lock
 * inside the release transaction. The worker holds no broad finance read.
 */
export interface DueMilestoneRelease {
  readonly milestoneId: string
  readonly engagementId: string
  readonly clientAccountId: string
  readonly professionalAccountId: string
  readonly amount: string
  readonly currency: string
  readonly milestoneStatus: string
  readonly submittedAt: string | null
}

interface DueMilestoneRow {
  milestone_id: string
  engagement_id: string
  client_account_id: string
  professional_account_id: string
  amount: string | number
  currency: string
  milestone_status: string
  submitted_at: string | Date | null
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

export class ServicesReleaseRepository {
  constructor(private readonly pool: Pool) {}

  async listDue(limit: number): Promise<readonly DueMilestoneRelease[]> {
    const result = await this.pool.query<DueMilestoneRow>(
      `select milestone_id, engagement_id, client_account_id, professional_account_id,
              amount, currency, milestone_status, submitted_at
         from services.due_milestone_releases($1)`,
      [limit],
    )
    return result.rows.map((row) => ({
      milestoneId: row.milestone_id,
      engagementId: row.engagement_id,
      clientAccountId: row.client_account_id,
      professionalAccountId: row.professional_account_id,
      amount: String(row.amount),
      currency: row.currency,
      milestoneStatus: row.milestone_status,
      submittedAt: toIso(row.submitted_at),
    }))
  }

  async finish(input: {
    readonly milestoneId: string
    readonly succeeded: boolean
    readonly reasonCode: string
    readonly retryBaseMs: number
  }): Promise<boolean> {
    const result = await this.pool.query<{ finished: boolean }>(
      `select services.record_milestone_auto_release_attempt(
         $1::uuid, $2, $3, $4
       ) as finished`,
      [input.milestoneId, input.succeeded, input.reasonCode, input.retryBaseMs],
    )
    return result.rows[0]?.finished === true
  }
}
