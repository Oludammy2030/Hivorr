import type { Pool } from "pg"

/**
 * Worker-only access for pruning expired shared rate-limit buckets (EP-02
 * M-02). The worker holds no direct table grant; the security-definer function
 * deletes a bounded batch using SKIP LOCKED.
 */
export class RateLimitCleanupRepository {
  constructor(private readonly pool: Pool) {}

  async prune(limit: number): Promise<number> {
    const result = await this.pool.query<{ deleted: number }>(
      "select platform.prune_rate_limit_buckets($1) as deleted",
      [limit],
    )
    return Number(result.rows[0]?.deleted ?? 0)
  }
}
