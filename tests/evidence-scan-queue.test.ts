import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { EvidenceScanRepository } from "../server/src/worker/evidence-scan-repository"

/**
 * Evidence scan queue integration (EP-02-070 follow-up).
 *
 * The worker unit tests use a fake repository, so they cannot see the SQL that
 * schedules the retry. These tests call the real claim/release/record functions
 * on a migrated database: a release must set a future retry time, the claim must
 * honour it, and the delay must grow exponentially to a ceiling.
 */

const baseUrl = process.env.WORKER_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_evidence_queue_test_${Date.now()}`

describeIntegration("evidence scan queue integration", () => {
  let admin: Client
  let setup: Client
  let pool: Pool
  let repository: EvidenceScanRepository
  let otherWorker: EvidenceScanRepository
  let submissionId: string
  let accountId: string

  async function insertEvidence(objectKey: string): Promise<string> {
    const result = await setup.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, content_type, size_bytes, sha256)
       values ($1, $2, $3, 'application/pdf', 2048, $4)
       returning id`,
      [submissionId, accountId, objectKey, "a".repeat(64)],
    )
    return result.rows[0].id
  }

  async function makeClaimable(id: string, attempts?: number): Promise<void> {
    await setup.query(
      `update profile.verification_evidence
          set scan_claimed_at = null,
              scan_claimed_by = null,
              scan_next_attempt_at = now() - interval '1 second'
              ${attempts === undefined ? "" : ", scan_attempts = $2"}
        where id = $1`,
      attempts === undefined ? [id] : [id, attempts],
    )
  }

  async function row(id: string) {
    const result = await setup.query(
      `select scan_state, scan_attempts, scan_claimed_at, scan_claimed_by,
              scan_next_attempt_at, scanned_at
         from profile.verification_evidence
        where id = $1`,
      [id],
    )
    return result.rows[0]
  }

  async function backoffSeconds(id: string): Promise<number> {
    const result = await setup.query(
      `select extract(epoch from (scan_next_attempt_at - now()))::double precision as secs
         from profile.verification_evidence
        where id = $1`,
      [id],
    )
    return Number(result.rows[0].secs)
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: baseUrl })
    await admin.connect()
    await admin.query(`create database "${databaseName}"`)

    const url = new URL(baseUrl!)
    url.pathname = `/${databaseName}`
    const testUrl = url.toString()

    setup = new Client({ connectionString: testUrl })
    await setup.connect()

    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
    for (const file of readdirSync(migrationsDirectory)
      .filter((entry) => entry.endsWith(".sql"))
      .sort()) {
      await setup.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const account = await setup.query("insert into identity.accounts default values returning id")
    accountId = account.rows[0].id
    const caseRow = await setup.query(
      "insert into profile.verification_cases (account_id, lane) values ($1, 'identity') returning id",
      [accountId],
    )
    const submission = await setup.query(
      `insert into profile.verification_submissions (case_id, account_id, lane)
       values ($1, $2, 'identity') returning id`,
      [caseRow.rows[0].id, accountId],
    )
    submissionId = submission.rows[0].id

    pool = new Pool({ connectionString: testUrl, max: 4 })
    repository = new EvidenceScanRepository(pool, "worker-a", 60_000)
    otherWorker = new EvidenceScanRepository(pool, "worker-b", 60_000)
  }, 60_000)

  afterAll(async () => {
    if (pool) await pool.end()
    if (setup) await setup.end()
    if (admin) {
      await admin.query(`drop database if exists "${databaseName}" with (force)`)
      await admin.end()
    }
  })

  it("claims a pending reference and counts the attempt", async () => {
    const id = await insertEvidence("queue/claim.pdf")

    const claimed = await repository.claim(10)

    expect(claimed.map((item) => item.id)).toContain(id)
    expect(claimed.find((item) => item.id === id)?.attempts).toBe(1)
  })

  it("holds a released reference until its backoff window passes", async () => {
    const id = await insertEvidence("queue/backoff.pdf")
    await repository.claim(10)

    await expect(repository.release(id, "engine is restarting")).resolves.toBeUndefined()

    const stored = await row(id)
    expect(stored.scan_claimed_at).toBeNull()
    expect(stored.scan_claimed_by).toBeNull()
    expect(stored.scan_state).toBe("PENDING")

    const early = await repository.claim(10)
    expect(early.map((item) => item.id)).not.toContain(id)
  })

  it("doubles the delay from 30 seconds", async () => {
    const id = await insertEvidence("queue/double.pdf")
    // The claim increments the count, so an attempt value of 2 before release
    // produces a 60-second delay (30s x 2^(2-1)).
    await makeClaimable(id, 1)
    await repository.claim(10)
    await repository.release(id, "R2 blip")

    const seconds = await backoffSeconds(id)
    expect(seconds).toBeGreaterThan(50)
    expect(seconds).toBeLessThanOrEqual(60)
  })

  it("caps the delay at 30 minutes", async () => {
    const id = await insertEvidence("queue/cap.pdf")
    await makeClaimable(id, 6)
    await repository.claim(10)
    await repository.release(id, "still failing")

    const seconds = await backoffSeconds(id)
    expect(seconds).toBeGreaterThan(1_750)
    expect(seconds).toBeLessThanOrEqual(1_800)
  })

  it("claims again once the window has passed", async () => {
    const id = await insertEvidence("queue/retry.pdf")
    await repository.claim(10)
    await repository.release(id, "engine is restarting")

    await setup.query(
      "update profile.verification_evidence set scan_next_attempt_at = now() - interval '1 second' where id = $1",
      [id],
    )

    const claimed = await repository.claim(10)
    const item = claimed.find((entry) => entry.id === id)
    expect(item?.attempts).toBe(2)
  })

  it("records a terminal verdict and clears the retry window", async () => {
    const id = await insertEvidence("queue/clean.pdf")
    await repository.claim(10)
    await repository.record(id, "CLEAN", "stream: OK")

    const stored = await row(id)
    expect(stored.scan_state).toBe("CLEAN")
    expect(stored.scanned_at).not.toBeNull()
    expect(stored.scan_next_attempt_at).toBeNull()
    expect(stored.scan_claimed_at).toBeNull()

    const claimed = await repository.claim(10)
    expect(claimed.map((item) => item.id)).not.toContain(id)
  })

  it("refuses a release or a verdict from a worker that does not hold the claim", async () => {
    const id = await insertEvidence("queue/foreign.pdf")
    await repository.claim(10)

    await expect(otherWorker.release(id, "not mine")).resolves.toBeUndefined()
    expect((await row(id)).scan_claimed_by).toBe("worker-a")

    await expect(otherWorker.record(id, "CLEAN", "not mine")).rejects.toThrow(/claim_mismatch/)
  })

  it("returns false when releasing a reference that is already decided", async () => {
    const id = await insertEvidence("queue/decided.pdf")
    await repository.claim(10)
    await repository.record(id, "FAILED", "object was never uploaded")

    const released = await pool.query("select profile.release_evidence_scan($1, $2, $3)", [
      id,
      "worker-a",
      "too late",
    ])
    expect(released.rows[0].release_evidence_scan).toBe(false)
  })
})
