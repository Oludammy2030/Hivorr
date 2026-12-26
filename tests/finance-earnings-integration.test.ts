import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import {
  moneyAmountSchema,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
} from "@hivorr/shared"
import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import { parseConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { PayoutResult } from "../server/src/integrations/payments/payment-provider"
import {
  EscrowService,
  FinanceEarningsService,
  FinanceLimitService,
  LedgerService,
  PayoutAccountCipher,
  PayoutExecutionService,
  PayoutRequestService,
  SplitSettlementService,
  WalletService,
  type PayoutProviderPort,
  type SplitActor,
} from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"

/**
 * Seller/rider earnings and KYC-gated withdrawal integration (EP-04-032)
 * against PostgreSQL 17 with every migration applied. Skipped when no test
 * database is configured, matching the other integration suites.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_earnings_test_${Date.now()}`
const RUN = Date.now()
const ENCRYPTION_KEY = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB="
const FINGERPRINT_KEY = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC="
const SELLER_ACCOUNT_NUMBER = "0123456789"
const RIDER_ACCOUNT_NUMBER = "9876543210"
const ORDER_ID = "01900000-0000-7000-8000-000000001001"
const ERRAND_ID = "01900000-0000-7000-8000-000000001002"
const PENDING_ORDER_ID = "01900000-0000-7000-8000-000000001003"
const FEE_CONFIG_ID = "01900000-0000-7000-8000-000000000f21"
const COMMISSION_CONFIG_ID = "01900000-0000-7000-8000-000000000f22"

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-earnings-integration",
  correlationId: "corr-earnings-integration",
}

const feeConfiguration: DeliveryFeeConfiguration = {
  id: FEE_CONFIG_ID,
  currency: "NGN",
  baseFee: "500.0000",
  includedKm: "3.000",
  perKmFee: "100.0000",
  includedKg: "5.000",
  perKgFee: "50.0000",
  riderShareBps: 8000,
  effectiveFrom: "2020-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2020-01-01T00:00:00.000Z",
}
const commissionConfiguration: SellerCommissionConfiguration = {
  id: COMMISSION_CONFIG_ID,
  sellerCommissionBps: 500,
  currency: "NGN",
  effectiveFrom: "2020-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2020-01-01T00:00:00.000Z",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let buyer: Account
let seller: Account
let rider: Account
let outsider: Account
let tierZeroSeller: Account
let unapprovedSeller: Account
let noPayoutSeller: Account
let sellerPayoutAccountId: string
let riderPayoutAccountId: string
let apiConfig: ApiConfig
let database: DatabaseService
let earnings: FinanceEarningsService
let split: SplitSettlementService
let providerCalls: { input: unknown; context: unknown }[] = []
let depositSequence = 0
let at = ""

function adapterFor(role: "hivorr_api" | "hivorr_worker" = "hivorr_api"): DatabaseService {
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
  async readFinancialHoldInTransaction(
    transaction: TransactionContext,
    accountId: string,
  ): Promise<string | null> {
    const result = await transaction.query<{ financial_hold_reason: string | null }>(
      "select financial_hold_reason from identity.accounts where id = $1",
      [accountId],
    )
    return result.rows[0]?.financial_hold_reason ?? null
  },
} as unknown as IdentityService

async function seedAccount(
  label: string,
  options: {
    readonly kycTier?: string
    readonly activities?: readonly string[]
    readonly lanes?: readonly string[]
  } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, $2) returning id",
    [`Earnings ${label}`, options.kycTier ?? "tier_1"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `earnings-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  for (const activity of options.activities ?? []) {
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, $2, 'ACTIVE')`,
      [accountId, activity],
    )
  }
  for (const lane of options.lanes ?? []) {
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'APPROVED')`,
      [accountId, lane],
    )
  }
  return { accountId, userId }
}

async function seedPayoutAccount(account: Account, accountNumber: string): Promise<string> {
  const cipher = PayoutAccountCipher.fromConfig({
    encryptionKey: ENCRYPTION_KEY,
    encryptionKeyId: "v1",
    fingerprintKey: FINGERPRINT_KEY,
  })
  const encrypted = cipher.encrypt(accountNumber)
  const result = await db.query<{ id: string }>(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Earnings Payee', 'EARNINGS PAYEE',
             $2, $3, $4, $5, 'verified', now())
     returning id`,
    [
      account.accountId,
      encrypted.ciphertext,
      encrypted.keyId,
      encrypted.last4,
      encrypted.fingerprint,
    ],
  )
  return result.rows[0]!.id
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositSequence += 1
  const reference = `EARN-DEP-${RUN}-${depositSequence}`.slice(0, 64)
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
         (kind, reference, currency, activity_id, idempotency_key)
       values ('deposit', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [reference, `earnings-deposit-${RUN}-${depositSequence}`],
    )
    await db.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', $3::numeric, 'NGN', 'market.buy'),
              ($1, $4, 'credit', $3::numeric, 'NGN', 'market.buy')`,
      [entry.rows[0]!.id, walletId, amount, clearingId],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

function actorFor(account: Account): SplitActor {
  return {
    accountId: account.accountId,
    userId: account.userId,
    audience: "app",
    environment: "test",
  }
}

async function fundAndRelease(
  activity: {
    readonly activityId: "market.buy" | "errands.request"
    readonly activityRef: string
    readonly buyerAccountId: string
    readonly sellerAccountId: string | null
    readonly riderAccountId: string | null
    readonly itemSubtotal: string
    readonly deliveryFee: string
    readonly buyerPayment: string
  },
  release = true,
) {
  const fundResult = await database.withTransaction(
    { identity: { accountId: buyer.accountId, userId: buyer.userId } },
    (transaction) =>
      split.fundInTransaction(transaction, {
        activity: {
          ...activity,
          currency: "NGN",
        },
        feeConfigurations: [feeConfiguration],
        commissionConfigurations: [commissionConfiguration],
        at,
        actor: actorFor(buyer),
      }),
  )
  if (!release) return { fundResult, releaseResult: null }
  const releaseResult = await database.withTransaction(
    { identity: { accountId: buyer.accountId, userId: buyer.userId } },
    (transaction) =>
      split.releaseInTransaction(transaction, {
        activity: {
          ...activity,
          currency: "NGN",
        },
        feeConfigurations: [feeConfiguration],
        commissionConfigurations: [commissionConfiguration],
        deliveredAt: at,
        confirmedAt: at,
        disputeOpen: false,
        at,
        actor: actorFor(buyer),
      }),
  )
  return { fundResult, releaseResult }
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

async function countRows(sql: string, values: readonly unknown[] = []): Promise<number> {
  const result = await db.query<{ count: number }>(sql, values)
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
  pool = new Pool({ connectionString: url.toString(), max: 12 })

  apiConfig = parseConfig({
    HIVORR_ENV: "test",
    PAYOUT_ENCRYPTION_KEY: ENCRYPTION_KEY,
    PAYOUT_FINGERPRINT_KEY: FINGERPRINT_KEY,
    PAYOUT_ACCOUNT_MAX_ACTIVE: "2",
  })
  at = new Date().toISOString()
  database = adapterFor()

  buyer = await seedAccount("buyer", {
    activities: ["market.buy", "errands.request"],
  })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  rider = await seedAccount("rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  outsider = await seedAccount("outsider", { activities: ["market.buy"] })
  tierZeroSeller = await seedAccount("tier-zero-seller", {
    kycTier: "tier_0",
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  unapprovedSeller = await seedAccount("unapproved-seller", {
    activities: ["market.sell"],
  })
  noPayoutSeller = await seedAccount("no-payout-seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  sellerPayoutAccountId = await seedPayoutAccount(seller, SELLER_ACCOUNT_NUMBER)
  riderPayoutAccountId = await seedPayoutAccount(rider, RIDER_ACCOUNT_NUMBER)
  await seedDeposit(buyer.accountId, "500000.0000")

  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from, reason)
     values ($1, 'NGN', 500.0000, 3.000, 100.0000, 5.000, 50.0000, 8000,
             '2020-01-01T00:00:00.000Z', 'Synthetic earnings integration fixture')`,
    [FEE_CONFIG_ID],
  )
  await db.query(
    `insert into market.seller_commission_configurations
       (id, seller_commission_bps, currency, effective_from, reason)
     values ($1, 500, 'NGN', '2020-01-01T00:00:00.000Z',
             'Synthetic earnings integration fixture')`,
    [COMMISSION_CONFIG_ID],
  )

  const ledger = new LedgerService(database)
  const escrow = new EscrowService(database)
  const wallet = new WalletService(database)
  const limits = new FinanceLimitService(database)
  split = new SplitSettlementService(database, ledger, escrow, wallet)

  const provider: PayoutProviderPort = {
    provider: "fake",
    async initiatePayout(input) {
      providerCalls.push({ input, context: { idempotencyKey: input.reference } })
      return {
        provider: "fake",
        reference: input.reference,
        providerReference: `FP-${providerCalls.length}`,
        status: "paid",
        failureCode: null,
        failureMessage: null,
        occurredAt: new Date().toISOString(),
      } satisfies PayoutResult
    },
  }
  const requests = new PayoutRequestService(database, limits, identityStub)
  const execution = new PayoutExecutionService(
    database,
    apiConfig,
    ledger,
    limits,
    provider,
    identityStub,
  )
  earnings = new FinanceEarningsService(database, limits, wallet, requests, execution)

  await fundAndRelease({
    activityId: "market.buy",
    activityRef: ORDER_ID,
    buyerAccountId: buyer.accountId,
    sellerAccountId: seller.accountId,
    riderAccountId: rider.accountId,
    itemSubtotal: "25000.0000",
    deliveryFee: "700.0000",
    buyerPayment: "25700.0000",
  })
  await fundAndRelease({
    activityId: "errands.request",
    activityRef: ERRAND_ID,
    buyerAccountId: buyer.accountId,
    sellerAccountId: null,
    riderAccountId: rider.accountId,
    itemSubtotal: "0.0000",
    deliveryFee: "700.0000",
    buyerPayment: "700.0000",
  })
  await fundAndRelease(
    {
      activityId: "market.buy",
      activityRef: PENDING_ORDER_ID,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
    },
    false,
  )
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("EP-04 seller and rider earnings and KYC-gated withdrawal", () => {
  it("derives seller/rider earnings from released ledger postings, scopes callers and excludes unreleased splits", async () => {
    const sellerView = await earnings.listSellerEarnings({
      accountId: seller.accountId,
      userId: seller.userId,
    })
    expect(sellerView).toEqual({
      summary: {
        currency: "NGN",
        gross: "25000.0000",
        fee: "1250.0000",
        net: "23750.0000",
      },
      entries: [
        {
          settlementId: expect.any(String),
          orderId: ORDER_ID,
          ledgerEntryId: expect.any(String),
          currency: "NGN",
          itemSubtotal: "25000.0000",
          sellerCommissionBps: 500,
          sellerCommission: "1250.0000",
          sellerPayout: "23750.0000",
          releaseTrigger: "CONFIRMED",
          releasedAt: expect.any(String),
        },
      ],
    })
    expect(
      await countRows(
        "select count(*)::int as count from finance.split_settlements where status = 'funded'",
      ),
    ).toBe(1)

    const sellerLedger = await db.query<{ payout: string }>(
      `select coalesce(sum(p.amount), 0)::numeric(20,4)::text as payout
         from finance.postings p
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where p.entry_id = (
          select release_entry_id from finance.split_settlements
           where activity_id = 'market.buy' and activity_ref = $1
        )
          and p.direction = 'debit'
          and la.kind = 'user_wallet'
          and la.owner_id = $2`,
      [ORDER_ID, seller.accountId],
    )
    expect(sellerLedger.rows[0]!.payout).toBe(sellerView.entries[0]!.sellerPayout)
    expect(sellerView.entries[0]!.sellerCommissionBps).toBe(500)
    expect(moneyAmountSchema.safeParse(sellerView.entries[0]!.sellerCommission).success).toBe(true)

    const riderView = await earnings.listRiderEarnings({
      accountId: rider.accountId,
      userId: rider.userId,
    })
    expect(riderView.summary).toEqual({
      currency: "NGN",
      gross: "1400.0000",
      fee: "280.0000",
      net: "1120.0000",
    })
    expect(riderView.entries).toHaveLength(2)
    expect(riderView.entries.map((entry) => entry.activityId).sort()).toEqual([
      "errands.request",
      "market.buy",
    ])
    expect(riderView.entries.find((entry) => entry.activityId === "market.buy")).toMatchObject({
      activityRef: ORDER_ID,
      deliveryFee: "700.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
    })
    expect(riderView.entries.find((entry) => entry.activityId === "errands.request")).toMatchObject(
      {
        activityRef: ERRAND_ID,
        deliveryFee: "700.0000",
        riderPayout: "560.0000",
        platformDeliveryMargin: "140.0000",
        releaseTrigger: "CONFIRMED",
      },
    )

    await expect(
      earnings.getSellerOrderEarnings({
        accountId: seller.accountId,
        userId: seller.userId,
        orderId: ORDER_ID,
      }),
    ).resolves.toMatchObject({ orderId: ORDER_ID, sellerPayout: "23750.0000" })
    await expect(
      earnings.getRiderActivityEarnings({
        accountId: rider.accountId,
        userId: rider.userId,
        activityRef: ERRAND_ID,
      }),
    ).resolves.toMatchObject({ activityId: "errands.request", riderPayout: "560.0000" })

    await expect(
      earnings.getSellerOrderEarnings({
        accountId: outsider.accountId,
        userId: outsider.userId,
        orderId: ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      earnings.getSellerOrderEarnings({
        accountId: buyer.accountId,
        userId: buyer.userId,
        orderId: ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      earnings.getRiderActivityEarnings({
        accountId: outsider.accountId,
        userId: outsider.userId,
        activityRef: ERRAND_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      earnings.getRiderActivityEarnings({
        accountId: seller.accountId,
        userId: seller.userId,
        activityRef: ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const outsiderSeller = await earnings.listSellerEarnings({
      accountId: outsider.accountId,
      userId: outsider.userId,
    })
    expect(outsiderSeller).toEqual({
      summary: { currency: "NGN", gross: "0.0000", fee: "0.0000", net: "0.0000" },
      entries: [],
    })
    const sellerAsRider = await earnings.listRiderEarnings({
      accountId: seller.accountId,
      userId: seller.userId,
    })
    expect(sellerAsRider.entries).toEqual([])
  })

  it("projects withdrawal eligibility and denies tier_0, unapproved lanes, missing payout and holds", async () => {
    const sellerEligibility = await earnings.getSellerWithdrawalEligibility({
      accountId: seller.accountId,
      userId: seller.userId,
    })
    expect(sellerEligibility).toMatchObject({
      role: "seller",
      eligible: true,
      tier: "tier_1",
      accountActive: true,
      activityActive: true,
      identityApproved: true,
      laneApproved: true,
      payoutDestinationVerified: true,
      payoutAccountRequired: false,
      financialHold: false,
      withdrawableBalance: "23750.0000",
      withdrawalLimitConfigured: true,
      reasons: [],
    })

    const riderEligibility = await earnings.getRiderWithdrawalEligibility({
      accountId: rider.accountId,
      userId: rider.userId,
    })
    expect(riderEligibility).toMatchObject({
      role: "rider",
      eligible: true,
      withdrawableBalance: "1120.0000",
      reasons: [],
    })

    const tierZero = await earnings.getSellerWithdrawalEligibility({
      accountId: tierZeroSeller.accountId,
      userId: tierZeroSeller.userId,
    })
    expect(tierZero).toMatchObject({
      eligible: false,
      tier: "tier_0",
      reasons: expect.arrayContaining(["KYC_REQUIRED"]),
    })

    const unapproved = await earnings.getSellerWithdrawalEligibility({
      accountId: unapprovedSeller.accountId,
      userId: unapprovedSeller.userId,
    })
    expect(unapproved).toMatchObject({
      eligible: false,
      identityApproved: false,
      laneApproved: false,
      reasons: expect.arrayContaining(["IDENTITY_NOT_APPROVED", "LANE_NOT_APPROVED"]),
    })

    const noPayout = await earnings.getSellerWithdrawalEligibility({
      accountId: noPayoutSeller.accountId,
      userId: noPayoutSeller.userId,
    })
    expect(noPayout).toMatchObject({
      eligible: false,
      payoutDestinationVerified: false,
      payoutAccountRequired: true,
      withdrawableBalance: "0.0000",
      reasons: expect.arrayContaining(["PAYOUT_ACCOUNT_REQUIRED", "INSUFFICIENT_FUNDS"]),
    })

    await db.query(
      "update identity.accounts set financial_hold_reason = 'kyc_upgrade_required', financial_hold_at = now() where id = $1",
      [seller.accountId],
    )
    try {
      const held = await earnings.getSellerWithdrawalEligibility({
        accountId: seller.accountId,
        userId: seller.userId,
      })
      expect(held).toMatchObject({
        eligible: false,
        financialHold: true,
        reasons: expect.arrayContaining(["KYC_REQUIRED"]),
      })

      await expect(
        earnings.withdrawSellerEarnings({
          accountId: seller.accountId,
          userId: seller.userId,
          tier: "tier_1",
          payoutAccountId: sellerPayoutAccountId,
          amount: "100.0000",
          currency: "NGN",
          idempotencyKey: "earnings-held-key-0001",
          context,
        }),
      ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })
    } finally {
      await db.query(
        "update identity.accounts set financial_hold_reason = null, financial_hold_at = null where id = $1",
        [seller.accountId],
      )
    }
  })

  it("reuses the EP-02 withdrawal path, denies ineligible payees/limits/balance and replays without double withdrawal", async () => {
    const before = await walletAvailable(seller.accountId)
    expect(before).toBe("23750.0000")

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: unapprovedSeller.accountId,
        userId: unapprovedSeller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-unapproved-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "PAYEE_NOT_ELIGIBLE", statusCode: 403 })

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: tierZeroSeller.accountId,
        userId: tierZeroSeller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-tier-zero-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: noPayoutSeller.accountId,
        userId: noPayoutSeller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-no-payout-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "PAYOUT_ACCOUNT_REQUIRED", statusCode: 403 })

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: seller.accountId,
        userId: seller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "30001.0000",
        currency: "NGN",
        idempotencyKey: "earnings-limit-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "LIMIT_EXCEEDED", statusCode: 403 })

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: seller.accountId,
        userId: seller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "25000.0000",
        currency: "NGN",
        idempotencyKey: "earnings-balance-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS", statusCode: 409 })

    expect(providerCalls).toHaveLength(0)
    expect(await countRows("select count(*)::int as count from finance.payout_requests")).toBe(0)

    const first = await earnings.withdrawSellerEarnings({
      accountId: seller.accountId,
      userId: seller.userId,
      tier: "tier_1",
      payoutAccountId: sellerPayoutAccountId,
      amount: "1000.0000",
      currency: "NGN",
      idempotencyKey: "earnings-seller-key-0001",
      context,
    })
    expect(first).toMatchObject({
      status: "PAID",
      amount: "1000.0000",
      currency: "NGN",
      payoutAccountId: sellerPayoutAccountId,
      accountNumberLast4: "6789",
      provider: "fake",
      providerReference: "FP-1",
    })
    expect(providerCalls).toHaveLength(1)
    expect(await walletAvailable(seller.accountId)).toBe("22750.0000")
    expect(await countRows("select count(*)::int as count from finance.payout_requests")).toBe(1)
    expect(
      await countRows(
        "select count(*)::int as count from finance.journal_entries where kind = 'payout'",
      ),
    ).toBe(1)

    const replay = await earnings.withdrawSellerEarnings({
      accountId: seller.accountId,
      userId: seller.userId,
      tier: "tier_1",
      payoutAccountId: sellerPayoutAccountId,
      amount: "1000.0000",
      currency: "NGN",
      idempotencyKey: "earnings-seller-key-0001",
      context,
    })
    expect(replay).toEqual(first)
    expect(providerCalls).toHaveLength(1)
    expect(await walletAvailable(seller.accountId)).toBe("22750.0000")
    expect(await countRows("select count(*)::int as count from finance.payout_requests")).toBe(1)
    expect(
      await countRows(
        "select count(*)::int as count from finance.journal_entries where kind = 'payout'",
      ),
    ).toBe(1)

    await expect(
      earnings.withdrawSellerEarnings({
        accountId: seller.accountId,
        userId: seller.userId,
        tier: "tier_1",
        payoutAccountId: sellerPayoutAccountId,
        amount: "1000.0001",
        currency: "NGN",
        idempotencyKey: "earnings-seller-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(providerCalls).toHaveLength(1)

    const riderWithdrawal = await earnings.withdrawRiderEarnings({
      accountId: rider.accountId,
      userId: rider.userId,
      tier: "tier_1",
      payoutAccountId: riderPayoutAccountId,
      amount: "500.0000",
      currency: "NGN",
      idempotencyKey: "earnings-rider-key-0001",
      context,
    })
    expect(riderWithdrawal).toMatchObject({
      status: "PAID",
      amount: "500.0000",
      accountNumberLast4: "3210",
    })
    expect(providerCalls).toHaveLength(2)
    expect(await walletAvailable(rider.accountId)).toBe("620.0000")

    const audits = await db.query<{
      action: string
      reason: string | null
      capability: string | null
    }>(
      `select action, reason, capability from platform.audit_log
        where target_id = $1 order by occurred_at asc, id asc`,
      [first.id],
    )
    const actions = audits.rows.map((row) => row.action)
    expect(actions).toEqual(
      expect.arrayContaining([
        "finance.payout_requested",
        "finance.payout_reserved",
        "finance.payout_execution_started",
        "finance.payout_paid",
      ]),
    )
    expect(JSON.stringify(audits.rows)).not.toContain(SELLER_ACCOUNT_NUMBER)
    expect(JSON.stringify(audits.rows)).not.toContain("9876543210")

    // Replayed withdrawal replay and scoping remain isolated to the caller.
    const outsiderPayouts = await database.withTransaction(
      { identity: { accountId: outsider.accountId, userId: outsider.userId } },
      (transaction) =>
        transaction.query(
          "select count(*)::int as count from finance.payout_requests where account_id = $1",
          [seller.accountId],
        ),
    )
    expect(outsiderPayouts.rows[0]?.count).toBe(0)
  })
})
