import type { OutboxLogger } from "./outbox"

/**
 * Scheduled cleanup for expired shared rate-limit buckets (EP-02 M-02).
 *
 * Runs a bounded, non-blocking prune on its own interval so rate-limit state
 * cannot grow without bound and normal request paths never perform bulk
 * deletion. Failures are logged and retried on the next interval.
 */
export const RATE_LIMIT_CLEANUP_INTERVAL_MS = 5 * 60 * 1_000
export const RATE_LIMIT_CLEANUP_BATCH_SIZE = 1_000
export const RATE_LIMIT_CLEANUP_MAX_BATCHES_PER_RUN = 10

export interface RateLimitCleanupRunner {
  prune(limit: number): Promise<number>
}

export interface RateLimitCleanupWorkerOptions {
  readonly intervalMs: number
  readonly batchSize: number
  readonly logger: OutboxLogger
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown rate-limit cleanup failure"
}

export class RateLimitCleanupWorker {
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<number> | undefined
  private stopping = false

  constructor(
    private readonly repository: RateLimitCleanupRunner,
    private readonly options: RateLimitCleanupWorkerOptions,
  ) {}

  async runOnce(): Promise<number> {
    let total = 0
    for (let batch = 0; batch < RATE_LIMIT_CLEANUP_MAX_BATCHES_PER_RUN; batch += 1) {
      const deleted = await this.repository.prune(this.options.batchSize)
      total += deleted
      if (deleted < this.options.batchSize) break
    }
    if (total > 0) {
      this.options.logger.info({
        message: "rate-limit buckets pruned",
        deleted: total,
      })
    }
    return total
  }

  start(): void {
    if (this.timer || this.inFlight) return
    this.stopping = false
    this.schedule(this.options.intervalMs)
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.tick()
    }, delayMs)
  }

  private async tick(): Promise<void> {
    if (this.stopping) return
    this.inFlight = this.runOnce()
    try {
      await this.inFlight
    } catch (error) {
      this.options.logger.error({
        message: "rate-limit bucket cleanup failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(this.options.intervalMs)
  }

  async stop(): Promise<void> {
    this.stopping = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.inFlight) await this.inFlight.catch(() => undefined)
  }
}
