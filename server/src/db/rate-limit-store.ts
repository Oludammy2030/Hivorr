import { createHash } from "node:crypto"

import type { Pool } from "pg"

import { ApiError } from "../common/errors"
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
 * multi-instance deployment observes one counter per scoped key. Keys are
 * SHA-256 hashed before storage so raw emails/IPs are not persisted in the
 * bucket table and arbitrary key lengths stay bounded. Store failures map to
 * a fail-closed 503; there is no silent per-process fallback once configured.
 */
export class PostgresRateLimitStore implements RateLimitStore {
  constructor(private readonly pool: Pool) {}

  async consume(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
    const bucketKey = createHash("sha256").update(key).digest("hex")
    let result
    try {
      result = await this.pool.query<RateLimitRow>(
        `select allowed, retry_after_seconds, remaining
           from platform.consume_rate_limit($1, $2, $3)`,
        [bucketKey, options.windowMs, options.max],
      )
    } catch {
      throw new ApiError(
        "SERVICE_UNAVAILABLE",
        "The shared rate limit store is temporarily unavailable.",
        503,
      )
    }
    const row = result.rows[0]
    if (!row) {
      throw new ApiError(
        "SERVICE_UNAVAILABLE",
        "The shared rate limit store returned no decision.",
        503,
      )
    }
    return {
      allowed: row.allowed === true,
      retryAfterSeconds: Number(row.retry_after_seconds),
      remaining: Number(row.remaining),
    }
  }
}
