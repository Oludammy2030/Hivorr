import {
  EngineeringSourceError,
  fetchNpmLatestReleases,
  fetchOsvMatches,
  type NpmWatchTarget,
  type OsvWatchTarget,
} from "../integrations/engineering"
import type {
  EngineeringJobKey,
  EngineeringMonitorRepository,
  EngineeringSourceKey,
} from "./engineering-monitor-repository"

export interface EngineeringMonitorLogger {
  info(entry: Record<string, unknown>): void
  warn(entry: Record<string, unknown>): void
  error(entry: Record<string, unknown>): void
}

export interface EngineeringMonitorOptions {
  readonly pollIntervalMs: number
  readonly advisoryIntervalMs?: number
  readonly releaseIntervalMs?: number
  readonly retryDelayMs?: number
  readonly runDeadlineMs?: number
  readonly logger: EngineeringMonitorLogger
}

const DEFAULT_ADVISORY_INTERVAL_MS = 4 * 60 * 60 * 1000
const DEFAULT_RELEASE_INTERVAL_MS = 24 * 60 * 60 * 1000
const DEFAULT_RETRY_DELAY_MS = 15 * 60 * 1000
const DEFAULT_RUN_DEADLINE_MS = 20 * 60 * 1000

function errorCode(error: unknown): string {
  if (error instanceof EngineeringSourceError) return error.code
  return "engineering_sync_failed"
}

/**
 * Phase 1 monitoring worker.
 *
 * Polls two lease-protected jobs: OSV advisory observations and npm registry
 * latest-release metadata. Source failures are recorded and retried; they are
 * never interpreted as "no updates". The worker cannot install, approve or
 * deploy anything.
 */
export class EngineeringMonitorWorker {
  private readonly timers = new Set<NodeJS.Timeout>()
  private readonly advisoryIntervalMs: number
  private readonly releaseIntervalMs: number
  private readonly retryDelayMs: number
  private readonly runDeadlineMs: number
  private inFlight: Promise<void> | undefined
  private stopped = true

  constructor(
    private readonly repository: EngineeringMonitorRepository,
    private readonly options: EngineeringMonitorOptions,
  ) {
    this.advisoryIntervalMs = options.advisoryIntervalMs ?? DEFAULT_ADVISORY_INTERVAL_MS
    this.releaseIntervalMs = options.releaseIntervalMs ?? DEFAULT_RELEASE_INTERVAL_MS
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
    this.runDeadlineMs = options.runDeadlineMs ?? DEFAULT_RUN_DEADLINE_MS
  }

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.schedule(0)
  }

  async stop(): Promise<void> {
    this.stopped = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    await this.inFlight?.catch(() => undefined)
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      void this.tick()
    }, delayMs)
    this.timers.add(timer)
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.inFlight) return
    let pollFailed = false
    this.inFlight = this.runOnce()
      .catch((error: unknown) => {
        pollFailed = true
        this.options.logger.error({
          message: "engineering.monitor_poll_failed",
          error: error instanceof Error ? error.name : "unknown",
        })
      })
      .finally(() => {
        this.inFlight = undefined
        this.schedule(
          pollFailed ? Math.max(this.options.pollIntervalMs, 60_000) : this.options.pollIntervalMs,
        )
      })
  }

  async runOnce(): Promise<void> {
    if (await this.repository.claimJob("osv_advisories")) {
      await this.runSource("osv_advisories", "osv", this.advisoryIntervalMs, async (deadlineAt) => {
        const targets = await this.repository.listTargets("npm")
        const osvTargets: readonly OsvWatchTarget[] = targets.map((target) => ({
          componentId: target.componentId,
          name: target.name,
          version: target.version,
        }))
        const matches = await fetchOsvMatches(osvTargets, fetch, { deadlineAt })
        const byTarget = new Map<string, typeof matches>()
        for (const match of matches) {
          const key = `${match.target.componentId}:${match.target.version}`
          const current = byTarget.get(key) ?? []
          byTarget.set(key, [...current, match])
        }
        let records = 0
        for (const target of targets) {
          const targetMatches = byTarget.get(`${target.componentId}:${target.version}`) ?? []
          records += await this.repository.replaceMatches(target, targetMatches)
        }
        return records
      })
    }

    if (await this.repository.claimJob("npm_registry_releases")) {
      await this.runSource(
        "npm_registry_releases",
        "npm_registry",
        this.releaseIntervalMs,
        async (deadlineAt) => {
          const targets = await this.repository.listTargets("npm")
          const npmTargets: readonly NpmWatchTarget[] = targets.map((target) => ({
            componentId: target.componentId,
            name: target.name,
          }))
          const result = await fetchNpmLatestReleases(npmTargets, fetch, { deadlineAt })
          for (const release of result.releases) {
            await this.repository.recordLatestRelease(release)
          }
          if (result.failures.length > 0) {
            this.options.logger.warn({
              message: "engineering.npm_registry_partial",
              failures: result.failures.length,
              recorded: result.releases.length,
            })
            throw new EngineeringSourceError(
              "npm_registry_partial",
              "Some npm registry targets failed.",
              result.releases.length,
            )
          }
          return result.releases.length
        },
      )
    }
  }

  private async runSource(
    jobKey: EngineeringJobKey,
    source: EngineeringSourceKey,
    intervalMs: number,
    work: (deadlineAt: number) => Promise<number>,
  ): Promise<void> {
    let runId: string | undefined
    const deadlineAt = Date.now() + this.runDeadlineMs
    try {
      runId = await this.repository.beginRun(source)
      const records = await work(deadlineAt)
      if (runId) await this.repository.finishRun(runId, "succeeded", records, null)
      const owned = await this.repository.completeJob(
        jobKey,
        "succeeded",
        new Date(Date.now() + intervalMs),
        null,
      )
      if (!owned) {
        this.options.logger.warn({ message: "engineering.lease_lost", source })
        return
      }
      await this.repository.recordSourceSuccess(source)
      this.options.logger.info({
        message: "engineering.source_sync_succeeded",
        source,
        records,
      })
    } catch (error) {
      const code = errorCode(error)
      const observed =
        error instanceof EngineeringSourceError ? Math.max(0, error.recordsObserved) : 0
      const retryDelay = Math.min(intervalMs, Math.max(1_000, this.retryDelayMs))
      try {
        if (runId) await this.repository.finishRun(runId, "failed", observed, code)
        const owned = await this.repository.completeJob(
          jobKey,
          "failed",
          new Date(Date.now() + retryDelay),
          code,
        )
        if (owned) await this.repository.recordSourceFailure(source, code)
        if (!owned) this.options.logger.warn({ message: "engineering.lease_lost", source })
      } catch (recordingError) {
        this.options.logger.error({
          message: "engineering.source_failure_not_recorded",
          source,
          error: recordingError instanceof Error ? recordingError.name : "unknown",
        })
      }
      this.options.logger.warn({
        message: "engineering.source_sync_failed",
        source,
        code,
      })
    }
  }
}
