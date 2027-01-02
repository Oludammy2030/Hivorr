import type { PayoutRequestView } from "../modules/finance/payout-request.service"
import type { OutboxLogger } from "./outbox"
import type { PayoutExpiryRepository } from "./payout-expiry-repository"

/**
 * Scheduled payout-request expiry loop (EP-02 L-02).
 *
 * The due list is only a hint. Each candidate is re-checked and updated under a
 * row lock in its own transaction, so a concurrent owner cancel, execution or
 * another expiry worker sees the winning terminal state and does nothing.
 */
export interface PayoutExpiryRunner {
  expireRequest(input: {
    readonly requestId: string
    readonly environment: string
  }): Promise<PayoutRequestView | null>
}

export interface PayoutExpiryWorkerOptions {
  readonly intervalMs: number
  readonly batchSize: number
  readonly environment: string
  readonly logger: OutboxLogger
}

export interface PayoutExpiryTickResult {
  readonly due: number
  readonly expired: number
  readonly skipped: number
  readonly failed: number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown payout expiry failure"
}

export class PayoutExpiryWorker {
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<PayoutExpiryTickResult> | undefined
  private stopping = false

  constructor(
    private readonly repository: PayoutExpiryRepository,
    private readonly runner: PayoutExpiryRunner,
    private readonly options: PayoutExpiryWorkerOptions,
  ) {}

  async runOnce(): Promise<PayoutExpiryTickResult> {
    const due = await this.repository.listDue(this.options.batchSize)
    let expired = 0
    let skipped = 0
    let failed = 0

    for (const requestId of due) {
      try {
        const result = await this.runner.expireRequest({
          requestId,
          environment: this.options.environment,
        })
        if (result) {
          expired += 1
          this.options.logger.info({
            message: "payout request expired",
            requestId: result.id,
            reference: result.reference,
          })
        } else {
          skipped += 1
        }
      } catch (error) {
        failed += 1
        this.options.logger.error({
          message: "payout request expiry failed",
          requestId,
          error: messageOf(error),
        })
      }
    }

    return { due: due.length, expired, skipped, failed }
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
    let expired = 0
    try {
      const result = await this.inFlight
      expired = result.expired
    } catch (error) {
      this.options.logger.error({
        message: "payout expiry poll failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(expired > 0 ? 0 : this.options.intervalMs)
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
