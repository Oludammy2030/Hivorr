import { readFileSync } from "node:fs"
import path from "node:path"

import {
  minorUnitsToMoney,
  moneyToMinorUnits,
  splitBreakdownSchema,
  type SplitBreakdown,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  EP04_BPS_DENOMINATOR,
  EP04_NGN_CURRENCY,
  EP04_ROUNDING_POLICY,
  EP04_SPLIT_SPEC_VERSION,
  Ep04PricingError,
  computeDeliveryFee,
  computeErrandSplitAllocation,
  computeOrderSplitAllocation,
  computeReleasedReversal,
  computeRiderPayout,
  computeSplit,
  computeUnreleasedFullRefund,
  quoteDeliveryOrder,
  requireEffectiveDeliveryFeeConfiguration,
  requireEffectiveSellerCommissionConfiguration,
  roundHalfUpDiv,
  selectSplitRates,
  validateOutcomeAllocation,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
} from "../server/src/modules/finance"

const fixturePath = path.join(
  process.cwd(),
  "tests/fixtures/ep04-fee-configuration/staging-synthetic.json",
)

interface FixtureCase {
  readonly name: string
  readonly at: string
  readonly itemSubtotal: string
  readonly distanceKm: string
  readonly weightKg: string
  readonly expected: {
    readonly itemSubtotal: string
    readonly deliveryFee: string
    readonly sellerCommissionBps: number
    readonly sellerCommission: string
    readonly sellerPayout: string
    readonly riderShareBps: number
    readonly riderPayout: string
    readonly platformDeliveryMargin: string
    readonly platformFee: string
    readonly buyerPayment: string
    readonly currency: string
  }
}

interface SyntheticFixture {
  readonly fixtureVersion: string
  readonly synthetic: boolean
  readonly notForProduction: boolean
  readonly syntheticLabel: string
  readonly environment: string
  readonly currency: string
  readonly deliveryFeeConfiguration: DeliveryFeeConfiguration
  readonly sellerCommissionSchedule: readonly SellerCommissionConfiguration[]
  readonly cases: readonly FixtureCase[]
}

const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as SyntheticFixture

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function randomInt(random: () => number, minimum: number, maximum: number): number {
  return minimum + Math.floor(random() * (maximum - minimum + 1))
}

function measureText(thousandths: bigint): string {
  const whole = thousandths / 1000n
  const fraction = (thousandths % 1000n).toString().padStart(3, "0")
  return `${whole}.${fraction}`
}

function halfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator
}

function expectConfigurationMissing(action: () => unknown): Ep04PricingError {
  try {
    action()
  } catch (error) {
    expect(error).toBeInstanceOf(Ep04PricingError)
    const pricingError = error as Ep04PricingError
    expect(pricingError.code).toBe("CONFIGURATION_MISSING")
    return pricingError
  }
  throw new Error("expected CONFIGURATION_MISSING")
}

