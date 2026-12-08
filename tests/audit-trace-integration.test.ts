import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, type PoolClient } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createApplication } from "../server/src/app"
import type { ApiConfig } from "../server/src/config"
import { DatabaseService } from "../server/src/db/database.service"
import { LedgerService, readFinancialTrace } from "../server/src/modules/finance"
import { appendAudit } from "../server/src/modules/platform"
import { testProviderConfig } from "./support/api-config"

/**
 * Financial trace and audit immutability (EP-02-056), proven against a real
 * PostgreSQL with every migration applied. Skipped when no test database is
 * configured, the same gate the other integration suites use.
 *
 * The suite covers the three claims a reviewer cannot accept on inspection:
 *
 *   1. one correlation id returns the audit event, entry, postings, provider
 *      reference and reconciliation difference it produced;
 *   2. an audit record and the effect it describes roll back together;
 *   3. no UPDATE, DELETE or TRUNCATE path can remove an audit record.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_audit_trace_test_${Date.now()}`

let admin: Client
let db: Client
let app: Awaited<ReturnType<typeof createApplication>>["app"]
let database: DatabaseService
let ledger: LedgerService

let accountId: string
let ownerUserId: string
let outsiderUserId: string
let walletAccountId: string
let clearingAccountId: string

interface SqlFailure {
  readonly code: string | undefined
  readonly message: string
}

async function failureOf(promise: Promise<unknown>): Promise<SqlFailure> {
  try {
    await promise
  } catch (error) {
    return {
      code: (error as { code?: string }).code,
      message: (error as Error).message,
    }
  }
  throw new Error("expected the statement to fail")
}

function asClient(client: Client): PoolClient {
  return client as unknown as PoolClient
}

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)

  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  const testUrl = url.toString()

  db = new Client({ connectionString: testUrl })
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
  accountId = accounts.rows[0]!.id

  const owner = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email, display_name)
     values ($1, 'audit.owner@example.test', 'Audit Owner') returning id`,
    [accountId],
  )
  ownerUserId = owner.rows[0]!.id

  const outsider = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email, display_name)
     values ($1, 'audit.outsider@example.test', 'Audit Outsider') returning id`,
    [accountId],
  )
  outsiderUserId = outsider.rows[0]!.id

  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, 'admin.report.read', 'platform', 'audit trace test owner')`,
    [ownerUserId],
  )

  await db.query("begin")
  try {
    await db.query("select platform.set_identity_context($1, $2)", [accountId, ownerUserId])
    const wallet = await db.query<{ id: string }>(
      "select finance.ensure_ledger_account('user_wallet', 'account', $1, 'NGN') as id",
      [accountId],
    )
    walletAccountId = wallet.rows[0]!.id
    const clearing = await db.query<{ id: string }>(
      "select finance.ensure_ledger_account('platform_clearing', 'platform', null, 'NGN') as id",
    )
    clearingAccountId = clearing.rows[0]!.id
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }

  const config: ApiConfig = {
    ...testProviderConfig,
    environment: "test",
    backendEnvironment: "test",
    supabaseProjectRef: "abcdefghijklmnopqrst",
    port: 3000,
    host: "127.0.0.1",
    logLevel: "silent",
    sessionIssuer: "hivorr-test",
    mfaEncryptionKey: Buffer.alloc(32, 7).toString("base64"),
    databaseUrl: testUrl,
    corsAllowedOrigins: [],
    trustProxy: false,
    auth: {
      rateLimitWindowMs: 60_000,
      identifierMax: 100,
      ipMax: 1_000,
      lockoutAttempts: 5,
      lockoutMs: 15 * 60 * 1_000,
    },
    worker: {
      databaseUrl: testUrl,
      pollIntervalMs: 1_000,
      batchSize: 20,
      leaseMs: 60_000,
      maxAttempts: 5,
      retryBaseMs: 5_000,
      healthPort: 3001,
      healthHost: "127.0.0.1",
      workerId: "audit-trace-test-worker",
    },
  }

  database = new DatabaseService(config)
  const created = await createApplication(config)
  app = created.app
  await app.init()
  await app.getHttpAdapter().getInstance().ready()
  ledger = app.get(LedgerService)
}, 120_000)

afterAll(async () => {
  if (app) await app.close()
  if (database) await database.onApplicationShutdown()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("financial trace and audit immutability", () => {
  const chainCorrelation = "trace-chain-0001"

  it("returns one action and every effect it produced", async () => {
    // `journal_entries_balance` is a deferrable constraint trigger: in autocommit
    // mode the entry would be checked for postings before the postings exist, so
    // the fixture is one explicit transaction that commits once the chain is whole.
    let entryId: string
    await db.query("begin")
    try {
      await db.query("select platform.set_identity_context($1, $2)", [accountId, ownerUserId])

      const entry = await db.query<{ id: string }>(
        `insert into finance.journal_entries
           (kind, reference, currency, correlation_id, created_by)
         values ('deposit', 'TRACE-CHAIN-1', 'NGN', $1, $2)
         returning id`,
        [chainCorrelation, ownerUserId],
      )
      entryId = entry.rows[0]!.id

      await db.query(
        `insert into finance.postings (entry_id, ledger_account_id, direction, amount, currency)
         values ($1, $2, 'debit', 100, 'NGN'), ($1, $3, 'credit', 100, 'NGN')`,
        [entryId, clearingAccountId, walletAccountId],
      )

      await db.query(
        `insert into finance.provider_references
           (provider, provider_reference, direction, status, amount, currency, account_id,
            journal_entry_id)
         values ('paystack', 'PS-TRACE-CHAIN-1', 'deposit', 'posted', 100, 'NGN', $1, $2)`,
        [accountId, entryId],
      )

      const run = await db.query<{ id: string }>(
        `select id from finance.open_reconciliation_run(
           'paystack', '2026-12-08T00:00:00Z', '2026-12-09T00:00:00Z', 'NGN', $1)`,
        [ownerUserId],
      )
      await db.query(
        `select finance.record_reconciliation_item(
           $1, 'PS-TRACE-CHAIN-1', $2, 'amount_mismatch', 110, 100, null)`,
        [run.rows[0]!.id, entryId],
      )

      await appendAudit(asClient(db), {
        actorType: "user",
        actorId: ownerUserId,
        actorAudience: "app",
        environment: "test",
        action: "finance.deposit_posted",
        targetType: "journal_entry",
        targetId: entryId,
        beforeSummary: { status: "received" },
        afterSummary: { status: "posted", amount: "100.0000", currency: "NGN" },
        correlationId: chainCorrelation,
      })

      await db.query("commit")
    } catch (error) {
      await db.query("rollback")
      throw error
    }

    const trace = await readFinancialTrace(asClient(db), ownerUserId, chainCorrelation)

    expect(trace.correlationId).toBe(chainCorrelation)
    expect(trace.audit.map((row) => row.action)).toEqual(["finance.deposit_posted"])
    expect(trace.audit[0]?.targetId).toBe(entryId)
    expect(trace.entries.map((row) => row.id)).toEqual([entryId])
    expect(trace.postings).toHaveLength(2)
    expect(trace.postings.every((row) => row.entryId === entryId)).toBe(true)
    expect(trace.providerReferences).toHaveLength(1)
    expect(trace.providerReferences[0]).toMatchObject({
      providerReference: "PS-TRACE-CHAIN-1",
      journalEntryId: entryId,
    })
    expect(trace.reconciliationItems).toHaveLength(1)
    expect(trace.reconciliationItems[0]).toMatchObject({
      journalEntryId: entryId,
      itemType: "amount_mismatch",
      difference: "10.0000",
    })
  })

  it("returns empty sections for a correlation id that touched nothing", async () => {
    const trace = await readFinancialTrace(asClient(db), ownerUserId, "trace-empty-0001")

    expect(trace).toEqual({
      correlationId: "trace-empty-0001",
      audit: [],
      entries: [],
      postings: [],
      providerReferences: [],
      reconciliationItems: [],
    })
  })

  it("refuses the trace to a caller without admin.report.read", async () => {
    const failure = await failureOf(
      db.query("select * from finance.trace_correlation($1, $2)", [
        outsiderUserId,
        chainCorrelation,
      ]),
    )
    expect(failure.code).toBe("42501")
  })

  it("rejects UPDATE, DELETE and TRUNCATE on the audit log", async () => {
    // Self-contained: the probe row is written here so the test does not depend
    // on another test having produced an audit event, and the action is outside
    // the declared catalogue because this is a table-level guarantee.
    await appendAudit(asClient(db), {
      actorType: "user",
      actorId: ownerUserId,
      actorAudience: "app",
      environment: "test",
      action: "identity.sign_in",
      targetType: "session",
      targetId: "trace-immutability-probe",
      afterSummary: { state: "issued" },
      correlationId: "trace-immutability-0001",
    })

    const row = await db.query<{ id: string }>(
      "select id from platform.audit_log where target_id = 'trace-immutability-probe'",
    )
    const auditId = row.rows[0]!.id

    const updated = await failureOf(
      db.query("update platform.audit_log set action = 'tampered' where id = $1", [auditId]),
    )
    expect(updated.message).toMatch(/append-only/)

    const deleted = await failureOf(
      db.query("delete from platform.audit_log where id = $1", [auditId]),
    )
    expect(deleted.message).toMatch(/append-only/)

    const truncated = await failureOf(db.query("truncate platform.audit_log"))
    expect(truncated.message).toMatch(/append-only/)

    const stillThere = await db.query<{ count: string }>(
      "select count(*)::text as count from platform.audit_log where id = $1",
      [auditId],
    )
    expect(stillThere.rows[0]?.count).toBe("1")
  })

  it("rolls the entry and its audit record back together", async () => {
    const correlationId = "trace-coupling-rollback"
    const reference = "TRACE-ROLLBACK-1"

    await expect(
      database.withTransaction(
        { identity: { accountId, userId: ownerUserId } },
        async (transaction) => {
          await ledger.postEntryInTransaction(
            transaction,
            {
              kind: "deposit",
              reference,
              currency: "NGN",
              idempotencyKey: "trace-coupling-rollback-key",
              postings: [
                {
                  accountId: clearingAccountId,
                  direction: "debit",
                  amount: "25.00",
                  currency: "NGN",
                },
                {
                  accountId: walletAccountId,
                  direction: "credit",
                  amount: "25.00",
                  currency: "NGN",
                },
              ],
            },
            {
              accountId,
              userId: ownerUserId,
              audience: "app",
              environment: "test",
              correlationId,
            },
          )
          throw new Error("forced rollback")
        },
      ),
    ).rejects.toThrow("forced rollback")

    const entries = await db.query<{ count: string }>(
      "select count(*)::text as count from finance.journal_entries where reference = $1",
      [reference],
    )
    expect(entries.rows[0]?.count).toBe("0")

    const audits = await db.query<{ count: string }>(
      "select count(*)::text as count from platform.audit_log where correlation_id = $1",
      [correlationId],
    )
    expect(audits.rows[0]?.count).toBe("0")
  })

  it("commits the entry and its audit record together", async () => {
    const correlationId = "trace-coupling-commit"

    const posted = await ledger.postEntry(
      {
        kind: "deposit",
        reference: "TRACE-COMMIT-1",
        currency: "NGN",
        idempotencyKey: "trace-coupling-commit-key",
        postings: [
          {
            accountId: clearingAccountId,
            direction: "debit",
            amount: "40.00",
            currency: "NGN",
          },
          {
            accountId: walletAccountId,
            direction: "credit",
            amount: "40.00",
            currency: "NGN",
          },
        ],
      },
      {
        accountId,
        userId: ownerUserId,
        audience: "app",
        environment: "test",
        correlationId,
      },
    )

    const audits = await db.query<{ action: string; target_id: string }>(
      `select action, target_id
         from platform.audit_log
        where correlation_id = $1
        order by occurred_at`,
      [correlationId],
    )
    expect(audits.rows).toEqual([{ action: "finance.entry_posted", target_id: posted.id }])

    const trace = await readFinancialTrace(asClient(db), ownerUserId, correlationId)
    expect(trace.entries.map((row) => row.id)).toEqual([posted.id])
    expect(trace.postings).toHaveLength(2)
  })
})
