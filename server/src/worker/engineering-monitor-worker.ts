import {
  EngineeringSourceError,
  fetchNpmLatestReleases,
  fetchOsvMatches,
  targetKeyOf,
  type NpmWatchTarget,
  type OsvMatchRecord,
  type OsvWatchTarget,
} from "../integrations/engineering"
import type {
  EngineeringJobKey,
  EngineeringMonitorRepository,
  EngineeringSourceKey,
  EngineeringTargetPage,
  EngineeringWatchTarget,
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
  readonly targetBatchSize?: number
  readonly continuationDelayMs?: number
  readonly logger: EngineeringMonitorLogger
}

interface SourceRunResult {
  readonly records: number
  readonly cycleComplete: boolean
}

const DEFAULT_ADVISORY_INTERVAL_MS = 4 * 60 * 60 * 1000
const DEFAULT_RELEASE_INTERVAL_MS = 24 * 60 * 60 * 1000
const DEFAULT_RETRY_DELAY_MS = 15 * 60 * 1000
const DEFAULT_RUN_DEADLINE_MS = 20 * 60 * 1000
const DEFAULT_TARGET_BATCH_SIZE = 200
const DEFAULT_CONTINUATION_DELAY_MS = 60 * 1000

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
  private readonly targetBatchSize: number
  private readonly continuationDelayMs: number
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
    this.targetBatchSize = Math.max(
      1,
      Math.min(1_000, options.targetBatchSize ?? DEFAULT_TARGET_BATCH_SIZE),
    )
    this.continuationDelayMs = Math.max(
      1_000,
      options.continuationDelayMs ?? DEFAULT_CONTINUATION_DELAY_MS,
    )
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

  private async nextTargets(source: EngineeringSourceKey): Promise<EngineeringTargetPage> {
    const cursor = await this.repository.getSourceCursor(source)
    const page = await this.repository.listTargets("npm", cursor, this.targetBatchSize)
    if (cursor !== null && page.targets.length === 0) {
      await this.repository.setSourceCursor(source, null)
      return this.repository.listTargets("npm", null, this.targetBatchSize)
    }
    return page
  }

  private nextCursor(
    targets: readonly EngineeringWatchTarget[],
    attempted: ReadonlySet<string>,
    hasMore: boolean,
  ): string | null | undefined {
    const attemptedTargets = targets.filter((target) => attempted.has(target.targetKey))
    if (attemptedTargets.length === 0) return undefined
    if (attemptedTargets.length === targets.length) {
      return hasMore ? attemptedTargets[attemptedTargets.length - 1].targetKey : null
    }
    return attemptedTargets[attemptedTargets.length - 1].targetKey
  }

  async runOnce(): Promise<void> {
    if (await this.repository.claimJob("osv_advisories")) {
      await this.runSource("osv_advisories", "osv", this.advisoryIntervalMs, async (deadlineAt) => {
        const page = await this.nextTargets("osv")
        const targets = page.targets
        if (targets.length === 0) return { records: 0, cycleComplete: true }
        const osvTargets: readonly OsvWatchTarget[] = targets.map((target) => ({
          componentId: target.componentId,
          name: target.name,
          version: target.version,
        }))
        const result = await fetchOsvMatches(osvTargets, fetch, { deadlineAt })
        const matchesByKey = new Map<string, OsvMatchRecord[]>()
        for (const match of result.matches) {
          const key = targetKeyOf(match.target)
          const current = matchesByKey.get(key) ?? []
          current.push(match)
          matchesByKey.set(key, current)
        }
        const completed = new Set(result.completedTargetKeys)
        let records = 0
        for (const target of targets) {
          if (!completed.has(target.targetKey)) continue
          records += await this.repository.replaceMatches(
            target,
            matchesByKey.get(target.targetKey) ?? [],
          )
        }
        const cursor = this.nextCursor(targets, new Set(result.attemptedTargetKeys), page.hasMore)
        if (cursor !== undefined) await this.repository.setSourceCursor("osv", cursor)
        if (result.failures.length > 0) {
          const code = result.failures.some(
            (failure) => failure.code === "source_deadline_exceeded",
          )
            ? "source_deadline_exceeded"
            : "osv_partial"
          this.options.logger.warn({
            message: "engineering.osv_partial",
            failures: result.failures.length,
            recorded: records,
            sample: result.failures.slice(0, 3).map((failure) => ({
              code: failure.code,
              advisoryId: failure.advisoryId,
              targets: failure.targetKeys.length,
            })),
          })
          throw new EngineeringSourceError(code, "Some OSV targets failed.", records)
        }
        return { records, cycleComplete: cursor === null }
      })
    }

    if (await this.repository.claimJob("npm_registry_releases")) {
      await this.runSource(
        "npm_registry_releases",
        "npm_registry",
        this.releaseIntervalMs,
        async (deadlineAt) => {
          const page = await this.nextTargets("npm_registry")
          const targets = page.targets
          if (targets.length === 0) return { records: 0, cycleComplete: true }
          const npmTargets: readonly NpmWatchTarget[] = targets.map((target) => ({
            componentId: target.componentId,
            name: target.name,
          }))
          const result = await fetchNpmLatestReleases(npmTargets, fetch, { deadlineAt })
          for (const release of result.releases) {
            await this.repository.recordLatestRelease(release)
          }
          const attemptedNames = new Set(result.attemptedNames)
          const attemptedKeys = new Set(
            targets
              .filter((target) => attemptedNames.has(target.name))
              .map((target) => target.targetKey),
          )
          const next = this.nextCursor(targets, attemptedKeys, page.hasMore)
          if (next !== undefined) await this.repository.setSourceCursor("npm_registry", next)
          if (result.failures.length > 0) {
            const code = result.failures.some(
              (failure) => failure.code === "source_deadline_exceeded",
            )
              ? "source_deadline_exceeded"
              : "npm_registry_partial"
            this.options.logger.warn({
              message: "engineering.npm_registry_partial",
              failures: result.failures.length,
              recorded: result.releases.length,
              sample: result.failures.slice(0, 10).map((failure) => ({
                name: failure.name,
                code: failure.code,
              })),
            })
            throw new EngineeringSourceError(
              code,
              "Some npm registry targets failed.",
              result.releases.length,
            )
          }
          return { records: result.releases.length, cycleComplete: next === null }
        },
      )
    }
  }

  private async runSource(
    jobKey: EngineeringJobKey,
    source: EngineeringSourceKey,
    intervalMs: number,
    work: (deadlineAt: number) => Promise<SourceRunResult>,
  ): Promise<void> {
    let runId: string | undefined
    const deadlineAt = Date.now() + this.runDeadlineMs
    try {
      runId = await this.repository.beginRun(source)
      const result = await work(deadlineAt)
      if (runId) await this.repository.finishRun(runId, "succeeded", result.records, null)
      const nextRunAt = new Date(
        Date.now() +
          (result.cycleComplete ? intervalMs : Math.min(intervalMs, this.continuationDelayMs)),
      )
      const owned = await this.repository.completeJob(jobKey, "succeeded", nextRunAt, null)
      if (!owned) {
        this.options.logger.warn({ message: "engineering.lease_lost", source })
        return
      }
      if (result.cycleComplete) {
        await this.repository.recordSourceSuccess(source)
      } else {
        await this.repository.recordSourceProgress(source)
      }
      this.options.logger.info({
        message: "engineering.source_sync_succeeded",
        source,
        records: result.records,
        cycleComplete: result.cycleComplete,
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
