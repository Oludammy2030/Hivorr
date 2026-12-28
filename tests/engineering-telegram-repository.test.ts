import { Pool } from "pg"
import { afterAll, afterEach, describe, expect, it } from "vitest"

import type { EngineeringAlertDraft } from "../server/src/worker/engineering-telegram-repository"
import { EngineeringTelegramRepository } from "../server/src/worker/engineering-telegram-repository"

const baseUrl = process.env.WORKER_TEST_DATABASE_URL
const suite = baseUrl ? describe : describe.skip

suite("EngineeringTelegramRepository database integration", () => {
  const pool = baseUrl
    ? new Pool({ connectionString: baseUrl, options: "-c role=hivorr_worker" })
    : null
  const adminPool = baseUrl ? new Pool({ connectionString: baseUrl }) : null
  const repoA = pool ? new EngineeringTelegramRepository(pool, "worker-a", 60_000) : null
  const repoB = pool ? new EngineeringTelegramRepository(pool, "worker-b", 60_000) : null

  async function cleanup(): Promise<void> {
    if (!adminPool) return
    await adminPool.query("delete from engineering.telegram_alerts")
    await adminPool.query(
      `update engineering.job_leases
          set lease_owner = null, lease_until = null,
              next_run_at = now() + interval '1 day', updated_at = now()
        where job_key = 'engineering_alerts'`,
    )
    await adminPool.query(
      `alter table engineering.decisions
         disable trigger engineering_decisions_guard`,
    )
    try {
      await adminPool.query("delete from engineering.decisions")
    } finally {
      await adminPool.query(
        `alter table engineering.decisions
           enable trigger engineering_decisions_guard`,
      )
    }
    await adminPool.query("delete from admin.approval_requests where reason like 'alert test%'")
    await adminPool.query("delete from engineering.component_advisories")
    await adminPool.query("delete from engineering.installations")
    await adminPool.query("delete from engineering.releases")
    await adminPool.query("delete from engineering.advisories")
    await adminPool.query("delete from engineering.sbom_imports")
    await adminPool.query("delete from engineering.source_sync_runs")
    await adminPool.query("delete from engineering.source_states")
    await adminPool.query("delete from engineering.components")
    await adminPool.query("delete from identity.users where email = 'alert-test@example.test'")
    await adminPool.query("delete from identity.accounts where legal_name = 'Alert Test Ltd'")
  }

  async function seedComponent(key: string, name: string): Promise<string> {
    if (!adminPool) throw new Error("database not configured")
    const result = await adminPool.query<{ id: string }>(
      `insert into engineering.components (component_key, name, category)
       values ($1, $2, 'library')
       returning id`,
      [key, name],
    )
    return result.rows[0].id
  }

  async function seedSbomImport(environment: string): Promise<string> {
    if (!adminPool) throw new Error("database not configured")
    const digest = environment === "staging" ? "b".repeat(64) : "c".repeat(64)
    const result = await adminPool.query<{ id: string }>(
      `insert into engineering.sbom_imports
         (environment, release_sha, source_ref, sbom_format, spec_version, sbom_digest,
          component_count, imported_by)
       values ($1, $2, 'test:alert', 'cyclonedx-json', '1.6', $3, 0, 'test')
       returning id`,
      [environment, "a".repeat(40), digest],
    )
    return result.rows[0].id
  }

  async function seedInstallation(
    componentId: string,
    importId: string,
    environment: string,
    version: string,
  ): Promise<void> {
    if (!adminPool) throw new Error("database not configured")
    await adminPool.query(
      `insert into engineering.installations
         (component_id, sbom_import_id, environment, ecosystem, version, source, is_current)
       values ($1, $2, $3, 'npm', $4, 'sbom', true)`,
      [componentId, importId, environment, version],
    )
  }

  async function seedIdentity(): Promise<string> {
    if (!adminPool) throw new Error("database not configured")
    const account = await adminPool.query<{ id: string }>(
      "insert into identity.accounts (legal_name) values ('Alert Test Ltd') returning id",
    )
    const user = await adminPool.query<{ id: string }>(
      `insert into identity.users (account_id, email, display_name)
       values ($1, 'alert-test@example.test', 'Alert Test')
       returning id`,
      [account.rows[0].id],
    )
    return user.rows[0].id
  }

  afterEach(async () => {
    await cleanup()
  })

  afterAll(async () => {
    if (pool) await pool.end()
    if (adminPool) await adminPool.end()
  })

  it("claims the engineering_alerts job with one owner and honours next_run_at", async () => {
    if (!pool || !repoA || !repoB || !adminPool) throw new Error("database not configured")
    await adminPool.query("delete from engineering.job_leases where job_key = 'engineering_alerts'")
    expect(await repoA.claimJob()).toBe(true)
    expect(await repoB.claimJob()).toBe(false)
    expect(await repoB.completeJob("succeeded", new Date(Date.now() + 60_000), null)).toBe(false)
    expect(await repoA.completeJob("succeeded", new Date(Date.now() + 60_000), null)).toBe(true)
    expect(await repoA.claimJob()).toBe(false)
  })

  it("lists all four candidate categories from current engineering observations", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    const staging = await seedSbomImport("staging")
    const production = await seedSbomImport("production")
    const development = await seedSbomImport("development")
    const example = await seedComponent("npm:example", "example")
    const devOnly = await seedComponent("npm:dev-only", "dev-only")
    await seedInstallation(example, staging, "staging", "1.0.0")
    await seedInstallation(example, production, "production", "1.0.0")
    await seedInstallation(devOnly, development, "development", "1.0.0")
    const devAdvisory = await adminPool.query<{ id: string }>(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-dev-critical', 'Development only issue', 'critical') returning id`,
    )
    await adminPool.query(
      `insert into engineering.component_advisories
         (component_id, advisory_id, installed_version, match_status)
       values ($1, $2, '1.0.0', 'affected')`,
      [devOnly, devAdvisory.rows[0].id],
    )

    const critical = await adminPool.query<{ id: string }>(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-critical', 'Critical issue', 'critical') returning id`,
    )
    const high = await adminPool.query<{ id: string }>(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-high', 'High issue', 'high') returning id`,
    )
    const medium = await adminPool.query<{ id: string }>(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-medium', 'Medium issue', 'medium') returning id`,
    )
    const withdrawn = await adminPool.query<{ id: string }>(
      `insert into engineering.advisories (source, advisory_id, summary, severity, withdrawn_at)
       values ('osv', 'GHSA-withdrawn', 'Withdrawn issue', 'critical', now()) returning id`,
    )
    await adminPool.query(
      `insert into engineering.component_advisories
         (component_id, advisory_id, installed_version, match_status, fixed_version)
       values ($1, $2, '1.0.0', 'affected', '2.0.0'),
              ($1, $3, '1.0.0', 'affected', null),
              ($1, $4, '1.0.0', 'affected', null),
              ($1, $5, '1.0.0', 'affected', null)`,
      [example, critical.rows[0].id, high.rows[0].id, medium.rows[0].id, withdrawn.rows[0].id],
    )
    await adminPool.query(
      `insert into engineering.releases
         (component_id, source, version, channel, is_latest, release_url)
       values ($1, 'npm_registry', '2.0.0', 'stable', true,
               'https://www.npmjs.com/package/example/v/2.0.0')`,
      [example],
    )

    const requester = await seedIdentity()
    const approval = await adminPool.query<{ id: string }>(
      `insert into admin.approval_requests
         (reference, action_type, target_type, target_id, risk_level,
          requester_user_id, reason)
       values ('APR-ALERT-TEST', 'engineering.update_decision', 'engineering_component',
               $1::text, 'high', $2, 'alert test request')
       returning id`,
      [example, requester],
    )
    await adminPool.query(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, rationale, evidence, requested_by)
       values ($1, 'APR-ALERT-TEST', 'engineering.update_decision', $2,
               '1.0.0', '2.0.0', 'alert test rationale', '{}'::jsonb, $3)`,
      [approval.rows[0].id, example, requester],
    )
    await adminPool.query(
      `insert into engineering.source_states
         (source, status, last_error_code, consecutive_failures, last_attempt_at, last_success_at)
       values ('osv', 'failed', 'osv_query_failed', 2, now(), now() - interval '1 hour'),
              ('npm_registry', 'degraded', 'npm_registry_partial', 1, now(),
               now() - interval '2 hours')`,
    )

    const candidates = await repoA.listCandidates()
    expect(candidates.advisories).toHaveLength(2)
    expect(candidates.advisories.map((row) => [row.advisoryId, row.severity])).toEqual([
      ["GHSA-critical", "critical"],
      ["GHSA-high", "high"],
    ])
    expect(candidates.advisories[0].environments).toEqual(["production", "staging"])
    expect(candidates.updates).toHaveLength(1)
    expect(candidates.updates[0]).toMatchObject({
      componentName: "example",
      installedVersion: "1.0.0",
      latestVersion: "2.0.0",
    })
    expect(candidates.decisions).toHaveLength(1)
    expect(candidates.decisions[0]).toMatchObject({
      approvalReference: "APR-ALERT-TEST",
      actionType: "engineering.update_decision",
      componentName: "example",
    })
    expect(candidates.sources).toHaveLength(2)
    expect(candidates.sources.map((row) => [row.source, row.status])).toEqual([
      ["npm_registry", "degraded"],
      ["osv", "failed"],
    ])
    expect(candidates.sources[1]).toMatchObject({
      source: "osv",
      status: "failed",
      lastErrorCode: "osv_query_failed",
      consecutiveFailures: 2,
    })
  })

  it("deduplicates alert drafts and applies quiet-hours held/pending scheduling", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    const base: Omit<
      EngineeringAlertDraft,
      "dedupeKey" | "alertType" | "severity" | "bypassQuietHours"
    > = {
      title: "Title",
      body: "Body",
      payload: { key: "value" },
    }
    const drafts: EngineeringAlertDraft[] = [
      {
        ...base,
        alertType: "advisory",
        dedupeKey: "advisory:one",
        severity: "critical",
        bypassQuietHours: true,
      },
      {
        ...base,
        alertType: "advisory",
        dedupeKey: "advisory:two",
        severity: "high",
        bypassQuietHours: false,
      },
      {
        ...base,
        alertType: "update",
        dedupeKey: "update:one",
        severity: "normal",
        bypassQuietHours: false,
      },
    ]
    expect(await repoA.insertAlerts(drafts, true)).toBe(3)
    expect(await repoA.insertAlerts(drafts, true)).toBe(0)

    const rows = await adminPool.query<{
      dedupe_key: string
      status: string
      bypass_quiet_hours: boolean
      payload: unknown
    }>(
      `select dedupe_key, status, bypass_quiet_hours, payload
         from engineering.telegram_alerts
        order by dedupe_key`,
    )
    expect(rows.rows).toEqual([
      {
        dedupe_key: "advisory:one",
        status: "pending",
        bypass_quiet_hours: true,
        payload: { key: "value" },
      },
      {
        dedupe_key: "advisory:two",
        status: "held",
        bypass_quiet_hours: false,
        payload: { key: "value" },
      },
      {
        dedupe_key: "update:one",
        status: "held",
        bypass_quiet_hours: false,
        payload: { key: "value" },
      },
    ])

    expect(
      await repoA.insertAlerts(
        [
          {
            ...base,
            alertType: "decision",
            dedupeKey: "decision:one",
            severity: "normal",
            bypassQuietHours: false,
          },
        ],
        false,
      ),
    ).toBe(1)
    const pending = await adminPool.query<{ status: string }>(
      "select status from engineering.telegram_alerts where dedupe_key = 'decision:one'",
    )
    expect(pending.rows[0].status).toBe("pending")
  })

  it("records digest state, folds held alerts into the digest and remains idempotent", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    const base: Omit<
      EngineeringAlertDraft,
      "dedupeKey" | "alertType" | "severity" | "bypassQuietHours"
    > = {
      title: "Held title",
      body: "Held body",
      payload: {},
    }
    await repoA.insertAlerts(
      [
        {
          ...base,
          alertType: "update",
          dedupeKey: "update:held-one",
          severity: "normal",
          bypassQuietHours: false,
        },
        {
          ...base,
          alertType: "decision",
          dedupeKey: "decision:held-two",
          severity: "normal",
          bypassQuietHours: false,
        },
        {
          ...base,
          alertType: "advisory",
          dedupeKey: "advisory:pending-critical",
          severity: "critical",
          bypassQuietHours: true,
        },
      ],
      true,
    )
    const now = new Date()
    const start = new Date(now.getTime() - 2 * 60 * 60 * 1000)
    const end = new Date(now.getTime() + 2 * 60 * 60 * 1000)
    const snapshot = await repoA.digestSnapshot(start, end, new Date(now.getTime() + 1_000))
    expect(snapshot.alertsToday).toBe(3)
    expect(snapshot.heldTotal).toBe(2)
    expect(snapshot.heldItems.map((item) => item.alertType).sort()).toEqual(["decision", "update"])

    const digest: EngineeringAlertDraft = {
      alertType: "digest",
      dedupeKey: "digest:2026-12-27",
      severity: "normal",
      bypassQuietHours: false,
      title: "Engineering daily digest - 2026-12-27",
      body: "Digest body",
      payload: {},
    }
    expect(await repoA.insertDigest(digest)).toBe(true)
    expect(await repoA.insertDigest(digest)).toBe(false)
    const afterInsert = await adminPool.query<{ dedupe_key: string; status: string }>(
      "select dedupe_key, status from engineering.telegram_alerts order by dedupe_key",
    )
    expect(Object.fromEntries(afterInsert.rows.map((row) => [row.dedupe_key, row.status]))).toEqual(
      {
        "advisory:pending-critical": "pending",
        "decision:held-two": "held",
        "digest:2026-12-27": "pending",
        "update:held-one": "held",
      },
    )
    const digestRow = await adminPool.query<{ id: string }>(
      "select id from engineering.telegram_alerts where dedupe_key = 'digest:2026-12-27'",
    )
    expect(await repoA.markSent(digestRow.rows[0].id, "99")).toBe(true)
    const afterSend = await adminPool.query<{
      dedupe_key: string
      status: string
      digested_at: string | null
    }>(
      "select dedupe_key, status, digested_at from engineering.telegram_alerts order by dedupe_key",
    )
    expect(
      Object.fromEntries(
        afterSend.rows.map((row) => [
          row.dedupe_key,
          { status: row.status, digested: row.digested_at !== null },
        ]),
      ),
    ).toEqual({
      "advisory:pending-critical": { status: "pending", digested: false },
      "decision:held-two": { status: "digested", digested: true },
      "digest:2026-12-27": { status: "sent", digested: false },
      "update:held-one": { status: "digested", digested: true },
    })
  })

  it("suppresses non-bypass pending deliveries while quiet hours are active", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    const base = { title: "Quiet test", body: "Body", payload: {} }
    await repoA.insertAlerts(
      [
        {
          ...base,
          alertType: "update",
          dedupeKey: "update:non-critical",
          severity: "normal",
          bypassQuietHours: false,
        },
        {
          ...base,
          alertType: "advisory",
          dedupeKey: "advisory:critical",
          severity: "critical",
          bypassQuietHours: true,
        },
      ],
      false,
    )
    const quietClaim = await repoA.claimDeliveries(10, true)
    expect(quietClaim).toHaveLength(1)
    expect(quietClaim[0].alertType).toBe("advisory")
    const normalClaim = await repoA.claimDeliveries(10, false)
    expect(normalClaim).toHaveLength(1)
    expect(normalClaim[0].alertType).toBe("update")
  })

  it("leases delivery attempts, marks sent rows, and retries or dead-letters failures", async () => {
    if (!repoA || !repoB || !adminPool) throw new Error("database not configured")
    const draft: EngineeringAlertDraft = {
      alertType: "update",
      dedupeKey: "update:delivery-one",
      severity: "normal",
      bypassQuietHours: false,
      title: "Update observed",
      body: "Update body",
      payload: {},
    }
    await repoA.insertAlerts([draft], false)
    const claimed = await repoA.claimDeliveries(10)
    expect(claimed).toHaveLength(1)
    expect(claimed[0]).toMatchObject({
      alertType: "update",
      title: "Update observed",
      body: "Update body",
      attempts: 1,
    })
    expect(await repoB.claimDeliveries(10)).toEqual([])
    expect(await repoA.markSent(claimed[0].id, "42")).toBe(true)
    expect(await repoA.markSent(claimed[0].id, "43")).toBe(false)
    const sent = await adminPool.query<{
      status: string
      sent_at: string | null
      telegram_message_id: string | null
    }>(
      "select status, sent_at, telegram_message_id from engineering.telegram_alerts where id = $1",
      [claimed[0].id],
    )
    expect(sent.rows[0].status).toBe("sent")
    expect(sent.rows[0].sent_at).not.toBeNull()
    expect(sent.rows[0].telegram_message_id).toBe("42")

    await repoA.insertAlerts(
      [
        {
          ...draft,
          dedupeKey: "update:delivery-two",
        },
      ],
      false,
    )
    const first = await repoA.claimDeliveries(10)
    expect(first).toHaveLength(1)
    expect(
      await repoA.markFailed(
        first[0].id,
        "telegram_http_failed",
        new Date(Date.now() - 1_000),
        false,
      ),
    ).toBe(true)
    const second = await repoA.claimDeliveries(10)
    expect(second).toHaveLength(1)
    expect(second[0].attempts).toBe(2)
    expect(
      await repoA.markFailed(
        second[0].id,
        "telegram_http_failed",
        new Date(Date.now() + 60_000),
        true,
      ),
    ).toBe(true)
    const failed = await adminPool.query<{ status: string; last_error_code: string }>(
      "select status, last_error_code from engineering.telegram_alerts where id = $1",
      [second[0].id],
    )
    expect(failed.rows[0]).toEqual({
      status: "failed",
      last_error_code: "telegram_http_failed",
    })
    expect(await repoA.claimDeliveries(10)).toEqual([])
  })
})
