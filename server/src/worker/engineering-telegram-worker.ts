import { createHash } from "node:crypto"

import type { TelegramClient } from "../integrations/telegram"
import { TelegramError } from "../integrations/telegram"
import { isUpdateAvailable } from "../modules/engineering"
import { retryDelayMs } from "./outbox"
import type {
  EngineeringAlertCandidates,
  EngineeringAlertDraft,
  EngineeringDigestSnapshot,
  EngineeringTelegramRepository,
} from "./engineering-telegram-repository"

export const ENGINEERING_TELEGRAM_TIME_ZONE = "Africa/Lagos"

export interface EngineeringTelegramLogger {
  info(entry: Record<string, unknown>): void
  warn(entry: Record<string, unknown>): void
  error(entry: Record<string, unknown>): void
}

export interface EngineeringTelegramWorkerOptions {
  readonly pollIntervalMs: number
  readonly batchSize: number
  readonly maxAttempts: number
  readonly retryBaseMs: number
  readonly quietStartHour: number
  readonly quietEndHour: number
  readonly digestHour: number
  readonly logger: EngineeringTelegramLogger
  readonly now?: () => Date
}

export interface EngineeringTelegramRunResult {
  readonly claimedJob: boolean
  readonly inserted: number
  readonly digestInserted: boolean
  readonly deliveriesClaimed: number
  readonly sent: number
  readonly failed: number
}

export interface WatTimeParts {
  readonly date: string
  readonly minutes: number
}

const MAX_TITLE_LENGTH = 200
const MAX_BODY_LENGTH = 3500

function oneLine(value: string, max: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= max) return normalized
  return `${normalized.slice(0, Math.max(0, max - 3))}...`
}

function boundedBody(lines: readonly string[]): string {
  const body = lines.join("\n").trim()
  if (body.length <= MAX_BODY_LENGTH) return body
  return `${body.slice(0, MAX_BODY_LENGTH - 3)}...`
}

export function watTimeParts(now: Date): WatTimeParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ENGINEERING_TELEGRAM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? "00"
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    minutes: Number(value("hour")) * 60 + Number(value("minute")),
  }
}

export function inQuietHours(minutes: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false
  const start = startHour * 60
  const end = endHour * 60
  if (start < end) return minutes >= start && minutes < end
  return minutes >= start || minutes < end
}

