import type { Pool } from "pg"

import type { RateLimitOptions, RateLimitResult, RateLimitStore } from "../common/rate-limiter"

interface RateLimitRow {
  allowed: boolean
  retry_after_seconds: number
  remaining: number
}

/**
 * PostgreSQL-backed shared fixed-window rate-limit store (EP-02 M-02).
 *
 * Every API instance calls the same atomic security-definer function, so a
 * multi-instance deployment observes one counter per key. Store failures
 * propagate to the caller (fail closed); there is no silent per-process
 * fallback once the shared store is configured.
 */
export class PostgresRateLimitStore implements RateLimitStore {
  constructor(private readonly pool: Pool) {}

  async consume(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
    const result = await this.pool.query<RateLimitRow>(
      `select allowed, retry_after_seconds, remaining
         from platform.consume_rate_limit($1, $2, $3)`,
      [key, options.windowMs, options.max],
    )
    const row = result.rows[0]
    if (!row) {
      throw new Error("The shared rate limit store returned no result.")
    }
    return {
      allowed: row.allowed === true,
      retryAfterSeconds: Number(row.retry_after_seconds),
      remaining: Number(row.remaining),
    }
  }
}
