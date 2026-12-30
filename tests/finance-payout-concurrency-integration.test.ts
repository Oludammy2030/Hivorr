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
  PayoutExecutionService,
  type PayoutProviderPort,
} from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"

/**
 * EP-02 H-01 (G4-009 Wave C): real-pool two-session payout concurrency proof.
 *
 * Two PayoutExecutionService instances, each using its own pooled connection,
 * race against PostgreSQL 17 with every migration applied:
 *   1. the same payout request is executed twice concurrently -> one reserve,
 *      one provider call, one paid outcome;
 *   2. two different payout requests on one account race for a balance that
 *      covers only one -> the advisory lock serialises reserves, one posts,
 *      the other is refused without overdrawing the wallet.
 *
 * Skipped when no test database is configured, like the other integration
 * suites.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 30_000 })

const databaseName = `hivorr_payout_concurrency_test_${Date.now()}`
const RUN = Date.now()
const ENCRYPTION_KEY = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB="
const FINGERPRINT_KEY = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC="
const ACCOUNT_NUMBER = "0123456789"

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-payout-concurrency",
  correlationId: "corr-payout-concurrency",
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

function adapterFor(): DatabaseService {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query("set local role hivorr_api")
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
    [`Payout Concurrency ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `payout-concurrency-${label}-${RUN}@example.test`],
  )
  return { accountId, userId: user.rows[0]!.id }
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositSequence += 1
  const reference = `PAYCON-DEP-${RUN}-${depositSequence}`.slice(0, 64)
  await db.query("begin")
  try {
    const wallet = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')
       on conflict do nothing
       returning id`,
      [accountId],
    )
    let walletId = wallet.rows[0]?.id
    if (!walletId) {
      walletId = (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'user_wallet' and owner_type = 'account'
              and owner_id = $1 and currency = 'NGN'`,
          [accountId],
        )
      ).rows[0]!.id
    }
    const clearing = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('platform_clearing', 'platform', null, 'NGN')
       on conflict do nothing
       returning id`,
    )
    let clearingId = clearing.rows[0]?.id
    if (!clearingId) {
      clearingId = (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'platform_clearing' and owner_type = 'platform'
              and currency = 'NGN'`,
        )
      ).rows[0]!.id
    }
    const entry = await db.query<{ id: string }>(
      `insert into finance.journal_entries
         (kind, reference, currency, idempotency_key)
       values ('deposit', $1, 'NGN', $2)
       returning id`,
      [reference, `paycon-deposit-${RUN}-${depositSequence}`],
    )
    await db.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency)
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
      `Payout Concurrency ${label}`,
      `PAYOUT CONCURRENCY ${label}`.toUpperCase(),
      encrypted.ciphertext,
      encrypted.keyId,
      encrypted.last4,
      encrypted.fingerprint,
    ],
  )
  return result.rows[0]!.id
}

async function seedRequest(
  account: Account,
  payoutAccountId: string,
  amount: string,
  suffix: string,
): Promise<{ id: string; reference: string }> {
  const reference = `PAY-${RUN}${suffix}`.slice(0, 28)
  const result = await db.query<{ id: string }>(
    `insert into finance.payout_requests
       (reference, account_id, payout_account_id, amount, currency, status,
        idempotency_key, requested_by)
     values ($1, $2, $3, $4::numeric, 'NGN', 'REQUESTED', $5, $6)
     returning id`,
    [reference, account.accountId, payoutAccountId, amount, `idem-${reference}`, account.userId],
  )
  return { id: result.rows[0]!.id, reference }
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

async function payoutEntryCount(references: readonly string[]): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from finance.journal_entries
      where kind = 'payout' and reference = any($1::text[])`,
    [references],
  )
  return result.rows[0]!.count
}

async function requestStatus(id: string): Promise<string> {
  const result = await db.query<{ status: string }>(
    "select status from finance.payout_requests where id = $1",
    [id],
  )
  return result.rows[0]!.status
}

interface ProviderHarnessOptions {
  readonly delayMs?: number
  readonly gate?: boolean
}

function providerHarness(options: ProviderHarnessOptions = {}) {
  const calls: unknown[] = []
  let releaseGate: (() => void) | undefined
  const gate = options.gate
    ? new Promise<void>((resolve) => {
        releaseGate = resolve
      })
    : Promise.resolve()
  let markStarted: (() => void) | undefined
  const started = new Promise<void>((resolve) => {
    markStarted = resolve
  })
  const provider: PayoutProviderPort = {
    provider: "fake",
    async initiatePayout(input) {
      calls.push(input)
      if (markStarted) {
        markStarted()
        markStarted = undefined
      }
      await gate
      if (options.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs))
      }
      return {
        provider: "fake",
        reference: input.reference,
        providerReference: `FP-${calls.length}`,
        status: "paid",
        failureCode: null,
        failureMessage: null,
        occurredAt: new Date().toISOString(),
      }
    },
  }
  return {
    provider,
    calls,
    started,
    release: () => {
      releaseGate?.()
    },
  }
}

function executionService(provider: PayoutProviderPort): PayoutExecutionService {
  const database = adapterFor()
  return new PayoutExecutionService(
    database,
    config,
    new LedgerService(database),
    new FinanceLimitService(database),
    provider,
    identityStub,
  )
}

function executeInput(account: Account, requestId: string) {
  return {
    accountId: account.accountId,
    userId: account.userId,
    tier: "tier_1",
    requestId,
    context,
  }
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

describeIntegration("payout execution real-pool concurrency (EP-02 H-01)", () => {
  it("serialises two sessions executing the same request into one reserve and one provider call", async () => {
    const account = await seedAccount("same-request")
    await seedDeposit(account.accountId, "100.0000")
    const payoutAccountId = await seedPayoutAccount(account, "same-request")
    const request = await seedRequest(account, payoutAccountId, "80.0000", "S1")
    const { provider, calls, started, release } = providerHarness({ gate: true })

    const firstCall = executionService(provider).execute(executeInput(account, request.id))
    const secondCall = executionService(provider).execute(executeInput(account, request.id))
    await started
    // The winning session is held inside the provider call; the other session
    // must leave its reserve as PROCESSING (never PAID) before we release it.
    await Promise.race([firstCall, secondCall])
    release()
    const [first, second] = await Promise.all([firstCall, secondCall])

    expect(calls).toHaveLength(1)
    expect([first.status, second.status].sort()).toEqual(["PAID", "PROCESSING"])
    expect(await requestStatus(request.id)).toBe("PAID")
    expect(await payoutEntryCount([request.reference])).toBe(1)
    expect(await walletAvailable(account.accountId)).toBe("20.0000")
  })

  it("refuses the second of two concurrent requests when the wallet covers only one", async () => {
    const account = await seedAccount("two-requests")
    await seedDeposit(account.accountId, "100.0000")
    const payoutAccountId = await seedPayoutAccount(account, "two-requests")
    const firstRequest = await seedRequest(account, payoutAccountId, "80.0000", "R1")
    const secondRequest = await seedRequest(account, payoutAccountId, "80.0000", "R2")
    const { provider, calls } = providerHarness({ delayMs: 20 })

    const results = await Promise.allSettled([
      executionService(provider).execute(executeInput(account, firstRequest.id)),
      executionService(provider).execute(executeInput(account, secondRequest.id)),
    ])

    const fulfilled = results.filter(
      (
        result,
      ): result is PromiseFulfilledResult<Awaited<ReturnType<PayoutExecutionService["execute"]>>> =>
        result.status === "fulfilled",
    )
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    )
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(fulfilled[0]!.value.status).toBe("PAID")
    expect(rejected[0]!.reason).toMatchObject({ code: "INSUFFICIENT_FUNDS", statusCode: 409 })
    expect(calls).toHaveLength(1)
    expect(await payoutEntryCount([firstRequest.reference, secondRequest.reference])).toBe(1)
    expect(await walletAvailable(account.accountId)).toBe("20.0000")
    expect(
      [await requestStatus(firstRequest.id), await requestStatus(secondRequest.id)].sort(),
    ).toEqual(["PAID", "REQUESTED"])
  })
})
