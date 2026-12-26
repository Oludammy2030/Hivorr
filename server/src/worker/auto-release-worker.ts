import {
  autoReleaseCompletionReason,
  classifyAutoReleaseResult,
} from "../modules/finance/auto-release.service"
import type { OutboxLogger } from "./outbox"
import type { AutoReleaseRepository, DueAutoRelease } from "./auto-release-repository"

/**
 * Scheduled 48-hour auto-release loop (EP-04-033, D-04-06/D-04-10).
 *
 * The due claim is a lease hint; each release runner re-reads the locked
 * activity/settlement and revalidates delivered state, open dispute, payee
 * eligibility and configuration inside its own transaction. Successful and
 * permanently skipped rows finish the lease; denied/failed rows receive a
 * persisted exponential backoff so they cannot starve eligible rows. A lease
 * lost to another worker is logged without corrupting state.
 */
export interface AutoReleaseRunner {
  releaseDue(input: {
    readonly activityId: "market.buy" | "errands.request"
    readonly activityRef: string
    readonly buyerAccountId: string
    readonly environment: string
  }): Promise<{ readonly released: boolean; readonly reasonCode: string | null }>
}

export interface AutoReleaseWorkerOptions {
  readonly intervalMs: number
  readonly batchSize: number
  readonly retryBaseMs: number
  readonly environment: string
  readonly logger: OutboxLogger
}

export interface AutoReleaseTickResult {
  readonly claimed: number
  readonly released: number
  readonly skipped: number
  readonly failed: number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown auto-release failure"
}

export class AutoReleaseWorker {
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<AutoReleaseTickResult> | undefined
  private stopping = false

  constructor(
    private readonly repository: AutoReleaseRepository,
    private readonly runner: AutoReleaseRunner,
    private readonly options: AutoReleaseWorkerOptions,
  ) {}

  async runOnce(): Promise<AutoReleaseTickResult> {
    const claimed = await this.repository.claim(this.options.batchSize)
    let released = 0
    let skipped = 0
    let failed = 0

    for (const candidate of claimed) {
      await this.processCandidate(candidate, {
        onReleased: () => {
          released += 1
        },
        onSkipped: () => {
          skipped += 1
        },
        onFailed: () => {
          failed += 1
        },
      })
    }

    return { claimed: claimed.length, released, skipped, failed }
  }

  private async processCandidate(
    candidate: DueAutoRelease,
    counters: {
      readonly onReleased: () => void
      readonly onSkipped: () => void
      readonly onFailed: () => void
    },
  ): Promise<void> {
    try {
      const result = await this.runner.releaseDue({
        activityId: candidate.activityId,
        activityRef: candidate.activityRef,
        buyerAccountId: candidate.buyerAccountId,
        environment: this.options.environment,
      })
      const outcome = classifyAutoReleaseResult(result)
      const reasonCode = autoReleaseCompletionReason(result, outcome)
      const succeeded = outcome !== "retry"
      const finished = await this.repository.finish({
        activityId: candidate.activityId,
        activityRef: candidate.activityRef,
        succeeded,
        reasonCode,
        retryBaseMs: this.options.retryBaseMs,
      })
      if (!finished) {
        this.options.logger.warn({
          message: "auto-release lease was lost before completion",
          activityId: candidate.activityId,
          activityRef: candidate.activityRef,
        })
      }
      if (outcome === "released") {
        counters.onReleased()
        this.options.logger.info({
          message: "auto-release released",
          activityId: candidate.activityId,
          activityRef: candidate.activityRef,
          reasonCode,
        })
      } else if (outcome === "skip") {
        counters.onSkipped()
      } else {
        counters.onFailed()
        this.options.logger.warn({
          message: "auto-release deferred after denial",
          activityId: candidate.activityId,
          activityRef: candidate.activityRef,
          reasonCode,
        })
      }
    } catch (error) {
      counters.onFailed()
      try {
        await this.repository.finish({
          activityId: candidate.activityId,
          activityRef: candidate.activityRef,
          succeeded: false,
          reasonCode: "RELEASE_ERROR",
          retryBaseMs: this.options.retryBaseMs,
        })
      } catch (finishError) {
        this.options.logger.error({
          message: "auto-release failure could not release the lease",
          activityId: candidate.activityId,
          activityRef: candidate.activityRef,
          error: messageOf(finishError),
        })
      }
      this.options.logger.error({
        message: "auto-release attempt failed",
        activityId: candidate.activityId,
        activityRef: candidate.activityRef,
        error: messageOf(error),
      })
    }
  }

  start(): void {
    if (this.timer || this.inFlight) return
    this.stopping = false
    this.schedule(0)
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
    let released = 0
    try {
      const result = await this.inFlight
      released = result.released
    } catch (error) {
      this.options.logger.error({
        message: "auto-release poll failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(released > 0 ? 0 : this.options.intervalMs)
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
