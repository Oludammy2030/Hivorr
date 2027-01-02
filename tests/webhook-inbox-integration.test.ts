import { createHash, createHmac } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { createServer, type Server } from "node:http"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  DepositEligibilityService,
  DepositPostingService,
  FinanceLimitService,
  LedgerService,
} from "../server/src/modules/finance"
import { IdentityService } from "../server/src/modules/identity"
import { PaymentProviderSettingsService } from "../server/src/modules/platform/payment-provider-settings.service"
import { PaystackWebhookProcessor } from "../server/src/worker/paystack-webhook-processor"
import { WebhookInboxRepository } from "../server/src/worker/webhook-inbox-repository"
import { WebhookProcessingWorker } from "../server/src/worker/webhook-processing-worker"

/**
 * G4-009 EP-02-044 real-PostgreSQL integration: API intake stores raw signed
 * webhooks, the worker claims/processes them through the existing posting path
 * as the least-privilege worker role, retries transient provider failures and
 * ignores malformed signed payloads without moving value.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 90_000 })

const databaseName = `hivorr_webhook_inbox_test_${Date.now()}`
const RUN = Date.now()
const TEST_KEY = "sk_test_webhook_inbox"
const LIVE_KEY = "sk_live_webhook_inbox"
const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined }

let admin: Client
let db: Client
let pool: Pool
let workerPool: Pool
let config: ApiConfig
let paystackServer: Server
let paystackBaseUrl: string
let verifyCalls = 0
let providerAvailable = true
let verifiedPayerName = "Kuti Sema"
let workerSequence = 0
let sharedAccount: SeededAccount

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

function depositService(role: "hivorr_api" | "hivorr_worker"): DepositPostingService {
  const database = adapterFor(role)
  const identity = new IdentityService(database, config)
  const limits = new FinanceLimitService(database)
  const eligibility = new DepositEligibilityService(database, limits, identity)
  const ledger = new LedgerService(database)
  const settings =
    role === "hivorr_api"
      ? new PaymentProviderSettingsService(database, config)
      : ({
          activeSetting: async () => {
            throw new Error("worker processing receives the active setting directly")
          },
        } as unknown as PaymentProviderSettingsService)
  return new DepositPostingService(database, config, identity, eligibility, ledger, settings)
}

function sign(body: string, key = TEST_KEY): string {
  return createHmac("sha512", key).update(Buffer.from(body)).digest("hex")
}

function webhookBody(reference: string, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    event: "charge.success",
    data: {
      reference,
      amount: 5000,
      currency: "NGN",
      status: "success",
      paid_at: "2027-01-02T09:00:00.000Z",
      dedicated_account: { account_number: "1234567890" },
      authorization: { sender_name: "Kuti Sema" },
      ...overrides,
    },
  })
}

function webhookWorker(options: { maxAttempts?: number } = {}) {
  workerSequence += 1
  const repository = new WebhookInboxRepository(workerPool)
  const processor = new PaystackWebhookProcessor(repository, depositService("hivorr_worker"))
  return {
    repository,
    worker: new WebhookProcessingWorker(repository, processor, {
      workerId: `webhook-test-worker-${RUN}-${workerSequence}`,
      batchSize: 10,
      pollIntervalMs: 1_000,
      leaseMs: 60_000,
      maxAttempts: options.maxAttempts ?? 3,
      retryBaseMs: 1_000,
      logger: silentLogger,
    }),
  }
}

interface SeededAccount {
  accountId: string
  userId: string
}

let accountSequence = 0

async function seedAccount(): Promise<SeededAccount> {
  accountSequence += 1
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Kuti Sema', 'tier_1') returning id",
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `webhook-inbox-${RUN}-${accountSequence}@example.test`],
  )
  await db.query(
    `insert into finance.collection_accounts
       (account_id, owner_user_id, provider, reference, account_number, account_name, provider_customer_code)
     values ($1, $2, 'paystack', $3, '1234567890', 'Kuti Sema', 'CUS_WEBHOOK')`,
    [accountId, user.rows[0]!.id, `webhook-col-${RUN}`],
  )
  await db.query(
    `insert into finance.limits
       (tier, limit_type, currency, amount, period, effective_from)
     values ('tier_1', 'deposit', 'NGN', 100000.0000, 'per_transaction', now() - interval '1 day')`,
  )
  await db.query(
    `insert into finance.limits
       (account_id, limit_type, currency, amount, period, effective_from)
     values ($1, 'deposit', 'NGN', 100000.0000, 'daily', now() - interval '1 day')`,
    [accountId],
  )
  return { accountId, userId: user.rows[0]!.id }
}

async function inboxRowByKey(eventKey: string) {
  const result = await db.query<{
    status: string
    result_code: string | null
    event_type: string | null
    attempts: number
    raw_hex: string
    last_error: string | null
  }>(
    `select status, result_code, event_type, attempts,
            encode(raw_body, 'hex') as raw_hex, last_error
       from finance.webhook_inbox_events
      where event_key = $1`,
    [eventKey],
  )
  const row = result.rows[0]
  if (!row) throw new Error("inbox row not found")
  return row
}

beforeAll(async () => {
  paystackServer = createServer((request, response) => {
    if (request.url?.startsWith("/transaction/verify/")) {
      verifyCalls += 1
      if (!providerAvailable) {
        response.writeHead(503, { "content-type": "application/json" })
        response.end(JSON.stringify({ status: false, message: "unavailable" }))
        return
      }
      const verifiedReference = decodeURIComponent(request.url.slice("/transaction/verify/".length))
      response.writeHead(200, { "content-type": "application/json" })
      response.end(
        JSON.stringify({
          status: true,
          data: {
            reference: verifiedReference,
            amount: 5000,
            currency: "NGN",
            status: "success",
            paid_at: "2027-01-02T09:00:00.000Z",
            customer: { customer_code: "CUS_WEBHOOK" },
            authorization: { sender_name: verifiedPayerName },
            dedicated_account: { account_number: "1234567890" },
          },
        }),
      )
      return
    }
    response.writeHead(404, { "content-type": "application/json" })
    response.end(JSON.stringify({ status: false }))
  })
  await new Promise<void>((resolve) => paystackServer.listen(0, "127.0.0.1", () => resolve()))
  const address = paystackServer.address()
  if (!address || typeof address === "string") throw new Error("test provider did not bind")
  paystackBaseUrl = `http://127.0.0.1:${address.port}`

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
  pool = new Pool({ connectionString: url.toString(), max: 12 })
  workerPool = new Pool({
    connectionString: url.toString(),
    max: 6,
    options: "-c role=hivorr_worker",
  })
  config = {
    environment: "test",
    paystack: {
      baseUrl: paystackBaseUrl,
      secretKeyTest: TEST_KEY,
      secretKeyLive: LIVE_KEY,
      preferredBank: "titan-paystack",
    },
    vfd: { requestTimeoutMs: 500, maxRetries: 0, retryBaseMs: 1 },
  } as unknown as ApiConfig
  sharedAccount = await seedAccount()
}, 120_000)

afterAll(async () => {
  if (workerPool) await workerPool.end()
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
  if (paystackServer) {
    await new Promise<void>((resolve, reject) =>
      paystackServer.close((error) => (error ? reject(error) : resolve())),
    )
  }
})

describeIntegration("durable webhook inbox integration (EP-02-044)", () => {
  it("stores a signed event raw, processes it asynchronously once and rejects invalid signatures", async () => {
    const account = sharedAccount
    const raw = webhookBody("webhook-dep-1")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0

    await expect(
      api.acceptPaystackWebhook(Buffer.from(raw), sign(`${raw} `)),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })
    await expect(inboxRowByKey(eventKey)).rejects.toThrow("inbox row not found")

    await expect(api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))).resolves.toEqual({
      accepted: true,
      posted: false,
      reason: "queued",
    })
    expect(verifyCalls).toBe(0)
    const stored = await inboxRowByKey(eventKey)
    expect(stored).toMatchObject({
      status: "received",
      result_code: null,
      event_type: null,
      attempts: 0,
    })
    expect(stored.raw_hex).toBe(Buffer.from(raw).toString("hex"))

    const duplicate = await api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))
    expect(duplicate).toEqual({ accepted: true, posted: false, reason: "duplicate" })

    const { worker } = webhookWorker()
    const firstRun = await worker.runOnce()
    expect(firstRun).toMatchObject({ claimed: 1, completed: 1, failed: 0, deadLettered: 0 })
    expect(verifyCalls).toBe(1)
    const processed = await inboxRowByKey(eventKey)
    expect(processed).toMatchObject({
      status: "completed",
      result_code: "posted",
      event_type: "charge.success",
      attempts: 1,
      last_error: null,
    })

    const references = await db.query<{
      account_id: string
      status: string
      journal_entry_id: string | null
    }>(
      `select account_id, status, journal_entry_id
         from finance.provider_references
        where provider = 'paystack' and provider_reference = 'webhook-dep-1'`,
    )
    expect(references.rows).toHaveLength(1)
    expect(references.rows[0]?.account_id).toBe(account.accountId)
    expect(references.rows[0]?.status).toBe("posted")
    expect(references.rows[0]?.journal_entry_id).toBeTruthy()
    const entries = await db.query<{ count: number }>(
      `select count(*)::int as count from finance.journal_entries
        where reference = 'DEP-webhook-dep-1'`,
    )
    expect(entries.rows[0]?.count).toBe(1)
    const audits = await db.query<{ action: string }>(
      `select action from platform.audit_log
        where after_summary->>'providerReference' = 'webhook-dep-1'
        order by occurred_at asc, id asc`,
    )
    expect(audits.rows.map((row) => row.action)).toEqual(
      expect.arrayContaining(["finance.deposit_payer_name_matched", "finance.deposit_posted"]),
    )

    const row = await db.query<{ id: string }>(
      "select id from finance.webhook_inbox_events where event_key = $1",
      [eventKey],
    )
    const eventId = row.rows[0]!.id
    const linkedAudit = await db.query<{ count: number }>(
      `select count(*)::int as count from platform.audit_log
        where action = 'finance.deposit_posted' and correlation_id = $1`,
      [eventId],
    )
    expect(linkedAudit.rows[0]?.count).toBe(1)

    const secondRun = await worker.runOnce()
    expect(secondRun.claimed).toBe(0)
    const duplicateAfter = await api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))
    expect(duplicateAfter).toEqual({ accepted: true, posted: false, reason: "duplicate" })
    const afterDuplicate = await inboxRowByKey(eventKey)
    expect(afterDuplicate).toMatchObject({
      status: "completed",
      result_code: "posted",
      attempts: 1,
    })

    const { worker: replayWorker, repository } = webhookWorker()
    await expect(repository.requeue(eventId)).resolves.toBe(true)
    const replayRun = await replayWorker.runOnce()
    expect(replayRun).toMatchObject({ claimed: 1, completed: 1, failed: 0 })
    const replayed = await inboxRowByKey(eventKey)
    expect(replayed).toMatchObject({ status: "completed", result_code: "posted", attempts: 1 })
    const entriesAgain = await db.query<{ count: number }>(
      `select count(*)::int as count from finance.journal_entries
        where reference = 'DEP-webhook-dep-1'`,
    )
    expect(entriesAgain.rows[0]?.count).toBe(1)
    const auditsAgain = await db.query<{ count: number }>(
      `select count(*)::int as count from platform.audit_log
        where action = 'finance.deposit_posted' and after_summary->>'providerReference' = 'webhook-dep-1'`,
    )
    expect(auditsAgain.rows[0]?.count).toBe(1)
  })

  it("retains and retries a stored event through a provider outage, then posts once", async () => {
    const raw = webhookBody("webhook-dep-2")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    providerAvailable = false
    try {
      await expect(api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))).resolves.toEqual({
        accepted: true,
        posted: false,
        reason: "queued",
      })
      const { worker } = webhookWorker()
      const failedRun = await worker.runOnce()
      expect(failedRun).toMatchObject({ claimed: 1, completed: 0, failed: 1, deadLettered: 0 })
      expect(verifyCalls).toBeGreaterThanOrEqual(1)
      const retry = await inboxRowByKey(eventKey)
      expect(retry.status).toBe("received")
      expect(retry.result_code).toBe("PROVIDER_UNAVAILABLE")
      expect(retry.last_error).toBeTruthy()
      expect(retry.attempts).toBe(1)
      const absent = await db.query<{ count: number }>(
        `select count(*)::int as count from finance.provider_references
          where provider = 'paystack' and provider_reference = 'webhook-dep-2'`,
      )
      expect(absent.rows[0]?.count).toBe(0)

      providerAvailable = true
      await db.query(
        `update finance.webhook_inbox_events
            set available_at = now() - interval '1 second'
          where event_key = $1`,
        [eventKey],
      )
      const recoveredRun = await worker.runOnce()
      expect(recoveredRun).toMatchObject({ claimed: 1, completed: 1, failed: 0 })
      const posted = await inboxRowByKey(eventKey)
      expect(posted).toMatchObject({
        status: "completed",
        result_code: "posted",
        attempts: 2,
      })
      const entries = await db.query<{ count: number }>(
        `select count(*)::int as count from finance.journal_entries
          where reference = 'DEP-webhook-dep-2'`,
      )
      expect(entries.rows[0]?.count).toBe(1)
    } finally {
      providerAvailable = true
    }
  })

  it("stores malformed signed JSON and marks it ignored without moving value", async () => {
    const raw = "not-json"
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    await expect(api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))).resolves.toEqual({
      accepted: true,
      posted: false,
      reason: "queued",
    })
    const before = await inboxRowByKey(eventKey)
    expect(before.status).toBe("received")
    const { worker, repository } = webhookWorker()
    const run = await worker.runOnce()
    expect(run).toMatchObject({ claimed: 1, ignored: 1, completed: 0 })
    expect(verifyCalls).toBe(0)
    const ignored = await inboxRowByKey(eventKey)
    expect(ignored).toMatchObject({
      status: "ignored",
      result_code: "invalid_json",
      attempts: 1,
    })

    const row = await db.query<{ id: string }>(
      "select id from finance.webhook_inbox_events where event_key = $1",
      [eventKey],
    )
    await expect(repository.requeue(row.rows[0]!.id)).resolves.toBe(true)
    const requeued = await inboxRowByKey(eventKey)
    expect(requeued).toMatchObject({
      status: "received",
      result_code: null,
      attempts: 0,
    })
    const replay = await worker.runOnce()
    expect(replay).toMatchObject({ claimed: 1, ignored: 1 })
  })

  it("lets only one of two concurrent workers claim and post a due event", async () => {
    const raw = webhookBody("webhook-dep-3")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    await expect(api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))).resolves.toMatchObject({
      accepted: true,
      reason: "queued",
    })
    const first = webhookWorker()
    const second = webhookWorker()
    const results = await Promise.all([first.worker.runOnce(), second.worker.runOnce()])
    expect(results.reduce((sum, result) => sum + result.claimed, 0)).toBe(1)
    expect(results.reduce((sum, result) => sum + result.completed, 0)).toBe(1)
    expect(verifyCalls).toBe(1)
    const entries = await db.query<{ count: number }>(
      `select count(*)::int as count from finance.journal_entries
        where reference = 'DEP-webhook-dep-3'`,
    )
    expect(entries.rows[0]?.count).toBe(1)
    const processed = await inboxRowByKey(eventKey)
    expect(processed).toMatchObject({ status: "completed", result_code: "posted", attempts: 1 })
  })

  it("dead-letters a deposit after exhausted attempts and replays it to one posting", async () => {
    const raw = webhookBody("webhook-dep-4")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    providerAvailable = false
    try {
      await api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))
      const failed = webhookWorker({ maxAttempts: 1 })
      const failedRun = await failed.worker.runOnce()
      expect(failedRun).toMatchObject({ claimed: 1, failed: 1, deadLettered: 1 })
      expect(await inboxRowByKey(eventKey)).toMatchObject({
        status: "dead_lettered",
        result_code: "PROVIDER_UNAVAILABLE",
      })
      const row = await db.query<{ id: string }>(
        "select id from finance.webhook_inbox_events where event_key = $1",
        [eventKey],
      )
      providerAvailable = true
      await expect(failed.repository.requeue(row.rows[0]!.id)).resolves.toBe(true)
      const replay = webhookWorker()
      const replayRun = await replay.worker.runOnce()
      expect(replayRun).toMatchObject({ claimed: 1, completed: 1, failed: 0 })
      expect(await inboxRowByKey(eventKey)).toMatchObject({
        status: "completed",
        result_code: "posted",
        attempts: 1,
      })
      const entries = await db.query<{ count: number }>(
        `select count(*)::int as count from finance.journal_entries
          where reference = 'DEP-webhook-dep-4'`,
      )
      expect(entries.rows[0]?.count).toBe(1)
    } finally {
      providerAvailable = true
    }
  })

  it("retries rather than ignores when the provider is switched during processing", async () => {
    const raw = webhookBody("webhook-dep-5")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    await api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))
    await db.query("update platform.payment_provider_setting set active_provider = 'vfd' where id")
    try {
      const { worker } = webhookWorker()
      const paused = await worker.runOnce()
      expect(paused).toMatchObject({ claimed: 1, failed: 1, deadLettered: 0, ignored: 0 })
      expect(verifyCalls).toBe(0)
      expect(await inboxRowByKey(eventKey)).toMatchObject({
        status: "received",
        result_code: "PROVIDER_UNAVAILABLE",
        attempts: 1,
      })
    } finally {
      await db.query(
        "update platform.payment_provider_setting set active_provider = 'paystack' where id",
      )
    }
    await db.query(
      `update finance.webhook_inbox_events set available_at = now() - interval '1 second'
        where event_key = $1`,
      [eventKey],
    )
    const { worker } = webhookWorker()
    const recovered = await worker.runOnce()
    expect(recovered).toMatchObject({ claimed: 1, completed: 1 })
    expect(await inboxRowByKey(eventKey)).toMatchObject({
      status: "completed",
      result_code: "posted",
    })
  })

  it("blocks a mismatched payer name through the worker without crediting the wallet", async () => {
    const raw = webhookBody("webhook-dep-6")
    const eventKey = createHashHexFor(raw)
    const api = depositService("hivorr_api")
    verifyCalls = 0
    verifiedPayerName = "Wrong Payer"
    try {
      await api.acceptPaystackWebhook(Buffer.from(raw), sign(raw))
      const { worker } = webhookWorker()
      const run = await worker.runOnce()
      expect(run).toMatchObject({ claimed: 1, ignored: 1, completed: 0 })
      expect(await inboxRowByKey(eventKey)).toMatchObject({
        status: "ignored",
        result_code: "payer_name_mismatch",
      })
      const reference = await db.query<{ status: string; failure_reason: string | null }>(
        `select status, failure_reason from finance.provider_references
          where provider = 'paystack' and provider_reference = 'webhook-dep-6'`,
      )
      expect(reference.rows[0]).toMatchObject({
        status: "failed",
        failure_reason: "payer_name_mismatch",
      })
      const entries = await db.query<{ count: number }>(
        `select count(*)::int as count from finance.journal_entries
          where reference = 'DEP-webhook-dep-6'`,
      )
      expect(entries.rows[0]?.count).toBe(0)
    } finally {
      verifiedPayerName = "Kuti Sema"
    }
  })
})

function createHashHexFor(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex")
}
