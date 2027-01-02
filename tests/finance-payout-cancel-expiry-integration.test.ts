import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { parseConfig, type ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  FinanceLimitService,
  LedgerService,
  PayoutAccountCipher,
  PayoutExpiryService,
  PayoutExecutionService,
  PayoutRequestService,
  type PayoutProviderPort,
} from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"

/**
 * G4-009 EP-02 L-02 real-PostgreSQL integration: owner cancellation and system
 * expiry of REQUESTED payouts, with no ledger movement and race-safe terminal
 * state guards. Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 60_000 })

const databaseName = `hivorr_payout_cancel_expiry_test_${Date.now()}`
const RUN = Date.now()
const ENCRYPTION_KEY = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB="
const FINGERPRINT_KEY = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC="
const ACCOUNT_NUMBER = "0123456789"

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-payout-cancel-expiry",
  correlationId: "corr-payout-cancel-expiry",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let config: ApiConfig
let depositSequence = 0

function adapterFor(role: "hivorr_api" | "hivorr_worker"): DatabaseService {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query(`set local role ${role}`)
        if (options.identity) {
          await connection.query("select platform.set_identity_context($1, $2)", [
            options.identity.accountId,
            options.identity.userId,
          ])
        }
        const transaction: TransactionContext = {
          client: connection,
          async query(text, values) {
            return connection.query(text, values as unknown[] | undefined)
          },
          async setIdentity(identity) {
            await connection.query("select platform.set_identity_context($1, $2)", [
              identity.accountId,
              identity.userId,
            ])
          },
        }
        const result = await work(transaction)
        await connection.query("commit")
        return result
      } catch (error) {
        await connection.query("rollback").catch(() => undefined)
        throw error
      } finally {
        connection.release()
      }
    },
  } as unknown as DatabaseService
}

const identityStub = {
  readFinancialHoldInTransaction: async () => null,
} as unknown as IdentityService

async function seedAccount(label: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, 'tier_1') returning id",
    [`Payout Cancel ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `payout-cancel-${label}-${RUN}@example.test`],
  )
  return { accountId, userId: user.rows[0]!.id }
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositSequence += 1
  const reference = `PAYCAN-DEP-${RUN}-${depositSequence}`.slice(0, 64)
  await db.query("begin")
  try {
    const wallet = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')
       on conflict do nothing
       returning id`,
      [accountId],
    )
    const walletId =
      wallet.rows[0]?.id ??
      (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'user_wallet' and owner_type = 'account'
              and owner_id = $1 and currency = 'NGN'`,
          [accountId],
        )
      ).rows[0]!.id
    const clearing = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('platform_clearing', 'platform', null, 'NGN')
       on conflict do nothing
       returning id`,
    )
    const clearingId =
      clearing.rows[0]?.id ??
      (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'platform_clearing' and owner_type = 'platform' and currency = 'NGN'`,
        )
      ).rows[0]!.id
    const entry = await db.query<{ id: string }>(
      `insert into finance.journal_entries (kind, reference, currency, idempotency_key)
       values ('deposit', $1, 'NGN', $2)
       returning id`,
      [reference, `paycan-deposit-${RUN}-${depositSequence}`],
    )
    await db.query(
      `insert into finance.postings (entry_id, ledger_account_id, direction, amount, currency)
       values ($1, $2, 'debit', $3::numeric, 'NGN'),
              ($1, $4, 'credit', $3::numeric, 'NGN')`,
      [entry.rows[0]!.id, walletId, amount, clearingId],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function seedPayoutAccount(account: Account, label: string): Promise<string> {
  const cipher = PayoutAccountCipher.fromConfig(config.payout)
  const encrypted = cipher.encrypt(ACCOUNT_NUMBER)
  const result = await db.query<{ id: string }>(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '058', 'Guaranty Trust Bank', $2, $3, $4, $5, $6, $7, 'verified', now())
     returning id`,
    [
      account.accountId,
      `Payout Cancel ${label}`,
      `PAYOUT CANCEL ${label}`.toUpperCase(),
      encrypted.ciphertext,
      encrypted.keyId,
      encrypted.last4,
      encrypted.fingerprint,
    ],
  )
  return result.rows[0]!.id
}

function requestService(): PayoutRequestService {
  const database = adapterFor("hivorr_api")
  return new PayoutRequestService(database, new FinanceLimitService(database), identityStub)
}

function expiryService(): PayoutExpiryService {
  return new PayoutExpiryService(adapterFor("hivorr_worker"))
}

function executionService(provider: PayoutProviderPort): PayoutExecutionService {
  const database = adapterFor("hivorr_api")
  return new PayoutExecutionService(
    database,
    config,
    new LedgerService(database),
    new FinanceLimitService(database),
    provider,
    identityStub,
  )
}

async function requestPayout(
  account: Account,
  payoutAccountId: string,
  key: string,
): Promise<{
  id: string
  reference: string
  status: string
  expiresAt: string
  createdAt: string
}> {
  return requestService().request({
    accountId: account.accountId,
    userId: account.userId,
    tier: "tier_1",
    payoutAccountId,
    amount: "100.0000",
    currency: "NGN",
    idempotencyKey: key,
    context,
  })
}

async function forceExpired(requestId: string): Promise<void> {
  await db.query("begin")
  try {
    await db.query(
      "alter table finance.payout_requests disable trigger payout_requests_validate_transition",
    )
    await db.query(
      `update finance.payout_requests
          set created_at = now() - interval '25 hours',
              expires_at = now() - interval '1 hour'
        where id = $1`,
      [requestId],
    )
    await db.query(
      "alter table finance.payout_requests enable trigger payout_requests_validate_transition",
    )
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function requestStatus(requestId: string): Promise<string> {
  const result = await db.query<{ status: string }>(
    "select status from finance.payout_requests where id = $1",
    [requestId],
  )
  return result.rows[0]!.status
}

async function payoutEntryCount(reference: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from finance.journal_entries
      where kind = 'payout' and reference = $1`,
    [reference],
  )
  return result.rows[0]!.count
}

async function walletAvailable(accountId: string): Promise<string> {
  const result = await db.query<{ available: string }>(
    `select coalesce(available, 0)::numeric(20,4)::text as available
       from finance.wallet_balances
      where account_id = $1 and currency = 'NGN'`,
    [accountId],
  )
  return result.rows[0]?.available ?? "0.0000"
}

async function waitForLockWaiter(): Promise<boolean> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const waiting = await db.query<{ count: number }>(
      `select count(*)::int as count
         from pg_stat_activity
        where datname = current_database()
          and wait_event_type = 'Lock'
          and query ilike '%from finance.payout_requests pr%'
          and query ilike '%for update of pr%'`,
    )
    if ((waiting.rows[0]?.count ?? 0) > 0) return true
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  return false
}

async function dueRequestIds(): Promise<string[]> {
  const connection = await pool.connect()
  try {
    await connection.query("begin")
    await connection.query("set local role hivorr_worker")
    const result = await connection.query<{ request_id: string }>(
      "select request_id from finance.due_payout_request_expiries(100)",
    )
    await connection.query("rollback")
    return result.rows.map((row) => row.request_id)
  } finally {
    connection.release()
  }
}

async function auditActionsFor(requestId: string): Promise<string[]> {
  const result = await db.query<{ action: string }>(
    "select action from platform.audit_log where target_id = $1 order by occurred_at asc, id asc",
    [requestId],
  )
  return result.rows.map((row) => row.action)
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
  await db.query("grant hivorr_api to postgres with set true")
  await db.query("grant hivorr_worker to postgres with set true")

  config = parseConfig({
    HIVORR_ENV: "test",
    PAYOUT_ENCRYPTION_KEY: ENCRYPTION_KEY,
    PAYOUT_FINGERPRINT_KEY: FINGERPRINT_KEY,
    PAYOUT_ACCOUNT_MAX_ACTIVE: "2",
  })
  pool = new Pool({ connectionString: url.toString(), max: 8 })
}, 120_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("payout request cancel and system expiry integration (EP-02 L-02)", () => {
  it("lets only the owner cancel a REQUESTED payout, idempotently, with audit and no ledger movement", async () => {
    const owner = await seedAccount("owner")
    const outsider = await seedAccount("outsider")
    await seedDeposit(owner.accountId, "1000.0000")
    const payoutAccountId = await seedPayoutAccount(owner, "owner")

    const balanceBefore = await walletAvailable(owner.accountId)
    const created = await requestPayout(owner, payoutAccountId, `cancel-owner-${RUN}-1`)
    expect(created.status).toBe("REQUESTED")
    expect(Date.parse(created.expiresAt) - Date.parse(created.createdAt)).toBe(24 * 60 * 60 * 1000)

    await expect(
      requestService().cancel({
        accountId: outsider.accountId,
        userId: outsider.userId,
        requestId: created.id,
        context,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(await requestStatus(created.id)).toBe("REQUESTED")

    const cancelled = await requestService().cancel({
      accountId: owner.accountId,
      userId: owner.userId,
      requestId: created.id,
      context,
    })
    expect(cancelled).toMatchObject({ id: created.id, status: "CANCELLED" })
    expect(cancelled.completedAt).not.toBeNull()
    expect(await requestStatus(created.id)).toBe("CANCELLED")
    expect(await payoutEntryCount(created.reference)).toBe(0)
    expect(await walletAvailable(owner.accountId)).toBe(balanceBefore)

    const repeat = await requestService().cancel({
      accountId: owner.accountId,
      userId: owner.userId,
      requestId: created.id,
      context,
    })
    expect(repeat).toEqual(cancelled)
    expect(await auditActionsFor(created.id)).toEqual([
      "finance.payout_requested",
      "finance.payout_cancelled",
    ])

    const audits = await db.query<{
      actor_type: string
      actor_id: string
      before_summary: unknown
      after_summary: unknown
    }>(
      `select actor_type, actor_id, before_summary, after_summary from platform.audit_log
        where target_id = $1 and action = 'finance.payout_cancelled'`,
      [created.id],
    )
    expect(audits.rowCount).toBe(1)
    expect(audits.rows[0]?.actor_type).toBe("user")
    expect(audits.rows[0]?.actor_id).toBe(owner.userId)
    expect(JSON.stringify(audits.rows[0]?.before_summary)).toContain("REQUESTED")
    expect(JSON.stringify(audits.rows[0]?.after_summary)).toContain("CANCELLED")
  })

  it("expires due REQUESTED payouts through the worker path, leaves future rows alone, and fails closed on expired execution", async () => {
    const owner = await seedAccount("expiry")
    await seedDeposit(owner.accountId, "1000.0000")
    const payoutAccountId = await seedPayoutAccount(owner, "expiry")

    const balanceBefore = await walletAvailable(owner.accountId)
    const due = await requestPayout(owner, payoutAccountId, `expiry-due-${RUN}`)
    const future = await requestPayout(owner, payoutAccountId, `expiry-future-${RUN}`)
    const expiredExecution = await requestPayout(owner, payoutAccountId, `expiry-exec-${RUN}`)
    await forceExpired(due.id)
    await forceExpired(expiredExecution.id)

    expect(await dueRequestIds()).toEqual(expect.arrayContaining([due.id, expiredExecution.id]))
    expect(await dueRequestIds()).not.toContain(future.id)

    const providerCalls: unknown[] = []
    const provider: PayoutProviderPort = {
      provider: "fake",
      async initiatePayout(input) {
        providerCalls.push(input)
        return {
          provider: "fake",
          reference: input.reference,
          providerReference: `FP-${RUN}`,
          status: "paid",
          failureCode: null,
          failureMessage: null,
          occurredAt: new Date().toISOString(),
        }
      },
    }
    await expect(
      executionService(provider).execute({
        accountId: owner.accountId,
        userId: owner.userId,
        tier: "tier_1",
        requestId: expiredExecution.id,
        context,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    expect(providerCalls).toHaveLength(0)
    expect(await payoutEntryCount(expiredExecution.reference)).toBe(0)
    expect(await requestStatus(expiredExecution.id)).toBe("REQUESTED")

    const expiry = expiryService()
    const expired = await expiry.expireRequest({ requestId: due.id, environment: "test" })
    expect(expired).toMatchObject({ id: due.id, status: "EXPIRED" })
    expect(expired?.completedAt).not.toBeNull()
    expect(await requestStatus(due.id)).toBe("EXPIRED")
    expect(await requestStatus(future.id)).toBe("REQUESTED")
    expect(await payoutEntryCount(due.reference)).toBe(0)
    expect(await walletAvailable(owner.accountId)).toBe(balanceBefore)

    const audits = await db.query<{ actor_type: string; actor_audience: string }>(
      `select actor_type, actor_audience from platform.audit_log
        where target_id = $1 and action = 'finance.payout_expired'`,
      [due.id],
    )
    expect(audits.rowCount).toBe(1)
    expect(audits.rows[0]).toMatchObject({ actor_type: "system", actor_audience: "system" })

    expect(await expiry.expireRequest({ requestId: due.id, environment: "test" })).toBeNull()
    expect(await dueRequestIds()).not.toContain(due.id)
    expect(await auditActionsFor(due.id)).toEqual([
      "finance.payout_requested",
      "finance.payout_expired",
    ])
  })

  it("waits on the row lock and does not overwrite a concurrent terminal transition", async () => {
    const owner = await seedAccount("race")
    await seedDeposit(owner.accountId, "1000.0000")
    const payoutAccountId = await seedPayoutAccount(owner, "race")
    const created = await requestPayout(owner, payoutAccountId, `race-${RUN}`)
    await forceExpired(created.id)

    const lockClient = await pool.connect()
    try {
      await lockClient.query("begin")
      await lockClient.query("select id from finance.payout_requests where id = $1 for update", [
        created.id,
      ])
      const cancelAttempt = requestService().cancel({
        accountId: owner.accountId,
        userId: owner.userId,
        requestId: created.id,
        context,
      })
      expect(await waitForLockWaiter()).toBe(true)

      await lockClient.query("set local role hivorr_worker")
      const expired = await lockClient.query<{ request_id: string }>(
        "select request_id from finance.expire_payout_request($1::uuid)",
        [created.id],
      )
      expect(expired.rows[0]?.request_id).toBe(created.id)
      await lockClient.query("commit")

      const view = await cancelAttempt
      expect(view.status).toBe("EXPIRED")
      expect(await requestStatus(created.id)).toBe("EXPIRED")
      expect(await auditActionsFor(created.id)).not.toContain("finance.payout_cancelled")
    } finally {
      await lockClient.query("rollback").catch(() => undefined)
      lockClient.release()
    }
  })

  it("refuses owner cancellation once execution has moved the request to PROCESSING", async () => {
    const owner = await seedAccount("processing")
    await seedDeposit(owner.accountId, "1000.0000")
    const payoutAccountId = await seedPayoutAccount(owner, "processing")
    const created = await requestPayout(owner, payoutAccountId, `processing-${RUN}`)

    const provider: PayoutProviderPort = {
      provider: "fake",
      async initiatePayout(input) {
        return {
          provider: "fake",
          reference: input.reference,
          providerReference: `FP-PROC-${RUN}`,
          status: "processing",
          failureCode: null,
          failureMessage: null,
          occurredAt: new Date().toISOString(),
        }
      },
    }
    const executed = await executionService(provider).execute({
      accountId: owner.accountId,
      userId: owner.userId,
      tier: "tier_1",
      requestId: created.id,
      context,
    })
    expect(executed.status).toBe("PROCESSING")

    await expect(
      requestService().cancel({
        accountId: owner.accountId,
        userId: owner.userId,
        requestId: created.id,
        context,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    expect(await requestStatus(created.id)).toBe("PROCESSING")
    expect(await auditActionsFor(created.id)).not.toContain("finance.payout_cancelled")
    expect(await payoutEntryCount(created.reference)).toBe(1)
  })
})
