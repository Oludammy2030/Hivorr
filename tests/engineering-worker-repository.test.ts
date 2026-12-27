import { Pool } from "pg"
import { afterAll, afterEach, describe, expect, it } from "vitest"

import { type OsvMatchRecord, type OsvWatchTarget } from "../server/src/integrations/engineering"
import { EngineeringMonitorRepository } from "../server/src/worker/engineering-monitor-repository"

const baseUrl = process.env.WORKER_TEST_DATABASE_URL
const suite = baseUrl ? describe : describe.skip

function match(
  componentId: string,
  advisoryId: string,
  name = "example",
  version = "1.0.0",
): OsvMatchRecord {
  const target: OsvWatchTarget = { componentId, name, version }
  return {
    target,
    advisory: {
      advisoryId,
      summary: `${advisoryId} summary`,
      severity: "high",
      publishedAt: null,
      modifiedAt: null,
      withdrawnAt: null,
      references: ["https://example.test/advisory"],
      raw: { id: advisoryId },
    },
    matchStatus: "affected",
    affectedRange: "introduced 0",
    fixedVersion: "2.0.0",
  }
}

suite("EngineeringMonitorRepository database integration", () => {
  const pool = baseUrl
    ? new Pool({ connectionString: baseUrl, options: "-c role=hivorr_worker" })
    : null
  const adminPool = baseUrl ? new Pool({ connectionString: baseUrl }) : null
  const repoA = pool ? new EngineeringMonitorRepository(pool, "worker-a", 80) : null
  const repoB = pool ? new EngineeringMonitorRepository(pool, "worker-b", 80) : null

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
    const result = await adminPool.query<{ id: string }>(
      `insert into engineering.sbom_imports
         (environment, release_sha, source_ref, sbom_format, spec_version, sbom_digest,
          component_count, imported_by)
       values ($1, $2, 'test:seed', 'cyclonedx-json', '1.6', $3, 0, 'test')
       returning id`,
      [
        environment,
        "a".repeat(40),
        environment === "development" ? "c".repeat(64) : "b".repeat(64),
      ],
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

  afterEach(async () => {
    if (!pool || !adminPool) return
    await adminPool.query(
      `delete from engineering.component_advisories;
       delete from engineering.installations;
       delete from engineering.releases;
       delete from engineering.advisories;
       delete from engineering.sbom_imports;
       delete from engineering.source_sync_runs;
       delete from engineering.source_states;
       delete from engineering.components;`,
    )
    await adminPool.query(
      `update engineering.job_leases
          set lease_owner = null, lease_until = null,
              next_run_at = now() + interval '1 day', updated_at = now()
        where job_key in ('osv_advisories', 'npm_registry_releases')`,
    )
  })

  afterAll(async () => {
    if (pool) await pool.end()
    if (adminPool) await adminPool.end()
  })

  it("allows only one owner, blocks completion by another and enforces next_run_at after completion", async () => {
    if (!pool || !repoA || !repoB) throw new Error("database not configured")
    await pool
      .query(`delete from engineering.job_leases where job_key = 'osv_advisories'`)
      .catch(() => undefined)
    await pool.query(
      `update engineering.job_leases
          set lease_owner = null, lease_until = null,
              next_run_at = now() - interval '1 minute', updated_at = now()
        where job_key = 'osv_advisories'`,
    )
    const first = await repoA.claimJob("osv_advisories")
    const blocked = await repoB.claimJob("osv_advisories")
    expect(first).toBe(true)
    expect(blocked).toBe(false)
    expect(
      await repoB.completeJob("osv_advisories", "succeeded", new Date(Date.now() + 60_000), null),
    ).toBe(false)
    expect(
      await repoA.completeJob("osv_advisories", "succeeded", new Date(Date.now() + 60_000), null),
    ).toBe(true)
    expect(await repoA.claimJob("osv_advisories")).toBe(false)
  })

  it("lets another worker claim after lease expiry while the old owner cannot complete", async () => {
    if (!pool || !repoA || !repoB) throw new Error("database not configured")
    await pool.query(
      `insert into engineering.job_leases (job_key, next_run_at)
       values ('osv_advisories', now() - interval '1 minute')
       on conflict (job_key) do update
         set lease_owner = null, lease_until = null,
             next_run_at = now() - interval '1 minute', updated_at = now()`,
    )
    expect(await repoA.claimJob("osv_advisories")).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(await repoB.claimJob("osv_advisories")).toBe(true)
    expect(
      await repoA.completeJob("osv_advisories", "succeeded", new Date(Date.now() + 60_000), null),
    ).toBe(false)
    expect(
      await repoB.completeJob("osv_advisories", "succeeded", new Date(Date.now() + 60_000), null),
    ).toBe(true)
  })

  it("pages watched targets by cursor and excludes development installations", async () => {
    if (!pool || !repoA || !adminPool) throw new Error("database not configured")
    const staging = await seedSbomImport("staging")
    const development = await seedSbomImport("development")
    const beta = await seedComponent("npm:beta", "beta")
    const alpha = await seedComponent("npm:alpha", "alpha")
    const devOnly = await seedComponent("npm:dev-only", "dev-only")
    await seedInstallation(beta, staging, "staging", "2.0.0")
    await seedInstallation(alpha, staging, "staging", "1.0.0")
    await seedInstallation(devOnly, development, "development", "1.0.0")

    await repoA.beginRun("osv")
    expect(await repoA.getSourceCursor("osv")).toBeNull()
    await repoA.setSourceCursor("osv", "alpha|1.0.0|placeholder")
    expect(await repoA.getSourceCursor("osv")).toBe("alpha|1.0.0|placeholder")
    await repoA.setSourceCursor("osv", null)

    const first = await repoA.listTargets("npm", null, 1)
    expect(first.hasMore).toBe(true)
    expect(first.targets).toHaveLength(1)
    expect(first.targets[0]).toMatchObject({ componentId: alpha, name: "alpha", version: "1.0.0" })
    expect(first.targets[0].targetKey).toBe(`alpha|1.0.0|${alpha}`)
    const second = await repoA.listTargets("npm", first.targets[0].targetKey, 1)
    expect(second.hasMore).toBe(false)
    expect(second.targets).toHaveLength(1)
    expect(second.targets[0]).toMatchObject({ componentId: beta, name: "beta", version: "2.0.0" })
    const third = await repoA.listTargets("npm", second.targets[0].targetKey, 1)
    expect(third).toEqual({ targets: [], hasMore: false })
  })

  it("escalates source failures, resets on success and reaps stale running runs", async () => {
    if (!pool || !repoA || !adminPool) throw new Error("database not configured")
    const firstRun = await repoA.beginRun("osv")
    await repoA.recordSourceProgress("osv")
    let state = await adminPool.query(
      "select status, consecutive_failures, last_error_code, cycle_has_failures from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "healthy",
      consecutive_failures: 0,
      last_error_code: null,
      cycle_has_failures: false,
    })
    await repoA.recordSourceFailure("osv", "osv_query_failed")
    state = await adminPool.query(
      "select status, consecutive_failures, last_error_code from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "degraded",
      consecutive_failures: 1,
      last_error_code: "osv_query_failed",
    })
    await repoA.recordSourceFailure("osv", "osv_detail_failed")
    state = await adminPool.query(
      "select status, consecutive_failures, last_error_code, cycle_has_failures from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "failed",
      consecutive_failures: 2,
      last_error_code: "osv_detail_failed",
      cycle_has_failures: true,
    })
    await repoA.recordSourceProgress("osv")
    state = await adminPool.query(
      "select status, consecutive_failures, last_error_code, cycle_has_failures from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "failed",
      consecutive_failures: 2,
      last_error_code: "osv_detail_failed",
      cycle_has_failures: true,
    })
    await repoA.recordSourceSuccess("osv")
    state = await adminPool.query(
      "select status, consecutive_failures, last_error_code, cycle_has_failures from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "failed",
      consecutive_failures: 2,
      last_error_code: "osv_detail_failed",
      cycle_has_failures: false,
    })
    await repoA.recordSourceSuccess("osv")
    state = await adminPool.query(
      "select status, consecutive_failures, last_error_code, cycle_has_failures from engineering.source_states where source = 'osv'",
    )
    expect(state.rows[0]).toEqual({
      status: "healthy",
      consecutive_failures: 0,
      last_error_code: null,
      cycle_has_failures: false,
    })

    await adminPool.query(
      "update engineering.source_sync_runs set started_at = now() - interval '3 hours' where id = $1",
      [firstRun],
    )
    const secondRun = await repoA.beginRun("osv")
    expect(secondRun).not.toBe(firstRun)
    const runs = await adminPool.query(
      "select id, status, error_code from engineering.source_sync_runs order by started_at",
    )
    expect(runs.rows).toEqual([
      { id: firstRun, status: "failed", error_code: "run_stale" },
      { id: secondRun, status: "running", error_code: null },
    ])
    await repoA.finishRun(firstRun, "succeeded", 0, null)
    const staleUpdate = await pool.query(
      "update engineering.source_sync_runs set status = 'succeeded' where id = $1",
      [firstRun],
    )
    expect(staleUpdate.rowCount).toBe(0)
  })

  it("replaces advisory matches, keeps evidence compact and toggles latest releases", async () => {
    if (!pool || !repoA || !adminPool) throw new Error("database not configured")
    await repoA.beginRun("osv")
    const componentId = await seedComponent("npm:example", "example")
    const target: OsvWatchTarget = { componentId, name: "example", version: "1.0.0" }

    expect(await repoA.replaceMatches(target, [match(componentId, "GHSA-one")])).toBe(1)
    let stored = await adminPool.query(
      `select a.advisory_id, a.references_urls, a.raw_evidence
         from engineering.component_advisories ca
         join engineering.advisories a on a.id = ca.advisory_id`,
    )
    expect(stored.rowCount).toBe(1)
    expect(stored.rows[0].references_urls).toEqual(["https://example.test/advisory"])
    expect(stored.rows[0].raw_evidence).toEqual({
      id: "GHSA-one",
      severity: "high",
      publishedAt: null,
      modifiedAt: null,
      withdrawnAt: null,
    })

    expect(
      await repoA.replaceMatches(target, [
        match(componentId, "GHSA-one"),
        match(componentId, "GHSA-two"),
      ]),
    ).toBe(2)
    expect(await repoA.replaceMatches(target, [match(componentId, "GHSA-two")])).toBe(1)
    stored = await adminPool.query(
      `select a.advisory_id
         from engineering.component_advisories ca
         join engineering.advisories a on a.id = ca.advisory_id`,
    )
    expect(stored.rows.map((row) => row.advisory_id)).toEqual(["GHSA-two"])
    const advisoryRows = await adminPool.query(
      "select count(*)::int as count from engineering.advisories",
    )
    expect(advisoryRows.rows[0].count).toBe(2)

    await repoA.recordLatestRelease({
      target: { componentId, name: "example" },
      version: "1.0.0",
      channel: "stable",
      releaseUrl: "https://www.npmjs.com/package/example/v/1.0.0",
      notesUrl: null,
    })
    await repoA.recordLatestRelease({
      target: { componentId, name: "example" },
      version: "2.0.0",
      channel: "stable",
      releaseUrl: "https://www.npmjs.com/package/example/v/2.0.0",
      notesUrl: null,
    })
    const releases = await adminPool.query(
      "select version, is_latest from engineering.releases order by version",
    )
    expect(releases.rows).toEqual([
      { version: "1.0.0", is_latest: false },
      { version: "2.0.0", is_latest: true },
    ])
  })
})
