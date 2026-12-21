import type { OutboxLogger } from "./outbox"
import type { ServicesReleaseRepository } from "./services-release-repository"

/**
 * Scheduled BD-D03 auto-release loop (EP-03-030).
 *
 * The due list is a hint. Every milestone is re-read under an advisory lock in
 * its own transaction, so a concurrent client release or another worker sees
 * the released state and does nothing. A failure on one milestone is logged and
 * leaves the escrow held; the next tick retries. No partial posting is possible.
 */
export interface ServicesReleaseRunner {
  releaseDue(input: {
    readonly engagementId: string
    readonly milestoneId: string
    readonly clientAccountId: string
    readonly environment: string
  }): Promise<{ readonly released: boolean; readonly reasonCode: string | null }>
}

export interface ServicesReleaseWorkerOptions {
  readonly intervalMs: number
  readonly batchSize: number
  readonly environment: string
  readonly logger: OutboxLogger
}

export interface ServicesReleaseTickResult {
  readonly due: number
  readonly released: number
  readonly skipped: number
  readonly failed: number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown release failure"
}

export class ServicesReleaseWorker {
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<ServicesReleaseTickResult> | undefined
  private stopping = false

  constructor(
    private readonly repository: ServicesReleaseRepository,
    private readonly runner: ServicesReleaseRunner,
    private readonly options: ServicesReleaseWorkerOptions,
  ) {}

  async runOnce(): Promise<ServicesReleaseTickResult> {
    const due = await this.repository.listDue(this.options.batchSize)
    let released = 0
    let skipped = 0
    let failed = 0

    for (const milestone of due) {
      try {
        const result = await this.runner.releaseDue({
          engagementId: milestone.engagementId,
          milestoneId: milestone.milestoneId,
          clientAccountId: milestone.clientAccountId,
          environment: this.options.environment,
        })
        if (result.released) {
          released += 1
          this.options.logger.info({
            message: "services milestone auto-released",
            milestoneId: milestone.milestoneId,
            engagementId: milestone.engagementId,
            reasonCode: result.reasonCode,
          })
        } else {
          skipped += 1
        }
      } catch (error) {
        failed += 1
        this.options.logger.error({
          message: "services milestone auto-release failed",
          milestoneId: milestone.milestoneId,
          engagementId: milestone.engagementId,
          error: messageOf(error),
        })
      }
    }

    return { due: due.length, released, skipped, failed }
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
        message: "services release poll failed",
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
