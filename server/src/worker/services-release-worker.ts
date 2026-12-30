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
  /** Base delay for persisted exponential retry backoff; defaults to five seconds. */
  readonly retryBaseMs?: number
  readonly environment: string
  readonly logger: OutboxLogger
}

export interface ServicesReleaseTickResult {
  readonly due: number
  readonly released: number
  readonly skipped: number
  readonly failed: number
}

export const SERVICES_RELEASE_SKIP_REASON_CODES = [
  "ALREADY_TERMINAL",
  "ENGAGEMENT_NOT_FOUND",
  "MILESTONE_NOT_FOUND",
] as const

export type ServicesReleaseOutcome = "released" | "skip" | "retry"

const REASON_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/

function normaliseReasonCode(reasonCode: string | null | undefined, fallback: string): string {
  const candidate = (reasonCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
  if (REASON_PATTERN.test(candidate)) return candidate
  const safeFallback = fallback
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
  return REASON_PATTERN.test(safeFallback) ? safeFallback : "UNKNOWN"
}

export function classifyServicesReleaseResult(result: {
  readonly released: boolean
  readonly reasonCode: string | null
}): ServicesReleaseOutcome {
  if (result.released) return "released"
  const reason = (result.reasonCode ?? "").trim().toUpperCase()
  if ((SERVICES_RELEASE_SKIP_REASON_CODES as readonly string[]).includes(reason)) return "skip"
  return "retry"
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
        const outcome = classifyServicesReleaseResult(result)
        await this.recordAttempt({
          milestoneId: milestone.milestoneId,
          engagementId: milestone.engagementId,
          succeeded: outcome !== "retry",
          reasonCode: normaliseReasonCode(
            result.reasonCode,
            outcome === "released" ? "RELEASED" : outcome === "skip" ? "SKIPPED" : "RELEASE_DENIED",
          ),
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
          if (outcome === "retry") {
            this.options.logger.warn({
              message: "services milestone auto-release deferred after denial",
              milestoneId: milestone.milestoneId,
              engagementId: milestone.engagementId,
              reasonCode: result.reasonCode,
            })
          }
        }
      } catch (error) {
        failed += 1
        await this.recordAttempt({
          milestoneId: milestone.milestoneId,
          engagementId: milestone.engagementId,
          succeeded: false,
          reasonCode: "RELEASE_ERROR",
        })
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

  private async recordAttempt(input: {
    readonly milestoneId: string
    readonly engagementId: string
    readonly succeeded: boolean
    readonly reasonCode: string
  }): Promise<void> {
    try {
      const finished = await this.repository.finish({
        milestoneId: input.milestoneId,
        succeeded: input.succeeded,
        reasonCode: input.reasonCode,
        retryBaseMs: this.options.retryBaseMs ?? 5_000,
      })
      if (!finished) {
        this.options.logger.warn({
          message: "services release attempt was not recorded",
          milestoneId: input.milestoneId,
          engagementId: input.engagementId,
        })
      }
    } catch (error) {
      this.options.logger.error({
        message: "services release attempt could not be recorded",
        milestoneId: input.milestoneId,
        engagementId: input.engagementId,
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
