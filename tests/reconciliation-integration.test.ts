import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

/**
 * Reconciliation write path and read model (EP-02-055), proven against a real
 * PostgreSQL with every migration applied. Skipped when no test database is
 * configured, the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_reconciliation_test_${Date.now()}`

let admin: Client
let db: Client
let ownerUserId: string
let outsiderUserId: string

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise
  } catch (error) {
    return (error as { code?: string }).code
  }
  throw new Error("expected the statement to fail")
}

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)

  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()

  const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
  for (const file of readdirSync(migrationsDirectory)
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
  }

  const accounts = await db.query<{ id: string }>(
    "insert into identity.accounts default values returning id",
  )
  const accountId = accounts.rows[0]!.id
  const owner = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email, display_name)
     values ($1, 'finance.owner@example.test', 'Finance Owner') returning id`,
    [accountId],
  )
  ownerUserId = owner.rows[0]!.id
  const outsider = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email, display_name)
     values ($1, 'outsider@example.test', 'Outsider') returning id`,
    [accountId],
  )
  outsiderUserId = outsider.rows[0]!.id

  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, 'admin.report.read', 'platform', 'reconciliation test owner')`,
    [ownerUserId],
  )
}, 120_000)

afterAll(async () => {
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("finance reconciliation write path", () => {
  it("grants neither application role a table write on the reconciliation tables", async () => {
    const grants = await db.query<{ grantee: string; privilege_type: string }>(
      `select grantee, privilege_type
         from information_schema.role_table_grants
        where table_schema = 'finance'
          and table_name in ('reconciliation_runs', 'reconciliation_items')
          and grantee in ('hivorr_api', 'hivorr_worker')`,
    )

    expect(grants.rows).toEqual([])
  })

  it("reads the active provider through the worker function", async () => {
    const result = await db.query<{ active_provider: string; active_mode: string }>(
      "select active_provider, active_mode from platform.active_payment_provider()",
    )

    expect(result.rows[0]).toEqual({ active_provider: "paystack", active_mode: "test" })
  })

  it("opens one window per provider, period and currency and never reopens a completed one", async () => {
    const first = await db.query<{ id: string; status: string }>(
      `select id, status from finance.open_reconciliation_run(
         'paystack', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z', 'NGN', $1)`,
      [ownerUserId],
    )
    const second = await db.query<{ id: string; status: string }>(
      `select id, status from finance.open_reconciliation_run(
         'paystack', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z', 'NGN', $1)`,
      [ownerUserId],
    )

    expect(first.rows[0]?.id).toBe(second.rows[0]?.id)
    expect(first.rows[0]?.status).toBe("running")

    const completed = await db.query<{ completed: boolean }>(
      `select finance.complete_reconciliation_run($1, 0, 0, 'matched', null) as completed`,
      [first.rows[0]!.id],
    )
    expect(completed.rows[0]?.completed).toBe(true)

    const again = await db.query<{ completed: boolean }>(
      `select finance.complete_reconciliation_run($1, 0, 0, 'matched', null) as completed`,
      [first.rows[0]!.id],
    )
    expect(again.rows[0]?.completed).toBe(false)

    const reopened = await db.query<{ id: string; status: string; completed_at: string | null }>(
      `select id, status, completed_at from finance.open_reconciliation_run(
         'paystack', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z', 'NGN', $1)`,
      [ownerUserId],
    )
    expect(reopened.rows[0]).toMatchObject({ id: first.rows[0]!.id, status: "matched" })
    expect(reopened.rows[0]?.completed_at).not.toBeNull()
  })

  it("records each difference once so a resumed run cannot duplicate evidence", async () => {
    const run = await db.query<{ id: string }>(
      `select id from finance.open_reconciliation_run(
         'paystack', '2026-12-03T00:00:00Z', '2026-12-04T00:00:00Z', 'NGN', $1)`,
      [ownerUserId],
    )
    const runId = run.rows[0]!.id

    const first = await db.query<{ id: string }>(
      `select finance.record_reconciliation_item(
         $1, 'DEP_1', null, 'missing_in_ledger', 100, null, null) as id`,
      [runId],
    )
    const second = await db.query<{ id: string }>(
      `select finance.record_reconciliation_item(
         $1, 'DEP_1', null, 'missing_in_ledger', 100, null, null) as id`,
      [runId],
    )

    expect(second.rows[0]?.id).toBe(first.rows[0]?.id)
    const count = await db.query<{ count: string }>(
      "select count(*)::text as count from finance.reconciliation_items where run_id = $1",
      [runId],
    )
    expect(count.rows[0]?.count).toBe("1")

    expect(
      await codeOf(
        db.query(
          `select finance.record_reconciliation_item(
             $1, null, null, 'other', 1, 1, null)`,
          [runId],
        ),
      ),
    ).toBe("22023")
  })

  it("computes the difference, reports the owner and resolves the run when every item is resolved", async () => {
    const run = await db.query<{ id: string }>(
      `select id from finance.open_reconciliation_run(
         'paystack', '2026-12-05T00:00:00Z', '2026-12-06T00:00:00Z', 'NGN', $1)`,
      [ownerUserId],
    )
    const runId = run.rows[0]!.id

    const item = await db.query<{ id: string }>(
      `select finance.record_reconciliation_item(
         $1, 'DEP_2', null, 'amount_mismatch', 125.5, 100, null) as id`,
      [runId],
    )

    await db.query(`select finance.complete_reconciliation_run($1, 125.5, 100, 'mismatch', $2)`, [
      runId,
      "Mismatch recorded without an owner; assign a finance control owner.",
    ])

    const report = await db.query<{
      difference: string
      status: string
      owner_display_name: string
      item_count: string
    }>(
      `select difference::text as difference, status, owner_display_name, item_count
         from finance.list_reconciliation_runs($1, $2, 1, null, null, null, null, null)`,
      [ownerUserId, runId],
    )
    expect(report.rows[0]).toMatchObject({
      difference: "25.5000",
      status: "mismatch",
      owner_display_name: "Finance Owner",
      item_count: "1",
    })

    const items = await db.query<{
      provider_amount: string
      ledger_amount: string
      difference: string
    }>(
      `select provider_amount::text as provider_amount,
              ledger_amount::text as ledger_amount,
              difference::text as difference
         from finance.list_reconciliation_items($1, $2, 50)`,
      [ownerUserId, runId],
    )
    expect(items.rows[0]).toEqual({
      provider_amount: "125.5000",
      ledger_amount: "100.0000",
      difference: "25.5000",
    })

    const resolved = await db.query<{ resolved: boolean }>(
      `select finance.resolve_reconciliation_item($1, 'Provider confirmed 125.50') as resolved`,
      [item.rows[0]!.id],
    )
    expect(resolved.rows[0]?.resolved).toBe(true)

    const state = await db.query<{ status: string }>(
      "select status from finance.reconciliation_runs where id = $1",
      [runId],
    )
    expect(state.rows[0]?.status).toBe("resolved")
  })

  it("refuses the report to a caller without admin.report.read", async () => {
    expect(
      await codeOf(
        db.query(
          `select * from finance.list_reconciliation_runs($1, null, 10, null, null, null, null, null)`,
          [outsiderUserId],
        ),
      ),
    ).toBe("42501")
  })

  it("lists posted and in-flight deposits and reserved payouts for the period", async () => {
    const accounts = await db.query<{ id: string }>("select id from identity.accounts limit 1")
    const accountId = accounts.rows[0]!.id

    await db.query("begin")
    try {
      await db.query("select platform.set_identity_context($1, $2)", [accountId, ownerUserId])

      const wallet = await db.query<{ id: string }>(
        "select finance.ensure_ledger_account('user_wallet', 'account', $1, 'NGN') as id",
        [accountId],
      )
      const clearing = await db.query<{ id: string }>(
        "select finance.ensure_ledger_account('platform_clearing', 'platform', null, 'NGN') as id",
      )

      const entry = await db.query<{ id: string }>(
        `insert into finance.journal_entries (kind, reference, currency)
         values ('deposit', 'RC-DEP-1', 'NGN') returning id`,
      )
      const entryId = entry.rows[0]!.id
      await db.query(
        `insert into finance.postings (entry_id, ledger_account_id, direction, amount, currency)
         values ($1, $2, 'debit', 100, 'NGN'), ($1, $3, 'credit', 100, 'NGN')`,
        [entryId, wallet.rows[0]!.id, clearing.rows[0]!.id],
      )

      await db.query(
        `insert into finance.provider_references
           (provider, provider_reference, direction, status, amount, currency, account_id,
            journal_entry_id, created_at)
         values
           ('paystack', 'RC_DEP_POSTED', 'deposit', 'posted', 100, 'NGN', $1,
            $2, '2026-12-07T09:00:00Z'),
           ('paystack', 'RC_DEP_RECEIVED', 'deposit', 'received', 50, 'NGN', $1,
            null, '2026-12-07T10:00:00Z')`,
        [accountId, entryId],
      )

      const payoutAccount = await db.query<{ id: string }>(
        `insert into finance.payout_accounts
           (account_id, bank_code, bank_name, account_name, account_name_normalized,
            account_number_ciphertext, encryption_key_id, account_number_last4,
            account_number_fingerprint, status, verified_at)
         values ($1, '058', 'GTBank', 'Kuti Sema', 'kuti sema',
                 decode(repeat('00', 32), 'hex'), 'test-key', '0123', repeat('a', 64),
                 'verified', now())
         returning id`,
        [accountId],
      )
      // A payout request cannot be inserted in a settled state: the transition
      // trigger admits INSERT only as REQUESTED with the execution fields empty.
      // Walk the approved path instead of writing the row we wish existed.
      const payout = await db.query<{ id: string }>(
        `insert into finance.payout_requests
           (reference, account_id, payout_account_id, amount, currency, status,
            idempotency_key, requested_by, created_at)
         values ('PAY-RECON000001', $1, $2, 200, 'NGN', 'REQUESTED',
                 'recon-test-key', $3, '2026-12-07T11:00:00Z')
         returning id`,
        [accountId, payoutAccount.rows[0]!.id, ownerUserId],
      )
      const payoutId = payout.rows[0]!.id
      await db.query(
        `update finance.payout_requests
            set status = 'RESERVED', journal_entry_id = $2
          where id = $1`,
        [payoutId, entryId],
      )
      await db.query(
        `update finance.payout_requests
            set status = 'PROCESSING', provider = 'paystack', provider_reference = 'RC_TRF_1'
          where id = $1`,
        [payoutId],
      )

      await db.query("commit")
    } catch (error) {
      await db.query("rollback")
      throw error
    }

    const rows = await db.query<{
      direction: string
      provider_reference: string
      status: string
      amount: string
    }>(
      `select direction, provider_reference, status, amount::text as amount
         from finance.reconciliation_ledger_rows(
           'paystack', '2026-12-07T00:00:00Z', '2026-12-08T00:00:00Z', 'NGN')
        order by provider_reference`,
    )

    expect(rows.rows).toEqual([
      {
        direction: "deposit",
        provider_reference: "RC_DEP_POSTED",
        status: "posted",
        amount: "100.0000",
      },
      {
        direction: "deposit",
        provider_reference: "RC_DEP_RECEIVED",
        status: "processing",
        amount: "50.0000",
      },
      {
        direction: "payout",
        provider_reference: "RC_TRF_1",
        status: "processing",
        amount: "200.0000",
      },
    ])
  })
})
