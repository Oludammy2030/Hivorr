import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

/**
 * G4-009 EP-02 L-02 migration replay against historical payout rows.
 *
 * Applies migrations through the predecessor schema, seeds REQUESTED, PAID,
 * FAILED and legacy CANCELLED payout rows, then applies the cancel/expiry
 * migration and asserts the backfill succeeds and preserves invariants.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 120_000 })

const databaseName = `hivorr_payout_expiry_migration_test_${Date.now()}`
const MIGRATION_FILE = "20270101000400_finance_alter_payout_request_cancel_expiry.sql"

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

describeIntegration("payout cancel/expiry migration backfill", () => {
  it("backfills historical terminal and requested payout rows without failing on the old terminal guard", async () => {
    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
    const files = readdirSync(migrationsDirectory)
      .filter((entry) => entry.endsWith(".sql"))
      .sort()
    const migrationIndex = files.indexOf(MIGRATION_FILE)
    expect(migrationIndex).toBeGreaterThan(-1)

    for (const file of files.slice(0, migrationIndex)) {
      await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const account = await db.query<{ id: string }>(
      "insert into identity.accounts (legal_name) values ('Legacy Payout Test') returning id",
    )
    const accountId = account.rows[0]!.id
    const user = await db.query<{ id: string }>(
      "insert into identity.users (account_id, email) values ($1, 'legacy-payout@example.test') returning id",
      [accountId],
    )
    const userId = user.rows[0]!.id
    const payoutAccount = await db.query<{ id: string }>(
      `insert into finance.payout_accounts
         (account_id, bank_code, bank_name, account_name, account_name_normalized,
          account_number_ciphertext, encryption_key_id, account_number_last4,
          account_number_fingerprint, status, verified_at)
       values ($1, '058', 'Legacy Bank', 'Legacy Account', 'legacy account',
               $2, 'legacy-key', '6789', $3, 'verified', now())
       returning id`,
      [accountId, Buffer.alloc(32, 7), "d".repeat(64)],
    )
    const payoutAccountId = payoutAccount.rows[0]!.id

    await db.query(
      "alter table finance.payout_requests disable trigger payout_requests_validate_transition",
    )
    const fixtures = [
      {
        reference: "PAY-LEGACYREQ0001",
        suffix: "req",
        status: "REQUESTED",
        provider: null,
        providerReference: null,
        failureCode: null,
        completedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        reference: "PAY-LEGACYPAID001",
        suffix: "paid",
        status: "PAID",
        provider: "fake",
        providerReference: "FP-LEGACY-PAID",
        failureCode: null,
        completedAt: "2026-01-02T00:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
      {
        reference: "PAY-LEGACYFAIL01",
        suffix: "fail",
        status: "FAILED",
        provider: "fake",
        providerReference: "FP-LEGACY-FAIL",
        failureCode: "PROVIDER_FAILED",
        completedAt: "2026-01-02T00:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
      {
        reference: "PAY-LEGACYCAN01",
        suffix: "cancel",
        status: "CANCELLED",
        provider: null,
        providerReference: null,
        failureCode: null,
        completedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-03T00:00:00.000Z",
      },
    ] as const
    for (const fixture of fixtures) {
      await db.query(
        `insert into finance.payout_requests
           (reference, account_id, payout_account_id, amount, currency, status,
            idempotency_key, requested_by, provider, provider_reference,
            failure_code, completed_at, created_at, updated_at)
         values ($1, $2, $3, 100.0000, 'NGN', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          fixture.reference,
          accountId,
          payoutAccountId,
          fixture.status,
          `legacy-idem-${fixture.suffix}`,
          userId,
          fixture.provider,
          fixture.providerReference,
          fixture.failureCode,
          fixture.completedAt,
          fixture.createdAt,
          fixture.updatedAt,
        ],
      )
    }
    await db.query(
      "alter table finance.payout_requests enable trigger payout_requests_validate_transition",
    )

    for (const file of files.slice(migrationIndex)) {
      await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const backfilled = await db.query<{
      reference: string
      status: string
      created_at: Date
      updated_at: Date
      completed_at: Date | null
      expires_at: Date
    }>(
      `select reference, status, created_at, updated_at, completed_at, expires_at
         from finance.payout_requests
        where account_id = $1
        order by reference`,
      [accountId],
    )
    expect(backfilled.rowCount).toBe(fixtures.length)
    for (const fixture of fixtures) {
      const row = backfilled.rows.find((candidate) => candidate.reference === fixture.reference)
      expect(row, fixture.reference).toBeDefined()
      expect(row!.expires_at.getTime() - row!.created_at.getTime()).toBe(24 * 60 * 60 * 1000)
      if (fixture.status === "CANCELLED") {
        expect(row!.completed_at?.getTime()).toBe(row!.updated_at.getTime())
      } else if (fixture.completedAt) {
        expect(row!.completed_at?.toISOString()).toBe(fixture.completedAt)
      }
    }
  })
})
