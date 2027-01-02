import { ApiError } from "../common/errors"
import { PaymentProviderError } from "../integrations/payments/payment-provider"
import { retryDelayMs, type OutboxLogger } from "./outbox"
import type { WebhookInboxEvent, WebhookInboxRepository } from "./webhook-inbox-repository"

export interface WebhookProcessOutcome {
  readonly status: "completed" | "ignored"
  readonly resultCode: string
  readonly eventType?: string | null
}

export interface WebhookProcessor {
  process(
    event: WebhookInboxEvent,
    context: { readonly attempt: number; readonly signal: AbortSignal },
  ): Promise<WebhookProcessOutcome>
}

export interface WebhookProcessingWorkerOptions {
  readonly workerId: string
  readonly batchSize: number
  readonly pollIntervalMs: number
  readonly leaseMs: number
  readonly maxAttempts: number
  readonly retryBaseMs: number
  readonly logger: OutboxLogger
}

export interface WebhookProcessingResult {
  readonly claimed: number
  readonly completed: number
  readonly ignored: number
  readonly failed: number
  readonly deadLettered: number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown webhook processing failure"
}

function classifyFailure(error: unknown): { readonly permanent: boolean; readonly code: string } {
  if (error instanceof PaymentProviderError) {
    return { permanent: !error.retryable, code: error.code }
  }
  if (error instanceof ApiError) {
    return {
      permanent: error.statusCode < 500,
      code: error.code,
    }
  }
  return { permanent: false, code: "processing_error" }
}

/**
 * Polls the durable webhook inbox, processes claimed raw events through the
 * existing provider-verification/posting path, and records retry/dead-letter
 * state. At-least-once delivery is safe because posting is idempotent on the
 * provider reference; a crash after posting but before completion merely
 * re-processes and replays the posted reference.
 */
export class WebhookProcessingWorker {
  private readonly abort = new AbortController()
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<WebhookProcessingResult> | undefined
  private stopping = false

  constructor(
    private readonly repository: WebhookInboxRepository,
    private readonly processor: WebhookProcessor,
    private readonly options: WebhookProcessingWorkerOptions,
  ) {}

  async runOnce(): Promise<WebhookProcessingResult> {
    const events = await this.repository.claim(
      this.options.batchSize,
      this.options.leaseMs,
      this.options.workerId,
    )
    let completed = 0
    let ignored = 0
    let failed = 0
    let deadLettered = 0

    for (const event of events) {
      try {
        const outcome = await this.processor.process(event, {
          attempt: event.attempts,
          signal: this.abort.signal,
        })
        const recorded = await this.repository.complete(
          event.id,
          this.options.workerId,
          outcome.status,
          outcome.resultCode,
          outcome.eventType ?? null,
        )
        if (recorded) {
          if (outcome.status === "completed") completed += 1
          else ignored += 1
          this.options.logger.info({
            message: "webhook event processed",
            webhookEventId: event.id,
            provider: event.provider,
            status: outcome.status,
            resultCode: outcome.resultCode,
            attempt: event.attempts,
          })
        } else {
          this.options.logger.warn({
            message: "webhook event lease was lost before completion",
            webhookEventId: event.id,
            provider: event.provider,
          })
        }
      } catch (error) {
        const failure = classifyFailure(error)
        const deadLetter = failure.permanent || event.attempts >= this.options.maxAttempts
        const delayMs = retryDelayMs(Math.max(0, event.attempts - 1), this.options.retryBaseMs)
        const availableAt = new Date(Date.now() + delayMs).toISOString()
        const recorded = await this.repository
          .reschedule(
            event.id,
            this.options.workerId,
            availableAt,
            deadLetter,
            messageOf(error),
            failure.code,
          )
          .catch(() => false)
        failed += 1
        if (deadLetter) deadLettered += 1
        this.options.logger.warn({
          message: deadLetter
            ? "webhook event dead-lettered"
            : "webhook event processing failed; retry scheduled",
          webhookEventId: event.id,
          provider: event.provider,
          attempts: event.attempts,
          deadLettered: deadLetter,
          resultCode: failure.code,
          error: messageOf(error),
          recorded,
        })
      }
    }

    return {
      claimed: events.length,
      completed,
      ignored,
      failed,
      deadLettered,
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
    let claimed = 0
    try {
      const result = await this.inFlight
      claimed = result.claimed
    } catch (error) {
      this.options.logger.error({
        message: "webhook inbox poll failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(claimed === 0 ? this.options.pollIntervalMs : 0)
  }

  async stop(): Promise<void> {
    this.stopping = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.abort.abort()
    if (this.inFlight) await this.inFlight.catch(() => undefined)
  }
}
