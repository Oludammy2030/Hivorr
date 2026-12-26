import type { Pool } from "pg"

/**
 * Worker queue access for the EP-04 48-hour auto-release loop.
 *
 * Both queries are security-definer functions granted only to the worker role:
 * the claim leases due settlement rows and persists the attempt count, and the
 * finish function releases the lease only for its current holder and either
 * clears backoff (released/skip) or persists exponential retry backoff.
 * No market/errands table is read directly by this repository.
 */
export interface DueAutoRelease {
  readonly activityId: "market.buy" | "errands.request"
  readonly activityRef: string
  readonly buyerAccountId: string
  readonly deliveredAt: string
  readonly attemptNumber: number
}

interface DueAutoReleaseRow {
  activity_id: string
  activity_ref: string
  buyer_account_id: string
  delivered_at: string | Date
  attempt_number: number
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

export class AutoReleaseRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claim(limit: number): Promise<readonly DueAutoRelease[]> {
    const result = await this.pool.query<DueAutoReleaseRow>(
      `select activity_id, activity_ref, buyer_account_id, delivered_at, attempt_number
         from finance.claim_due_auto_releases($1, $2, $3)`,
      [this.workerId, limit, this.leaseMs],
    )
    return result.rows.map((row) => ({
      activityId: row.activity_id === "market.buy" ? "market.buy" : "errands.request",
      activityRef: row.activity_ref,
      buyerAccountId: row.buyer_account_id,
      deliveredAt: toIso(row.delivered_at),
      attemptNumber: Number(row.attempt_number),
    }))
  }

  async finish(input: {
    readonly activityId: string
    readonly activityRef: string
    readonly succeeded: boolean
    readonly reasonCode: string
    readonly retryBaseMs: number
  }): Promise<boolean> {
    const result = await this.pool.query<{ finished: boolean }>(
      `select finance.finish_auto_release_attempt(
         $1, $2::uuid, $3, $4, $5, $6
       ) as finished`,
      [
        input.activityId,
        input.activityRef,
        this.workerId,
        input.succeeded,
        input.reasonCode,
        input.retryBaseMs,
      ],
    )
    return result.rows[0]?.finished === true
  }
}
