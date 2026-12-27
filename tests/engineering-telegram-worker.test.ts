import { describe, expect, it, vi } from "vitest"

import { TelegramError, type TelegramClient } from "../server/src/integrations/telegram"
import type {
  EngineeringAlertCandidates,
  EngineeringTelegramRepository,
} from "../server/src/worker/engineering-telegram-repository"
import {
  EngineeringTelegramWorker,
  buildDigestDraft,
  buildEventAlertDrafts,
  inQuietHours,
  telegramDeliveryLeaseMs,
  watDayBounds,
  watTimeParts,
} from "../server/src/worker/engineering-telegram-worker"

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

const candidates: EngineeringAlertCandidates = {
  advisories: [
    {
      matchId: "match-critical",
      componentId: "c1",
      componentKey: "npm:example",
      componentName: "example",
      installedVersion: "1.0.0",
      advisoryId: "GHSA-critical",
      severity: "critical",
      fixedVersion: "2.0.0",
      environments: ["production", "staging"],
    },
    {
      matchId: "match-high",
      componentId: "c2",
      componentKey: "npm:other",
      componentName: "other",
      installedVersion: "3.0.0",
      advisoryId: "GHSA-high",
      severity: "high",
      fixedVersion: null,
      environments: ["production"],
    },
  ],
  updates: [
    {
      componentId: "c1",
      componentKey: "npm:example",
      componentName: "example",
      installedVersion: "1.0.0",
      latestVersion: "2.0.0",
      channel: "stable",
      environments: ["production", "staging"],
    },
    {
      componentId: "c3",
      componentKey: "npm:prerelease",
      componentName: "prerelease",
      installedVersion: "1.0.0",
      latestVersion: "2.0.0-beta.1",
      channel: "prerelease",
      environments: ["staging"],
    },
  ],
  decisions: [
    {
      decisionId: "d1",
      approvalReference: "APR-TEST12345",
      actionType: "engineering.risk_acceptance",
      componentId: "c1",
      componentName: "example",
      installedVersion: "1.0.0",
      targetVersion: null,
      advisoryCode: "GHSA-critical",
      requestedAt: "2026-12-27T00:00:00.000Z",
    },
  ],
  sources: [
    {
      source: "osv",
      status: "failed",
      lastErrorCode: "osv_query_failed",
      consecutiveFailures: 2,
      lastAttemptAt: "2026-12-27T00:00:00.000Z",
      lastSuccessAt: "2026-12-26T00:00:00.000Z",
    },
    {
      source: "npm_registry",
      status: "degraded",
      lastErrorCode: "npm_registry_partial",
      consecutiveFailures: 1,
      lastAttemptAt: "2026-12-27T00:00:00.000Z",
      lastSuccessAt: "2026-12-26T00:00:00.000Z",
    },
  ],
}

function repository(overrides: Partial<Record<keyof EngineeringTelegramRepository, unknown>> = {}) {
  return {
    claimJob: vi.fn(async () => true),
    completeJob: vi.fn(async () => true),
    listCandidates: vi.fn(async () => candidates),
    insertAlerts: vi.fn(async () => 6),
    digestSnapshot: vi.fn(async () => ({
      activeHighAdvisories: 2,
      pendingDecisions: 1,
      unhealthySources: 1,
      alertsToday: 3,
      heldTotal: 2,
      heldItems: [
        { alertType: "update", title: "Update observed: example" },
        { alertType: "decision", title: "Decision requested: APR-TEST12345" },
      ],
    })),
    insertDigest: vi.fn(async () => true),
    claimDeliveries: vi.fn(async () => []),
    markSent: vi.fn(async () => true),
    markFailed: vi.fn(async () => true),
    ...overrides,
  } as unknown as EngineeringTelegramRepository & Record<string, ReturnType<typeof vi.fn>>
}

function client(overrides: Partial<TelegramClient> = {}) {
  return {
    configured: true,
    sendMessage: vi.fn(async () => ({ messageId: "42" })),
    ...overrides,
  } as TelegramClient
}

function worker(
  repo: EngineeringTelegramRepository,
  telegram = client(),
  now = new Date("2026-12-27T01:00:00.000Z"),
) {
  const log = logger()
  return {
    instance: new EngineeringTelegramWorker(repo, telegram, {
      pollIntervalMs: 60_000,
      batchSize: 20,
      maxAttempts: 3,
      retryBaseMs: 5_000,
      quietStartHour: 22,
      quietEndHour: 7,
      digestHour: 7,
      logger: log,
      now: () => now,
    }),
    log,
    telegram,
  }
}

