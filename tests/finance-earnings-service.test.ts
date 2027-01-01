import { randomUUID } from "node:crypto"

import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext } from "../server/src/db/transaction"
import { FinanceEarningsService } from "../server/src/modules/finance/earnings.service"
import { FinanceLimitService } from "../server/src/modules/finance/limit.service"
import type { PayoutExecutionService } from "../server/src/modules/finance/payout-execution.service"
import type { PayoutRequestService } from "../server/src/modules/finance/payout-request.service"
import { WalletService } from "../server/src/modules/finance/wallet.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000901"
const LEDGER_ENTRY_ID = "01900000-0000-7000-8000-000000000902"
const PAYOUT_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const REQUEST_ID = "44444444-4444-4444-8444-444444444444"
const AT = "2026-12-23T00:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-earnings",
  correlationId: "corr-earnings",
}

interface EarningsRow {
  settlement_id: string
  status: "released" | "partially_refunded"
  activity_id: "market.buy" | "errands.request"
  activity_ref: string
  currency: "NGN"
  seller_commission_bps: number | null
  rider_share_bps: number | null
  item_subtotal: string
  delivery_fee: string
  buyer_payment: string
  ledger_payout: string
  recorded_seller_commission: string | null
  recorded_seller_payout: string | null
  recorded_rider_payout: string | null
  recorded_platform_delivery_margin: string | null
  recorded_platform_fee: string | null
  release_entry_id: string | null
  release_trigger: "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null
  released_at: string
  refund_outcome: "FULL_REFUND" | "PARTIAL_REFUND" | "FULL_REVERSAL" | null
  buyer_refund: string | null
  refund_release_entry_id: string | null
  refund_seller_payout: string | null
  refund_rider_payout: string | null
  refund_platform_fee: string | null
}

function sellerRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return {
    settlement_id: SETTLEMENT_ID,
    status: "released",
    activity_id: "market.buy",
    activity_ref: ORDER_ID,
    currency: "NGN",
    seller_commission_bps: 500,
    rider_share_bps: 8000,
    item_subtotal: "25000.0000",
    delivery_fee: "700.0000",
    buyer_payment: "25700.0000",
    ledger_payout: "23750.0000",
    recorded_seller_commission: "1250.0000",
    recorded_seller_payout: "23750.0000",
    recorded_rider_payout: "560.0000",
    recorded_platform_delivery_margin: "140.0000",
    recorded_platform_fee: "1390.0000",
    release_entry_id: LEDGER_ENTRY_ID,
    release_trigger: "CONFIRMED",
    released_at: AT,
    refund_outcome: null,
    buyer_refund: null,
    refund_release_entry_id: null,
    refund_seller_payout: null,
    refund_rider_payout: null,
    refund_platform_fee: null,
    ...overrides,
  }
}

function errandRiderRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return {
    settlement_id: "01900000-0000-7000-8000-000000000911",
    status: "released",
    activity_id: "errands.request",
    activity_ref: "01900000-0000-7000-8000-000000000e01",
    currency: "NGN",
    seller_commission_bps: null,
    rider_share_bps: 8000,
    item_subtotal: "0.0000",
    delivery_fee: "700.0000",
    buyer_payment: "700.0000",
    ledger_payout: "560.0000",
    recorded_seller_commission: "0.0000",
    recorded_seller_payout: "0.0000",
    recorded_rider_payout: "560.0000",
    recorded_platform_delivery_margin: "140.0000",
    recorded_platform_fee: "140.0000",
    release_entry_id: "01900000-0000-7000-8000-000000000912",
    release_trigger: "AUTO_RELEASE_DUE",
    released_at: AT,
    refund_outcome: null,
    buyer_refund: null,
    refund_release_entry_id: null,
    refund_seller_payout: null,
    refund_rider_payout: null,
    refund_platform_fee: null,
    ...overrides,
  }
}

function partialSellerRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return sellerRow({
    status: "partially_refunded",
    seller_commission_bps: null,
    rider_share_bps: null,
    item_subtotal: "20000.0000",
    delivery_fee: "5700.0000",
    buyer_payment: "25700.0000",
    ledger_payout: "15000.0000",
    recorded_seller_commission: "0.0000",
    recorded_seller_payout: "15000.0000",
    recorded_rider_payout: "4000.0000",
    recorded_platform_delivery_margin: "1000.0000",
    recorded_platform_fee: "1000.0000",
    release_trigger: "DUAL_CONTROL_OUTCOME",
    refund_outcome: "PARTIAL_REFUND",
    buyer_refund: "5700.0000",
    refund_release_entry_id: LEDGER_ENTRY_ID,
    refund_seller_payout: "15000.0000",
    refund_rider_payout: "4000.0000",
    refund_platform_fee: "1000.0000",
    ...overrides,
  })
}

function partialRiderRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return partialSellerRow({
    ledger_payout: "4000.0000",
    ...overrides,
  })
}

function partialErrandRiderRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return errandRiderRow({
    status: "partially_refunded",
    seller_commission_bps: null,
    rider_share_bps: null,
    item_subtotal: "0.0000",
    delivery_fee: "5700.0000",
    buyer_payment: "5700.0000",
    ledger_payout: "4000.0000",
    recorded_seller_commission: "0.0000",
    recorded_seller_payout: "0.0000",
    recorded_rider_payout: "4000.0000",
    recorded_platform_delivery_margin: "1000.0000",
    recorded_platform_fee: "1000.0000",
    release_trigger: "DUAL_CONTROL_OUTCOME",
    refund_outcome: "PARTIAL_REFUND",
    buyer_refund: "700.0000",
    refund_release_entry_id: "01900000-0000-7000-8000-000000000912",
    refund_seller_payout: "0.0000",
    refund_rider_payout: "4000.0000",
    refund_platform_fee: "1000.0000",
    ...overrides,
  })
}

function orderRiderRow(overrides: Partial<EarningsRow> = {}): EarningsRow {
  return sellerRow({
    settlement_id: "01900000-0000-7000-8000-000000000921",
    ledger_payout: "560.0000",
    ...overrides,
  })
}

interface HarnessOptions {
  readonly earningsRows?: readonly EarningsRow[]
  readonly active?: boolean
  readonly kycTier?: string
  readonly sellerActive?: boolean
  readonly sellerIdentityApproved?: boolean
  readonly sellerApproved?: boolean
  readonly logisticsActive?: boolean
  readonly logisticsIdentityApproved?: boolean
  readonly logisticsApproved?: boolean
  readonly payoutVerified?: boolean
  readonly hold?: string | null
  readonly withdrawable?: string
  readonly limitsConfigured?: boolean
}

