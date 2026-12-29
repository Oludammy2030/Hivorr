import { Pool } from "pg"
import { afterAll, afterEach, describe, expect, it } from "vitest"

import { EngineeringReleaseEvidenceRepository } from "../server/src/worker/engineering-release-evidence-repository"
import type { EngineeringReleaseEvidenceDraft } from "../server/src/worker/engineering-release-evidence-repository"

const baseUrl = process.env.WORKER_TEST_DATABASE_URL
const suite = baseUrl ? describe : describe.skip

suite("EngineeringReleaseEvidenceRepository database integration", () => {
  const pool = baseUrl
    ? new Pool({ connectionString: baseUrl, options: "-c role=hivorr_worker" })
    : null
  const adminPool = baseUrl ? new Pool({ connectionString: baseUrl }) : null
  const repoA = pool ? new EngineeringReleaseEvidenceRepository(pool, "worker-a", 60_000) : null
  const repoB = pool ? new EngineeringReleaseEvidenceRepository(pool, "worker-b", 60_000) : null

  function draft(
    overrides: Partial<EngineeringReleaseEvidenceDraft> = {},
  ): EngineeringReleaseEvidenceDraft {
    return {
      repository: "Oludammy2030/Hivorr",
      releaseSha: "a".repeat(40),
      environment: "staging",
      evidenceType: "staging_verification",
      sourceId: "run:123",
      fingerprint: "d".repeat(64),
      status: "success",
      title: "Staging verification succeeded",
      summary: "Staging deployment gate run #7 succeeded.",
      url: "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
      occurredAt: "2026-12-28T00:05:00.000Z",
      payload: { runId: "123" },
      ...overrides,
    }
  }

  async function cleanup(): Promise<void> {
    if (!adminPool) return
    const client = await adminPool.connect()
    try {
      await client.query("begin")
      await client.query(
        `alter table engineering.release_evidence
           disable trigger engineering_release_evidence_immutable`,
      )
      await client.query(
        "alter table engineering.release_evidence disable trigger engineering_release_evidence_no_truncate",
      )
      await client.query("delete from engineering.release_evidence")
      await client.query(
        "alter table engineering.release_evidence enable trigger engineering_release_evidence_immutable",
      )
      await client.query(
        "alter table engineering.release_evidence enable trigger engineering_release_evidence_no_truncate",
      )
      await client.query(
        `update engineering.job_leases
            set lease_owner = null, lease_until = null,
                next_run_at = now() + interval '1 day', updated_at = now()
          where job_key = 'engineering_release_evidence'`,
      )
      await client.query("commit")
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  afterEach(async () => {
    await cleanup()
  })

  afterAll(async () => {
    if (pool) await pool.end()
    if (adminPool) await adminPool.end()
  })

  it("claims the engineering_release_evidence job with one owner and honours next_run_at", async () => {
    if (!pool || !repoA || !repoB || !adminPool) throw new Error("database not configured")
    await adminPool.query(
      "delete from engineering.job_leases where job_key = 'engineering_release_evidence'",
    )
    expect(await repoA.claimJob()).toBe(true)
    expect(await repoB.claimJob()).toBe(false)
    expect(await repoB.completeJob("succeeded", new Date(Date.now() + 60_000), null)).toBe(false)
    expect(await repoA.completeJob("succeeded", new Date(Date.now() + 60_000), null)).toBe(true)
    expect(await repoA.claimJob()).toBe(false)
  })

  it("allows a second worker to take over an expired release-evidence lease", async () => {
    if (!repoA || !repoB || !adminPool) throw new Error("database not configured")
    const updated = await adminPool.query(
      `update engineering.job_leases
          set lease_owner = 'worker-a', lease_until = now() - interval '1 minute',
              next_run_at = now() - interval '1 minute', updated_at = now()
        where job_key = 'engineering_release_evidence'`,
    )
    expect(updated.rowCount).toBe(1)
    expect(await repoB.claimJob()).toBe(true)
    expect(await repoA.claimJob()).toBe(false)
  })

  it("appends deduped evidence and leaves existing rows unchanged on conflict", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    expect(await repoA.insertEvidence([draft()])).toBe(1)
    expect(await repoA.insertEvidence([draft()])).toBe(0)
    expect(
      await repoA.insertEvidence([
        draft({
          evidenceType: "founder_approval",
          environment: "release",
          sourceId: "issue:12:comment:456",
          fingerprint: "e".repeat(64),
          status: "approved",
        }),
        draft({
          evidenceType: "production_deployment",
          environment: "production",
          sourceId: "run:200",
          fingerprint: "f".repeat(64),
        }),
      ]),
    ).toBe(2)
    const rows = await adminPool.query(
      `select evidence_type, environment, status
         from engineering.release_evidence
        order by evidence_type`,
    )
    expect(rows.rows).toEqual([
      { evidence_type: "founder_approval", environment: "release", status: "approved" },
      { evidence_type: "production_deployment", environment: "production", status: "success" },
      { evidence_type: "staging_verification", environment: "staging", status: "success" },
    ])
  })

  it("inserts new rows while ignoring duplicates in the same batch", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    expect(await repoA.insertEvidence([draft()])).toBe(1)
    expect(
      await repoA.insertEvidence([
        draft(),
        draft({
          evidenceType: "production_deployment",
          environment: "production",
          sourceId: "run:999",
          fingerprint: "a".repeat(64),
        }),
      ]),
    ).toBe(1)
    const rows = await adminPool.query(
      `select source_id
         from engineering.release_evidence
        order by source_id`,
    )
    expect(rows.rows.map((row) => row.source_id)).toEqual(["run:123", "run:999"])
  })

  it("appends a new immutable snapshot when the observed state changes", async () => {
    if (!repoA || !adminPool) throw new Error("database not configured")
    expect(await repoA.insertEvidence([draft()])).toBe(1)
    expect(
      await repoA.insertEvidence([
        draft({
          fingerprint: "9".repeat(64),
          status: "failure",
          occurredAt: "2026-12-28T00:10:00.000Z",
        }),
      ]),
    ).toBe(1)
    const rows = await adminPool.query(
      `select status
         from engineering.release_evidence
        where source_id = 'run:123'
        order by occurred_at`,
    )
    expect(rows.rows.map((row) => row.status)).toEqual(["success", "failure"])
  })

  it("denies worker updates, deletes and truncates through least-privilege grants", async () => {
    if (!repoA || !pool || !adminPool) throw new Error("database not configured")
    await repoA.insertEvidence([draft()])
    await expect(
      pool.query("update engineering.release_evidence set status = 'changed'"),
    ).rejects.toMatchObject({ code: "42501" })
    await expect(pool.query("delete from engineering.release_evidence")).rejects.toMatchObject({
      code: "42501",
    })
    await expect(pool.query("truncate engineering.release_evidence")).rejects.toMatchObject({
      code: "42501",
    })
    const count = await adminPool.query(
      "select count(*)::int as count from engineering.release_evidence",
    )
    expect(count.rows[0].count).toBe(1)
  })
})
