import type { Pool } from "pg"

/**
 * Worker-only due lookup for payout request expiry (EP-02 L-02).
 *
 * The worker holds no direct table grant on finance.payout_requests; the
 * security-definer function returns only the identifiers of REQUESTED rows
 * whose expires_at deadline has passed. Each identifier is re-checked under a
 * row lock by finance.expire_payout_request in its own transaction.
 */
export class PayoutExpiryRepository {
  constructor(private readonly pool: Pool) {}

  async listDue(limit: number): Promise<readonly string[]> {
    const result = await this.pool.query<{ request_id: string }>(
      "select request_id from finance.due_payout_request_expiries($1)",
      [limit],
    )
    return result.rows.map((row) => row.request_id)
  }
}
