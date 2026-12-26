import { Pool } from "pg"
import { afterAll, afterEach, describe, expect, it } from "vitest"

import { EngineeringMonitorRepository } from "../server/src/worker/engineering-monitor-repository"

const baseUrl = process.env.WORKER_TEST_DATABASE_URL
const suite = baseUrl ? describe : describe.skip

suite("EngineeringMonitorRepository lease SQL", () => {
  const pool = baseUrl
    ? new Pool({ connectionString: baseUrl, options: "-c role=hivorr_worker" })
    : null
  const repoA = pool ? new EngineeringMonitorRepository(pool, "worker-a", 80) : null
  const repoB = pool ? new EngineeringMonitorRepository(pool, "worker-b", 80) : null

  afterEach(async () => {
    if (!pool) return
    await pool.query(
      `update engineering.job_leases
          set lease_owner = null, lease_until = null,
              next_run_at = now() + interval '1 day', updated_at = now()
        where job_key in ('osv_advisories', 'npm_registry_releases')`,
    )
  })

  afterAll(async () => {
    if (pool) await pool.end()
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
})