export function watDayBounds(localDate: string): { readonly start: Date; readonly end: Date } {
  // Africa/Lagos is fixed UTC+1 (WAT) with no daylight saving.
  const start = new Date(`${localDate}T00:00:00+01:00`)
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

export function telegramDeliveryLeaseMs(input: {
  readonly workerLeaseMs: number
  readonly pollIntervalMs: number
  readonly batchSize: number
  readonly requestTimeoutMs: number
}): number {
  const batchWorstCase =
    Math.max(1, input.batchSize) * (Math.max(1, input.requestTimeoutMs) + 1_000)
  return Math.max(
    5 * 60_000,
    input.workerLeaseMs,
    input.pollIntervalMs * 5,
    batchWorstCase + 60_000,
  )
}

function boundedDedupeKey(prefix: string, parts: readonly string[]): string {
  const raw = [prefix, ...parts].join(":")
  if (raw.length <= 300) return raw
  const hash = createHash("sha256").update(raw).digest("hex").slice(0, 32)
  return `${raw.slice(0, 300 - 33)}:${hash}`
}

export function buildEventAlertDrafts(
  candidates: EngineeringAlertCandidates,
): EngineeringAlertDraft[] {
  const drafts: EngineeringAlertDraft[] = []

  for (const advisory of candidates.advisories) {
    if (advisory.severity !== "critical" && advisory.severity !== "high") continue
    const environments = advisory.environments.join(", ") || "environment unknown"
    drafts.push({
      alertType: "advisory",
      dedupeKey: boundedDedupeKey("advisory", [
        advisory.componentId,
        advisory.advisoryId,
        advisory.installedVersion,
        advisory.severity,
      ]),
      severity: advisory.severity,
      bypassQuietHours: advisory.severity === "critical",
      title: oneLine(
        `${advisory.severity === "critical" ? "Critical" : "High"} advisory: ${advisory.advisoryId}`,
        MAX_TITLE_LENGTH,
      ),
      body: boundedBody([
        oneLine(
          `${advisory.componentName} ${advisory.installedVersion} (${environments}) is affected by ${advisory.advisoryId} (${advisory.severity}).`,
          600,
        ),
        ...(advisory.fixedVersion
          ? [`Fixed version: ${oneLine(advisory.fixedVersion, 200)}.`]
          : []),
        "Open Control Portal > Engineering > Security advisories.",
      ]),
      payload: {
        componentId: advisory.componentId,
        componentKey: advisory.componentKey,
        componentName: advisory.componentName,
        installedVersion: advisory.installedVersion,
        advisoryId: advisory.advisoryId,
        severity: advisory.severity,
        environments: advisory.environments,
      },
    })
  }

  for (const update of candidates.updates) {
    if (isUpdateAvailable(update.installedVersion, update.latestVersion) !== true) continue
    const environments = update.environments.join(", ") || "environment unknown"
    drafts.push({
      alertType: "update",
      dedupeKey: boundedDedupeKey("update", [
        update.componentId,
        update.installedVersion,
        update.latestVersion,
      ]),
      severity: "normal",
      bypassQuietHours: false,
      title: oneLine(`Update observed: ${update.componentName}`, MAX_TITLE_LENGTH),
      body: boundedBody([
        oneLine(
          `Installed ${update.installedVersion} (${environments}) has latest observed ${update.latestVersion} (${update.channel}).`,
          800,
        ),
        "Open Control Portal > Engineering > Software inventory.",
      ]),
      payload: {
        componentId: update.componentId,
        componentKey: update.componentKey,
        componentName: update.componentName,
        installedVersion: update.installedVersion,
        latestVersion: update.latestVersion,
        channel: update.channel,
        environments: update.environments,
      },
    })
  }

  for (const decision of candidates.decisions) {
    const actionLabel =
      decision.actionType === "engineering.risk_acceptance" ? "risk acceptance" : "update decision"
    const subject = [
      `${decision.componentName} ${decision.installedVersion}`,
      decision.targetVersion ? `to ${decision.targetVersion}` : null,
      decision.advisoryCode ? `for advisory ${decision.advisoryCode}` : null,
    ]
      .filter((part): part is string => part !== null)
      .join(" ")
    drafts.push({
      alertType: "decision",
      dedupeKey: boundedDedupeKey("decision", [decision.decisionId]),
      severity: "normal",
      bypassQuietHours: false,
      title: oneLine(`Decision requested: ${decision.approvalReference}`, MAX_TITLE_LENGTH),
      body: boundedBody([
        oneLine(`A ${actionLabel} was requested for ${subject}.`, 700),
        "A different approver must decide in Control Portal > Engineering > Decisions & risk.",
      ]),
      payload: {
        decisionId: decision.decisionId,
        approvalReference: decision.approvalReference,
        actionType: decision.actionType,
        componentId: decision.componentId,
        componentName: decision.componentName,
        installedVersion: decision.installedVersion,
        targetVersion: decision.targetVersion,
        advisoryCode: decision.advisoryCode,
      },
    })
  }

  for (const source of candidates.sources) {
    if (source.status !== "degraded" && source.status !== "failed") continue
    drafts.push({
      alertType: "source_health",
      dedupeKey: boundedDedupeKey("source", [
        source.source,
        source.status,
        source.lastErrorCode ?? "unknown",
      ]),
      severity: source.status === "failed" ? "high" : "normal",
      bypassQuietHours: false,
      title: oneLine(`Engineering source ${source.status}: ${source.source}`, MAX_TITLE_LENGTH),
      body: boundedBody([
        oneLine(
          `Source ${source.source} is ${source.status} with ${Math.max(
            0,
            Math.trunc(source.consecutiveFailures),
          )} consecutive failure(s).`,
          500,
        ),
        `Last error: ${oneLine(source.lastErrorCode ?? "unknown", 120)}. Last success: ${
          source.lastSuccessAt ?? "never"
        }.`,
        "Open Control Portal > Engineering > Monitoring health.",
      ]),
      payload: {
        source: source.source,
        status: source.status,
        lastErrorCode: source.lastErrorCode,
        consecutiveFailures: source.consecutiveFailures,
      },
    })
  }

  return drafts
}

export function buildDigestDraft(
  snapshot: EngineeringDigestSnapshot,
  localDate: string,
): EngineeringAlertDraft {
  const lines = [
    `Active critical/high advisories: ${snapshot.activeHighAdvisories}`,
    `Pending engineering decision requests: ${snapshot.pendingDecisions}`,
    `Unhealthy engineering sources: ${snapshot.unhealthySources}`,
    `Alerts recorded today: ${snapshot.alertsToday}`,
    `Held alerts included in this digest: ${snapshot.heldTotal}`,
  ]
  if (snapshot.heldItems.length > 0) {
    lines.push("", "Held alert items:")
    for (const item of snapshot.heldItems) {
      lines.push(`- [${oneLine(item.alertType, 40)}] ${oneLine(item.title, 140)}`)
    }
    if (snapshot.heldTotal > snapshot.heldItems.length) {
      lines.push(`- ...and ${snapshot.heldTotal - snapshot.heldItems.length} more held alert(s).`)
    }
  }
  return {
    alertType: "digest",
    dedupeKey: boundedDedupeKey("digest", [localDate]),
    severity: "normal",
    bypassQuietHours: false,
    title: oneLine(`Engineering daily digest - ${localDate}`, MAX_TITLE_LENGTH),
    body: boundedBody(lines),
    payload: {
      localDate,
      activeHighAdvisories: snapshot.activeHighAdvisories,
      pendingDecisions: snapshot.pendingDecisions,
      unhealthySources: snapshot.unhealthySources,
      alertsToday: snapshot.alertsToday,
      heldTotal: snapshot.heldTotal,
    },
  }
}

/**
 * Phase 3 founder Telegram alert worker.
 *
 * One lease-protected job creates deduplicated alert/digest rows from current
 * engineering observations and delivers due rows through the Telegram adapter.
 * Critical advisories bypass quiet hours; other quiet-hour alerts are held for
 * the next daily digest. Alert delivery is informational and never installs,
 * approves or deploys anything.
 */
export class EngineeringTelegramWorker {
  private readonly timers = new Set<NodeJS.Timeout>()
  private readonly now: () => Date
  private inFlight: Promise<void> | undefined
  private stopped = true

  constructor(
    private readonly repository: EngineeringTelegramRepository,
    private readonly client: TelegramClient,
    private readonly options: EngineeringTelegramWorkerOptions,
  ) {
    this.now = options.now ?? (() => new Date())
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
    this.inFlight = this.runOnce()
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        this.inFlight = undefined
        this.schedule(this.options.pollIntervalMs)
      })
  }

  async runOnce(): Promise<EngineeringTelegramRunResult> {
    const skipped: EngineeringTelegramRunResult = {
      claimedJob: false,
      inserted: 0,
      digestInserted: false,
      deliveriesClaimed: 0,
      sent: 0,
      failed: 0,
    }
    if (!this.client.configured) return skipped
    let claimedJob = false
    try {
      claimedJob = await this.repository.claimJob()
    } catch {
      this.options.logger.error({
        message: "engineering.telegram_claim_failed",
        errorCode: "engineering_alert_claim_failed",
      })
      return skipped
    }
    if (!claimedJob) return skipped

    const now = this.now()
    const local = watTimeParts(now)
    const quietHours = inQuietHours(
      local.minutes,
      this.options.quietStartHour,
      this.options.quietEndHour,
    )
    let inserted = 0
    let digestInserted = false
    let deliveriesClaimed = 0
    let sent = 0
    let failed = 0

    try {
      const candidates = await this.repository.listCandidates()
      inserted = await this.repository.insertAlerts(buildEventAlertDrafts(candidates), quietHours)

      if (!quietHours && local.minutes >= this.options.digestHour * 60) {
        const bounds = watDayBounds(local.date)
        const snapshot = await this.repository.digestSnapshot(bounds.start, bounds.end, now)
        digestInserted = await this.repository.insertDigest(buildDigestDraft(snapshot, local.date))
      }

      const deliveries = await this.repository.claimDeliveries(this.options.batchSize, quietHours)
      deliveriesClaimed = deliveries.length
      let rateLimited = false
      for (const delivery of deliveries) {
        if (rateLimited) break
        if (delivery.attempts > this.options.maxAttempts) {
          failed += 1
          await this.repository.markFailed(
            delivery.id,
            "telegram_max_attempts_exceeded",
            new Date(now.getTime() + this.options.pollIntervalMs),
            true,
          )
          this.options.logger.warn({
            message: "engineering.telegram_delivery_failed",
            alertId: delivery.id,
            alertType: delivery.alertType,
            errorCode: "telegram_max_attempts_exceeded",
            attempts: delivery.attempts,
            deadLettered: true,
          })
          continue
        }
        try {
          const result = await this.client.sendMessage(`${delivery.title}\n\n${delivery.body}`)
          if (await this.repository.markSent(delivery.id, result.messageId)) {
            sent += 1
          } else {
            this.options.logger.warn({
              message: "engineering.telegram_delivery_lease_lost",
              alertId: delivery.id,
              alertType: delivery.alertType,
            })
          }
        } catch (error) {
          failed += 1
          const code = error instanceof TelegramError ? error.code : "telegram_delivery_failed"
          const deadLetter = delivery.attempts >= this.options.maxAttempts
          const retryAfterMs =
            error instanceof TelegramError && error.retryAfterSeconds
              ? error.retryAfterSeconds * 1000
              : 0
          const delayMs = Math.max(
            retryDelayMs(Math.max(0, delivery.attempts - 1), this.options.retryBaseMs),
            retryAfterMs,
          )
          await this.repository.markFailed(
            delivery.id,
            code,
            new Date(now.getTime() + delayMs),
            deadLetter,
          )
          this.options.logger.warn({
            message: "engineering.telegram_delivery_failed",
            alertId: delivery.id,
            alertType: delivery.alertType,
            errorCode: code,
            attempts: delivery.attempts,
            deadLettered: deadLetter,
          })
          if (code === "telegram_rate_limited") rateLimited = true
        }
      }

      await this.repository.completeJob(
        "succeeded",
        new Date(now.getTime() + this.options.pollIntervalMs),
        null,
      )
      this.options.logger.info({
        message: "engineering.telegram_alerts_processed",
        inserted,
        digestInserted,
        deliveriesClaimed,
        sent,
        failed,
        quietHours,
        localDate: local.date,
      })
    } catch {
      await this.repository
        .completeJob(
          "failed",
          new Date(now.getTime() + this.options.pollIntervalMs),
          "engineering_alert_worker_failed",
        )
        .catch(() => undefined)
      this.options.logger.error({
        message: "engineering.telegram_alerts_failed",
        errorCode: "engineering_alert_worker_failed",
      })
    }

    return {
      claimedJob: true,
      inserted,
      digestInserted,
      deliveriesClaimed,
      sent,
      failed,
    }
  }
}