function harness(options: HarnessOptions = {}) {
  const queries: { text: string; values?: readonly unknown[]; client: boolean }[] = []
  const requestInputs: Record<string, unknown>[] = []
  const executionInputs: Record<string, unknown>[] = []
  const limitRow = {
    id: randomUUID(),
    tier: options.kycTier ?? "tier_1",
    account_id: null,
    limit_type: "withdrawal",
    period: "per_transaction",
    currency: "NGN",
    amount: "1000000.0000",
    is_unlimited: false,
    effective_from: "2020-01-01T00:00:00.000Z",
    effective_to: null,
    created_at: "2020-01-01T00:00:00.000Z",
  }

  const transaction: TransactionContext = {
    client: {
      query: async (text: string, values?: readonly unknown[]) => {
        queries.push({ text, values, client: true })
        if (text.includes("identity.public_active_account_ids")) {
          return {
            rows: options.active === false ? [] : [{ account_id: ACCOUNT_ID }],
            rowCount: options.active === false ? 0 : 1,
          }
        }
        if (text.includes("identity.public_account_kyc_tier")) {
          return {
            rows: [{ account_id: ACCOUNT_ID, kyc_tier: options.kycTier ?? "tier_1" }],
            rowCount: 1,
          }
        }
        if (text.includes("finance.public_verified_payout_account_ids")) {
          return {
            rows: options.payoutVerified === false ? [] : [{ account_id: ACCOUNT_ID }],
            rowCount: options.payoutVerified === false ? 0 : 1,
          }
        }
        if (text.includes("profile.public_seller_eligibility")) {
          return {
            rows: [
              {
                account_id: ACCOUNT_ID,
                seller_active: options.sellerActive !== false,
                identity_approved: options.sellerIdentityApproved !== false,
                seller_approved: options.sellerApproved !== false,
              },
            ],
            rowCount: 1,
          }
        }
        if (text.includes("profile.public_logistics_eligibility")) {
          return {
            rows: [
              {
                account_id: ACCOUNT_ID,
                logistics_active: options.logisticsActive !== false,
                identity_approved: options.logisticsIdentityApproved !== false,
                logistics_approved: options.logisticsApproved !== false,
              },
            ],
            rowCount: 1,
          }
        }
        throw new Error(`unexpected client query: ${text}`)
      },
    } as unknown as TransactionContext["client"],
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values, client: false })
      if (text.includes("ledger_payout")) {
        return { rows: options.earningsRows ?? [], rowCount: (options.earningsRows ?? []).length }
      }
      if (text.includes("identity.account_financial_hold")) {
        return { rows: [{ hold: options.hold ?? null }], rowCount: 1 }
      }
      if (text.includes("from finance.wallet_balances")) {
        return {
          rows: [
            {
              currency: "NGN",
              available: options.withdrawable ?? "1000.0000",
              pending: "0.0000",
              total: options.withdrawable ?? "1000.0000",
              withdrawable: options.withdrawable ?? "1000.0000",
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from finance.limits")) {
        const rows = options.limitsConfigured === false ? [] : [limitRow]
        return { rows, rowCount: rows.length }
      }
      throw new Error(`unexpected transaction query: ${text}`)
    },
    async setIdentity() {},
  } as TransactionContext

  const database = {
    async withTransaction<T>(
      _options: unknown,
      work: (value: TransactionContext) => Promise<T>,
    ): Promise<T> {
      return work(transaction)
    },
  } as unknown as DatabaseService

  const requestView = {
    id: REQUEST_ID,
    reference: "PAY-44444444444444444444",
    payoutAccountId: PAYOUT_ACCOUNT_ID,
    accountNumberLast4: "6789",
    amount: "100.0000",
    currency: "NGN",
    status: "PAID",
    provider: "fake",
    providerReference: "FP-1",
    failureCode: null,
    createdAt: AT,
    completedAt: AT,
    expiresAt: AT,
  }
  const requests = {
    async request(input: Record<string, unknown>) {
      const authorize = input.authorizeInTransaction as
        | ((transaction: TransactionContext) => Promise<void>)
        | undefined
      await authorize?.(transaction)
      requestInputs.push(input)
      return requestView
    },
  } as unknown as PayoutRequestService
  const execution = {
    async execute(input: Record<string, unknown>) {
      const authorize = input.authorizeInTransaction as
        | ((transaction: TransactionContext) => Promise<void>)
        | undefined
      await authorize?.(transaction)
      executionInputs.push(input)
      return requestView
    },
  } as unknown as PayoutExecutionService

  const service = new FinanceEarningsService(
    database,
    new FinanceLimitService(database),
    new WalletService(database),
    requests,
    execution,
  )
  return {
    service,
    transaction,
    queries,
    requestInputs,
    executionInputs,
    requestView,
  }
}

