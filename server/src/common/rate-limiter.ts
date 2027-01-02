export interface RateLimitOptions {
  readonly windowMs: number
  readonly max: number
}

export interface RateLimitResult {
  readonly allowed: boolean
  readonly retryAfterSeconds: number
  readonly remaining: number
}

export interface RateLimitStore {
  consume(key: string, options: RateLimitOptions): Promise<RateLimitResult>
}

interface Bucket {
  count: number
  resetAt: number
}

let activeStore: RateLimitStore | null = null

/**
 * Installs (or clears) the process-wide shared rate-limit store. The API
 * bootstrap configures the Postgres-backed store so every API instance shares
 * one fixed-window counter (EP-02 M-02); tests and tools that do not bootstrap
 * the application use the in-memory implementation.
 */
export function setRateLimitStore(store: RateLimitStore | null): void {
  activeStore = store
}

export function getRateLimitStore(): RateLimitStore | null {
  return activeStore
}

/**
 * Fixed-window limiter for abuse controls (EP-01-042, EP-02 M-02).
 *
 * When a shared store is configured (the API bootstrap installs the Postgres
 * store), `check` delegates every window decision to that store. Otherwise it
 * falls back to the bounded in-memory map for unit tests and non-server tools.
 * The in-memory map is pruned opportunistically so many identifiers cannot
 * grow it without bound.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>()
  private readonly scope: string
  private readonly maxBuckets: number
  private readonly store: RateLimitStore | undefined

  /**
   * `scope` namespaces the limiter's buckets. It must be stable per endpoint
   * owner across API instances (for example rate:market.orders or
   * rate:identity) so shared-store counters remain isolated between
   * controllers while matching the same controller on different instances.
   */
  constructor(scope: string, maxBuckets = 10_000, store?: RateLimitStore) {
    this.scope = scope
    this.maxBuckets = maxBuckets
    this.store = store
  }

  async check(key: string, options: RateLimitOptions, now = Date.now()): Promise<RateLimitResult> {
    const scopedKey = `${this.scope}:${key}`
    const store = this.store ?? activeStore
    if (store) return store.consume(scopedKey, options)

    const existing = this.buckets.get(scopedKey)
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(scopedKey, {
        count: 1,
        resetAt: now + Math.max(1, options.windowMs),
      })
      this.prune(now)
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remaining: Math.max(0, options.max - 1),
      }
    }

    if (existing.count >= options.max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1_000)),
        remaining: 0,
      }
    }

    existing.count += 1
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, options.max - existing.count),
    }
  }

  /** Clears only this limiter's in-memory buckets; shared-store buckets expire normally. */
  reset(): void {
    this.buckets.clear()
  }

  private prune(now: number): void {
    if (this.buckets.size <= this.maxBuckets) return
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key)
    }
  }
}