describe("engineering Telegram time and message planning", () => {
  it("computes Africa/Lagos time, day bounds and quiet-hour boundaries", () => {
    expect(watTimeParts(new Date("2026-12-26T22:00:00.000Z"))).toEqual({
      date: "2026-12-26",
      minutes: 23 * 60,
    })
    expect(watTimeParts(new Date("2026-12-27T05:59:00.000Z"))).toEqual({
      date: "2026-12-27",
      minutes: 6 * 60 + 59,
    })
    expect(watTimeParts(new Date("2026-12-27T06:00:00.000Z"))).toEqual({
      date: "2026-12-27",
      minutes: 7 * 60,
    })
    expect(inQuietHours(21 * 60 + 59, 22, 7)).toBe(false)
    expect(inQuietHours(22 * 60, 22, 7)).toBe(true)
    expect(inQuietHours(6 * 60 + 59, 22, 7)).toBe(true)
    expect(inQuietHours(7 * 60, 22, 7)).toBe(false)
    expect(inQuietHours(12 * 60, 22, 7)).toBe(false)
    expect(inQuietHours(12 * 60, 8, 17)).toBe(true)
    const bounds = watDayBounds("2026-12-27")
    expect(bounds.start.toISOString()).toBe("2026-12-26T23:00:00.000Z")
    expect(bounds.end.toISOString()).toBe("2026-12-27T23:00:00.000Z")
  })

  it("builds all four approved categories with critical quiet-hours bypass and truthful updates", () => {
    const drafts = buildEventAlertDrafts(candidates)
    const byType = (type: string) => drafts.filter((draft) => draft.alertType === type)
    expect(byType("advisory")).toHaveLength(2)
    expect(byType("update")).toHaveLength(1)
    expect(byType("decision")).toHaveLength(1)
    expect(byType("source_health")).toHaveLength(2)

    const critical = byType("advisory").find((draft) => draft.severity === "critical")
    const high = byType("advisory").find((draft) => draft.severity === "high")
    expect(critical?.bypassQuietHours).toBe(true)
    expect(critical?.dedupeKey).toBe("advisory:c1:GHSA-critical:1.0.0:critical")
    expect(critical?.body).toContain("production, staging")
    expect(critical?.body).toContain("Fixed version: 2.0.0.")
    expect(critical?.body).not.toContain("Critical issue")
    expect(high?.bypassQuietHours).toBe(false)
    expect(byType("update")[0]).toMatchObject({
      dedupeKey: "update:c1:1.0.0:2.0.0",
      bypassQuietHours: false,
      severity: "normal",
    })
    expect(byType("update")[0].body).toContain("latest observed 2.0.0")
    expect(byType("decision")[0].dedupeKey).toBe("decision:d1")
    expect(byType("decision")[0].body).toContain("A different approver must decide")
    expect(byType("decision")[0].body).not.toContain("Rationale")
    expect(
      byType("source_health")
        .map((draft) => draft.dedupeKey)
        .sort(),
    ).toEqual([
      "source:npm_registry:degraded:npm_registry_partial",
      "source:osv:failed:osv_query_failed",
    ])
    expect(
      byType("source_health").find((draft) => draft.dedupeKey.includes("npm_registry"))?.severity,
    ).toBe("normal")
    expect(drafts.every((draft) => draft.title.length <= 200)).toBe(true)
    expect(drafts.every((draft) => draft.body.length <= 3500)).toBe(true)
  })

  it("bounds long update and source dedupe keys deterministically", () => {
    const installedVersion = `${"1".repeat(150)}.0.0`
    const latestVersion = `${"2".repeat(150)}.0.0`
    const drafts = buildEventAlertDrafts({
      advisories: [],
      updates: [
        {
          componentId: "00000000-0000-7000-8000-000000000001",
          componentKey: "npm:long",
          componentName: "long",
          installedVersion,
          latestVersion,
          channel: "stable",
          environments: ["production"],
        },
      ],
      decisions: [],
      sources: [
        {
          source: "osv",
          status: "failed",
          lastErrorCode: "e".repeat(280),
          consecutiveFailures: 1,
          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    })
    expect(drafts).toHaveLength(2)
    for (const draft of drafts) {
      expect(draft.dedupeKey.length).toBeLessThanOrEqual(300)
      expect(draft.dedupeKey.length).toBeGreaterThan(50)
    }
    const again = buildEventAlertDrafts({
      advisories: [],
      updates: [
        {
          componentId: "00000000-0000-7000-8000-000000000001",
          componentKey: "npm:long",
          componentName: "long",
          installedVersion,
          latestVersion,
          channel: "stable",
          environments: ["production"],
        },
      ],
      decisions: [],
      sources: [
        {
          source: "osv",
          status: "failed",
          lastErrorCode: "e".repeat(280),
          consecutiveFailures: 1,
          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    })
    expect(again.map((draft) => draft.dedupeKey)).toEqual(drafts.map((draft) => draft.dedupeKey))
  })

  it("builds a bounded daily digest with held-item disclosure", () => {
    const draft = buildDigestDraft(
      {
        activeHighAdvisories: 2,
        pendingDecisions: 1,
        unhealthySources: 1,
        alertsToday: 4,
        heldTotal: 2,
        heldItems: [
          { alertType: "update", title: "Update observed: example" },
          { alertType: "decision", title: "Decision requested: APR-TEST12345" },
        ],
      },
      "2026-12-27",
    )
    expect(draft).toMatchObject({
      alertType: "digest",
      dedupeKey: "digest:2026-12-27",
      bypassQuietHours: false,
      title: "Engineering daily digest - 2026-12-27",
    })
    expect(draft.body).toContain("Active critical/high advisories: 2")
    expect(draft.body).toContain("Pending engineering decision requests: 1")
    expect(draft.body).toContain("Unhealthy engineering sources: 1")
    expect(draft.body).toContain("Held alerts included in this digest: 2")
    expect(draft.body).toContain("- [update] Update observed: example")
    expect(draft.body).toContain("- [decision] Decision requested: APR-TEST12345")
    expect(draft.body.length).toBeLessThanOrEqual(3500)
  })
})

describe("EngineeringTelegramWorker", () => {
  it("does not claim a job or call Telegram when the client is unconfigured", async () => {
    const repo = repository()
    const sendMessage = vi.fn()
    const { instance } = worker(repo, { configured: false, sendMessage })
    const result = await instance.runOnce()
    expect(result.claimedJob).toBe(false)
    expect(repo.claimJob).not.toHaveBeenCalled()
    expect(repo.listCandidates).not.toHaveBeenCalled()
    expect(repo.completeJob).not.toHaveBeenCalled()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it("logs a stable claim failure and does not complete or send when the job claim throws", async () => {
    const repo = repository({
      claimJob: vi.fn(async () => {
        throw new Error("db down with secret token")
      }),
    })
    const telegram = client()
    const { instance, log } = worker(repo, telegram)
    const result = await instance.runOnce()
    expect(result.claimedJob).toBe(false)
    expect(repo.listCandidates).not.toHaveBeenCalled()
    expect(repo.completeJob).not.toHaveBeenCalled()
    expect(telegram.sendMessage).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith({
      message: "engineering.telegram_claim_failed",
      errorCode: "engineering_alert_claim_failed",
    })
    expect(JSON.stringify(log.error.mock.calls)).not.toContain("secret token")
  })

  it("skips work when another worker holds the alert lease", async () => {
    const repo = repository({ claimJob: vi.fn(async () => false) })
    const { instance } = worker(repo)
    const result = await instance.runOnce()
    expect(result.claimedJob).toBe(false)
    expect(repo.listCandidates).not.toHaveBeenCalled()
  })

  it("enqueues alerts with quiet-hours held status and no digest before 07:00 WAT", async () => {
    const repo = repository()
    const telegram = client()
    const { instance, log } = worker(repo, telegram, new Date("2026-12-27T01:00:00.000Z"))
    const result = await instance.runOnce()

    expect(result).toMatchObject({
      claimedJob: true,
      inserted: 6,
      digestInserted: false,
      deliveriesClaimed: 0,
    })
    expect(repo.insertAlerts).toHaveBeenCalledWith(expect.any(Array), true)
    const drafts = repo.insertAlerts.mock.calls[0][0] as Array<{
      alertType: string
      bypassQuietHours: boolean
    }>
    expect(drafts).toHaveLength(6)
    expect(
      drafts.find((draft) => draft.alertType === "advisory" && draft.bypassQuietHours),
    ).toBeDefined()
    expect(
      drafts
        .filter((draft) => draft.alertType !== "advisory")
        .every((draft) => !draft.bypassQuietHours),
    ).toBe(true)
    expect(repo.digestSnapshot).not.toHaveBeenCalled()
    expect(repo.insertDigest).not.toHaveBeenCalled()
    expect(repo.claimDeliveries).toHaveBeenCalledWith(20, true)
    expect(telegram.sendMessage).not.toHaveBeenCalled()
    expect(repo.completeJob).toHaveBeenCalledWith("succeeded", expect.any(Date), null)
    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.telegram_alerts_processed",
        quietHours: true,
        localDate: "2026-12-27",
      }),
    )
  })

  it("creates and delivers the daily digest at 07:00 WAT and marks delivered rows sent", async () => {
    const repo = repository({
      listCandidates: vi.fn(async () => ({
        advisories: [],
        updates: [],
        decisions: [],
        sources: [],
      })),
      claimDeliveries: vi.fn(async () => [
        {
          id: "alert-1",
          alertType: "digest",
          title: "Engineering daily digest - 2026-12-27",
          body: "Held alert items:\n- [update] Update observed: example",
          attempts: 1,
        },
      ]),
    })
    const telegram = client()
    const { instance } = worker(repo, telegram, new Date("2026-12-27T06:05:00.000Z"))
    const result = await instance.runOnce()

    expect(result).toMatchObject({
      digestInserted: true,
      deliveriesClaimed: 1,
      sent: 1,
      failed: 0,
    })
    expect(repo.digestSnapshot).toHaveBeenCalledWith(
      new Date("2026-12-26T23:00:00.000Z"),
      new Date("2026-12-27T23:00:00.000Z"),
      new Date("2026-12-27T06:05:00.000Z"),
    )
    expect(repo.insertDigest).toHaveBeenCalledWith(
      expect.objectContaining({
        alertType: "digest",
        dedupeKey: "digest:2026-12-27",
        bypassQuietHours: false,
      }),
    )
    expect(telegram.sendMessage).toHaveBeenCalledWith(
      expect.stringContaining("- [update] Update observed: example"),
    )
    expect(repo.markSent).toHaveBeenCalledWith("alert-1", "42")
    expect(repo.completeJob).toHaveBeenCalledWith("succeeded", expect.any(Date), null)
  })

  it("retries failed deliveries with rate-limit backoff and dead-letters at the attempt cap", async () => {
    const now = new Date("2026-12-27T12:00:00.000Z")
    for (const attempts of [1, 3]) {
      const repo = repository({
        listCandidates: vi.fn(async () => ({
          advisories: [],
          updates: [],
          decisions: [],
          sources: [],
        })),
        insertDigest: vi.fn(async () => false),
        claimDeliveries: vi.fn(async () => [
          {
            id: "alert-1",
            alertType: "advisory",
            title: "Critical advisory",
            body: "Body",
            attempts,
          },
        ]),
      })
      const telegram = client({
        sendMessage: vi.fn(async () => {
          throw new TelegramError("telegram_rate_limited", 7)
        }),
      })
      const { instance, log } = worker(repo, telegram, now)
      const result = await instance.runOnce()
      expect(result.failed).toBe(1)
      expect(repo.markFailed).toHaveBeenCalledWith(
        "alert-1",
        "telegram_rate_limited",
        new Date(now.getTime() + (attempts === 1 ? 7_000 : 20_000)),
        attempts >= 3,
      )
      expect(log.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "engineering.telegram_delivery_failed",
          errorCode: "telegram_rate_limited",
          deadLettered: attempts >= 3,
        }),
      )
      expect(String(log.warn.mock.calls[0][0])).not.toContain("telegram_token")
    }
  })

  it("uses a stable generic code for unknown delivery failures and records worker failures", async () => {
    const repo = repository({
      listCandidates: vi.fn(async () => ({
        advisories: [],
        updates: [],
        decisions: [],
        sources: [],
      })),
      insertDigest: vi.fn(async () => false),
      claimDeliveries: vi.fn(async () => [
        {
          id: "alert-1",
          alertType: "decision",
          title: "Decision",
          body: "Body",
          attempts: 1,
        },
      ]),
      markFailed: vi.fn(async () => true),
    })
    const telegram = client({
      sendMessage: vi.fn(async () => {
        throw new Error("raw provider detail token=123456:secretbody")
      }),
    })
    const { instance, log } = worker(repo, telegram, new Date("2026-12-27T12:00:00.000Z"))
    await instance.runOnce()
    expect(repo.markFailed).toHaveBeenCalledWith(
      "alert-1",
      "telegram_delivery_failed",
      expect.any(Date),
      false,
    )
    expect(String(repo.markFailed.mock.calls[0])).not.toContain("raw provider detail")
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("raw provider detail")
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("123456:secretbody")
    expect(JSON.stringify(log.info.mock.calls)).not.toContain("raw provider detail")

    const failedRepo = repository({
      listCandidates: vi.fn(async () => {
        throw new Error("database unavailable")
      }),
    })
    const failed = worker(failedRepo, client(), new Date("2026-12-27T12:00:00.000Z"))
    const result = await failed.instance.runOnce()
    expect(result.claimedJob).toBe(true)
    expect(failedRepo.completeJob).toHaveBeenCalledWith(
      "failed",
      expect.any(Date),
      "engineering_alert_worker_failed",
    )
    expect(failed.log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.telegram_alerts_failed",
        errorCode: "engineering_alert_worker_failed",
      }),
    )
  })

  it("sizes the delivery lease for worst-case batch and timeout settings", () => {
    expect(
      telegramDeliveryLeaseMs({
        workerLeaseMs: 60_000,
        pollIntervalMs: 60_000,
        batchSize: 20,
        requestTimeoutMs: 5_000,
      }),
    ).toBe(300_000)
    const aggressive = telegramDeliveryLeaseMs({
      workerLeaseMs: 60_000,
      pollIntervalMs: 10_000,
      batchSize: 100,
      requestTimeoutMs: 30_000,
    })
    expect(aggressive).toBeGreaterThan(100 * 30_000)
  })

  it("sends bypassed critical alerts during quiet hours while suppressing non-bypass digest creation", async () => {
    const repo = repository({
      listCandidates: vi.fn(async () => ({
        advisories: [],
        updates: [],
        decisions: [],
        sources: [],
      })),
      claimDeliveries: vi.fn(async () => [
        {
          id: "critical-1",
          alertType: "advisory",
          title: "Critical advisory: GHSA-1",
          body: "Critical body",
          attempts: 1,
        },
      ]),
    })
    const telegram = client()
    const { instance } = worker(repo, telegram, new Date("2026-12-27T01:00:00.000Z"))
    const result = await instance.runOnce()
    expect(result).toMatchObject({ digestInserted: false, deliveriesClaimed: 1, sent: 1 })
    expect(repo.claimDeliveries).toHaveBeenCalledWith(20, true)
    expect(telegram.sendMessage).toHaveBeenCalledWith("Critical advisory: GHSA-1\n\nCritical body")
    expect(repo.markSent).toHaveBeenCalledWith("critical-1", "42")
    expect(repo.digestSnapshot).not.toHaveBeenCalled()
    expect(repo.insertDigest).not.toHaveBeenCalled()
  })

  it("suppresses the daily digest during quiet hours even after the configured digest hour", async () => {
    const repo = repository({
      listCandidates: vi.fn(async () => ({
        advisories: [],
        updates: [],
        decisions: [],
        sources: [],
      })),
    })
    const { instance } = worker(repo, client(), new Date("2026-12-27T22:00:00.000Z"))
    const result = await instance.runOnce()
    expect(result.digestInserted).toBe(false)
    expect(repo.digestSnapshot).not.toHaveBeenCalled()
    expect(repo.insertDigest).not.toHaveBeenCalled()
    expect(repo.claimDeliveries).toHaveBeenCalledWith(20, true)
  })

  it("stops a batch after a rate-limit response and dead-letters attempts beyond the cap", async () => {
    for (const attempts of [1, 4]) {
      const repo = repository({
        listCandidates: vi.fn(async () => ({
          advisories: [],
          updates: [],
          decisions: [],
          sources: [],
        })),
        insertDigest: vi.fn(async () => false),
        claimDeliveries: vi.fn(async () =>
          attempts === 1
            ? [
                {
                  id: "first",
                  alertType: "advisory",
                  title: "First",
                  body: "Body",
                  attempts,
                },
                {
                  id: "second",
                  alertType: "decision",
                  title: "Second",
                  body: "Body",
                  attempts: 1,
                },
              ]
            : [
                {
                  id: "first",
                  alertType: "advisory",
                  title: "First",
                  body: "Body",
                  attempts,
                },
              ],
        ),
      })
      const telegram = client({
        sendMessage: vi.fn(async () => {
          if (attempts === 1) throw new TelegramError("telegram_rate_limited", 5)
          throw new Error("must not send beyond attempt cap")
        }),
      })
      const { instance } = worker(repo, telegram, new Date("2026-12-27T12:00:00.000Z"))
      const result = await instance.runOnce()
      expect(result.failed).toBe(1)
      if (attempts === 1) {
        expect(telegram.sendMessage).toHaveBeenCalledTimes(1)
        expect(repo.markFailed).toHaveBeenCalledWith(
          "first",
          "telegram_rate_limited",
          expect.any(Date),
          false,
        )
      } else {
        expect(telegram.sendMessage).not.toHaveBeenCalled()
        expect(repo.markFailed).toHaveBeenCalledWith(
          "first",
          "telegram_max_attempts_exceeded",
          expect.any(Date),
          true,
        )
      }
    }
  })
})
