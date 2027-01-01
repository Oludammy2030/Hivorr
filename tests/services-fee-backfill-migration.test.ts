import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.setConfig({ testTimeout: 60_000 })

/**
 * G4-009 M-10 legacy backfill migration probe. Applies migrations through the
 * schema step, seeds pre-existing legacy milestones, then applies the backfill
 * and trigger-replacement migrations in order. Skipped without a test database.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_services_fee_backfill_test_${Date.now()}`

const SCHEMA_MIGRATION = "20261230000800_services_alter_milestone_fee_snapshot.sql"

let admin: Client
let db: Client

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)
  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()
}, 60_000)

afterAll(async () => {
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("services fee snapshot legacy backfill migration", () => {
  it("pins active legacy rows under one effective configuration and leaves ambiguous rows fail-closed", async () => {
    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
    const files = readdirSync(migrationsDirectory)
      .filter((entry) => entry.endsWith(".sql"))
      .sort()
    const schemaIndex = files.indexOf(SCHEMA_MIGRATION)
    expect(schemaIndex).toBeGreaterThan(-1)

    for (const file of files.slice(0, schemaIndex + 1)) {
      await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const client = await db.query<{ id: string }>(
      "insert into identity.accounts (legal_name) values ('Backfill Client') returning id",
    )
    const clientId = client.rows[0]!.id
    const professional = await db.query<{ id: string }>(
      "insert into identity.accounts (legal_name) values ('Backfill Professional') returning id",
    )
    const professionalId = professional.rows[0]!.id
    const job = await db.query<{ id: string }>(
      `insert into services.jobs
         (client_account_id, title, description, budget_amount, currency)
       values ($1, 'Legacy backfill job', 'Legacy funding probe', 10000.0000, 'NGN')
       returning id`,
      [clientId],
    )
    const jobId = job.rows[0]!.id
    await db.query("update services.jobs set status = 'OPEN' where id = $1", [jobId])
    const application = await db.query<{ id: string }>(
      `insert into services.applications (job_id, professional_account_id, cover_note)
       values ($1, $2, 'Legacy application')
       returning id`,
      [jobId, professionalId],
    )
    const applicationId = application.rows[0]!.id
    await db.query("update services.applications set status = 'SUBMITTED' where id = $1", [
      applicationId,
    ])
    await db.query("update services.applications set status = 'ACCEPTED' where id = $1", [
      applicationId,
    ])

    const feeConfig = await db.query<{ id: string }>(
      `insert into services.fee_configurations (rate_bps, currency, effective_from)
       values (500, 'NGN', now() - interval '1 day')
       returning id`,
    )
    const baselineConfigId = feeConfig.rows[0]!.id
    await db.query(
      `insert into services.fee_configurations (rate_bps, currency, effective_from)
       values (700, 'USD', now() - interval '1 day'), (800, 'USD', now() - interval '12 hours')`,
    )

    await db.query("begin")
    const ngnEngagement = await db.query<{ id: string }>(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $4, 'Legacy NGN engagement', 4000.0000, 'NGN', 'milestone', 'legacy-ngn')
       returning id`,
      [jobId, applicationId, clientId, professionalId],
    )
    const ngnEngagementId = ngnEngagement.rows[0]!.id
    await db.query(
      `insert into services.milestones (engagement_id, sequence, title, amount, currency)
       values ($1, 1, 'Legacy funded', 1000.0000, 'NGN'),
              ($1, 2, 'Legacy submitted', 1000.0000, 'NGN'),
              ($1, 3, 'Legacy pending', 1000.0000, 'NGN'),
              ($1, 4, 'Legacy released', 1000.0000, 'NGN')`,
      [ngnEngagementId],
    )
    await db.query("commit")
    await db.query("update services.engagements set status = 'ACTIVE' where id = $1", [
      ngnEngagementId,
    ])
    const ngnMilestones = await db.query<{ id: string; sequence: number }>(
      "select id, sequence from services.milestones where engagement_id = $1 order by sequence",
      [ngnEngagementId],
    )
    const bySequence = new Map(ngnMilestones.rows.map((row) => [row.sequence, row.id]))
    await db.query("update services.milestones set status = 'FUNDED' where id = $1", [
      bySequence.get(1),
    ])
    for (const status of ["FUNDED", "SUBMITTED", "APPROVED", "RELEASED"]) {
      await db.query("update services.milestones set status = $2 where id = $1", [
        bySequence.get(4),
        status,
      ])
    }
    await db.query("update services.milestones set status = 'FUNDED' where id = $1", [
      bySequence.get(2),
    ])
    await db.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
      bySequence.get(2),
    ])

    const usdJob = await db.query<{ id: string }>(
      `insert into services.jobs
         (client_account_id, title, description, budget_amount, currency)
       values ($1, 'Legacy USD job', 'Legacy USD funding probe', 1000.0000, 'USD')
       returning id`,
      [clientId],
    )
    const usdJobId = usdJob.rows[0]!.id
    await db.query("update services.jobs set status = 'OPEN' where id = $1", [usdJobId])
    const usdApplication = await db.query<{ id: string }>(
      `insert into services.applications (job_id, professional_account_id, cover_note)
       values ($1, $2, 'Legacy USD application')
       returning id`,
      [usdJobId, professionalId],
    )
    const usdAppId = usdApplication.rows[0]!.id
    await db.query("update services.applications set status = 'SUBMITTED' where id = $1", [
      usdAppId,
    ])
    await db.query("update services.applications set status = 'ACCEPTED' where id = $1", [usdAppId])
    await db.query("begin")
    const usdEngagement = await db.query<{ id: string }>(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $4, 'Legacy USD engagement', 1000.0000, 'USD', 'milestone', 'legacy-usd')
       returning id`,
      [usdJobId, usdAppId, clientId, professionalId],
    )
    const usdEngagementId = usdEngagement.rows[0]!.id
    const usdMilestone = await db.query<{ id: string }>(
      `insert into services.milestones (engagement_id, sequence, title, amount, currency)
       values ($1, 1, 'Legacy ambiguous', 1000.0000, 'USD')
       returning id`,
      [usdEngagementId],
    )
    await db.query("commit")
    await db.query("update services.engagements set status = 'ACTIVE' where id = $1", [
      usdEngagementId,
    ])
    await db.query("update services.milestones set status = 'FUNDED' where id = $1", [
      usdMilestone.rows[0]!.id,
    ])

    for (const file of files.slice(schemaIndex + 1)) {
      await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const pinned = await db.query<{
      sequence: number
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select sequence, fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones
        where engagement_id = $1
        order by sequence`,
      [ngnEngagementId],
    )
    expect(pinned.rows[0]).toMatchObject({
      sequence: 1,
      fee_configuration_id: baselineConfigId,
      fee_rate_bps: 500,
    })
    expect(pinned.rows[0]?.fee_pinned_at).not.toBeNull()
    expect(pinned.rows[1]).toMatchObject({
      sequence: 2,
      fee_configuration_id: baselineConfigId,
      fee_rate_bps: 500,
    })
    expect(pinned.rows[2]).toMatchObject({
      sequence: 3,
      fee_configuration_id: null,
      fee_rate_bps: null,
      fee_pinned_at: null,
    })
    expect(pinned.rows[3]).toMatchObject({
      sequence: 4,
      fee_configuration_id: null,
      fee_rate_bps: null,
      fee_pinned_at: null,
    })

    const ambiguous = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones where id = $1`,
      [usdMilestone.rows[0]!.id],
    )
    expect(ambiguous.rows[0]).toEqual({
      fee_configuration_id: null,
      fee_rate_bps: null,
      fee_pinned_at: null,
    })

    // Re-running the backfill migration is idempotent and leaves pinned rows untouched.
    const backfillFile = files.find((entry) =>
      entry.includes("_services_backfill_milestone_fee_snapshot.sql"),
    )
    expect(backfillFile).toBeDefined()
    await db.query(readFileSync(path.join(migrationsDirectory, backfillFile!), "utf8"))
    const afterReplay = await db.query<{
      sequence: number
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select sequence, fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones
        where engagement_id = $1
        order by sequence`,
      [ngnEngagementId],
    )
    expect(afterReplay.rows).toEqual(pinned.rows)
    const ambiguousAfterReplay = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones where id = $1`,
      [usdMilestone.rows[0]!.id],
    )
    expect(ambiguousAfterReplay.rows[0]).toEqual(ambiguous.rows[0])
  })
})
