import type {
  ReconciliationReport,
  RunReconciliationInput,
} from "../modules/finance/reconciliation.service"
import type { OutboxLogger } from "./outbox"

/**
 * Scheduled reconciliation loop (EP-02-055).
 *
 * The scheduler runs one window per interval. The window is computed from the
 * clock, not from the previous run's completion, so a delayed or restarting
 * worker still reports on the period it was configured for. The run itself is
 * idempotent: the same `(provider, period, currency)` returns the stored report
 * instead of querying the provider again.
 *
 * A provider or database failure is logged and the next interval retries; the
 * run stays `running`, which is the signal that the period was not completed.
 */
export interface ReconciliationRunner {
  run(input: RunReconciliationInput): Promise<ReconciliationReport>
}

export interface ResolvedReconciliationRunner {
  readonly provider: string
  readonly runner: ReconciliationRunner
}

export interface ReconciliationWorkerOptions {
  readonly intervalMs: number
  readonly windowMs: number
  readonly currency: string
  readonly ownerUserId: string | null
  readonly initialDelayMs: number
  readonly environment: string
  readonly logger: OutboxLogger
}

export interface ReconciliationWorkerDependencies {
  /**
   * Returns the runner for the active provider, or `null` when the provider or
   * its secret is not configured. A missing provider is a disabled loop, not a
   * failed run.
   */
  resolveRunner(): Promise<ResolvedReconciliationRunner | null>
}

export interface ReconciliationTickResult {
  readonly provider: string
  readonly report: ReconciliationReport
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown reconciliation failure"
}

export class ReconciliationWorker {
  private timer: NodeJS.Timeout | undefined
  private inFlight: Promise<ReconciliationTickResult | null> | undefined
  private stopping = false

  constructor(
    private readonly dependencies: ReconciliationWorkerDependencies,
    private readonly options: ReconciliationWorkerOptions,
  ) {}

  /**
   * Runs one window ending at `now`. Returns `null` when no provider is
   * configured, so callers can distinguish "disabled" from "clean".
   */
  async runOnce(now = Date.now()): Promise<ReconciliationTickResult | null> {
    const resolved = await this.dependencies.resolveRunner()
    if (!resolved) {
      this.options.logger.warn({
        message: "reconciliation is not configured for the active provider",
      })
      return null
    }

    const periodEnd = new Date(now).toISOString()
    const periodStart = new Date(now - this.options.windowMs).toISOString()
    const report = await resolved.runner.run({
      provider: resolved.provider,
      periodStart,
      periodEnd,
      currency: this.options.currency,
      ownerUserId: this.options.ownerUserId,
      context: {
        audience: "system",
        environment: this.options.environment,
      },
    })

    this.options.logger.info({
      message: "reconciliation run completed",
      runId: report.runId,
      provider: report.provider,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      currency: report.currency,
      status: report.status,
      providerTotal: report.providerTotal,
      ledgerTotal: report.ledgerTotal,
      difference: report.difference,
      itemCount: report.itemCount,
      replayed: report.replayed,
    })

    return { provider: resolved.provider, report }
  }

  start(): void {
    if (this.timer || this.inFlight) return
    this.stopping = false
    this.schedule(this.options.initialDelayMs)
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
        message: "reconciliation run failed",
        error: messageOf(error),
      })
    } finally {
      this.inFlight = undefined
    }
    if (this.stopping) return
    this.schedule(this.options.intervalMs)
  }

  /** Stops scheduling and waits for the current window to settle. */
  async stop(): Promise<void> {
    this.stopping = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.inFlight) await this.inFlight.catch(() => undefined)
  }
}