describe("EP-04-031 split arithmetic engine and fee configuration", () => {
  it("labels and deterministically replays the staging synthetic configuration fixture", () => {
    expect(fixture.fixtureVersion).toBe("ep04-fee-configuration-v1")
    expect(fixture.synthetic).toBe(true)
    expect(fixture.notForProduction).toBe(true)
    expect(fixture.environment).toBe("staging-test-mode-only")
    expect(fixture.syntheticLabel).toContain("SYNTHETIC")
    expect(fixture.currency).toBe(EP04_NGN_CURRENCY)
    expect(fixture.deliveryFeeConfiguration.currency).toBe(EP04_NGN_CURRENCY)
    expect(
      fixture.sellerCommissionSchedule.every((row) => row.currency === EP04_NGN_CURRENCY),
    ).toBe(true)

    for (const scenario of fixture.cases) {
      const quote = quoteDeliveryOrder({
        itemSubtotal: scenario.itemSubtotal,
        distanceKm: scenario.distanceKm,
        weightKg: scenario.weightKg,
        at: scenario.at,
        feeConfigurations: [fixture.deliveryFeeConfiguration],
        commissionConfigurations: fixture.sellerCommissionSchedule,
      })
      expect(quote.specVersion).toBe(EP04_SPLIT_SPEC_VERSION)
      expect(quote.currency).toBe(EP04_NGN_CURRENCY)
      expect(quote.deliveryFee.deliveryFee).toBe(scenario.expected.deliveryFee)
      expect(quote.deliveryFee.roundingPolicy).toBe(EP04_ROUNDING_POLICY)
      expect(quote.breakdown).toEqual(scenario.expected)
      expect(
        quote.split.minor.sellerPayout +
          quote.split.minor.riderPayout +
          quote.split.minor.platformFee,
      ).toBe(quote.split.minor.buyerPayment)

      const replay = quoteDeliveryOrder({
        itemSubtotal: scenario.itemSubtotal,
        distanceKm: scenario.distanceKm,
        weightKg: scenario.weightKg,
        at: scenario.at,
        feeConfigurations: [fixture.deliveryFeeConfiguration],
        commissionConfigurations: fixture.sellerCommissionSchedule,
      })
      expect(replay).toEqual(quote)
    }
  })

  it("applies the exact delivery fee formula at included and excess boundaries", () => {
    const configuration = fixture.deliveryFeeConfiguration
    const fee = (distanceKm: string, weightKg: string) =>
      computeDeliveryFee({ distanceKm, weightKg, configuration })

    expect(fee("0.000", "0.000")).toMatchObject({
      deliveryFee: "500.0000",
      extraKmUnits: 0n,
      extraWeightUnits: 0n,
    })
    expect(fee("3.000", "5.000")).toMatchObject({
      deliveryFee: "500.0000",
      extraKmUnits: 0n,
      extraWeightUnits: 0n,
    })
    expect(fee("3.001", "5.000")).toMatchObject({
      deliveryFee: "600.0000",
      extraKmUnits: 1n,
      extraWeightUnits: 0n,
    })
    expect(fee("3.000", "5.001")).toMatchObject({
      deliveryFee: "550.0000",
      extraKmUnits: 0n,
      extraWeightUnits: 1n,
    })
    expect(fee("3.001", "5.001")).toMatchObject({
      deliveryFee: "650.0000",
      extraKmUnits: 1n,
      extraWeightUnits: 1n,
    })
    expect(fee("4.500", "6.200")).toMatchObject({
      deliveryFee: "800.0000",
      extraKmUnits: 2n,
      extraWeightUnits: 2n,
    })
    expect(fee("7.000", "9.000")).toMatchObject({
      deliveryFee: "1100.0000",
      extraKmUnits: 4n,
      extraWeightUnits: 4n,
    })
  })

  it("keeps delivery fee arithmetic exact over generated measure configurations", () => {
    const random = mulberry32(0x031d)
    for (let index = 0; index < 400; index += 1) {
      const baseMinor = BigInt(randomInt(random, 0, 10_000_000))
      const perKmMinor = BigInt(randomInt(random, 0, 2_000_000))
      const perKgMinor = BigInt(randomInt(random, 0, 2_000_000))
      const includedKm = BigInt(randomInt(random, 0, 100_000))
      const includedKg = BigInt(randomInt(random, 0, 100_000))
      const distance = BigInt(randomInt(random, 0, 400_000))
      const weight = BigInt(randomInt(random, 0, 400_000))
      const configuration: DeliveryFeeConfiguration = {
        id: "01900000-0000-7000-8000-000000000301",
        currency: "NGN",
        baseFee: minorUnitsToMoney(baseMinor),
        includedKm: measureText(includedKm),
        perKmFee: minorUnitsToMoney(perKmMinor),
        includedKg: measureText(includedKg),
        perKgFee: minorUnitsToMoney(perKgMinor),
        riderShareBps: 8000,
        effectiveFrom: "2026-01-01T00:00:00.000Z",
        effectiveTo: null,
        createdAt: "2026-01-01T00:00:00.000Z",
      }
      const computed = computeDeliveryFee({
        distanceKm: measureText(distance),
        weightKg: measureText(weight),
        configuration,
      })
      const expectedExtraKm = distance > includedKm ? (distance - includedKm + 999n) / 1000n : 0n
      const expectedExtraWeight = weight > includedKg ? (weight - includedKg + 999n) / 1000n : 0n
      const expectedMinor =
        baseMinor + expectedExtraKm * perKmMinor + expectedExtraWeight * perKgMinor

      expect(computed.extraKmUnits).toBe(expectedExtraKm)
      expect(computed.extraWeightUnits).toBe(expectedExtraWeight)
      expect(computed.deliveryFeeMinor).toBe(expectedMinor)
      expect(computed.deliveryFee).toBe(minorUnitsToMoney(expectedMinor))
      expect(moneyToMinorUnits(computed.deliveryFee) ?? 0n).toBe(expectedMinor)
    }
  })

  it("rounds half-up per component and honours explicit zero and full rates", () => {
    expect(roundHalfUpDiv(0n, 10_000n)).toBe(0n)
    expect(roundHalfUpDiv(4_999n, 10_000n)).toBe(0n)
    expect(roundHalfUpDiv(5_000n, 10_000n)).toBe(1n)
    expect(roundHalfUpDiv(10_000n, 10_000n)).toBe(1n)

    const half = computeSplit({
      itemSubtotal: "0.0001",
      deliveryFee: "0.0001",
      sellerCommissionBps: 5000,
      riderShareBps: 5000,
    })
    expect(half.breakdown).toMatchObject({
      sellerCommission: "0.0001",
      sellerPayout: "0.0000",
      riderPayout: "0.0001",
      platformDeliveryMargin: "0.0000",
      platformFee: "0.0001",
      buyerPayment: "0.0002",
    })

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

    expect(computeRiderPayout({ deliveryFee: "700.0000", riderShareBps: 8000 })).toBe("560.0000")
    expect(computeRiderPayout({ deliveryFee: "0.0000", riderShareBps: 8000 })).toBe("0.0000")
    expect(computeRiderPayout({ deliveryFee: "0.0001", riderShareBps: 4999 })).toBe("0.0000")
    expect(computeRiderPayout({ deliveryFee: "0.0001", riderShareBps: 5000 })).toBe("0.0001")

    const errand = computeErrandSplitAllocation({
      deliveryFee: "700.0000",
      riderShareBps: 8000,
    })
    expect(errand).toMatchObject({
      activityId: "errands.request",
      itemSubtotal: "0.0000",
      sellerPayout: "0.0000",
      sellerCommissionBps: null,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      platformFee: "140.0000",
      buyerPayment: "700.0000",
    })
  })

  it("preserves the sum invariant and reversal symmetry across generated property ranges", () => {
    const random = mulberry32(0x031e)
    for (let index = 0; index < 300; index += 1) {
      const itemMinor = BigInt(randomInt(random, 1, 50_000_000))
      const deliveryMinor = BigInt(randomInt(random, 0, 5_000_000))
      const sellerBps = randomInt(random, 0, 10_000)
      const riderBps = randomInt(random, 0, 10_000)
      const itemSubtotal = minorUnitsToMoney(itemMinor)
      const deliveryFee = minorUnitsToMoney(deliveryMinor)

      const split = computeSplit({
        itemSubtotal,
        deliveryFee,
        sellerCommissionBps: sellerBps,
        riderShareBps: riderBps,
      })
      const expectedSellerCommission = halfUp(itemMinor * BigInt(sellerBps), EP04_BPS_DENOMINATOR)
      const expectedRiderPayout = halfUp(deliveryMinor * BigInt(riderBps), EP04_BPS_DENOMINATOR)
      const expectedPlatformDeliveryMargin = deliveryMinor - expectedRiderPayout
      const expectedPlatformFee = expectedSellerCommission + expectedPlatformDeliveryMargin
      const expectedBuyerPayment = itemMinor + deliveryMinor

      expect(split.minor.itemSubtotal).toBe(itemMinor)
      expect(split.minor.sellerCommission).toBe(expectedSellerCommission)
      expect(split.minor.sellerPayout).toBe(itemMinor - expectedSellerCommission)
      expect(split.minor.riderPayout).toBe(expectedRiderPayout)
      expect(split.minor.platformDeliveryMargin).toBe(expectedPlatformDeliveryMargin)
      expect(split.minor.platformFee).toBe(expectedPlatformFee)
      expect(split.minor.buyerPayment).toBe(expectedBuyerPayment)
      expect(split.minor.sellerPayout + split.minor.riderPayout + split.minor.platformFee).toBe(
        split.minor.buyerPayment,
      )
      expect(split.minor.buyerPayment).toBe(split.minor.itemSubtotal + split.minor.deliveryFee)
      expect(split.minor.sellerPayout >= 0n).toBe(true)
      expect(split.minor.riderPayout >= 0n).toBe(true)
      expect(split.minor.platformDeliveryMargin >= 0n).toBe(true)
      expect(split.minor.platformFee >= 0n).toBe(true)
      expect(moneyToMinorUnits(split.breakdown.buyerPayment) ?? 0n).toBe(expectedBuyerPayment)
      expect(moneyToMinorUnits(split.breakdown.platformFee) ?? 0n).toBe(expectedPlatformFee)
      expect(splitBreakdownSchema.safeParse(split.breakdown).success).toBe(true)

      const reversed = computeReleasedReversal(split.breakdown)
      expect(reversed.buyerRefund).toBe(split.breakdown.buyerPayment)
      expect(reversed.sellerPayoutReversal).toBe(split.breakdown.sellerPayout)
      expect(reversed.riderPayoutReversal).toBe(split.breakdown.riderPayout)
      expect(reversed.platformFeeReversal).toBe(split.breakdown.platformFee)
      expect(
        reversed.minor.sellerPayoutReversal +
          reversed.minor.riderPayoutReversal +
          reversed.minor.platformFeeReversal,
      ).toBe(reversed.minor.buyerRefund)

      const unreleased = computeUnreleasedFullRefund(split.breakdown)
      expect(unreleased.buyerRefund).toBe(split.breakdown.buyerPayment)
      expect(unreleased.sellerPayoutReversal).toBe("0.0000")
      expect(unreleased.riderPayoutReversal).toBe("0.0000")
      expect(unreleased.platformFeeReversal).toBe("0.0000")

      const allocation = validateOutcomeAllocation({
        currency: "NGN",
        buyerPayment: split.breakdown.buyerPayment,
        buyerRefund: "0.0000",
        sellerPayout: split.breakdown.sellerPayout,
        riderPayout: split.breakdown.riderPayout,
        platformFee: split.breakdown.platformFee,
      })
      expect(allocation.buyerPayment).toBe(split.breakdown.buyerPayment)
    }

    for (let index = 0; index < 150; index += 1) {
      const deliveryMinor = BigInt(randomInt(random, 1, 5_000_000))
      const riderBps = randomInt(random, 0, 10_000)
      const allocation = computeErrandSplitAllocation({
        deliveryFee: minorUnitsToMoney(deliveryMinor),
        riderShareBps: riderBps,
      })
      const expectedRiderPayout = halfUp(deliveryMinor * BigInt(riderBps), EP04_BPS_DENOMINATOR)
      expect(allocation.minor.riderPayout).toBe(expectedRiderPayout)
      expect(allocation.minor.platformDeliveryMargin).toBe(deliveryMinor - expectedRiderPayout)
      expect(
        allocation.minor.sellerPayout + allocation.minor.riderPayout + allocation.minor.platformFee,
      ).toBe(allocation.minor.buyerPayment)
      const reversed = computeReleasedReversal({
        itemSubtotal: allocation.itemSubtotal,
        sellerCommissionBps: 0,
        sellerCommission: allocation.sellerCommission,
        sellerPayout: allocation.sellerPayout,
        deliveryFee: allocation.deliveryFee,
        riderShareBps: allocation.riderShareBps,
        riderPayout: allocation.riderPayout,
        platformDeliveryMargin: allocation.platformDeliveryMargin,
        platformFee: allocation.platformFee,
        buyerPayment: allocation.buyerPayment,
        currency: allocation.currency,
      } satisfies SplitBreakdown)
      expect(reversed.buyerRefund).toBe(allocation.buyerPayment)
      expect(reversed.riderPayoutReversal).toBe(allocation.riderPayout)
      expect(reversed.platformFeeReversal).toBe(allocation.platformFee)
    }
  })

  it("denies missing, gapped, overlapping, expired, future, wrong-currency and malformed configuration", () => {
    const fee = fixture.deliveryFeeConfiguration
    const commissions = fixture.sellerCommissionSchedule
    const quote = (overrides: Partial<Parameters<typeof quoteDeliveryOrder>[0]>) =>
      quoteDeliveryOrder({
        itemSubtotal: "10000.0000",
        distanceKm: "3.000",
        weightKg: "5.000",
        at: "2026-03-01T00:00:00.000Z",
        feeConfigurations: [fee],
        commissionConfigurations: commissions,
        ...overrides,
      })

    expectConfigurationMissing(() => quote({ feeConfigurations: [] }))
    expectConfigurationMissing(() => quote({ commissionConfigurations: [] }))
    expectConfigurationMissing(() => quote({ at: "2025-12-31T23:59:59.999Z" }))
    expectConfigurationMissing(() => quote({ at: "not-a-date" }))
    expectConfigurationMissing(() =>
      quote({
        at: "2027-01-01T00:00:00.000Z",
        commissionConfigurations: [
          {
            ...commissions[1]!,
            effectiveFrom: "2026-01-01T00:00:00.000Z",
            effectiveTo: "2026-07-01T00:00:00.000Z",
          },
        ],
      }),
    )
    expectConfigurationMissing(() =>
      quote({
        at: "2025-12-31T23:59:59.999Z",
        feeConfigurations: [{ ...fee, effectiveFrom: "2026-01-01T00:00:00.000Z" }],
      }),
    )
    expectConfigurationMissing(() =>
      quote({
        feeConfigurations: [{ ...fee, currency: "USD" }],
        commissionConfigurations: commissions.map((row) => ({ ...row, currency: "USD" })),
      }),
    )
    expectConfigurationMissing(() =>
      quote({
        at: "2026-03-01T00:00:00.000Z",
        feeConfigurations: [
          fee,
          {
            ...fee,
            id: "01900000-0000-7000-8000-000000000302",
            effectiveFrom: "2026-02-01T00:00:00.000Z",
          },
        ],
      }),
    )
    expectConfigurationMissing(() =>
      quote({
        at: "2026-03-01T00:00:00.000Z",
        commissionConfigurations: [
          ...commissions,
          {
            ...commissions[1]!,
            id: "01900000-0000-7000-8000-000000000303",
            effectiveFrom: "2026-02-01T00:00:00.000Z",
          },
        ],
      }),
    )
    expectConfigurationMissing(() => quote({ feeConfigurations: [{ ...fee, baseFee: "-1.0000" }] }))
    expectConfigurationMissing(() =>
      quote({ feeConfigurations: [{ ...fee, riderShareBps: 10_001 }] }),
    )
    expectConfigurationMissing(() =>
      quote({ feeConfigurations: [{ ...fee, includedKm: "3.1234" }] }),
    )
    expectConfigurationMissing(() =>
      quote({ feeConfigurations: [{ ...fee, unexpected: "client-supplied" }] }),
    )
    expectConfigurationMissing(() =>
      quote({ commissionConfigurations: [{ ...commissions[0]!, sellerCommissionBps: 10_001 }] }),
    )
    expectConfigurationMissing(() =>
      computeDeliveryFee({
        distanceKm: "3.000",
        weightKg: "5.000",
        configuration: { ...fee, perKmFee: "-0.0001" },
      }),
    )

    const validSplitRates = selectSplitRates({
      activityId: "market.buy",
      currency: "NGN",
      at: "2026-03-01T00:00:00.000Z",
      feeConfigurations: [fee],
      commissionConfigurations: commissions,
    })
    expect(validSplitRates).toEqual({ sellerCommissionBps: 0, riderShareBps: 8000 })
    expect(
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: "2026-07-01T00:00:00.000Z",
        feeConfigurations: [fee],
        commissionConfigurations: commissions,
      }),
    ).toEqual({ sellerCommissionBps: 500, riderShareBps: 8000 })
    expectConfigurationMissing(() =>
      selectSplitRates({
        activityId: "market.buy",
        currency: "NGN",
        at: "2026-03-01T00:00:00.000Z",
        feeConfigurations: [fee],
        commissionConfigurations: [],
      }),
    )
    expectConfigurationMissing(() =>
      requireEffectiveDeliveryFeeConfiguration([], {
        currency: "NGN",
        at: "2026-03-01T00:00:00.000Z",
      }),
    )
    expectConfigurationMissing(() =>
      requireEffectiveSellerCommissionConfiguration([], {
        currency: "NGN",
        at: "2026-03-01T00:00:00.000Z",
      }),
    )
  })

  it("uses the configured rider share and commission rows with no implicit default", () => {
    const fee = fixture.deliveryFeeConfiguration
    const configured = quoteDeliveryOrder({
      itemSubtotal: "10000.0000",
      distanceKm: "3.000",
      weightKg: "5.000",
      at: "2026-03-01T00:00:00.000Z",
      feeConfigurations: [{ ...fee, riderShareBps: 7500 }],
      commissionConfigurations: [
        { ...fixture.sellerCommissionSchedule[0]!, sellerCommissionBps: 250 },
      ],
    })
    expect(configured.breakdown).toMatchObject({
      sellerCommissionBps: 250,
      sellerCommission: "250.0000",
      sellerPayout: "9750.0000",
      riderShareBps: 7500,
      riderPayout: "375.0000",
      platformDeliveryMargin: "125.0000",
      platformFee: "375.0000",
      buyerPayment: "10500.0000",
    })

    expect(() =>
      quoteDeliveryOrder({
        itemSubtotal: "10000.0000",
        distanceKm: "3.000",
        weightKg: "5.000",
        at: "2026-03-01T00:00:00.000Z",
        feeConfigurations: [],
        commissionConfigurations: [],
      }),
    ).toThrowError(Ep04PricingError)

    expect(() =>
      computeSplit({
        itemSubtotal: "100.0000",
        deliveryFee: "10.0000",
        sellerCommissionBps: 500,
        riderShareBps: 8000,
      }),
    ).not.toThrow()
  })
})
