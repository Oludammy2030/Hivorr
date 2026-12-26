import { describe, expect, it } from "vitest"

import { minorUnitsToMoney } from "@hivorr/shared"

import { Ep04PricingError } from "../server/src/domain/ep04-split"
import {
  SplitReleaseValidationError,
  buildFundingPostings,
  buildSplitReleasePostings,
  computeErrandSplitAllocation,
  computeOrderSplitAllocation,
  normaliseSplitFundingSnapshot,
  parseSplitMoney,
  selectSplitRates,
  splitAggregateType,
  splitFundingReference,
  splitReleaseReference,
  toSplitSettlementView,
  type SplitSettlementSummaryRow,
} from "../server/src/modules/finance"

const BUYER = "11111111-1111-4111-8111-111111111111"
const SELLER = "22222222-2222-4222-8222-222222222222"
const RIDER = "33333333-3333-4333-8333-333333333333"
const ACTIVITY_REF = "01900000-0000-7000-8000-000000000901"
const ESCROW_ACCOUNT = "01900000-0000-7000-8000-000000000902"
const SELLER_WALLET = "01900000-0000-7000-8000-000000000903"
const RIDER_WALLET = "01900000-0000-7000-8000-000000000904"
const BUYER_WALLET = "01900000-0000-7000-8000-000000000905"
const FEE_REVENUE = "01900000-0000-7000-8000-000000000906"
const AT = "2026-12-23T00:00:00.000Z"

const feeConfiguration = (overrides: Record<string, unknown> = {}) => ({
  id: "01900000-0000-7000-8000-000000000a01",
  currency: "NGN",
  baseFee: "500.0000",
  includedKm: "3.000",
  perKmFee: "100.0000",
  includedKg: "5.000",
  perKgFee: "50.0000",
  riderShareBps: 8000,
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
})

const commissionConfiguration = (overrides: Record<string, unknown> = {}) => ({
  id: "01900000-0000-7000-8000-000000000b01",
  sellerCommissionBps: 500,
  currency: "NGN",
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
})

function expectValidationError(action: () => unknown): SplitReleaseValidationError {
  try {
    action()
  } catch (error) {
    expect(error).toBeInstanceOf(SplitReleaseValidationError)
    return error as SplitReleaseValidationError
  }
  throw new Error("expected SplitReleaseValidationError")
}

