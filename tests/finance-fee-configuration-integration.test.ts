import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import { computeOrderSplitAllocation, selectSplitRates } from "../server/src/modules/finance"
import {
  FeeConfigService,
  loadDeliveryFeeConfigurations,
  loadSellerCommissionConfigurations,
} from "../server/src/modules/market"

/**
 * Effective-dated fee configuration administration against PostgreSQL 17 with
 * every migration applied (EP-04-031). Skipped when no test database is
 * configured, matching the other integration suites.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_fee_config_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "control" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-fee-configuration-integration",
  correlationId: "corr-fee-configuration-integration",
  sessionId: "33333333-3333-4333-8333-333333333333",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let adminAccount: Account
let outsiderAccount: Account

async function runTransaction<T>(
  identity: { accountId: string; userId: string } | null,
  work: (transaction: TransactionContext) => Promise<T>,
): Promise<T> {
  const connection = await pool.connect()
  try {
    await connection.query("begin")
    await connection.query("set local role hivorr_api")
    if (identity) {
      await connection.query("select platform.set_identity_context($1, $2)", [
        identity.accountId,
        identity.userId,
      ])
    }
    const transaction: TransactionContext = {
      client: connection,
      async query(text, values) {
        return connection.query(text, values as unknown[] | undefined)
      },
      async setIdentity(next) {
        await connection.query("select platform.set_identity_context($1, $2)", [
          next.accountId,
          next.userId,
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
}

const database = {
  withTransaction: async <T>(
    options: TransactionOptions,
    work: (transaction: TransactionContext) => Promise<T>,
  ): Promise<T> => runTransaction(options.identity ?? null, work),
} as unknown as DatabaseService

function service() {
  return new FeeConfigService(database)
}

function actor(account: Account) {
  return { accountId: account.accountId, userId: account.userId }
}

async function seedAccount(label: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, 'tier_1') returning id",
    [`Fee config ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `fee-config-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  return { accountId, userId }
}

async function countRows(table: string): Promise<number> {
  const result = await db.query<{ count: number }>(`select count(*)::int as count from ${table}`)
  return result.rows[0]!.count
}

async function audits(action: string) {
  const result = await db.query<{
    action: string
    target_type: string
    target_id: string | null
    actor_id: string | null
    actor_audience: string | null
    reason: string | null
    capability: string | null
  }>(
    `select action, target_type, target_id, actor_id, actor_audience, reason, capability
       from platform.audit_log
      where action = $1
      order by occurred_at asc, id asc`,
    [action],
  )
  return result.rows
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
  pool = new Pool({ connectionString: url.toString(), max: 6 })

  adminAccount = await seedAccount("operator")
  outsiderAccount = await seedAccount("outsider")
  for (const permission of ["admin.configuration.write", "admin.configuration.read"]) {
    await db.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, $2, 'platform', 'EP-04-031 fee configuration integration probe')`,
      [adminAccount.userId, permission],
    )
  }
})

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("EP-04 fee configuration administration", () => {
  it("denies missing effective configuration and unprivileged reads/writes", async () => {
    const fees = service()

    await expect(
      runTransaction(actor(adminAccount), (transaction) =>
        fees.resolveEffectiveDeliveryFeeConfiguration(transaction, "2026-12-23T00:00:00.000Z"),
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    await expect(
      runTransaction(actor(adminAccount), (transaction) =>
        fees.resolveEffectiveSellerCommissionConfiguration(transaction, "2026-12-23T00:00:00.000Z"),
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    await expect(
      fees.createDeliveryFeeConfiguration({
        ...actor(outsiderAccount),
        baseFee: "500.0000",
        includedKm: "3.000",
        perKmFee: "100.0000",
        includedKg: "5.000",
        perKgFee: "50.0000",
        riderShareBps: 8000,
        effectiveFrom: "2020-01-01T00:00:00.000Z",
        effectiveTo: null,
        reason: "Synthetic staged fee configuration",
        context,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      fees.createSellerCommissionConfiguration({
        ...actor(outsiderAccount),
        sellerCommissionBps: 0,
        effectiveFrom: "2020-01-01T00:00:00.000Z",
        effectiveTo: "2020-07-01T00:00:00.000Z",
        reason: "Synthetic launch zero-commission window",
        context,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(fees.listConfigurations(actor(outsiderAccount))).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })

    expect(await countRows("market.delivery_fee_configurations")).toBe(0)
    expect(await countRows("market.seller_commission_configurations")).toBe(0)
    expect(await countRows("platform.audit_log")).toBe(0)
  })

  it("appends effective-dated configuration rows with audit metadata and rejects overlap", async () => {
    const fees = service()
    const fee = await fees.createDeliveryFeeConfiguration({
      ...actor(adminAccount),
      baseFee: "500.0000",
      includedKm: "3.000",
      perKmFee: "100.0000",
      includedKg: "5.000",
      perKgFee: "50.0000",
      riderShareBps: 8000,
      effectiveFrom: "2020-01-01T00:00:00.000Z",
      effectiveTo: null,
      reason: "  Synthetic staging delivery fee schedule  ",
      context,
    })
    expect(fee).toMatchObject({
      currency: "NGN",
      baseFee: "500.0000",
      includedKm: "3.000",
      perKmFee: "100.0000",
      includedKg: "5.000",
      perKgFee: "50.0000",
      riderShareBps: 8000,
      effectiveFrom: "2020-01-01T00:00:00.000Z",
      effectiveTo: null,
      reason: "Synthetic staging delivery fee schedule",
      createdBy: adminAccount.userId,
    })

    const launch = await fees.createSellerCommissionConfiguration({
      ...actor(adminAccount),
      sellerCommissionBps: 0,
      effectiveFrom: "2020-01-01T00:00:00.000Z",
      effectiveTo: "2020-07-01T00:00:00.000Z",
      reason: "Synthetic launch zero-commission period",
      context,
    })
    expect(launch).toMatchObject({
      sellerCommissionBps: 0,
      currency: "NGN",
      effectiveFrom: "2020-01-01T00:00:00.000Z",
      effectiveTo: "2020-07-01T00:00:00.000Z",
      createdBy: adminAccount.userId,
    })
    const postLaunch = await fees.createSellerCommissionConfiguration({
      ...actor(adminAccount),
      sellerCommissionBps: 500,
      effectiveFrom: "2020-07-01T00:00:00.000Z",
      effectiveTo: null,
      reason: "Synthetic post-launch five percent commission",
      context,
    })
    expect(postLaunch.sellerCommissionBps).toBe(500)

    await expect(
      fees.createDeliveryFeeConfiguration({
        ...actor(adminAccount),
        baseFee: "600.0000",
        includedKm: "3.000",
        perKmFee: "100.0000",
        includedKg: "5.000",
        perKgFee: "50.0000",
        riderShareBps: 8000,
        effectiveFrom: "2020-06-01T00:00:00.000Z",
        effectiveTo: null,
        reason: "Synthetic overlapping delivery fee window",
        context,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(await countRows("market.delivery_fee_configurations")).toBe(1)

    const feeAudits = await audits("finance.delivery_fee_configuration_created")
    expect(feeAudits).toHaveLength(1)
    expect(feeAudits[0]).toMatchObject({
      target_type: "delivery_fee_configuration",
      target_id: fee.id,
      actor_id: adminAccount.userId,
      actor_audience: "control",
      reason: "Synthetic staging delivery fee schedule",
      capability: "admin.configuration.write",
    })
    const commissionAudits = await audits("finance.seller_commission_configuration_created")
    expect(commissionAudits).toHaveLength(2)
    expect(commissionAudits[0]).toMatchObject({
      target_type: "seller_commission_configuration",
      target_id: launch.id,
      reason: "Synthetic launch zero-commission period",
      capability: "admin.configuration.write",
    })
    expect(commissionAudits[1]).toMatchObject({
      target_id: postLaunch.id,
      reason: "Synthetic post-launch five percent commission",
    })

    const registry = await fees.listConfigurations(actor(adminAccount))
    expect(registry.deliveryFeeConfigurations).toHaveLength(1)
    expect(registry.sellerCommissionConfigurations.map((row) => row.sellerCommissionBps)).toEqual([
      0, 500,
    ])
    expect(registry.deliveryFeeConfigurations[0]!.reason).toBe(
      "Synthetic staging delivery fee schedule",
    )
  })

  it("selects the configured 0 bps and 500 bps schedule and 80/20 split by effective date", async () => {
    const fees = service()
    const launch = await runTransaction(actor(adminAccount), (transaction) =>
      fees.resolveEffectiveSellerCommissionConfiguration(transaction, "2020-03-01T00:00:00.000Z"),
    )
    const postLaunch = await runTransaction(actor(adminAccount), (transaction) =>
      fees.resolveEffectiveSellerCommissionConfiguration(transaction, "2020-07-01T00:00:00.000Z"),
    )
    const delivery = await runTransaction(actor(adminAccount), (transaction) =>
      fees.resolveEffectiveDeliveryFeeConfiguration(transaction, "2020-03-01T00:00:00.000Z"),
    )
    expect(launch.sellerCommissionBps).toBe(0)
    expect(postLaunch.sellerCommissionBps).toBe(500)
    expect(delivery.riderShareBps).toBe(8000)

    await expect(
      runTransaction(actor(adminAccount), (transaction) =>
        fees.resolveEffectiveSellerCommissionConfiguration(transaction, "2019-12-31T23:59:59.999Z"),
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const ratesAndConfigs = await runTransaction(actor(adminAccount), async (transaction) => {
      const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
      const commissionConfigurations = await loadSellerCommissionConfigurations(transaction)
      return { feeConfigurations, commissionConfigurations }
    })
    const ratesAtLaunch = selectSplitRates({
      activityId: "market.buy",
      currency: "NGN",
      at: "2020-03-01T00:00:00.000Z",
      feeConfigurations: ratesAndConfigs.feeConfigurations,
      commissionConfigurations: ratesAndConfigs.commissionConfigurations,
    })
    const ratesPostLaunch = selectSplitRates({
      activityId: "market.buy",
      currency: "NGN",
      at: "2020-07-01T00:00:00.000Z",
      feeConfigurations: ratesAndConfigs.feeConfigurations,
      commissionConfigurations: ratesAndConfigs.commissionConfigurations,
    })
    expect(ratesAtLaunch).toEqual({ sellerCommissionBps: 0, riderShareBps: 8000 })
    expect(ratesPostLaunch).toEqual({ sellerCommissionBps: 500, riderShareBps: 8000 })

    const launchAllocation = computeOrderSplitAllocation({
      itemSubtotal: "10000.0000",
      deliveryFee: "650.0000",
      sellerCommissionBps: ratesAtLaunch.sellerCommissionBps!,
      riderShareBps: ratesAtLaunch.riderShareBps,
    })
    expect(launchAllocation).toMatchObject({
      sellerCommission: "0.0000",
      sellerPayout: "10000.0000",
      riderPayout: "520.0000",
      platformDeliveryMargin: "130.0000",
      platformFee: "130.0000",
      buyerPayment: "10650.0000",
    })
    const postLaunchAllocation = computeOrderSplitAllocation({
      itemSubtotal: "10000.0000",
      deliveryFee: "650.0000",
      sellerCommissionBps: ratesPostLaunch.sellerCommissionBps!,
      riderShareBps: ratesPostLaunch.riderShareBps,
    })
    expect(postLaunchAllocation).toMatchObject({
      sellerCommission: "500.0000",
      sellerPayout: "9500.0000",
      riderPayout: "520.0000",
      platformDeliveryMargin: "130.0000",
      platformFee: "630.0000",
      buyerPayment: "10650.0000",
    })
    expect(
      postLaunchAllocation.minor.sellerPayout +
        postLaunchAllocation.minor.riderPayout +
        postLaunchAllocation.minor.platformFee,
    ).toBe(postLaunchAllocation.minor.buyerPayment)
  })
})
