import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  EscrowService,
  FinanceLimitService,
  LedgerService,
  PayoutAccountService,
  PayoutExecutionService,
  PayoutRequestService,
  WalletService,
} from "../server/src/modules/finance"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { DisputeService } from "../server/src/modules/admin"
import { EvidenceService } from "../server/src/modules/admin/evidence.service"
import type { IdentityService } from "../server/src/modules/identity"
import {
  ServicesDisputesService,
  ServicesEscrowService,
  ServicesFeesService,
} from "../server/src/modules/services"
import { ServicesReleaseRepository } from "../server/src/worker/services-release-repository"
import { ServicesReleaseWorker } from "../server/src/worker/services-release-worker"

/**
 * Services escrow funding/release against a real PostgreSQL with every
 * migration applied (EP-03-030). Skipped when no test database is configured,
 * the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_services_escrow_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-escrow-integration",
}

interface Account {
  accountId: string
  userId: string
}

interface EngagementSeed {
  engagementId: string
  milestoneId: string
}

let admin: Client
let db: Client
let pool: Pool
let client: Account
let professional: Account
let outsider: Account
let engagementA: EngagementSeed
let engagementB: EngagementSeed
let controlRequester: Account
let controlApprover: Account
let depositCounter = 0
let baselineFeeConfigId: string

const controlContext = { ...context, audience: "control" as const }

function fakeStorage(): ObjectStorage {
  return {
    provider: "fake",
    configured: true,
    presignUpload: () => ({
      url: "https://storage.test/upload",
      expiresAt: "2026-12-20T10:10:00.000Z",
      headers: { "content-type": "application/pdf" },
    }),
    presignDownload: () => ({
      url: "https://storage.test/read",
      expiresAt: "2026-12-20T10:05:00.000Z",
    }),
  } as unknown as ObjectStorage
}

function disputesServiceFor(role: "hivorr_api" | "hivorr_worker"): ServicesDisputesService {
  const database = adapterFor(pool, role)
  return new ServicesDisputesService(
    database,
    new DisputeService(database, new EvidenceService(database)),
    new LedgerService(database),
    new EscrowService(database),
    new ServicesFeesService(database),
    fakeStorage(),
  )
}

function adapterFor(pool: Pool, role: "hivorr_api" | "hivorr_worker") {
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

function feesServiceFor(role: "hivorr_api" | "hivorr_worker"): ServicesFeesService {
  return new ServicesFeesService(adapterFor(pool, role))
}

function serviceFor(role: "hivorr_api" | "hivorr_worker"): ServicesEscrowService {
  const database = adapterFor(pool, role)
  const identity = {
    readFinancialHoldInTransaction: async () => null,
  } as unknown as IdentityService
  return new ServicesEscrowService(
    database,
    new LedgerService(database),
    new EscrowService(database),
    new WalletService(database),
    identity,
    new ServicesFeesService(database),
  )
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Escrow ${email}`],
  )
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [account.rows[0]!.id, email],
  )
  return { accountId: account.rows[0]!.id, userId: user.rows[0]!.id }
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositCounter += 1
  const reference = `ESCROW-DEP-${RUN}-${depositCounter}`.slice(0, 64)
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
      const existing = await db.query<{ id: string }>(
        `select id from finance.ledger_accounts
          where kind = 'user_wallet' and owner_type = 'account'
            and owner_id = $1 and currency = 'NGN'`,
        [accountId],
      )
      walletId = existing.rows[0]!.id
    }
    const clearing = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('platform_clearing', 'platform', null, 'NGN')
       on conflict do nothing
       returning id`,
    )
    let clearingId = clearing.rows[0]?.id
    if (!clearingId) {
      const existing = await db.query<{ id: string }>(
        `select id from finance.ledger_accounts
          where kind = 'platform_clearing' and owner_type = 'platform' and currency = 'NGN'`,
      )
      clearingId = existing.rows[0]!.id
    }
    const entry = await db.query<{ id: string }>(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('deposit', $1, 'NGN', 'services.hire', $2)
       returning id`,
      [reference, `escrow-seed-${RUN}-${depositCounter}`],
    )
    await db.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', $3::numeric, 'NGN', 'services.hire'),
              ($1, $4, 'credit', $3::numeric, 'NGN', 'services.hire')`,
      [entry.rows[0]!.id, walletId, amount, clearingId],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function seedEngagement(
  clientAccount: Account,
  professionalAccount: Account,
  amount: string,
  label: string,
): Promise<EngagementSeed> {
  const job = await db.query<{ id: string }>(
    `insert into services.jobs
       (client_account_id, title, description, budget_amount, currency)
     values ($1, $2, 'Escrow integration job', $3::numeric, 'NGN')
     returning id`,
    [clientAccount.accountId, `Escrow job ${label}`, amount],
  )
  await db.query("update services.jobs set status = 'OPEN' where id = $1", [job.rows[0]!.id])
  const application = await db.query<{ id: string }>(
    `insert into services.applications (job_id, professional_account_id, cover_note)
     values ($1, $2, 'Ready to work') returning id`,
    [job.rows[0]!.id, professionalAccount.accountId],
  )
  await db.query("update services.applications set status = 'SUBMITTED' where id = $1", [
    application.rows[0]!.id,
  ])
  await db.query("update services.applications set status = 'ACCEPTED' where id = $1", [
    application.rows[0]!.id,
  ])

  await db.query("begin")
  try {
    const engagement = await db.query<{ id: string }>(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $4, $5, $6::numeric, 'NGN', 'milestone', $7)
       returning id`,
      [
        job.rows[0]!.id,
        application.rows[0]!.id,
        clientAccount.accountId,
        professionalAccount.accountId,
        `Escrow engagement ${label}`,
        amount,
        `escrow-terms-${label}-${RUN}`,
      ],
    )
    const milestone = await db.query<{ id: string }>(
      `insert into services.milestones (engagement_id, sequence, title, amount, currency)
       values ($1, 1, 'Full work', $2::numeric, 'NGN')
       returning id`,
      [engagement.rows[0]!.id, amount],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
    return { engagementId: engagement.rows[0]!.id, milestoneId: milestone.rows[0]!.id }
  } catch (error) {
    await db.query("rollback")
    throw error
  }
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

async function activateFeeRate(rateBps: number): Promise<string> {
  await db.query("begin")
  try {
    await db.query(
      `update services.fee_configurations
          set effective_to = now()
        where id = $1 and effective_to is null`,
      [baselineFeeConfigId],
    )
    const inserted = await db.query<{ id: string }>(
      `insert into services.fee_configurations (rate_bps, currency, effective_from)
       values ($1, 'NGN', now())
       returning id`,
      [rateBps],
    )
    await db.query("commit")
    return inserted.rows[0]!.id
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function restoreBaselineFeeRate(tempConfigId: string): Promise<void> {
  await db.query("begin")
  try {
    await db.query("delete from services.fee_configurations where id = $1", [tempConfigId])
    await db.query(
      `update services.fee_configurations
          set effective_to = null
        where id = $1`,
      [baselineFeeConfigId],
    )
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function countLedgerEntries(reference: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    "select count(*)::int as count from finance.journal_entries where reference = $1",
    [reference],
  )
  return result.rows[0]!.count
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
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

  client = await seedAccount(`escrow-client-${RUN}@example.test`)
  professional = await seedAccount(`escrow-pro-${RUN}@example.test`)
  outsider = await seedAccount(`escrow-outsider-${RUN}@example.test`)
  controlRequester = await seedAccount(`escrow-dispute-requester-${RUN}@example.test`)
  controlApprover = await seedAccount(`escrow-dispute-approver-${RUN}@example.test`)
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type)
     values ($1, 'admin.dispute.resolve', 'platform')`,
    [controlRequester.userId],
  )
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type)
     values ($1, 'admin.approval.decide', 'platform'),
            ($1, 'admin.case.approve', 'platform')`,
    [controlApprover.userId],
  )

  await db.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, 'services.hire', 'ACTIVE'), ($2, 'services.offer', 'ACTIVE')`,
    [client.accountId, professional.accountId],
  )
  await db.query(
    `insert into profile.verification_cases (account_id, lane, state)
     values ($1, 'identity', 'APPROVED'), ($1, 'trade', 'APPROVED')`,
    [professional.accountId],
  )
  await db.query(
    `update identity.accounts set kyc_tier = 'tier_1'
      where id = any($1::uuid[])`,
    [[client.accountId, professional.accountId]],
  )
  await db.query(
    `update profile.profiles set display_name = 'Escrow Integration'
      where account_id = any($1::uuid[])`,
    [[client.accountId, professional.accountId]],
  )

  const baseline = await db.query<{ id: string }>(
    `insert into services.fee_configurations (rate_bps, currency, effective_from)
     values (500, 'NGN', now() - interval '1 day')
     returning id`,
  )
  baselineFeeConfigId = baseline.rows[0]!.id

  await seedDeposit(client.accountId, "20000.0000")
  engagementA = await seedEngagement(client, professional, "5000.0000", `a-${RUN}`)
  engagementB = await seedEngagement(client, professional, "16000.0000", `b-${RUN}`)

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

describeIntegration("services escrow funding and release integration", () => {
  it("denies funding when no effective fee configuration applies, leaving no movement", async () => {
    await db.query(
      `update services.fee_configurations
          set effective_from = now() + interval '1 day'
        where id = $1`,
      [baselineFeeConfigId],
    )
    try {
      const walletBefore = await walletAvailable(client.accountId)
      await expect(
        serviceFor("hivorr_api").fundEngagement({
          accountId: client.accountId,
          userId: client.userId,
          context,
          engagementId: engagementA.engagementId,
          idempotencyKey: "fund-no-fee-000001",
          requestHash: "fund-no-fee",
        }),
      ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

      expect(await walletAvailable(client.accountId)).toBe(walletBefore)
      expect(await countLedgerEntries(`SVC-FUND-${engagementA.milestoneId}`)).toBe(0)
      const milestone = await db.query<{
        status: string
        fee_configuration_id: string | null
        fee_rate_bps: number | null
        fee_pinned_at: Date | null
      }>(
        `select status, fee_configuration_id, fee_rate_bps, fee_pinned_at
           from services.milestones where id = $1`,
        [engagementA.milestoneId],
      )
      expect(milestone.rows[0]).toEqual({
        status: "PENDING_FUNDING",
        fee_configuration_id: null,
        fee_rate_bps: null,
        fee_pinned_at: null,
      })
      const engagement = await db.query<{ status: string }>(
        "select status from services.engagements where id = $1",
        [engagementA.engagementId],
      )
      expect(engagement.rows[0]!.status).toBe("PENDING_FUNDING")
      const escrow = await db.query<{ count: number }>(
        "select count(*)::int as count from finance.escrow_accounts where activity_ref = $1",
        [engagementA.milestoneId],
      )
      expect(escrow.rows[0]!.count).toBe(0)
    } finally {
      await db.query(
        `update services.fee_configurations
            set effective_from = now() - interval '1 day'
          where id = $1`,
        [baselineFeeConfigId],
      )
    }
  })

  it("denies funding when fee configuration is ambiguous, leaving no movement", async () => {
    const overlapping = await db.query<{ id: string }>(
      `insert into services.fee_configurations (rate_bps, currency, effective_from)
       values (700, 'NGN', now() - interval '12 hours')
       returning id`,
    )
    try {
      const walletBefore = await walletAvailable(client.accountId)
      await expect(
        serviceFor("hivorr_api").fundEngagement({
          accountId: client.accountId,
          userId: client.userId,
          context,
          engagementId: engagementA.engagementId,
          idempotencyKey: "fund-ambiguous-001",
          requestHash: "fund-ambiguous",
        }),
      ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

      expect(await walletAvailable(client.accountId)).toBe(walletBefore)
      expect(await countLedgerEntries(`SVC-FUND-${engagementA.milestoneId}`)).toBe(0)
      const milestone = await db.query<{ status: string; fee_pinned_at: Date | null }>(
        "select status, fee_pinned_at from services.milestones where id = $1",
        [engagementA.milestoneId],
      )
      expect(milestone.rows[0]).toEqual({ status: "PENDING_FUNDING", fee_pinned_at: null })
      const engagement = await db.query<{ status: string }>(
        "select status from services.engagements where id = $1",
        [engagementA.engagementId],
      )
      expect(engagement.rows[0]!.status).toBe("PENDING_FUNDING")
    } finally {
      await db.query("delete from services.fee_configurations where id = $1", [
        overlapping.rows[0]!.id,
      ])
    }
  })

  it("serialises concurrent funding so the wallet cannot be overdrawn", async () => {
    const service = serviceFor("hivorr_api")
    const [first, second] = await Promise.allSettled([
      service.fundEngagement({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: engagementA.engagementId,
        idempotencyKey: "fund-race-a-000001",
        requestHash: "race-a",
      }),
      service.fundEngagement({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: engagementB.engagementId,
        idempotencyKey: "fund-race-b-000001",
        requestHash: "race-b",
      }),
    ])

    const fulfilled = [first, second].filter((result) => result.status === "fulfilled")
    const rejected = [first, second].filter((result) => result.status === "rejected")
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "INSUFFICIENT_FUNDS",
    })
    const winnerIsA = first.status === "fulfilled"
    expect(await walletAvailable(client.accountId)).toBe(winnerIsA ? "15000.0000" : "4000.0000")

    const holds = await db.query<{ count: number }>(
      `select count(*)::int as count from finance.journal_entries
        where kind = 'escrow_hold' and activity_id = 'services.hire'`,
    )
    expect(holds.rows[0]!.count).toBe(1)

    const winner = winnerIsA ? engagementA : engagementB
    const loser = winnerIsA ? engagementB : engagementA
    const winnerPin = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones where id = $1`,
      [winner.milestoneId],
    )
    expect(winnerPin.rows[0]!.fee_configuration_id).toBe(baselineFeeConfigId)
    expect(winnerPin.rows[0]!.fee_rate_bps).toBe(500)
    expect(winnerPin.rows[0]!.fee_pinned_at).not.toBeNull()
    const loserPin = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones where id = $1`,
      [loser.milestoneId],
    )
    expect(loserPin.rows[0]).toEqual({
      fee_configuration_id: null,
      fee_rate_bps: null,
      fee_pinned_at: null,
    })
    const fundedOutbox = await db.query<{ payload: Record<string, unknown> }>(
      `select payload from platform.outbox
        where event_type = 'escrow.funded' and aggregate_id = $1`,
      [winner.milestoneId],
    )
    expect(fundedOutbox.rows[0]!.payload).toMatchObject({
      feeConfigurationId: baselineFeeConfigId,
      rateBps: 500,
    })
  })

  it("funds the remaining engagement, replays idempotently and reports the statement", async () => {
    await seedDeposit(client.accountId, "20000.0000")
    const service = serviceFor("hivorr_api")

    const statusA = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [engagementA.milestoneId],
    )
    const target = statusA.rows[0]!.status === "FUNDED" ? engagementB : engagementA
    const key = `fund-remaining-${RUN}`.slice(0, 32)

    const statement = await service.fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: target.engagementId,
      idempotencyKey: key,
      requestHash: "fund-remaining",
    })
    const replay = await service.fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: target.engagementId,
      idempotencyKey: key,
      requestHash: "fund-remaining",
    })

    expect(replay).toEqual(statement)
    expect(statement.escrowIn).toBe(statement.held)
    expect(await countLedgerEntries(`SVC-FUND-${target.milestoneId}`)).toBe(1)

    const engagement = await db.query<{ status: string }>(
      "select status from services.engagements where id = $1",
      [target.engagementId],
    )
    expect(engagement.rows[0]!.status).toBe("ACTIVE")
    const milestone = await db.query<{
      status: string
      fee_configuration_id: string | null
      fee_rate_bps: number | null
      fee_pinned_at: Date | null
    }>(
      `select status, fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones where id = $1`,
      [target.milestoneId],
    )
    expect(milestone.rows[0]!.status).toBe("FUNDED")
    expect(milestone.rows[0]!.fee_configuration_id).toBe(baselineFeeConfigId)
    expect(milestone.rows[0]!.fee_rate_bps).toBe(500)
    expect(milestone.rows[0]!.fee_pinned_at).not.toBeNull()
  })

  it("fails closed at release for a legacy milestone without a pinned fee snapshot", async () => {
    const legacyClient = await seedAccount(`escrow-legacy-client-${RUN}@example.test`)
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, 'services.hire', 'ACTIVE')`,
      [legacyClient.accountId],
    )
    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      legacyClient.accountId,
    ])
    await seedDeposit(legacyClient.accountId, "1000.0000")
    const legacy = await seedEngagement(legacyClient, professional, "500.0000", `legacy-${RUN}`)
    await serviceFor("hivorr_api").fundEngagement({
      accountId: legacyClient.accountId,
      userId: legacyClient.userId,
      context,
      engagementId: legacy.engagementId,
      idempotencyKey: "fund-legacy-000001",
      requestHash: "fund-legacy",
    })

    await db.query("alter table services.milestones disable trigger milestones_validate")
    try {
      await db.query(
        `update services.milestones
            set fee_configuration_id = null, fee_rate_bps = null, fee_pinned_at = null
          where id = $1`,
        [legacy.milestoneId],
      )
    } finally {
      await db.query("alter table services.milestones enable trigger milestones_validate")
    }
    await db.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
      legacy.milestoneId,
    ])
    await db.query("update services.milestones set status = 'APPROVED' where id = $1", [
      legacy.milestoneId,
    ])

    await expect(
      serviceFor("hivorr_api").releaseMilestone({
        accountId: legacyClient.accountId,
        userId: legacyClient.userId,
        context,
        engagementId: legacy.engagementId,
        milestoneId: legacy.milestoneId,
        idempotencyKey: "release-legacy-0001",
        requestHash: "release-legacy",
      }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    expect(await countLedgerEntries(`SVC-REL-${legacy.milestoneId}`)).toBe(0)
    const milestone = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [legacy.milestoneId],
    )
    expect(milestone.rows[0]!.status).toBe("APPROVED")
    const escrow = await db.query<{ state: string }>(
      "select state from finance.escrow_accounts where activity_ref = $1",
      [legacy.milestoneId],
    )
    expect(escrow.rows[0]!.state).toBe("held")
    const earnings = await db.query<{ count: number }>(
      "select count(*)::int as count from services.earnings_entries where milestone_id = $1",
      [legacy.milestoneId],
    )
    expect(earnings.rows[0]!.count).toBe(0)
  })

  it("releases concurrently without double-posting, splits the pinned fee despite a rate change, records earnings and audits once", async () => {
    await db.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
      engagementA.milestoneId,
    ])
    await db.query("update services.milestones set status = 'APPROVED' where id = $1", [
      engagementA.milestoneId,
    ])
    const pinnedBefore = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
    }>(`select fee_configuration_id, fee_rate_bps from services.milestones where id = $1`, [
      engagementA.milestoneId,
    ])
    expect(pinnedBefore.rows[0]).toEqual({
      fee_configuration_id: baselineFeeConfigId,
      fee_rate_bps: 500,
    })

    const service = serviceFor("hivorr_api")
    const changedConfigId = await activateFeeRate(1000)
    const activeRate = await db.query<{ rate_bps: number }>(
      "select rate_bps from services.fee_configurations where id = $1",
      [changedConfigId],
    )
    expect(activeRate.rows[0]!.rate_bps).toBe(1000)
    const [first, second] = await Promise.all([
      service.releaseMilestone({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: engagementA.engagementId,
        milestoneId: engagementA.milestoneId,
        idempotencyKey: "release-race-a-001",
        requestHash: "release-a",
      }),
      service.releaseMilestone({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: engagementA.engagementId,
        milestoneId: engagementA.milestoneId,
        idempotencyKey: "release-race-b-001",
        requestHash: "release-b",
      }),
    ]).finally(() => restoreBaselineFeeRate(changedConfigId))

    expect(first.released).toBe("5000.0000")
    expect(second.released).toBe("5000.0000")
    expect(first.held).toBe("0.0000")
    expect(first.platformFee).toBe("250.0000")
    expect(await countLedgerEntries(`SVC-REL-${engagementA.milestoneId}`)).toBe(1)
    expect(await countAudits("services.milestone_released", engagementA.milestoneId)).toBe(1)
    const earningsRows = await db.query<{
      id: string
      gross_amount: string
      fee_amount: string
      net_amount: string
      activity_id: string
    }>(
      `select id, gross_amount::text as gross_amount, fee_amount::text as fee_amount,
              net_amount::text as net_amount, activity_id
         from services.earnings_entries where milestone_id = $1`,
      [engagementA.milestoneId],
    )
    expect(earningsRows.rows).toHaveLength(1)
    expect(earningsRows.rows[0]).toMatchObject({
      gross_amount: "5000.0000",
      fee_amount: "250.0000",
      net_amount: "4750.0000",
      activity_id: "services.offer",
    })
    expect(await countAudits("services.earnings_recorded", earningsRows.rows[0]!.id)).toBe(1)

    const milestone = await db.query<{
      status: string
      released_at: string | null
      fee_configuration_id: string | null
      fee_rate_bps: number | null
    }>(
      `select status, released_at, fee_configuration_id, fee_rate_bps
         from services.milestones where id = $1`,
      [engagementA.milestoneId],
    )
    expect(milestone.rows[0]!.status).toBe("RELEASED")
    expect(milestone.rows[0]!.released_at).not.toBeNull()
    expect(milestone.rows[0]!.fee_configuration_id).toBe(baselineFeeConfigId)
    expect(milestone.rows[0]!.fee_rate_bps).toBe(500)
    const escrow = await db.query<{ state: string; resolved_at: string | null }>(
      `select state, resolved_at from finance.escrow_accounts
        where activity_ref = $1 and currency = 'NGN'`,
      [engagementA.milestoneId],
    )
    expect(escrow.rows[0]).toMatchObject({ state: "released" })
    expect(escrow.rows[0]!.resolved_at).not.toBeNull()
    const engagement = await db.query<{
      status: string
      completed_at: string | null
      review_window_closes_at: string | null
    }>(
      `select status, completed_at, review_window_closes_at
         from services.engagements where id = $1`,
      [engagementA.engagementId],
    )
    expect(engagement.rows[0]!.status).toBe("COMPLETED")
    expect(engagement.rows[0]!.completed_at).not.toBeNull()
    expect(engagement.rows[0]!.review_window_closes_at).not.toBeNull()
    expect(await walletAvailable(professional.accountId)).toBe("4750.0000")

    const feeRevenue = await db.query<{ balance: string }>(
      `select coalesce(sum(case p.direction when 'debit' then p.amount else -p.amount end), 0)::numeric(20,4)::text as balance
         from finance.postings p
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where la.kind = 'fee_revenue' and la.owner_type = 'platform' and la.currency = 'NGN'`,
    )
    expect(feeRevenue.rows[0]!.balance).toBe("250.0000")

    const outbox = await db.query<{ event_type: string; payload: Record<string, unknown> }>(
      `select event_type, payload from platform.outbox
        where event_type = 'escrow.released' and aggregate_id = $1`,
      [engagementA.milestoneId],
    )
    expect(outbox.rowCount).toBe(1)
    expect(outbox.rows[0]!.payload).toMatchObject({
      amount: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      rateBps: 500,
      feeConfigurationId: baselineFeeConfigId,
      earningsEntryId: earningsRows.rows[0]!.id,
    })
  })

  it("auto-releases a window-closed milestone as the least-privilege worker role", async () => {
    await db.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
      engagementB.milestoneId,
    ])
    await db.query(
      `update services.milestones
          set submitted_at = now() - interval '8 days'
        where id = $1`,
      [engagementB.milestoneId],
    )

    const workerQueryPool = {
      query: async (text: string, values?: readonly unknown[]) => {
        const connection = await pool.connect()
        try {
          await connection.query("set role hivorr_worker")
          return await connection.query(text, values as unknown[] | undefined)
        } finally {
          await connection.query("reset role").catch(() => undefined)
          connection.release()
        }
      },
    } as unknown as Pool
    const due = await new ServicesReleaseRepository(workerQueryPool).listDue(20)
    expect(due.map((row) => row.milestoneId)).toContain(engagementB.milestoneId)
    expect(due.find((row) => row.milestoneId === engagementB.milestoneId)).toMatchObject({
      engagementId: engagementB.engagementId,
      clientAccountId: client.accountId,
      milestoneStatus: "SUBMITTED",
    })

    const workerService = serviceFor("hivorr_worker")
    const changedConfigId = await activateFeeRate(1000)
    const result = await workerService
      .releaseDueMilestoneAsSystem({
        engagementId: engagementB.engagementId,
        milestoneId: engagementB.milestoneId,
        clientAccountId: client.accountId,
        environment: "test",
      })
      .finally(() => restoreBaselineFeeRate(changedConfigId))

    expect(result).toEqual({ released: true, reasonCode: "AUTO_RELEASE_WINDOW_ELAPSED" })
    expect(await countLedgerEntries(`SVC-REL-${engagementB.milestoneId}`)).toBe(1)
    expect(await countAudits("services.milestone_auto_released", engagementB.milestoneId)).toBe(1)
    const audit = await db.query<{ actor_type: string; actor_id: string | null }>(
      `select actor_type, actor_id from platform.audit_log
        where action = 'services.milestone_auto_released' and target_id = $1`,
      [engagementB.milestoneId],
    )
    expect(audit.rows[0]).toEqual({
      actor_type: "system",
      actor_id: "00000000-0000-0000-0000-000000000000",
    })
    expect(await walletAvailable(professional.accountId)).toBe("19950.0000")
    const workerEarnings = await db.query<{
      gross_amount: string
      fee_amount: string
      net_amount: string
    }>(
      `select gross_amount::text as gross_amount, fee_amount::text as fee_amount,
              net_amount::text as net_amount
         from services.earnings_entries where milestone_id = $1`,
      [engagementB.milestoneId],
    )
    expect(workerEarnings.rows[0]).toEqual({
      gross_amount: "16000.0000",
      fee_amount: "800.0000",
      net_amount: "15200.0000",
    })
    const workerPin = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
    }>(`select fee_configuration_id, fee_rate_bps from services.milestones where id = $1`, [
      engagementB.milestoneId,
    ])
    expect(workerPin.rows[0]).toEqual({
      fee_configuration_id: baselineFeeConfigId,
      fee_rate_bps: 500,
    })
    const workerOutbox = await db.query<{ payload: Record<string, unknown> }>(
      `select payload from platform.outbox
        where event_type = 'escrow.released' and aggregate_id = $1`,
      [engagementB.milestoneId],
    )
    expect(workerOutbox.rows[0]!.payload).toMatchObject({
      rateBps: 500,
      feeConfigurationId: baselineFeeConfigId,
      fee: "800.0000",
      net: "15200.0000",
    })
  })

  it("persists auto-release backoff so persistently failing milestones cannot starve an eligible row", async () => {
    const starveClient = await seedAccount(`escrow-starve-client-${RUN}@example.test`)
    const failingProfessional = await seedAccount(`escrow-starve-pro-${RUN}@example.test`)
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, 'services.hire', 'ACTIVE')`,
      [starveClient.accountId],
    )
    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      starveClient.accountId,
    ])
    await seedDeposit(starveClient.accountId, "10000.0000")

    const failingMilestones: string[] = []
    for (let index = 0; index < 3; index += 1) {
      const seed = await seedEngagement(
        starveClient,
        failingProfessional,
        "1000.0000",
        `starve-fail-${index}-${RUN}`,
      )
      await serviceFor("hivorr_api").fundEngagement({
        accountId: starveClient.accountId,
        userId: starveClient.userId,
        context,
        engagementId: seed.engagementId,
        idempotencyKey: `starve-fund-${index}-0001`,
        requestHash: `starve-fund-${index}`,
      })
      await db.query(
        `update services.milestones
            set status = 'SUBMITTED',
                submitted_at = now() - make_interval(days => $2)
          where id = $1`,
        [seed.milestoneId, 32 - index],
      )
      await db.query(
        `update services.milestones
            set status = 'APPROVED', approved_at = now() - interval '1 day'
          where id = $1`,
        [seed.milestoneId],
      )
      failingMilestones.push(seed.milestoneId)
    }

    const eligibleProfessional = await seedAccount(`escrow-starve-okpro-${RUN}@example.test`)
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, 'services.offer', 'ACTIVE')`,
      [eligibleProfessional.accountId],
    )
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, 'identity', 'APPROVED'), ($1, 'trade', 'APPROVED')`,
      [eligibleProfessional.accountId],
    )
    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      eligibleProfessional.accountId,
    ])
    const eligible = await seedEngagement(
      starveClient,
      eligibleProfessional,
      "1000.0000",
      `starve-ok-${RUN}`,
    )
    await serviceFor("hivorr_api").fundEngagement({
      accountId: starveClient.accountId,
      userId: starveClient.userId,
      context,
      engagementId: eligible.engagementId,
      idempotencyKey: "starve-fund-ok-0001",
      requestHash: "starve-fund-ok",
    })
    await db.query(
      `update services.milestones
          set status = 'SUBMITTED', submitted_at = now() - interval '8 days'
        where id = $1`,
      [eligible.milestoneId],
    )

    const workerPool = {
      query: async (text: string, values?: readonly unknown[]) => {
        const connection = await pool.connect()
        try {
          await connection.query("set role hivorr_worker")
          return await connection.query(text, values as unknown[] | undefined)
        } finally {
          await connection.query("reset role").catch(() => undefined)
          connection.release()
        }
      },
    } as unknown as Pool
    const silentLogger = {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    }
    const worker = new ServicesReleaseWorker(
      new ServicesReleaseRepository(workerPool),
      {
        releaseDue: (input) => serviceFor("hivorr_worker").releaseDueMilestoneAsSystem(input),
      },
      {
        intervalMs: 60_000,
        batchSize: 2,
        retryBaseMs: 60_000,
        environment: "test",
        logger: silentLogger as never,
      },
    )

    const tickOne = await worker.runOnce()
    expect(tickOne).toEqual({ due: 2, released: 0, skipped: 0, failed: 2 })
    expect(await countLedgerEntries(`SVC-REL-${eligible.milestoneId}`)).toBe(0)
    const backoffAfterOne = await db.query<{
      attempts: number
      next_attempt_at: Date | null
      last_reason: string | null
    }>(
      `select auto_release_attempts as attempts,
              auto_release_next_attempt_at as next_attempt_at,
              auto_release_last_reason as last_reason
         from services.milestones
        where id = any($1::uuid[])`,
      [failingMilestones],
    )
    expect(backoffAfterOne.rows.filter((row) => row.attempts === 1)).toHaveLength(2)
    expect(backoffAfterOne.rows.filter((row) => row.attempts === 0)).toHaveLength(1)
    for (const row of backoffAfterOne.rows.filter((entry) => entry.attempts === 1)) {
      expect(row.next_attempt_at).toBeInstanceOf(Date)
      expect(row.next_attempt_at!.getTime()).toBeGreaterThan(Date.now())
      expect(row.last_reason).toBe("RELEASE_ERROR")
    }

    const tickTwo = await worker.runOnce()
    expect(tickTwo).toEqual({ due: 2, released: 1, skipped: 0, failed: 1 })
    expect(await countLedgerEntries(`SVC-REL-${eligible.milestoneId}`)).toBe(1)
    const released = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [eligible.milestoneId],
    )
    expect(released.rows[0]!.status).toBe("RELEASED")
    const backoffAfterTwo = await db.query<{ attempts: number }>(
      `select auto_release_attempts as attempts
         from services.milestones
        where id = any($1::uuid[])
        order by auto_release_attempts asc`,
      [failingMilestones],
    )
    expect(backoffAfterTwo.rows.map((row) => row.attempts)).toEqual([1, 1, 1])
  })

  it("denies release to a tier_0 professional so no earnings are recorded", async () => {
    const tierZero = await seedAccount(`escrow-tier0-${RUN}@example.test`)
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, 'services.offer', 'ACTIVE')`,
      [tierZero.accountId],
    )
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, 'identity', 'APPROVED'), ($1, 'trade', 'APPROVED')`,
      [tierZero.accountId],
    )
    const tierZeroEngagement = await seedEngagement(client, tierZero, "1000.0000", `tier0-${RUN}`)
    const service = serviceFor("hivorr_api")
    await service.fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: tierZeroEngagement.engagementId,
      idempotencyKey: "fund-tier0-000001",
      requestHash: "fund-tier0",
    })
    await db.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
      tierZeroEngagement.milestoneId,
    ])
    await db.query("update services.milestones set status = 'APPROVED' where id = $1", [
      tierZeroEngagement.milestoneId,
    ])

    await expect(
      service.releaseMilestone({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: tierZeroEngagement.engagementId,
        milestoneId: tierZeroEngagement.milestoneId,
        idempotencyKey: "release-tier0-001",
        requestHash: "release-tier0",
      }),
    ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })

    expect(await countLedgerEntries(`SVC-REL-${tierZeroEngagement.milestoneId}`)).toBe(0)
    expect(await walletAvailable(tierZero.accountId)).toBe("0.0000")
    const earnings = await db.query<{ count: number }>(
      "select count(*)::int as count from services.earnings_entries where milestone_id = $1",
      [tierZeroEngagement.milestoneId],
    )
    expect(earnings.rows[0]!.count).toBe(0)
    const escrow = await db.query<{ state: string }>(
      "select state from finance.escrow_accounts where activity_ref = $1",
      [tierZeroEngagement.milestoneId],
    )
    expect(escrow.rows[0]!.state).toBe("held")
  })

  it("shows escrow in, release out, the platform fee and the caller's earnings view", async () => {
    const service = serviceFor("hivorr_api")
    const statement = await service.getEscrowStatement({
      accountId: client.accountId,
      userId: client.userId,
      engagementId: engagementA.engagementId,
    })
    expect(statement).toMatchObject({
      escrowIn: "5000.0000",
      held: "0.0000",
      released: "5000.0000",
      refunded: "0.0000",
      platformFee: "250.0000",
    })

    const professionalView = await service.getEscrowStatement({
      accountId: professional.accountId,
      userId: professional.userId,
      engagementId: engagementA.engagementId,
    })
    expect(professionalView.platformFee).toBe("250.0000")

    await expect(
      service.getEscrowStatement({
        accountId: outsider.accountId,
        userId: outsider.userId,
        engagementId: engagementA.engagementId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const earnings = await feesServiceFor("hivorr_api").getEarningsView({
      accountId: professional.accountId,
      userId: professional.userId,
    })
    expect(earnings.summary).toEqual({
      currency: "NGN",
      gross: "21000.0000",
      fee: "1050.0000",
      net: "19950.0000",
    })
    expect(earnings.entries).toHaveLength(2)
    expect(earnings.entries.map((entry) => entry.milestoneId).sort()).toEqual(
      [engagementA.milestoneId, engagementB.milestoneId].sort(),
    )
    expect(earnings.entries.every((entry) => entry.activityId === "services.offer")).toBe(true)

    const clientEarnings = await feesServiceFor("hivorr_api").getEarningsView({
      accountId: client.accountId,
      userId: client.userId,
    })
    expect(clientEarnings).toEqual({
      summary: { currency: "NGN", gross: "0.0000", fee: "0.0000", net: "0.0000" },
      entries: [],
    })
  })

  it("exposes per-engagement milestone earnings derived from the release ledger to the professional only", async () => {
    const fees = feesServiceFor("hivorr_api")
    const view = await fees.getEngagementEarnings({
      accountId: professional.accountId,
      userId: professional.userId,
      engagementId: engagementA.engagementId,
    })
    expect(view.engagementId).toBe(engagementA.engagementId)
    expect(view.summary).toEqual({
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
    })
    expect(view.entries).toHaveLength(1)
    expect(view.entries[0]).toMatchObject({
      engagementId: engagementA.engagementId,
      milestoneId: engagementA.milestoneId,
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      activityId: "services.offer",
    })

    const ledger = await db.query<{ gross: string; fee: string; net: string }>(
      `select
         coalesce(sum(case when la.kind = 'escrow' and p.direction = 'credit' then p.amount end), 0)::numeric(20,4)::text as gross,
         coalesce(sum(case when la.kind = 'fee_revenue' and p.direction = 'debit' then p.amount end), 0)::numeric(20,4)::text as fee,
         coalesce(sum(case when la.kind = 'user_wallet' and p.direction = 'debit' then p.amount end), 0)::numeric(20,4)::text as net
         from finance.journal_entries je
         join finance.postings p on p.entry_id = je.id
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where je.reference = $1`,
      [`SVC-REL-${engagementA.milestoneId}`],
    )
    expect(ledger.rows[0]).toEqual({
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
    })

    await expect(
      fees.getEngagementEarnings({
        accountId: client.accountId,
        userId: client.userId,
        engagementId: engagementA.engagementId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      fees.getEngagementEarnings({
        accountId: outsider.accountId,
        userId: outsider.userId,
        engagementId: engagementA.engagementId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const second = await fees.getEngagementEarnings({
      accountId: professional.accountId,
      userId: professional.userId,
      engagementId: engagementB.engagementId,
    })
    expect(second.summary).toEqual({
      currency: "NGN",
      gross: "16000.0000",
      fee: "800.0000",
      net: "15200.0000",
    })
  })

  it("projects withdrawal eligibility and completes a tier_1 withdrawal through the shared EP-02 path", async () => {
    const fees = feesServiceFor("hivorr_api")
    const base = {
      accountId: professional.accountId,
      userId: professional.userId,
      environment: "test",
    }
    expect(await fees.getWithdrawalEligibility({ ...base, tier: "tier_0" })).toEqual({
      eligible: false,
      tier: "tier_0",
      payoutAccountRequired: true,
      reasonCode: "KYC_REQUIRED",
    })
    expect(await fees.getWithdrawalEligibility({ ...base, tier: "tier_1" })).toEqual({
      eligible: false,
      tier: "tier_1",
      payoutAccountRequired: true,
      reasonCode: "PAYOUT_ACCOUNT_REQUIRED",
    })

    const legalNameResult = await db.query<{ legal_name: string }>(
      "select legal_name from identity.accounts where id = $1",
      [professional.accountId],
    )
    const legalName = legalNameResult.rows[0]!.legal_name
    const payoutDatabase = adapterFor(pool, "hivorr_api")
    const payoutConfig = {
      payout: {
        encryptionKey: Buffer.alloc(32, 3).toString("base64"),
        encryptionKeyId: "integration-key-1",
        fingerprintKey: Buffer.alloc(32, 5).toString("base64"),
        maxActiveAccounts: 3,
      },
    } as unknown as ApiConfig
    const identityStub = {
      getAccountLegalName: async () => legalName,
      readFinancialHoldInTransaction: async () => null,
    } as unknown as IdentityService
    const payoutAccounts = new PayoutAccountService(payoutDatabase, payoutConfig, identityStub, {
      resolveAccountName: async (input) => ({
        accountName: legalName,
        bankCode: input.bankCode,
        accountNumberLast4: input.accountNumber.slice(-4),
      }),
    })
    const bound = await payoutAccounts.bind({
      accountId: professional.accountId,
      userId: professional.userId,
      tier: "tier_1",
      bankCode: "058",
      bankName: "Guaranty Trust Bank",
      accountNumber: "0123456789",
      context,
    })
    expect(bound.state).toBe("verified")
    expect(await fees.getWithdrawalEligibility({ ...base, tier: "tier_1" })).toEqual({
      eligible: true,
      tier: "tier_1",
      payoutAccountRequired: false,
      reasonCode: null,
    })

    const limits = new FinanceLimitService(payoutDatabase)
    const requests = new PayoutRequestService(payoutDatabase, limits, identityStub)
    await expect(
      requests.request({
        accountId: professional.accountId,
        userId: professional.userId,
        tier: "tier_0",
        payoutAccountId: bound.id,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "svc-withdraw-tier0-1",
        context,
      }),
    ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })
    await expect(
      requests.request({
        accountId: professional.accountId,
        userId: professional.userId,
        tier: "tier_1",
        payoutAccountId: "99999999-9999-4999-8999-999999999999",
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "svc-withdraw-unbound-1",
        context,
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_ACCOUNT_REQUIRED", statusCode: 403 })
    await expect(
      requests.request({
        accountId: professional.accountId,
        userId: professional.userId,
        tier: "tier_1",
        payoutAccountId: bound.id,
        amount: "30000.0001",
        currency: "NGN",
        idempotencyKey: "svc-withdraw-overlimit-1",
        context,
      }),
    ).rejects.toMatchObject({ code: "LIMIT_EXCEEDED", statusCode: 403 })

    const created = await requests.request({
      accountId: professional.accountId,
      userId: professional.userId,
      tier: "tier_1",
      payoutAccountId: bound.id,
      amount: "1000.0000",
      currency: "NGN",
      idempotencyKey: "svc-withdraw-0001",
      context,
    })
    expect(created.status).toBe("REQUESTED")
    expect(await countAudits("finance.payout_requested", created.id)).toBe(1)

    const providerCalls: unknown[] = []
    const execution = new PayoutExecutionService(
      payoutDatabase,
      payoutConfig,
      new LedgerService(payoutDatabase),
      limits,
      {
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
      },
      identityStub,
    )
    const paid = await execution.execute({
      accountId: professional.accountId,
      userId: professional.userId,
      tier: "tier_1",
      requestId: created.id,
      context,
    })
    expect(paid.status).toBe("PAID")
    expect(providerCalls).toHaveLength(1)
    expect(await walletAvailable(professional.accountId)).toBe("18950.0000")

    await db.query(
      "update identity.accounts set financial_hold_reason = 'kyc_upgrade_required' where id = $1",
      [professional.accountId],
    )
    expect(await fees.getWithdrawalEligibility({ ...base, tier: "tier_1" })).toEqual({
      eligible: false,
      tier: "tier_1",
      payoutAccountRequired: false,
      reasonCode: "FINANCIAL_HOLD",
    })
    await db.query("update identity.accounts set financial_hold_reason = null where id = $1", [
      professional.accountId,
    ])
  })

  it("runs a party-opened dispute with private evidence, dual control and a partial release/refund split", async () => {
    const engagement = await seedEngagement(client, professional, "3000.0000", `dispute-a-${RUN}`)
    const fundService = serviceFor("hivorr_api")
    await fundService.fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      idempotencyKey: "fund-dispute-a-0001",
      requestHash: "fund-dispute-a",
    })

    const disputePin = await db.query<{
      fee_configuration_id: string | null
      fee_rate_bps: number | null
    }>(`select fee_configuration_id, fee_rate_bps from services.milestones where id = $1`, [
      engagement.milestoneId,
    ])
    expect(disputePin.rows[0]).toEqual({
      fee_configuration_id: baselineFeeConfigId,
      fee_rate_bps: 500,
    })

    const disputes = disputesServiceFor("hivorr_api")
    const opened = await disputes.openDispute({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      milestoneId: engagement.milestoneId,
      reason: "The delivered work does not match the agreed scope",
    })
    expect(opened).toMatchObject({
      engagementId: engagement.engagementId,
      milestoneId: engagement.milestoneId,
      openedByAccountId: client.accountId,
      respondentAccountId: professional.accountId,
      status: "OPENED",
      outcome: null,
      currency: "NGN",
      disputedAmount: "3000.0000",
      resolvedAt: null,
    })
    expect(await countAudits("services.dispute_opened", opened.id)).toBe(1)

    const milestone = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [engagement.milestoneId],
    )
    expect(milestone.rows[0]!.status).toBe("DISPUTED")
    const escrow = await db.query<{ state: string; resolved_at: string | null }>(
      "select state, resolved_at from finance.escrow_accounts where activity_ref = $1",
      [engagement.milestoneId],
    )
    expect(escrow.rows[0]).toEqual({ state: "disputed", resolved_at: null })

    await expect(
      disputes.openDispute({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        engagementId: engagement.engagementId,
        milestoneId: engagement.milestoneId,
        reason: "An outsider trying to open a dispute",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      disputes.getDispute({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        disputeId: opened.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const upload = await disputes.beginEvidenceUpload({
      accountId: client.accountId,
      userId: client.userId,
      context,
      disputeId: opened.id,
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "c".repeat(64),
    })
    expect(upload.scanState).toBe("PENDING")
    await expect(
      disputes.signedEvidenceRead({
        accountId: client.accountId,
        userId: client.userId,
        context,
        disputeId: opened.id,
        evidenceId: upload.evidenceId,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await db.query("select id from services.claim_evidence_for_scan($1, 10, 60000)", [
      "integration",
    ])
    await db.query("select services.record_evidence_scan($1, $2, 'CLEAN', 'integration')", [
      upload.evidenceId,
      "integration",
    ])
    await expect(
      disputes.listEvidence({
        accountId: client.accountId,
        userId: client.userId,
        context,
        disputeId: opened.id,
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        evidenceId: upload.evidenceId,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "c".repeat(64),
        scanState: "CLEAN",
      }),
    ])
    await expect(
      disputes.signedEvidenceRead({
        accountId: client.accountId,
        userId: client.userId,
        context,
        disputeId: opened.id,
        evidenceId: upload.evidenceId,
      }),
    ).resolves.toMatchObject({ url: "https://storage.test/read" })
    expect(await countAudits("services.dispute_evidence_read_granted", upload.evidenceId)).toBe(1)
    await expect(
      disputes.signedEvidenceRead({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        disputeId: opened.id,
        evidenceId: upload.evidenceId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    const caseEvidence = await db.query<{ count: number }>(
      `select count(*)::int as count from admin.case_evidence
        where case_id = (select case_id from admin.disputes where id = $1)`,
      [opened.id],
    )
    expect(caseEvidence.rows[0]!.count).toBe(1)

    const updated = await disputes.changeStatus({
      accountId: controlRequester.accountId,
      userId: controlRequester.userId,
      context: controlContext,
      disputeId: opened.id,
      status: "UNDER_REVIEW",
      reason: "Review has started",
    })
    expect(updated.status).toBe("UNDER_REVIEW")
    expect(await countAudits("services.dispute_status_changed", opened.id)).toBe(1)

    const requested = await disputes.requestOutcome({
      accountId: controlRequester.accountId,
      userId: controlRequester.userId,
      context: controlContext,
      disputeId: opened.id,
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "1000.0000",
      reason: "Evidence supports a partial split",
    })
    expect(requested).toMatchObject({ actionType: "service.dispute_outcome", status: "pending" })

    await expect(
      disputes.decideOutcome({
        accountId: controlRequester.accountId,
        userId: controlRequester.userId,
        context: controlContext,
        disputeId: opened.id,
        requestId: requested.id,
        decision: "approve",
        reason: "Self approval must be refused",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const walletBefore = await walletAvailable(professional.accountId)
    const clientBefore = await walletAvailable(client.accountId)
    const changedConfigId = await activateFeeRate(1000)
    const decided = await disputes
      .decideOutcome({
        accountId: controlApprover.accountId,
        userId: controlApprover.userId,
        context: controlContext,
        disputeId: opened.id,
        requestId: requested.id,
        decision: "approve",
        reason: "Independently reviewed the evidence",
      })
      .finally(() => restoreBaselineFeeRate(changedConfigId))
    expect(decided).toMatchObject({
      requestStatus: "approved",
      decision: "approve",
      dispute: {
        outcome: "PARTIAL_RELEASE_REFUND",
        releaseAmount: "2000.0000",
        refundAmount: "1000.0000",
        resolvedAt: expect.any(String),
      },
    })
    expect(Number(walletBefore) + 1900).toBe(Number(await walletAvailable(professional.accountId)))
    expect(Number(clientBefore) + 1000).toBe(Number(await walletAvailable(client.accountId)))

    expect(await countLedgerEntries(`SVC-REL-${engagement.milestoneId}`)).toBe(1)
    expect(await countLedgerEntries(`SVC-REF-${engagement.milestoneId}`)).toBe(1)
    const resolvedMilestone = await db.query<{ status: string; released_at: string | null }>(
      "select status, released_at from services.milestones where id = $1",
      [engagement.milestoneId],
    )
    expect(resolvedMilestone.rows[0]!.status).toBe("PARTIALLY_RELEASED")
    expect(resolvedMilestone.rows[0]!.released_at).not.toBeNull()
    const resolvedEscrow = await db.query<{ state: string; resolved_at: string | null }>(
      "select state, resolved_at from finance.escrow_accounts where activity_ref = $1",
      [engagement.milestoneId],
    )
    expect(resolvedEscrow.rows[0]!.state).toBe("released")
    expect(resolvedEscrow.rows[0]!.resolved_at).not.toBeNull()
    const resolvedEngagement = await db.query<{ status: string }>(
      "select status from services.engagements where id = $1",
      [engagement.engagementId],
    )
    expect(resolvedEngagement.rows[0]!.status).toBe("COMPLETED")
    const earnings = await db.query<{
      gross_amount: string
      fee_amount: string
      net_amount: string
    }>(
      `select gross_amount::text as gross_amount, fee_amount::text as fee_amount,
              net_amount::text as net_amount
         from services.earnings_entries where milestone_id = $1`,
      [engagement.milestoneId],
    )
    expect(earnings.rows[0]).toEqual({
      gross_amount: "2000.0000",
      fee_amount: "100.0000",
      net_amount: "1900.0000",
    })
    expect(await countAudits("services.dispute_resolved", opened.id)).toBe(1)
    const outbox = await db.query<{ event_type: string }>(
      "select event_type from platform.outbox where aggregate_id in ($1, $2)",
      [opened.id, engagement.milestoneId],
    )
    const events = outbox.rows.map((row) => row.event_type)
    expect(events).toContain("dispute.opened")
    expect(events).toContain("dispute.updated")
    expect(events).toContain("escrow.released")
    expect(events).toContain("escrow.refunded")

    await expect(
      disputes.beginEvidenceUpload({
        accountId: client.accountId,
        userId: client.userId,
        context,
        disputeId: opened.id,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "d".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("blocks an approved dispute release while the client has a financial hold, then succeeds after it clears", async () => {
    const engagement = await seedEngagement(
      client,
      professional,
      "1500.0000",
      `dispute-hold-${RUN}`,
    )
    await serviceFor("hivorr_api").fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      idempotencyKey: "fund-dispute-hold-0001",
      requestHash: "fund-dispute-hold",
    })
    const disputes = disputesServiceFor("hivorr_api")
    const opened = await disputes.openDispute({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      milestoneId: engagement.milestoneId,
      reason: "The delivered work does not match the agreed scope",
    })
    const requested = await disputes.requestOutcome({
      accountId: controlRequester.accountId,
      userId: controlRequester.userId,
      context: controlContext,
      disputeId: opened.id,
      outcome: "RELEASE_TO_PROVIDER",
      reason: "The evidence supports release to the provider",
    })
    const professionalBefore = await walletAvailable(professional.accountId)
    await db.query(
      "update identity.accounts set financial_hold_reason = 'kyc_upgrade_required' where id = $1",
      [client.accountId],
    )
    try {
      await expect(
        disputes.decideOutcome({
          accountId: controlApprover.accountId,
          userId: controlApprover.userId,
          context: controlContext,
          disputeId: opened.id,
          requestId: requested.id,
          decision: "approve",
          reason: "Independently reviewed the evidence",
        }),
      ).rejects.toMatchObject({ code: "RELEASE_NOT_PERMITTED", statusCode: 409 })
      expect(await countLedgerEntries(`SVC-REL-${engagement.milestoneId}`)).toBe(0)
      expect(await walletAvailable(professional.accountId)).toBe(professionalBefore)
      const milestone = await db.query<{ status: string }>(
        "select status from services.milestones where id = $1",
        [engagement.milestoneId],
      )
      expect(milestone.rows[0]!.status).toBe("DISPUTED")
      const escrow = await db.query<{ state: string }>(
        "select state from finance.escrow_accounts where activity_ref = $1",
        [engagement.milestoneId],
      )
      expect(escrow.rows[0]!.state).toBe("disputed")
    } finally {
      await db.query("update identity.accounts set financial_hold_reason = null where id = $1", [
        client.accountId,
      ])
    }
    const decided = await disputes.decideOutcome({
      accountId: controlApprover.accountId,
      userId: controlApprover.userId,
      context: controlContext,
      disputeId: opened.id,
      requestId: requested.id,
      decision: "approve",
      reason: "Independently reviewed the evidence",
    })
    expect(decided).toMatchObject({
      requestStatus: "approved",
      decision: "approve",
      dispute: { outcome: "RELEASE_TO_PROVIDER", releaseAmount: "1500.0000" },
    })
    expect(await countLedgerEntries(`SVC-REL-${engagement.milestoneId}`)).toBe(1)
  })

  it("refunds the client wallet on an approved full-refund outcome with no release or fee", async () => {
    const engagement = await seedEngagement(client, professional, "2000.0000", `dispute-b-${RUN}`)
    await serviceFor("hivorr_api").fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      idempotencyKey: "fund-dispute-b-0001",
      requestHash: "fund-dispute-b",
    })
    const disputes = disputesServiceFor("hivorr_api")
    const opened = await disputes.openDispute({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      milestoneId: engagement.milestoneId,
      reason: "The provider never completed the work",
    })
    const requested = await disputes.requestOutcome({
      accountId: controlRequester.accountId,
      userId: controlRequester.userId,
      context: controlContext,
      disputeId: opened.id,
      outcome: "REFUND_TO_CLIENT",
      reason: "Full refund is warranted",
    })
    const clientBefore = Number(await walletAvailable(client.accountId))
    const decided = await disputes.decideOutcome({
      accountId: controlApprover.accountId,
      userId: controlApprover.userId,
      context: controlContext,
      disputeId: opened.id,
      requestId: requested.id,
      decision: "approve",
      reason: "Independently reviewed the evidence",
    })
    expect(decided.dispute).toMatchObject({
      outcome: "REFUND_TO_CLIENT",
      releaseAmount: "0.0000",
      refundAmount: "2000.0000",
    })
    expect(await countLedgerEntries(`SVC-REL-${engagement.milestoneId}`)).toBe(0)
    expect(await countLedgerEntries(`SVC-REF-${engagement.milestoneId}`)).toBe(1)
    expect(Number(await walletAvailable(client.accountId))).toBe(clientBefore + 2000)
    const milestone = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [engagement.milestoneId],
    )
    expect(milestone.rows[0]!.status).toBe("REFUNDED")
    const escrow = await db.query<{ state: string }>(
      "select state from finance.escrow_accounts where activity_ref = $1",
      [engagement.milestoneId],
    )
    expect(escrow.rows[0]!.state).toBe("refunded")
    const resolvedEngagement = await db.query<{ status: string }>(
      "select status from services.engagements where id = $1",
      [engagement.engagementId],
    )
    expect(resolvedEngagement.rows[0]!.status).toBe("CANCELLED")
    const earnings = await db.query<{ count: number }>(
      "select count(*)::int as count from services.earnings_entries where milestone_id = $1",
      [engagement.milestoneId],
    )
    expect(earnings.rows[0]!.count).toBe(0)
  })

  it("lets the professional open a dispute and a second operator reject an outcome without moving money", async () => {
    const engagement = await seedEngagement(client, professional, "2000.0000", `dispute-c-${RUN}`)
    await serviceFor("hivorr_api").fundEngagement({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagement.engagementId,
      idempotencyKey: "fund-dispute-c-0001",
      requestHash: "fund-dispute-c",
    })
    const disputes = disputesServiceFor("hivorr_api")
    const opened = await disputes.openDispute({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      engagementId: engagement.engagementId,
      milestoneId: engagement.milestoneId,
      reason: "The client has not responded to the delivery",
    })
    expect(opened).toMatchObject({
      openedByAccountId: professional.accountId,
      respondentAccountId: client.accountId,
    })

    const requested = await disputes.requestOutcome({
      accountId: controlRequester.accountId,
      userId: controlRequester.userId,
      context: controlContext,
      disputeId: opened.id,
      outcome: "RELEASE_TO_PROVIDER",
      reason: "The delivery was completed as agreed",
    })
    const professionalBefore = await walletAvailable(professional.accountId)
    const rejected = await disputes.decideOutcome({
      accountId: controlApprover.accountId,
      userId: controlApprover.userId,
      context: controlContext,
      disputeId: opened.id,
      requestId: requested.id,
      decision: "reject",
      reason: "More evidence is needed before release",
    })
    expect(rejected).toMatchObject({
      requestStatus: "rejected",
      decision: "reject",
      dispute: { outcome: null, resolvedAt: null },
    })
    expect(await countLedgerEntries(`SVC-REL-${engagement.milestoneId}`)).toBe(0)
    expect(await walletAvailable(professional.accountId)).toBe(professionalBefore)
    expect(await countAudits("services.dispute_outcome_rejected", opened.id)).toBe(1)
    const stillDisputed = await db.query<{ status: string }>(
      "select status from services.milestones where id = $1",
      [engagement.milestoneId],
    )
    expect(stillDisputed.rows[0]!.status).toBe("DISPUTED")
    const escrow = await db.query<{ state: string }>(
      "select state from finance.escrow_accounts where activity_ref = $1",
      [engagement.milestoneId],
    )
    expect(escrow.rows[0]!.state).toBe("disputed")
  })
})