describe("EP-04 split settlement pure domain", () => {
  it("computes the D-04-05 order split with the exact sum invariant", () => {
    const allocation = computeOrderSplitAllocation({
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      sellerCommissionBps: 500,
      riderShareBps: 8000,
    })
    expect(allocation).toMatchObject({
      activityId: "market.buy",
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
      sellerCommissionBps: 500,
      sellerCommission: "1250.0000",
      sellerPayout: "23750.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      platformFee: "1390.0000",
    })
    expect(
      allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee,
    ).toBe(allocation.minor.buyerPayment)
  })

  it("computes the errand split with no seller leg and conserved buyer payment", () => {
    const allocation = computeErrandSplitAllocation({
      deliveryFee: "700.0000",
      riderShareBps: 8000,
    })
    expect(allocation).toMatchObject({
      activityId: "errands.request",
      itemSubtotal: "0.0000",
      deliveryFee: "700.0000",
      buyerPayment: "700.0000",
      sellerCommissionBps: null,
      sellerCommission: "0.0000",
      sellerPayout: "0.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      platformFee: "140.0000",
    })
    expect(
      allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee,
    ).toBe(allocation.minor.buyerPayment)
  })

  it("rounds each component half-up at minor-unit boundaries", () => {
    const asciiHalf = computeOrderSplitAllocation({
      itemSubtotal: "0.0001",
      deliveryFee: "0.0001",
      sellerCommissionBps: 5000,
      riderShareBps: 5000,
    })
    expect(asciiHalf.sellerCommission).toBe("0.0001")
    expect(asciiHalf.sellerPayout).toBe("0.0000")
    expect(asciiHalf.riderPayout).toBe("0.0001")
    expect(asciiHalf.platformDeliveryMargin).toBe("0.0000")
    expect(asciiHalf.platformFee).toBe("0.0001")
    expect(
      asciiHalf.minor.sellerPayout + asciiHalf.minor.riderPayout + asciiHalf.minor.platformFee,
    ).toBe(asciiHalf.minor.buyerPayment)

    const errandHalf = computeErrandSplitAllocation({
      deliveryFee: "0.0001",
      riderShareBps: 5000,
    })
    expect(errandHalf.riderPayout).toBe("0.0001")
    expect(errandHalf.platformDeliveryMargin).toBe("0.0000")

    const errandBelowHalf = computeErrandSplitAllocation({
      deliveryFee: "0.0001",
      riderShareBps: 4999,
    })
    expect(errandBelowHalf.riderPayout).toBe("0.0000")
    expect(errandBelowHalf.platformFee).toBe("0.0001")
  })

  it("honours explicit zero-rate and full-rate configuration boundaries", () => {
    const zero = computeOrderSplitAllocation({
      itemSubtotal: "100.0000",
      deliveryFee: "0.0000",
      sellerCommissionBps: 0,
      riderShareBps: 0,
    })
    expect(zero).toMatchObject({
      sellerCommission: "0.0000",
      sellerPayout: "100.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
      buyerPayment: "100.0000",
    })

    const full = computeOrderSplitAllocation({
      itemSubtotal: "100.0000",
      deliveryFee: "50.0000",
      sellerCommissionBps: 10000,
      riderShareBps: 10000,
    })
    expect(full).toMatchObject({
      sellerCommission: "100.0000",
      sellerPayout: "0.0000",
      riderPayout: "50.0000",
      platformDeliveryMargin: "0.0000",
      platformFee: "100.0000",
      buyerPayment: "150.0000",
    })
  })

  it("satisfies the invariant and balanced postings across generated values", () => {
    let seed = 20261223n
    const next = (limit: bigint): bigint => {
      seed = (seed * 1103515245n + 12345n) % 2147483648n
      return seed % limit
    }
    for (let index = 0; index < 150; index += 1) {
      const itemMinor = next(50_000_000n) + 1n
      const deliveryMinor = next(5_000_000n)
      const sellerBps = Number(next(10_001n))
      const riderBps = Number(next(10_001n))
      const allocation = computeOrderSplitAllocation({
        itemSubtotal: minorUnitsToMoney(itemMinor),
        deliveryFee: minorUnitsToMoney(deliveryMinor),
        sellerCommissionBps: sellerBps,
        riderShareBps: riderBps,
      })
      expect(
        allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee,
      ).toBe(allocation.minor.buyerPayment)
      const postings = buildSplitReleasePostings({
        currency: "NGN",
        activityId: "market.buy",
        allocation,
        escrowAccountId: ESCROW_ACCOUNT,
        sellerWalletAccountId: SELLER_WALLET,
        riderWalletAccountId: RIDER_WALLET,
        feeRevenueAccountId: FEE_REVENUE,
      })
      const debits = postings
        .filter((posting) => posting.direction === "debit")
        .reduce((sum, posting) => sum + parseSplitMoney(posting.amount), 0n)
      const credits = postings
        .filter((posting) => posting.direction === "credit")
        .reduce((sum, posting) => sum + parseSplitMoney(posting.amount), 0n)
      expect(debits).toBe(credits)
      expect(credits).toBe(allocation.minor.buyerPayment)
      expect(postings.every((posting) => parseSplitMoney(posting.amount) > 0n)).toBe(true)
    }

    for (let index = 0; index < 80; index += 1) {
      const feeMinor = next(5_000_000n) + 1n
      const riderBps = Number(next(10_001n))
      const allocation = computeErrandSplitAllocation({
        deliveryFee: minorUnitsToMoney(feeMinor),
        riderShareBps: riderBps,
      })
      expect(
        allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee,
      ).toBe(allocation.minor.buyerPayment)
      const postings = buildSplitReleasePostings({
        currency: "NGN",
        activityId: "errands.request",
        allocation,
        escrowAccountId: ESCROW_ACCOUNT,
        riderWalletAccountId: RIDER_WALLET,
        feeRevenueAccountId: FEE_REVENUE,
      })
      expect(postings).toHaveLength(2 + (allocation.minor.platformFee > 0n ? 1 : 0))
      expect(postings.some((posting) => posting.accountId === SELLER_WALLET)).toBe(false)
    }
  })

  it("builds balanced funding postings and omits zero release legs", () => {
    const funding = buildFundingPostings({
      currency: "NGN",
      buyerWalletAccountId: BUYER_WALLET,
      escrowAccountId: ESCROW_ACCOUNT,
      buyerPayment: "25700.0000",
      activityId: "market.buy",
    })
    expect(funding).toEqual([
      {
        accountId: BUYER_WALLET,
        direction: "credit",
        amount: "25700.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: ESCROW_ACCOUNT,
        direction: "debit",
        amount: "25700.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
    ])

    const zero = computeOrderSplitAllocation({
      itemSubtotal: "100.0000",
      deliveryFee: "0.0000",
      sellerCommissionBps: 0,
      riderShareBps: 0,
    })
    const postings = buildSplitReleasePostings({
      currency: "NGN",
      activityId: "market.buy",
      allocation: zero,
      escrowAccountId: ESCROW_ACCOUNT,
      sellerWalletAccountId: SELLER_WALLET,
    })
    expect(postings).toEqual([
      {
        accountId: SELLER_WALLET,
        direction: "debit",
        amount: "100.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: ESCROW_ACCOUNT,
        direction: "credit",
        amount: "100.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
    ])
  })

  it("denies missing or ambiguous effective-dated rates with CONFIGURATION_MISSING", () => {
    expect(() =>
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: AT,
        feeConfigurations: [],
        commissionConfigurations: [commissionConfiguration()],
      }),
    ).toThrowError(Ep04PricingError)
    try {
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: AT,
        feeConfigurations: [feeConfiguration()],
        commissionConfigurations: [],
      })
    } catch (error) {
      expect(error).toBeInstanceOf(Ep04PricingError)
      expect((error as Ep04PricingError).code).toBe("CONFIGURATION_MISSING")
      expect((error as Ep04PricingError).detail).toBe("missing")
    }

    const ambiguousFee = [
      feeConfiguration(),
      feeConfiguration({
        id: "01900000-0000-7000-8000-000000000a02",
        effectiveFrom: "2026-06-01T00:00:00.000Z",
        effectiveTo: "2027-01-01T00:00:00.000Z",
      }),
    ]
    try {
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: AT,
        feeConfigurations: ambiguousFee,
        commissionConfigurations: [commissionConfiguration()],
      })
      throw new Error("expected ambiguous failure")
    } catch (error) {
      expect(error).toBeInstanceOf(Ep04PricingError)
      expect((error as Ep04PricingError).code).toBe("CONFIGURATION_MISSING")
      expect((error as Ep04PricingError).detail).toBe("ambiguous")
    }

    expect(
      selectSplitRates({
        activityId: "errands.request",
        currency: "NGN",
        at: AT,
        feeConfigurations: [feeConfiguration({ riderShareBps: 7500 })],
        commissionConfigurations: [],
      }),
    ).toEqual({ sellerCommissionBps: null, riderShareBps: 7500 })
    expect(
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: AT,
        feeConfigurations: [feeConfiguration()],
        commissionConfigurations: [commissionConfiguration({ sellerCommissionBps: 0 })],
      }),
    ).toEqual({ sellerCommissionBps: 0, riderShareBps: 8000 })
  })

  it("validates funding snapshots and rejects client-shaped or unbalanced terms", () => {
    const order = normaliseSplitFundingSnapshot({
      activityId: "market.buy",
      activityRef: ACTIVITY_REF,
      buyerAccountId: BUYER,
      sellerAccountId: SELLER,
      riderAccountId: RIDER,
      currency: "NGN",
      itemSubtotal: "25000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
    })
    expect(order).toMatchObject({
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
    })

    const errand = normaliseSplitFundingSnapshot({
      activityId: "errands.request",
      activityRef: ACTIVITY_REF,
      buyerAccountId: BUYER,
      sellerAccountId: null,
      riderAccountId: null,
      currency: "NGN",
      itemSubtotal: "0.0000",
      deliveryFee: "700.0000",
      buyerPayment: "700.0000",
    })
    expect(errand.sellerAccountId).toBeNull()

    expectValidationError(() =>
      normaliseSplitFundingSnapshot({
        activityId: "market.buy",
        activityRef: ACTIVITY_REF,
        buyerAccountId: BUYER,
        sellerAccountId: BUYER,
        riderAccountId: null,
        currency: "NGN",
        itemSubtotal: "100.0000",
        deliveryFee: "0.0000",
        buyerPayment: "100.0000",
      }),
    )
    expectValidationError(() =>
      normaliseSplitFundingSnapshot({
        activityId: "market.buy",
        activityRef: ACTIVITY_REF,
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: null,
        currency: "USD",
        itemSubtotal: "100.0000",
        deliveryFee: "0.0000",
        buyerPayment: "100.0000",
      }),
    )
    expectValidationError(() =>
      normaliseSplitFundingSnapshot({
        activityId: "market.buy",
        activityRef: ACTIVITY_REF,
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: null,
        currency: "NGN",
        itemSubtotal: "100.0000",
        deliveryFee: "10.0000",
        buyerPayment: "110.0001",
      }),
    )
    expectValidationError(() =>
      normaliseSplitFundingSnapshot({
        activityId: "errands.request",
        activityRef: ACTIVITY_REF,
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: null,
        currency: "NGN",
        itemSubtotal: "0.0000",
        deliveryFee: "100.0000",
        buyerPayment: "100.0000",
      }),
    )
    expectValidationError(() =>
      computeOrderSplitAllocation({
        itemSubtotal: "100.0000",
        deliveryFee: "0.0000",
        sellerCommissionBps: 10001,
        riderShareBps: 8000,
      }),
    )
    expectValidationError(() => parseSplitMoney("-1.0000"))
  })

  it("maps ledger-derived summary rows to the strict settlement view and deterministic references", () => {
    const row: SplitSettlementSummaryRow = {
      activity_id: "market.buy",
      activity_ref: ACTIVITY_REF,
      settlement_id: "01900000-0000-7000-8000-000000000910",
      escrow_id: "01900000-0000-7000-8000-000000000911",
      state: "released",
      currency: "NGN",
      status: "released",
      item_subtotal: "25000.0000",
      delivery_fee: "700.0000",
      buyer_payment: "25700.0000",
      seller_commission_bps: 500,
      rider_share_bps: 8000,
      seller_commission: "1250.0000",
      platform_delivery_margin: "140.0000",
      seller_payout: "23750.0000",
      rider_payout: "560.0000",
      platform_fee: "1390.0000",
      release_trigger: "CONFIRMED",
      funded_at: new Date(AT),
      released_at: new Date(AT),
      funding_entry_id: "01900000-0000-7000-8000-000000000912",
      release_entry_id: "01900000-0000-7000-8000-000000000913",
      escrow_in: "25700.0000",
      held: "0.0000",
      released: "25700.0000",
      refunded: "0.0000",
    }
    const view = toSplitSettlementView(row)
    expect(view).toMatchObject({
      id: row.settlement_id,
      activityId: "market.buy",
      activityRef: ACTIVITY_REF,
      status: "released",
      releaseTrigger: "CONFIRMED",
      escrowIn: "25700.0000",
      held: "0.0000",
      released: "25700.0000",
      sellerPayout: "23750.0000",
      riderPayout: "560.0000",
      platformFee: "1390.0000",
    })
    expect(splitFundingReference("market.buy", ACTIVITY_REF)).toBe(`ORD-FUND-${ACTIVITY_REF}`)
    expect(splitReleaseReference("market.buy", ACTIVITY_REF)).toBe(`ORD-REL-${ACTIVITY_REF}`)
    expect(splitFundingReference("errands.request", ACTIVITY_REF)).toBe(`ERR-FUND-${ACTIVITY_REF}`)
    expect(splitReleaseReference("errands.request", ACTIVITY_REF)).toBe(`ERR-REL-${ACTIVITY_REF}`)
    expect(splitAggregateType("market.buy")).toBe("market_order")
    expect(splitAggregateType("errands.request")).toBe("errand_request")
  })
})
