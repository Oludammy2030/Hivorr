import { readFileSync } from "node:fs"
import path from "node:path"

import {
  moneyToMinorUnits,
  minorUnitsToMoney,
  splitBreakdownSchema,
  type SplitBreakdown,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  EP04_AUTO_RELEASE_WINDOW_HOURS,
  EP04_AUTO_RELEASE_WINDOW_MS,
  EP04_BPS_DENOMINATOR,
  EP04_NGN_CURRENCY,
  EP04_ROUNDING_POLICY,
  EP04_SPLIT_SPEC_VERSION,
  Ep04PricingError,
  computeDeliveryFee,
  computeReleasedReversal,
  computeSplit,
  computeUnreleasedFullRefund,
  evaluatePayeeEligibility,
  evaluateReleaseTiming,
  quoteDeliveryOrder,
  roundHalfUpDiv,
  selectEffectiveDeliveryFeeConfiguration,
  selectEffectiveSellerCommissionConfiguration,
  validateOutcomeAllocation,
} from "../server/src/domain/ep04-split"

const fixturePath = path.join(process.cwd(), "tests/fixtures/ep04-split/fixtures.json")

interface MoneyCaseExpected {
  readonly deliveryFee: string
  readonly extraKmUnits: number
  readonly extraWeightUnits: number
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

interface QuoteCase {
  readonly name: string
  readonly at: string
  readonly itemSubtotal: string
  readonly distanceKm: string
  readonly weightKg: string
  readonly feeConfigurations?: readonly unknown[]
  readonly commissionConfigurations?: readonly unknown[]
  readonly expected: MoneyCaseExpected
}

interface DenialCase {
  readonly name: string
  readonly mode: string
  readonly at: string
  readonly itemSubtotal: string
  readonly distanceKm: string
  readonly weightKg: string
  readonly expectedCode: "CONFIGURATION_MISSING" | "VALIDATION_FAILED"
}

interface ReversalCase {
  readonly name: string
  readonly kind: "released_reversal" | "unreleased_full_refund"
  readonly breakdown: SplitBreakdown
  readonly expected: {
    readonly buyerRefund: string
    readonly sellerPayoutReversal: string
    readonly riderPayoutReversal: string
    readonly platformFeeReversal: string
  }
}

interface OutcomeCase {
  readonly name: string
  readonly currency: string
  readonly buyerPayment: string
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly valid: boolean
}

interface TimingCase {
  readonly name: string
  readonly deliveredAt: string | null
  readonly confirmedAt: string | null
  readonly disputeOpen: boolean
  readonly now: string
  readonly expected: {
    readonly eligible: boolean
    readonly reason: string
    readonly autoReleaseAt: string | null
  }
}

interface PayeeCase {
  readonly name: string
  readonly role: string
  readonly accountActive: boolean
  readonly activityActive: boolean
  readonly identityApproved: boolean
  readonly laneApproved: boolean
  readonly kycTier: string
  readonly payoutDestinationVerified: boolean
  readonly expected: { readonly eligible: boolean; readonly reasons: readonly string[] }
}

interface SplitFixtureFile {
  readonly version: string
  readonly specification: string
  readonly synthetic: boolean
  readonly roundingPolicy: string
  readonly currency: string
  readonly feeConfigurations: readonly Record<string, unknown>[]
  readonly commissionConfigurations: readonly Record<string, unknown>[]
  readonly cases: readonly QuoteCase[]
  readonly denials: readonly DenialCase[]
  readonly reversals: readonly ReversalCase[]
  readonly outcomes: readonly OutcomeCase[]
  readonly releaseTiming: readonly TimingCase[]
  readonly payeeEligibility: readonly PayeeCase[]
}

const fixtureFile = JSON.parse(readFileSync(fixturePath, "utf8")) as SplitFixtureFile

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

function errorCodeOf(callback: () => unknown): string | undefined {
  try {
    callback()
    return undefined
  } catch (error) {
    return error instanceof Ep04PricingError ? error.code : "UNEXPECTED_ERROR"
  }
}

function configsFor(mode: string): {
  readonly feeConfigurations: readonly unknown[]
  readonly commissionConfigurations: readonly unknown[]
} {
  const feeConfigurations = fixtureFile.feeConfigurations
  const commissionConfigurations = fixtureFile.commissionConfigurations
  switch (mode) {
    case "missingFee":
      return { feeConfigurations: [], commissionConfigurations }
    case "missingCommission":
      return { feeConfigurations, commissionConfigurations: [] }
    case "overlapFee":
      return {
        feeConfigurations: [
          ...feeConfigurations,
          {
            ...feeConfigurations[1]!,
            id: "01900000-0000-7000-8000-000000000901",
            effectiveFrom: "2026-04-15T00:00:00.000Z",
          },
        ],
        commissionConfigurations,
      }
    case "overlapCommission":
      return {
        feeConfigurations,
        commissionConfigurations: [
          ...commissionConfigurations,
          {
            ...commissionConfigurations[1]!,
            id: "01900000-0000-7000-8000-000000000902",
            effectiveFrom: "2026-04-15T00:00:00.000Z",
          },
        ],
      }
    case "wrongCurrency":
      return {
        feeConfigurations: feeConfigurations.map((row) => ({ ...row, currency: "USD" })),
        commissionConfigurations: commissionConfigurations.map((row) => ({
          ...row,
          currency: "USD",
        })),
      }
    case "gap":
    case "invalidAt":
    case "none":
      return { feeConfigurations, commissionConfigurations }
    default:
      throw new Error(`Unknown fixture denial mode: ${mode}`)
  }
}

describe("EP-04 deterministic pricing and split specification", () => {
  it("declares the approved version, rounding policy, NGN-only currency and synthetic fixtures", () => {
    expect(fixtureFile.version).toBe(EP04_SPLIT_SPEC_VERSION)
    expect(fixtureFile.synthetic).toBe(true)
    expect(fixtureFile.specification).toBe(
      "documents/Engineering-Execution/Phase-Specifications/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md",
    )
    expect(fixtureFile.roundingPolicy).toBe(EP04_ROUNDING_POLICY)
    expect(fixtureFile.currency).toBe(EP04_NGN_CURRENCY)
    expect(EP04_AUTO_RELEASE_WINDOW_HOURS).toBe(48)
    expect(EP04_AUTO_RELEASE_WINDOW_MS).toBe(48 * 60 * 60 * 1000)
  })

  for (const testCase of fixtureFile.cases) {
    it(`${testCase.name}: reproduces the D-04-05 fee and split exactly`, () => {
      const feeConfigurations = testCase.feeConfigurations ?? fixtureFile.feeConfigurations
      const commissionConfigurations =
        testCase.commissionConfigurations ?? fixtureFile.commissionConfigurations
      const quote = quoteDeliveryOrder({
        itemSubtotal: testCase.itemSubtotal,
        distanceKm: testCase.distanceKm,
        weightKg: testCase.weightKg,
        at: testCase.at,
        feeConfigurations,
        commissionConfigurations,
      })
      const expected = testCase.expected

      expect(quote.specVersion).toBe(EP04_SPLIT_SPEC_VERSION)
      expect(quote.currency).toBe("NGN")
      expect(quote.deliveryFee.deliveryFee).toBe(expected.deliveryFee)
      expect(quote.deliveryFee.extraKmUnits).toBe(BigInt(expected.extraKmUnits))
      expect(quote.deliveryFee.extraWeightUnits).toBe(BigInt(expected.extraWeightUnits))
      expect(quote.breakdown).toEqual({
        itemSubtotal: minorUnitsToMoney(moneyToMinorUnits(testCase.itemSubtotal) ?? 0n),
        sellerCommissionBps: expected.sellerCommissionBps,
        sellerCommission: expected.sellerCommission,
        sellerPayout: expected.sellerPayout,
        deliveryFee: expected.deliveryFee,
        riderShareBps: expected.riderShareBps,
        riderPayout: expected.riderPayout,
        platformDeliveryMargin: expected.platformDeliveryMargin,
        platformFee: expected.platformFee,
        buyerPayment: expected.buyerPayment,
        currency: expected.currency,
      })
      expect(quote.breakdown.platformFee).toBe(
        minorUnitsToMoney(
          quote.split.minor.sellerCommission + quote.split.minor.platformDeliveryMargin,
        ),
      )
      expect(
        quote.split.minor.sellerPayout +
          quote.split.minor.riderPayout +
          quote.split.minor.platformFee,
      ).toBe(quote.split.minor.buyerPayment)
      expect(quote.split.minor.buyerPayment).toBe(
        quote.split.minor.itemSubtotal + quote.split.minor.deliveryFee,
      )

      const repeated = quoteDeliveryOrder({
        itemSubtotal: testCase.itemSubtotal,
        distanceKm: testCase.distanceKm,
        weightKg: testCase.weightKg,
        at: testCase.at,
        feeConfigurations,
        commissionConfigurations,
      })
      expect(repeated).toEqual(quote)
    })
  }

  for (const denial of fixtureFile.denials) {
    it(`${denial.name}: fails closed with ${denial.expectedCode}`, () => {
      const { feeConfigurations, commissionConfigurations } = configsFor(denial.mode)
      expect(
        errorCodeOf(() =>
          quoteDeliveryOrder({
            itemSubtotal: denial.itemSubtotal,
            distanceKm: denial.distanceKm,
            weightKg: denial.weightKg,
            at: denial.at,
            feeConfigurations,
            commissionConfigurations,
          }),
        ),
      ).toBe(denial.expectedCode)
    })
  }

  it("uses half-open effective windows and reports invalid configuration rows fail-closed", () => {
    expect(
      selectEffectiveDeliveryFeeConfiguration(fixtureFile.feeConfigurations, {
        currency: "NGN",
        at: "2026-01-01T00:00:00.000Z",
      }),
    ).toMatchObject({ status: "selected" })
    expect(
      selectEffectiveDeliveryFeeConfiguration(fixtureFile.feeConfigurations, {
        currency: "NGN",
        at: "2026-04-01T00:00:00.000Z",
      }),
    ).toMatchObject({
      status: "selected",
      configuration: { id: "01900000-0000-7000-8000-000000000102" },
    })
    expect(
      selectEffectiveSellerCommissionConfiguration(fixtureFile.commissionConfigurations, {
        currency: "NGN",
        at: "2026-02-15T00:00:00.000Z",
      }),
    ).toMatchObject({
      status: "selected",
      configuration: { sellerCommissionBps: 0 },
    })
    expect(
      selectEffectiveSellerCommissionConfiguration(fixtureFile.commissionConfigurations, {
        currency: "NGN",
        at: "2026-05-01T00:00:00.000Z",
      }),
    ).toMatchObject({
      status: "selected",
      configuration: { sellerCommissionBps: 500 },
    })
    expect(
      selectEffectiveDeliveryFeeConfiguration(
        [{ ...fixtureFile.feeConfigurations[0]!, unexpected: true }],
        { currency: "NGN", at: "2026-02-15T00:00:00.000Z" },
      ),
    ).toEqual({ status: "invalid", count: 1 })
    expect(
      selectEffectiveDeliveryFeeConfiguration(
        [{ ...fixtureFile.feeConfigurations[0]!, currency: "USD" }],
        { currency: "NGN", at: "2026-02-15T00:00:00.000Z" },
      ),
    ).toEqual({ status: "invalid", count: 1 })
    expect(
      selectEffectiveDeliveryFeeConfiguration(fixtureFile.feeConfigurations, {
        currency: "USD",
        at: "2026-02-15T00:00:00.000Z",
      }),
    ).toEqual({ status: "missing" })
  })

  for (const reversal of fixtureFile.reversals) {
    it(`${reversal.name}: mirrors the approved split legs`, () => {
      const breakdown = splitBreakdownSchema.parse(reversal.breakdown)
      const legs =
        reversal.kind === "released_reversal"
          ? computeReleasedReversal(breakdown)
          : computeUnreleasedFullRefund(breakdown)
      expect({
        buyerRefund: legs.buyerRefund,
        sellerPayoutReversal: legs.sellerPayoutReversal,
        riderPayoutReversal: legs.riderPayoutReversal,
        platformFeeReversal: legs.platformFeeReversal,
      }).toEqual(reversal.expected)
      expect(
        legs.minor.buyerRefund ===
          legs.minor.sellerPayoutReversal +
            legs.minor.riderPayoutReversal +
            legs.minor.platformFeeReversal,
      ).toBe(reversal.kind === "released_reversal")
    })
  }

  for (const outcome of fixtureFile.outcomes) {
    it(`${outcome.name}: validates conservation ${outcome.valid ? "success" : "failure"}`, () => {
      const run = () =>
        validateOutcomeAllocation({
          currency: outcome.currency,
          buyerPayment: outcome.buyerPayment,
          buyerRefund: outcome.buyerRefund,
          sellerPayout: outcome.sellerPayout,
          riderPayout: outcome.riderPayout,
          platformFee: outcome.platformFee,
        })
      if (outcome.valid) {
        const allocation = run()
        expect(
          allocation.minor.buyerRefund +
            allocation.minor.sellerPayout +
            allocation.minor.riderPayout +
            allocation.minor.platformFee,
        ).toBe(allocation.minor.buyerPayment)
        expect(allocation.currency).toBe("NGN")
      } else {
        expect(errorCodeOf(run)).toBe("VALIDATION_FAILED")
      }
    })
  }

  for (const timing of fixtureFile.releaseTiming) {
    it(`${timing.name}: evaluates D-04-06 release timing`, () => {
      const decision = evaluateReleaseTiming({
        deliveredAt: timing.deliveredAt,
        confirmedAt: timing.confirmedAt,
        disputeOpen: timing.disputeOpen,
        now: timing.now,
      })
      expect(decision).toEqual(timing.expected)
    })
  }

  for (const payee of fixtureFile.payeeEligibility) {
    it(`${payee.name}: evaluates D-04-05/07 payee eligibility`, () => {
      const decision = evaluatePayeeEligibility({
        role: payee.role,
        accountActive: payee.accountActive,
        activityActive: payee.activityActive,
        identityApproved: payee.identityApproved,
        laneApproved: payee.laneApproved,
        kycTier: payee.kycTier,
        payoutDestinationVerified: payee.payoutDestinationVerified,
      })
      expect({ eligible: decision.eligible, reasons: decision.reasons }).toEqual(payee.expected)
    })
  }

  it("rounds half up per component with integer arithmetic and rejects invalid divisions", () => {
    expect(roundHalfUpDiv(0n, 2n)).toBe(0n)
    expect(roundHalfUpDiv(1n, 2n)).toBe(1n)
    expect(roundHalfUpDiv(3n, 2n)).toBe(2n)
    expect(roundHalfUpDiv(5n, 10n)).toBe(1n)
    expect(roundHalfUpDiv(4n, 10n)).toBe(0n)
    expect(EP04_BPS_DENOMINATOR).toBe(10_000n)
    expect(errorCodeOf(() => roundHalfUpDiv(1n, 0n))).toBe("VALIDATION_FAILED")
    expect(errorCodeOf(() => roundHalfUpDiv(-1n, 2n))).toBe("VALIDATION_FAILED")
  })

  it("computes the delivery fee ceiling from integer measure units", () => {
    const feeConfiguration = fixtureFile.feeConfigurations[1]!
    const boundary = computeDeliveryFee({
      distanceKm: "3.000",
      weightKg: "5.000",
      configuration: boundaryConfig(feeConfiguration),
    })
    expect(boundary.deliveryFee).toBe("500.0000")
    expect(boundary.extraKmUnits).toBe(0n)
    expect(boundary.extraWeightUnits).toBe(0n)

    const justOver = computeDeliveryFee({
      distanceKm: "3.001",
      weightKg: "5.001",
      configuration: boundaryConfig(feeConfiguration),
    })
    expect(justOver.deliveryFee).toBe("650.0000")
    expect(justOver.extraKmUnits).toBe(1n)
    expect(justOver.extraWeightUnits).toBe(1n)

    const excessFraction = computeDeliveryFee({
      distanceKm: "4.500",
      weightKg: "6.200",
      configuration: boundaryConfig(feeConfiguration),
    })
    expect(excessFraction.deliveryFee).toBe("800.0000")
    expect(excessFraction.extraKmUnits).toBe(2n)
    expect(excessFraction.extraWeightUnits).toBe(2n)

    const belowIncluded = computeDeliveryFee({
      distanceKm: "1.000",
      weightKg: "2.000",
      configuration: boundaryConfig(feeConfiguration),
    })
    expect(belowIncluded.deliveryFee).toBe("500.0000")
    expect(belowIncluded.extraKmUnits).toBe(0n)
    expect(belowIncluded.extraWeightUnits).toBe(0n)
  })

  it("keeps the split invariant, conservation and reversal symmetry for generated values", () => {
    const random = mulberry32(0x04f3)
    for (let index = 0; index < 300; index += 1) {
      const itemSubtotalMinor = BigInt(randomInt(random, 1, 1_000_000_000))
      const deliveryFeeMinor = BigInt(randomInt(random, 0, 1_000_000_000))
      const sellerCommissionBps = randomInt(random, 0, 10_000)
      const riderShareBps = randomInt(random, 0, 10_000)
      const split = computeSplit({
        itemSubtotal: minorUnitsToMoney(itemSubtotalMinor),
        deliveryFee: minorUnitsToMoney(deliveryFeeMinor),
        sellerCommissionBps,
        riderShareBps,
      })

      expect(split.minor.itemSubtotal).toBe(itemSubtotalMinor)
      expect(split.minor.deliveryFee).toBe(deliveryFeeMinor)
      expect(split.minor.buyerPayment).toBe(itemSubtotalMinor + deliveryFeeMinor)
      expect(split.minor.sellerCommission).toBe(
        roundHalfUpDiv(itemSubtotalMinor * BigInt(sellerCommissionBps), 10_000n),
      )
      expect(split.minor.riderPayout).toBe(
        roundHalfUpDiv(deliveryFeeMinor * BigInt(riderShareBps), 10_000n),
      )
      expect(split.minor.sellerPayout).toBe(itemSubtotalMinor - split.minor.sellerCommission)
      expect(split.minor.platformDeliveryMargin).toBe(deliveryFeeMinor - split.minor.riderPayout)
      expect(split.minor.platformFee).toBe(
        split.minor.sellerCommission + split.minor.platformDeliveryMargin,
      )
      expect(split.minor.sellerPayout + split.minor.riderPayout + split.minor.platformFee).toBe(
        split.minor.buyerPayment,
      )
      expect(split.minor.sellerPayout >= 0n).toBe(true)
      expect(split.minor.riderPayout >= 0n).toBe(true)
      expect(split.minor.platformDeliveryMargin >= 0n).toBe(true)

      const reversal = computeReleasedReversal(split.breakdown)
      expect(reversal.minor.sellerPayoutReversal).toBe(split.minor.sellerPayout)
      expect(reversal.minor.riderPayoutReversal).toBe(split.minor.riderPayout)
      expect(reversal.minor.platformFeeReversal).toBe(split.minor.platformFee)
      expect(reversal.minor.buyerRefund).toBe(split.minor.buyerPayment)
      expect(
        reversal.minor.sellerPayoutReversal +
          reversal.minor.riderPayoutReversal +
          reversal.minor.platformFeeReversal,
      ).toBe(reversal.minor.buyerRefund)

      const unreleased = computeUnreleasedFullRefund(split.breakdown)
      expect(unreleased.minor.buyerRefund).toBe(split.minor.buyerPayment)
      expect(unreleased.minor.sellerPayoutReversal).toBe(0n)
      expect(unreleased.minor.riderPayoutReversal).toBe(0n)
      expect(unreleased.minor.platformFeeReversal).toBe(0n)
    }
  })

  it("computes delivery fee formula for generated distance and weight values", () => {
    const random = mulberry32(0x04f4)
    const feeConfiguration = boundaryConfig(fixtureFile.feeConfigurations[1]!)
    for (let index = 0; index < 200; index += 1) {
      const includedKm = randomInt(random, 0, 20)
      const includedKg = randomInt(random, 0, 20)
      const distanceThousandths = randomInt(random, 0, 50_000)
      const weightThousandths = randomInt(random, 0, 50_000)
      const configuration = {
        ...feeConfiguration,
        includedKm: `${includedKm}.000`,
        includedKg: `${includedKg}.000`,
      }
      const distanceKm = `${Math.floor(distanceThousandths / 1000)}.${String(distanceThousandths % 1000).padStart(3, "0")}`
      const weightKg = `${Math.floor(weightThousandths / 1000)}.${String(weightThousandths % 1000).padStart(3, "0")}`
      const fee = computeDeliveryFee({ distanceKm, weightKg, configuration })

      const excessKm =
        distanceThousandths > includedKm * 1000
          ? BigInt(Math.ceil((distanceThousandths - includedKm * 1000) / 1000))
          : 0n
      const excessKg =
        weightThousandths > includedKg * 1000
          ? BigInt(Math.ceil((weightThousandths - includedKg * 1000) / 1000))
          : 0n
      const expected =
        5000000n +
        excessKm * (moneyToMinorUnits(String(configuration.perKmFee)) ?? 0n) +
        excessKg * (moneyToMinorUnits(String(configuration.perKgFee)) ?? 0n)
      expect(fee.extraKmUnits).toBe(excessKm)
      expect(fee.extraWeightUnits).toBe(excessKg)
      expect(fee.deliveryFeeMinor).toBe(expected)
      expect(moneyToMinorUnits(fee.deliveryFee)).toBe(expected)
    }
  })

  it("rejects invalid inputs, invalid payee roles and client authority fields", () => {
    const breakdown = fixtureFile.reversals[0]!.breakdown
    expect(
      errorCodeOf(() =>
        computeSplit({
          itemSubtotal: "0.0000",
          deliveryFee: "500.0000",
          sellerCommissionBps: 500,
          riderShareBps: 8000,
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        computeSplit({
          itemSubtotal: "100.0000",
          deliveryFee: "500.0000",
          sellerCommissionBps: 10001,
          riderShareBps: 8000,
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        computeSplit({
          itemSubtotal: "100.0000",
          deliveryFee: "-1.0000",
          sellerCommissionBps: 500,
          riderShareBps: 8000,
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        validateOutcomeAllocation({
          currency: "USD",
          buyerPayment: breakdown.buyerPayment,
          buyerRefund: breakdown.buyerPayment,
          sellerPayout: "0.0000",
          riderPayout: "0.0000",
          platformFee: "0.0000",
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        evaluatePayeeEligibility({
          role: "buyer",
          accountActive: true,
          activityActive: true,
          identityApproved: true,
          laneApproved: true,
          kycTier: "tier_1",
          payoutDestinationVerified: true,
        }),
      ),
    ).toBe("VALIDATION_FAILED")
    expect(
      errorCodeOf(() =>
        quoteDeliveryOrder({
          itemSubtotal: "100.0000",
          distanceKm: "1.000",
          weightKg: "1.000",
          at: "2026-05-01T00:00:00.000Z",
          feeConfigurations: fixtureFile.feeConfigurations,
          commissionConfigurations: fixtureFile.commissionConfigurations,
          sellerFeeBps: 500,
        } as unknown as Parameters<typeof quoteDeliveryOrder>[0]),
      ),
    ).toBe("VALIDATION_FAILED")
  })

  it("keeps the pure engines free of I/O, clocks, randomness, AI or module imports", () => {
    for (const file of ["server/src/domain/ep04-split.ts", "server/src/domain/ep04-dispatch.ts"]) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8")
      expect(source, file).not.toMatch(/Date\.now\s*\(|Math\.random\s*\(|performance\.now\s*\(/)
      expect(source, file).not.toMatch(/\bfetch\s*\(|node:|from\s+["']pg["']|@nestjs/)
      expect(source, file).not.toMatch(/openai|anthropic|@hivorr\/server|modules\//)
    }
  })
})

function boundaryConfig(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    currency: row.currency as "NGN",
    baseFee: String(row.baseFee),
    includedKm: String(row.includedKm),
    perKmFee: String(row.perKmFee),
    includedKg: String(row.includedKg),
    perKgFee: String(row.perKgFee),
    riderShareBps: Number(row.riderShareBps),
    effectiveFrom: String(row.effectiveFrom),
    effectiveTo: row.effectiveTo === null ? null : String(row.effectiveTo),
    createdAt: String(row.createdAt),
  }
}