describe("EP-04-032 seller and rider earnings service", () => {
  it("lists caller seller earnings derived from the release payout posting and allocation", async () => {
    const h = harness({ earningsRows: [sellerRow()] })
    const view = await h.service.listSellerEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      limit: 25,
    })

    expect(view).toEqual({
      summary: {
        currency: "NGN",
        gross: "25000.0000",
        fee: "1250.0000",
        net: "23750.0000",
      },
      entries: [
        {
          settlementId: SETTLEMENT_ID,
          orderId: ORDER_ID,
          ledgerEntryId: LEDGER_ENTRY_ID,
          currency: "NGN",
          itemSubtotal: "25000.0000",
          sellerCommissionBps: 500,
          sellerCommission: "1250.0000",
          sellerPayout: "23750.0000",
          releaseTrigger: "CONFIRMED",
          releasedAt: AT,
        },
      ],
    })
    const earningsQuery = h.queries.find((query) => query.text.includes("ledger_payout"))
    expect(earningsQuery?.values).toEqual([
      "seller",
      ACCOUNT_ID,
      null,
      null,
      "2026-01-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      null,
      null,
      25,
    ])
    expect(earningsQuery?.text).toContain("ss.status in ('released', 'partially_refunded')")
    expect(earningsQuery?.text).toContain("left join finance.split_refunds sr")
    expect(earningsQuery?.text).toContain("la.owner_id = case")
    expect(earningsQuery?.text).toContain("p.direction = 'debit'")
  })

  it("lists rider earnings for both orders and errands with rider-specific summary fields", async () => {
    const h = harness({ earningsRows: [errandRiderRow(), orderRiderRow()] })
    const view = await h.service.listRiderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })

    expect(view.summary).toEqual({
      currency: "NGN",
      gross: "1400.0000",
      fee: "280.0000",
      net: "1120.0000",
    })
    expect(view.entries).toHaveLength(2)
    expect(view.entries[0]).toMatchObject({
      activityId: "errands.request",
      activityRef: "01900000-0000-7000-8000-000000000e01",
      deliveryFee: "700.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      releaseTrigger: "AUTO_RELEASE_DUE",
    })
    expect(view.entries[1]).toMatchObject({
      activityId: "market.buy",
      activityRef: ORDER_ID,
      deliveryFee: "700.0000",
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
    })
  })

  it("returns earnings for settlements released by a dual-control dispute outcome", async () => {
    const seller = harness({
      earningsRows: [sellerRow({ release_trigger: "DUAL_CONTROL_OUTCOME" })],
    })
    const sellerView = await seller.service.listSellerEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })
    expect(sellerView.entries).toHaveLength(1)
    expect(sellerView.entries[0]).toMatchObject({
      settlementId: SETTLEMENT_ID,
      orderId: ORDER_ID,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      sellerPayout: "23750.0000",
    })
    const sellerOrder = await seller.service.getSellerOrderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      orderId: ORDER_ID,
    })
    expect(sellerOrder).toMatchObject({
      orderId: ORDER_ID,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      sellerPayout: "23750.0000",
    })

    const rider = harness({
      earningsRows: [orderRiderRow({ release_trigger: "DUAL_CONTROL_OUTCOME" })],
    })
    const riderView = await rider.service.listRiderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })
    expect(riderView.entries).toHaveLength(1)
    expect(riderView.entries[0]).toMatchObject({
      activityId: "market.buy",
      activityRef: ORDER_ID,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      riderPayout: "560.0000",
    })
    const riderActivity = await rider.service.getRiderActivityEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      activityRef: ORDER_ID,
    })
    expect(riderActivity).toMatchObject({
      activityRef: ORDER_ID,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      riderPayout: "560.0000",
    })
  })

  it("reports a partially refunded seller outcome on the realized net-of-refund basis", async () => {
    const h = harness({ earningsRows: [partialSellerRow()] })
    const view = await h.service.listSellerEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })

    expect(view).toEqual({
      summary: {
        currency: "NGN",
        gross: "15000.0000",
        fee: "0.0000",
        net: "15000.0000",
      },
      entries: [
        {
          settlementId: SETTLEMENT_ID,
          orderId: ORDER_ID,
          ledgerEntryId: LEDGER_ENTRY_ID,
          currency: "NGN",
          itemSubtotal: "15000.0000",
          sellerCommissionBps: null,
          sellerCommission: "0.0000",
          sellerPayout: "15000.0000",
          releaseTrigger: "DUAL_CONTROL_OUTCOME",
          releasedAt: AT,
        },
      ],
    })

    const order = await h.service.getSellerOrderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      orderId: ORDER_ID,
    })
    expect(order).toMatchObject({
      orderId: ORDER_ID,
      sellerCommissionBps: null,
      sellerPayout: "15000.0000",
    })
  })

  it("reports a partially refunded rider outcome on the realized net-of-refund basis", async () => {
    const h = harness({ earningsRows: [partialRiderRow()] })
    const view = await h.service.listRiderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })

    expect(view).toEqual({
      summary: {
        currency: "NGN",
        gross: "5000.0000",
        fee: "1000.0000",
        net: "4000.0000",
      },
      entries: [
        {
          settlementId: SETTLEMENT_ID,
          activityId: "market.buy",
          activityRef: ORDER_ID,
          ledgerEntryId: LEDGER_ENTRY_ID,
          currency: "NGN",
          deliveryFee: "5000.0000",
          riderShareBps: null,
          riderPayout: "4000.0000",
          platformDeliveryMargin: "1000.0000",
          releaseTrigger: "DUAL_CONTROL_OUTCOME",
          releasedAt: AT,
        },
      ],
    })

    const activity = await h.service.getRiderActivityEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      activityRef: ORDER_ID,
    })
    expect(activity).toMatchObject({
      activityRef: ORDER_ID,
      riderShareBps: null,
      riderPayout: "4000.0000",
    })
  })

  it("reports a partially refunded errand rider outcome with zero seller payout", async () => {
    const h = harness({ earningsRows: [partialErrandRiderRow()] })
    const view = await h.service.listRiderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
    })

    expect(view).toEqual({
      summary: {
        currency: "NGN",
        gross: "5000.0000",
        fee: "1000.0000",
        net: "4000.0000",
      },
      entries: [
        {
          settlementId: "01900000-0000-7000-8000-000000000911",
          activityId: "errands.request",
          activityRef: "01900000-0000-7000-8000-000000000e01",
          ledgerEntryId: "01900000-0000-7000-8000-000000000912",
          currency: "NGN",
          deliveryFee: "5000.0000",
          riderShareBps: null,
          riderPayout: "4000.0000",
          platformDeliveryMargin: "1000.0000",
          releaseTrigger: "DUAL_CONTROL_OUTCOME",
          releasedAt: AT,
        },
      ],
    })

    const activity = await h.service.getRiderActivityEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      activityRef: "01900000-0000-7000-8000-000000000e01",
    })
    expect(activity).toMatchObject({
      activityId: "errands.request",
      riderShareBps: null,
      riderPayout: "4000.0000",
    })
  })

  it("fails closed when a partial outcome is malformed or a released row carries a refund or null rate", async () => {
    const cases: readonly {
      readonly label: string
      readonly row: EarningsRow
      readonly role: "seller" | "rider"
    }[] = [
      {
        label: "partial seller row with a stored rate",
        row: partialSellerRow({ seller_commission_bps: 500 }),
        role: "seller",
      },
      {
        label: "partial rider row with a stored rate",
        row: partialRiderRow({ rider_share_bps: 8000 }),
        role: "rider",
      },
      {
        label: "partial row with the wrong trigger",
        row: partialSellerRow({ release_trigger: "CONFIRMED" }),
        role: "seller",
      },
      {
        label: "partial row without a refund record",
        row: partialSellerRow({ refund_outcome: null, buyer_refund: null }),
        role: "seller",
      },
      {
        label: "partial row with a mismatched refund release entry",
        row: partialSellerRow({ refund_release_entry_id: randomUUID() }),
        role: "seller",
      },
      {
        label: "partial row with non-zero commission",
        row: partialSellerRow({ recorded_seller_commission: "1250.0000" }),
        role: "seller",
      },
      {
        label: "partial row that does not conserve the buyer payment",
        row: partialSellerRow({ buyer_refund: "5000.0000" }),
        role: "seller",
      },
      {
        label: "partial row whose ledger posting disagrees",
        row: partialSellerRow({ ledger_payout: "14999.0000" }),
        role: "seller",
      },
      {
        label: "released row with null commission rate",
        row: sellerRow({ seller_commission_bps: null }),
        role: "seller",
      },
      {
        label: "released row with null rider share rate",
        row: errandRiderRow({ rider_share_bps: null }),
        role: "rider",
      },
      {
        label: "released row with an attached refund",
        row: sellerRow({ refund_outcome: "PARTIAL_REFUND", buyer_refund: "1.0000" }),
        role: "seller",
      },
      {
        label: "partial row with the wrong refund outcome",
        row: partialSellerRow({ refund_outcome: "FULL_REFUND" }),
        role: "seller",
      },
      {
        label: "partial row without a release entry",
        row: partialSellerRow({ release_entry_id: null }),
        role: "seller",
      },
      {
        label: "partial row without a refund release entry",
        row: partialSellerRow({ refund_release_entry_id: null }),
        role: "seller",
      },
      {
        label: "partial row with zero payout legs",
        row: partialSellerRow({
          item_subtotal: "0.0000",
          delivery_fee: "5700.0000",
          buyer_payment: "5700.0000",
          buyer_refund: "5700.0000",
          ledger_payout: "0.0000",
          recorded_seller_payout: "0.0000",
          recorded_rider_payout: "0.0000",
          recorded_platform_delivery_margin: "0.0000",
          recorded_platform_fee: "0.0000",
          refund_seller_payout: "0.0000",
          refund_rider_payout: "0.0000",
          refund_platform_fee: "0.0000",
        }),
        role: "seller",
      },
      {
        label: "partial row whose refund record payout legs disagree",
        row: partialSellerRow({ refund_rider_payout: "3999.0000" }),
        role: "seller",
      },
      {
        label: "partial row with a null release trigger",
        row: partialSellerRow({
          release_trigger: null as unknown as EarningsRow["release_trigger"],
        }),
        role: "seller",
      },
      {
        label: "partial row whose original terms do not conserve the buyer payment",
        row: partialSellerRow({ item_subtotal: "19000.0000" }),
        role: "seller",
      },
      {
        label: "partial row whose platform allocation does not reconcile",
        row: partialSellerRow({ recorded_platform_delivery_margin: "999.0000" }),
        role: "seller",
      },
      {
        label: "partial rider row whose ledger posting disagrees",
        row: partialRiderRow({ ledger_payout: "3999.0000" }),
        role: "rider",
      },
      {
        label: "partial errand row with a non-zero seller payout",
        row: partialErrandRiderRow({
          recorded_seller_payout: "1.0000",
          buyer_refund: "699.0000",
          refund_seller_payout: "1.0000",
        }),
        role: "rider",
      },
      {
        label: "released row without a release entry",
        row: sellerRow({ release_entry_id: null }),
        role: "seller",
      },
    ]
    for (const testCase of cases) {
      const h = harness({ earningsRows: [testCase.row] })
      const operation =
        testCase.role === "seller"
          ? h.service.listSellerEarnings({ accountId: ACCOUNT_ID, userId: USER_ID })
          : h.service.listRiderEarnings({ accountId: ACCOUNT_ID, userId: USER_ID })
      await expect(operation, testCase.label).rejects.toMatchObject({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      })
    }
  })

  it("validates the period, cursor and limit before querying", async () => {
    const h = harness()
    const base = { accountId: ACCOUNT_ID, userId: USER_ID }

    await expect(
      h.service.listSellerEarnings({ ...base, from: "not-a-date" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.listSellerEarnings({
        ...base,
        from: "2026-07-01T00:00:00.000Z",
        to: "2026-07-01T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.listRiderEarnings({ ...base, before: "2026-07-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.listRiderEarnings({
        ...base,
        before: "2026-07-01T00:00:00.000Z",
        beforeId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(h.service.listSellerEarnings({ ...base, limit: 0 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(h.service.listSellerEarnings({ ...base, limit: 101 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    expect(h.queries).toHaveLength(0)
  })

  it("returns own per-order/per-activity earnings and not-found for foreign or missing activity", async () => {
    const owner = harness({ earningsRows: [sellerRow()] })
    await expect(
      owner.service.getSellerOrderEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        orderId: ORDER_ID,
      }),
    ).resolves.toMatchObject({ orderId: ORDER_ID, sellerPayout: "23750.0000" })
    expect(owner.queries[0]?.values).toEqual(
      expect.arrayContaining(["seller", ACCOUNT_ID, "market.buy", ORDER_ID, 1]),
    )

    const foreign = harness({ earningsRows: [] })
    await expect(
      foreign.service.getSellerOrderEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      foreign.service.getSellerOrderEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        orderId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const rider = harness({ earningsRows: [errandRiderRow()] })
    await expect(
      rider.service.getRiderActivityEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        activityRef: "01900000-0000-7000-8000-000000000e01",
      }),
    ).resolves.toMatchObject({ activityId: "errands.request", riderPayout: "560.0000" })
    await expect(
      foreign.service.getRiderActivityEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        activityRef: "01900000-0000-7000-8000-000000000e01",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("fails closed when ledger-derived payouts disagree with the recorded split allocation", async () => {
    const sellerMismatch = harness({
      earningsRows: [sellerRow({ ledger_payout: "23000.0000" })],
    })
    await expect(
      sellerMismatch.service.listSellerEarnings({ accountId: ACCOUNT_ID, userId: USER_ID }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })

    const riderMismatch = harness({
      earningsRows: [errandRiderRow({ recorded_platform_delivery_margin: "100.0000" })],
    })
    await expect(
      riderMismatch.service.listRiderEarnings({ accountId: ACCOUNT_ID, userId: USER_ID }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })

    const badCurrency = harness({
      earningsRows: [sellerRow({ currency: "USD" as "NGN" })],
    })
    await expect(
      badCurrency.service.listSellerEarnings({ accountId: ACCOUNT_ID, userId: USER_ID }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
  })

  it("projects eligible seller and rider withdrawal status with balance and limit checks", async () => {
    const seller = harness({ withdrawable: "1200.0000" })
    await expect(
      seller.service.getSellerWithdrawalEligibility({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
      }),
    ).resolves.toEqual({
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
      withdrawableBalance: "1200.0000",
      withdrawalLimitConfigured: true,
      reasons: [],
    })

    const rider = harness({ withdrawable: "560.0000" })
    await expect(
      rider.service.getRiderWithdrawalEligibility({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
      }),
    ).resolves.toMatchObject({
      role: "rider",
      eligible: true,
      withdrawableBalance: "560.0000",
      reasons: [],
    })
  })

  it("denies tier_0, inactive/unapproved lanes, missing payout, hold, balance and limit gaps", async () => {
    const base = { accountId: ACCOUNT_ID, userId: USER_ID }

    const tierZero = harness({ kycTier: "tier_0", withdrawable: "100.0000" })
    await expect(tierZero.service.getSellerWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      tier: "tier_0",
      reasons: expect.arrayContaining(["KYC_REQUIRED"]),
    })

    const unapproved = harness({
      sellerActive: false,
      sellerIdentityApproved: false,
      sellerApproved: false,
    })
    await expect(unapproved.service.getSellerWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      activityActive: false,
      identityApproved: false,
      laneApproved: false,
      reasons: expect.arrayContaining([
        "ACTIVITY_INACTIVE",
        "IDENTITY_NOT_APPROVED",
        "LANE_NOT_APPROVED",
      ]),
    })

    const riderUnapproved = harness({
      logisticsActive: false,
      logisticsApproved: false,
    })
    await expect(
      riderUnapproved.service.getRiderWithdrawalEligibility(base),
    ).resolves.toMatchObject({
      eligible: false,
      role: "rider",
      activityActive: false,
      laneApproved: false,
      reasons: expect.arrayContaining(["ACTIVITY_INACTIVE", "LANE_NOT_APPROVED"]),
    })

    const noPayout = harness({ payoutVerified: false })
    await expect(noPayout.service.getSellerWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      payoutDestinationVerified: false,
      payoutAccountRequired: true,
      reasons: expect.arrayContaining(["PAYOUT_ACCOUNT_REQUIRED"]),
    })

    const held = harness({ hold: "kyc_upgrade_required" })
    await expect(held.service.getSellerWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      financialHold: true,
      reasons: expect.arrayContaining(["KYC_REQUIRED"]),
    })

    const noBalance = harness({ withdrawable: "0.0000" })
    await expect(noBalance.service.getRiderWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      withdrawableBalance: "0.0000",
      reasons: expect.arrayContaining(["INSUFFICIENT_FUNDS"]),
    })

    const noLimit = harness({ limitsConfigured: false })
    await expect(noLimit.service.getSellerWithdrawalEligibility(base)).resolves.toMatchObject({
      eligible: false,
      withdrawalLimitConfigured: false,
      reasons: expect.arrayContaining(["LIMIT_NOT_CONFIGURED"]),
    })
  })

  it("delegates seller/rider withdrawals through the EP-02 path with an in-transaction payee gate", async () => {
    const h = harness()
    const result = await h.service.withdrawSellerEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      tier: "tier_1",
      payoutAccountId: PAYOUT_ACCOUNT_ID,
      amount: "100.0000",
      currency: "NGN",
      idempotencyKey: "earnings-withdraw-key-0001",
      context,
    })

    expect(result).toEqual(h.requestView)
    expect(h.requestInputs).toHaveLength(1)
    expect(h.requestInputs[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      payoutAccountId: PAYOUT_ACCOUNT_ID,
      amount: "100.0000",
      currency: "NGN",
      idempotencyKey: "earnings-withdraw-key-0001",
    })
    expect(typeof h.requestInputs[0]?.authorizeInTransaction).toBe("function")
    expect(h.executionInputs).toHaveLength(1)
    expect(h.executionInputs[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      requestId: REQUEST_ID,
    })
    expect(typeof h.executionInputs[0]?.authorizeInTransaction).toBe("function")

    await h.service.withdrawRiderEarnings({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      tier: "tier_1",
      payoutAccountId: PAYOUT_ACCOUNT_ID,
      amount: "50.0000",
      currency: "NGN",
      idempotencyKey: "earnings-withdraw-key-0002",
      context,
    })
    expect(h.requestInputs).toHaveLength(2)
    expect(h.executionInputs).toHaveLength(2)
  })

  it("denies unapproved payees and tier_0 before creating a withdrawal or calling execution", async () => {
    const unapproved = harness({ sellerApproved: false })
    await expect(
      unapproved.service.withdrawSellerEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        tier: "tier_1",
        payoutAccountId: PAYOUT_ACCOUNT_ID,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-deny-key-0001",
        context,
      }),
    ).rejects.toMatchObject({ code: "PAYEE_NOT_ELIGIBLE", statusCode: 403 })
    expect(unapproved.requestInputs).toHaveLength(0)
    expect(unapproved.executionInputs).toHaveLength(0)

    const tierZero = harness({ kycTier: "tier_0" })
    await expect(
      tierZero.service.withdrawRiderEarnings({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        tier: "tier_1",
        payoutAccountId: PAYOUT_ACCOUNT_ID,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-deny-key-0002",
        context,
      }),
    ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })
    expect(tierZero.requestInputs).toHaveLength(0)
    expect(tierZero.executionInputs).toHaveLength(0)
  })
})

describe("G4-003 analytics ledger reconciliation guards", () => {
  const period = {
    accountId: ACCOUNT_ID,
    from: "2026-01-01T00:00:00.000Z",
    to: "2027-01-01T00:00:00.000Z",
  }
  const sellerRowBase = {
    reportable_count: 0,
    gross_sales: "0.0000",
    order_item_gross: "0.0000",
    seller_fees: "0.0000",
    net_payout: "0.0000",
    ledger_net_payout: "0.0000",
    invalid_partial_count: 0,
    invalid_released_count: 0,
    order_ids: [],
  }
  const riderRowBase = {
    reportable_count: 0,
    recorded_payout: "0.0000",
    ledger_payout: "0.0000",
    invalid_partial_count: 0,
    invalid_released_count: 0,
  }

  function analyticsService() {
    return new FinanceEarningsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )
  }

  function transactionReturning(rows: readonly Record<string, unknown>[]): TransactionContext {
    return {
      query: async () => ({ rows, rowCount: rows.length }),
    } as unknown as TransactionContext
  }

  it("accepts a clean zero summary from both analytics read methods", async () => {
    const service = analyticsService()
    await expect(
      service.readSellerAnalyticsSummaryInTransaction(
        transactionReturning([sellerRowBase]),
        period,
      ),
    ).resolves.toEqual({
      orderIds: [],
      grossSales: "0.0000",
      orderItemGross: "0.0000",
      sellerFees: "0.0000",
      netPayout: "0.0000",
    })
    await expect(
      service.readRiderPerformanceEarningsInTransaction(
        transactionReturning([riderRowBase]),
        period,
      ),
    ).resolves.toEqual({ totalEarnings: "0.0000" })
  })

  it("fails closed on any invalid or malformed settlement validity count", async () => {
    const service = analyticsService()
    const sellerInvalid: readonly Record<string, unknown>[] = [
      { ...sellerRowBase, invalid_partial_count: 1 },
      { ...sellerRowBase, invalid_released_count: 1 },
      { ...sellerRowBase, invalid_partial_count: -1 },
      { ...sellerRowBase, invalid_released_count: -1 },
      { ...sellerRowBase, invalid_partial_count: "x" },
      { ...sellerRowBase, invalid_released_count: "x" },
    ]
    for (const row of sellerInvalid) {
      await expect(
        service.readSellerAnalyticsSummaryInTransaction(transactionReturning([row]), period),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
    }
    const riderInvalid: readonly Record<string, unknown>[] = [
      { ...riderRowBase, invalid_partial_count: 1 },
      { ...riderRowBase, invalid_released_count: 1 },
      { ...riderRowBase, invalid_partial_count: -1 },
      { ...riderRowBase, invalid_released_count: -1 },
      { ...riderRowBase, invalid_partial_count: "x" },
      { ...riderRowBase, invalid_released_count: "x" },
    ]
    for (const row of riderInvalid) {
      await expect(
        service.readRiderPerformanceEarningsInTransaction(transactionReturning([row]), period),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
    }
  })
})
