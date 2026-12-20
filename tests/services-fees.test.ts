import { randomUUID } from "node:crypto"

import { minorUnitsToMoney, moneyToMinorUnits } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { validateJournalEntry } from "../server/src/modules/finance/ledger"
import {
  FEE_RATE_BPS_DENOMINATOR,
  FEE_ROUNDING_POLICY,
  FeeValidationError,
  buildFeeReleasePostings,
  computeServiceFee,
  selectEffectiveFeeConfiguration,
  type FeeConfigurationInput,
} from "../server/src/modules/services/domain/fees"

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

function config(overrides: Partial<FeeConfigurationInput> = {}): FeeConfigurationInput {
  return {
    id: randomUUID(),
    rateBps: 500,
    currency: "NGN",
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: null,
    createdAt: "2025-12-20T00:00:00.000Z",
    ...overrides,
  }
}

describe("effective-dated fee configuration selection", () => {
  it("selects the row active at the instant using half-open windows", () => {
    const row = config({
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      effectiveTo: "2026-07-01T00:00:00.000Z",
    })
    expect(
      selectEffectiveFeeConfiguration([row], { currency: "NGN", at: "2026-01-01T00:00:00.000Z" }),
    ).toEqual({ status: "selected", configuration: row })
    expect(
      selectEffectiveFeeConfiguration([row], { currency: "NGN", at: "2026-06-30T23:59:59.999Z" }),
    ).toEqual({ status: "selected", configuration: row })
    expect(
      selectEffectiveFeeConfiguration([row], { currency: "NGN", at: "2026-07-01T00:00:00.000Z" }),
    ).toEqual({ status: "missing" })
  })

  it("ignores future, expired and wrong-currency rows and denies when none applies", () => {
    const future = config({ effectiveFrom: "2027-01-01T00:00:00.000Z" })
    const expired = config({
      effectiveFrom: "2025-01-01T00:00:00.000Z",
      effectiveTo: "2026-01-01T00:00:00.000Z",
    })
    const otherCurrency = config({ currency: "USD" })
    expect(
      selectEffectiveFeeConfiguration([future, expired, otherCurrency], {
        currency: "NGN",
        at: "2026-06-01T00:00:00.000Z",
      }),
    ).toEqual({ status: "missing" })
    expect(
      selectEffectiveFeeConfiguration([], { currency: "NGN", at: "2026-06-01T00:00:00.000Z" }),
    ).toEqual({ status: "missing" })
    expect(
      selectEffectiveFeeConfiguration([config()], {
        currency: "NGN",
        at: "not-a-date",
      }),
    ).toEqual({ status: "missing" })
  })

  it("denies as ambiguous when more than one configuration applies", () => {
    const first = config({ effectiveFrom: "2026-01-01T00:00:00.000Z" })
    const second = config({ effectiveFrom: "2026-03-01T00:00:00.000Z" })
    expect(
      selectEffectiveFeeConfiguration([first, second], {
        currency: "NGN",
        at: "2026-06-01T00:00:00.000Z",
      }),
    ).toEqual({ status: "ambiguous", count: 2 })
  })
})

describe("fee computation and rounding", () => {
  it("computes gross, fee and net in integer minor units", () => {
    const result = computeServiceFee({ gross: "5000.0000", rateBps: 500 })
    expect(result).toMatchObject({
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      rateBps: 500,
      roundingPolicy: FEE_ROUNDING_POLICY,
    })
    expect(FEE_ROUNDING_POLICY).toBe("half_up_minor_unit")
  })

  it("rounds exact halves up to the nearest minor unit", () => {
    // 0.0001 * 50% = 0.00005 => 0.5 minor units => half-up to 1 minor unit.
    expect(computeServiceFee({ gross: "0.0001", rateBps: 5000 })).toMatchObject({
      gross: "0.0001",
      fee: "0.0001",
      net: "0.0000",
    })
    // 0.0002 * 25% = 0.00005 => 0.5 minor units => half-up to 1, net 1.
    expect(computeServiceFee({ gross: "0.0002", rateBps: 2500 })).toMatchObject({
      gross: "0.0002",
      fee: "0.0001",
      net: "0.0001",
    })
    // 0.0003 * 50% = 1.5 minor units => half-up to 2, net 1.
    expect(computeServiceFee({ gross: "0.0003", rateBps: 5000 })).toMatchObject({
      gross: "0.0003",
      fee: "0.0002",
      net: "0.0001",
    })
    // 0.0001 * 49.99% = 0.4999 minor units => rounds down to 0.
    expect(computeServiceFee({ gross: "0.0001", rateBps: 4999 })).toMatchObject({
      gross: "0.0001",
      fee: "0.0000",
      net: "0.0001",
    })
  })

  it("represents explicit 0% and 100% configuration rows", () => {
    expect(computeServiceFee({ gross: "123.4567", rateBps: 0 })).toMatchObject({
      fee: "0.0000",
      net: "123.4567",
    })
    expect(computeServiceFee({ gross: "123.4567", rateBps: 10000 })).toMatchObject({
      fee: "123.4567",
      net: "0.0000",
    })
  })

  it("rejects invalid gross amounts and rates", () => {
    for (const gross of ["0.0000", "-1.0000", "1.00001", "01.0000", "1e3", "abc"]) {
      expect(() => computeServiceFee({ gross, rateBps: 500 })).toThrow(FeeValidationError)
    }
    for (const rateBps of [-1, 10001, 5.5, Number.NaN]) {
      expect(() => computeServiceFee({ gross: "100.0000", rateBps })).toThrow(FeeValidationError)
    }
  })

  it("keeps fee and net arithmetic exact for generated gross and rate pairs", () => {
    const random = mulberry32(0x031f)
    for (let index = 0; index < 500; index += 1) {
      const grossMinor = BigInt(randomInt(random, 1, 1_000_000_000_000))
      const rateBps = randomInt(random, 0, 10_000)
      const gross = minorUnitsToMoney(grossMinor)
      const result = computeServiceFee({ gross, rateBps })

      const expectedFee =
        (grossMinor * BigInt(rateBps) + FEE_RATE_BPS_DENOMINATOR / 2n) / FEE_RATE_BPS_DENOMINATOR
      expect(result.grossMinor).toBe(grossMinor)
      expect(result.feeMinor).toBe(expectedFee)
      expect(result.netMinor).toBe(grossMinor - expectedFee)
      expect(result.feeMinor + result.netMinor).toBe(grossMinor)
      expect(result.feeMinor >= 0n && result.feeMinor <= grossMinor).toBe(true)
      expect(moneyToMinorUnits(result.fee)).toBe(result.feeMinor)
      expect(moneyToMinorUnits(result.net)).toBe(result.netMinor)
      expect(moneyToMinorUnits(result.gross)).toBe(grossMinor)
      expect(moneyToMinorUnits(result.net) === null ? 0n : moneyToMinorUnits(result.net)).toBe(
        result.netMinor,
      )
    }
  })
})

describe("fee release postings and reversal", () => {
  const escrowAccountId = randomUUID()
  const walletAccountId = randomUUID()
  const feeRevenueAccountId = randomUUID()

  it("builds balanced three-way postings and omits zero legs", () => {
    const computation = computeServiceFee({ gross: "5000.0000", rateBps: 500 })
    const postings = buildFeeReleasePostings({
      currency: "NGN",
      computation,
      escrowAccountId,
      professionalWalletAccountId: walletAccountId,
      feeRevenueAccountId,
    })
    expect(postings).toEqual([
      {
        accountId: walletAccountId,
        direction: "debit",
        amount: "4750.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
      {
        accountId: feeRevenueAccountId,
        direction: "debit",
        amount: "250.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
      {
        accountId: escrowAccountId,
        direction: "credit",
        amount: "5000.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
    ])

    const zeroFee = buildFeeReleasePostings({
      currency: "NGN",
      computation: computeServiceFee({ gross: "5000.0000", rateBps: 0 }),
      escrowAccountId,
      professionalWalletAccountId: walletAccountId,
      feeRevenueAccountId,
    })
    expect(zeroFee).toHaveLength(2)
    expect(zeroFee.some((posting) => posting.accountId === feeRevenueAccountId)).toBe(false)

    const fullFee = buildFeeReleasePostings({
      currency: "NGN",
      computation: computeServiceFee({ gross: "5000.0000", rateBps: 10000 }),
      escrowAccountId,
      professionalWalletAccountId: walletAccountId,
      feeRevenueAccountId,
    })
    expect(fullFee).toHaveLength(2)
    expect(fullFee.some((posting) => posting.accountId === walletAccountId)).toBe(false)
  })

  it("requires a fee revenue account when the fee is positive and refuses invalid postings", () => {
    const computation = computeServiceFee({ gross: "5000.0000", rateBps: 500 })
    expect(() =>
      buildFeeReleasePostings({
        currency: "NGN",
        computation,
        escrowAccountId,
        professionalWalletAccountId: walletAccountId,
        feeRevenueAccountId: null,
      }),
    ).toThrow(FeeValidationError)
    expect(() =>
      buildFeeReleasePostings({
        currency: "NGN",
        computation: { ...computation, feeMinor: 1n, netMinor: 1n },
        escrowAccountId,
        professionalWalletAccountId: walletAccountId,
        feeRevenueAccountId,
      }),
    ).toThrow(FeeValidationError)
  })

  it("produces ledger-valid release and reversal entries that net to zero for generated values", () => {
    const random = mulberry32(0x0310)
    for (let index = 0; index < 200; index += 1) {
      const grossMinor = BigInt(randomInt(random, 1, 1_000_000_000))
      const rateBps = randomInt(random, 0, 10_000)
      const gross = minorUnitsToMoney(grossMinor)
      const computation = computeServiceFee({ gross, rateBps })
      const postings = buildFeeReleasePostings({
        currency: "NGN",
        computation,
        escrowAccountId,
        professionalWalletAccountId: walletAccountId,
        feeRevenueAccountId,
      })

      const debits = postings
        .filter((posting) => posting.direction === "debit")
        .reduce((sum, posting) => sum + (moneyToMinorUnits(posting.amount) ?? 0n), 0n)
      const credits = postings
        .filter((posting) => posting.direction === "credit")
        .reduce((sum, posting) => sum + (moneyToMinorUnits(posting.amount) ?? 0n), 0n)
      expect(debits).toBe(grossMinor)
      expect(credits).toBe(grossMinor)

      const original = validateJournalEntry({
        kind: "escrow_release",
        reference: `SVC-REL-${index}`,
        currency: "NGN",
        activityId: "services.hire",
        idempotencyKey: `services-release:${index}`,
        postings,
      })
      const reversal = validateJournalEntry(
        {
          kind: "reversal",
          reference: `REV-${index}`,
          currency: "NGN",
          activityId: "services.hire",
          reversesEntryId: randomUUID(),
          postings: original.postings.map((posting) => ({
            accountId: posting.accountId,
            direction: posting.direction === "debit" ? "credit" : "debit",
            amount: posting.amount,
            currency: posting.currency,
            activityId: posting.activityId,
          })),
        },
        {
          reversalTarget: {
            currency: "NGN",
            postings: original.postings.map((posting) => ({
              accountId: posting.accountId,
              direction: posting.direction,
              amount: posting.amount,
              currency: posting.currency,
              activityId: posting.activityId,
            })),
          },
        },
      )

      const combined = new Map<string, bigint>()
      for (const posting of [...original.postings, ...reversal.postings]) {
        const signed = posting.direction === "debit" ? posting.amountMinor : -posting.amountMinor
        combined.set(posting.accountId, (combined.get(posting.accountId) ?? 0n) + signed)
      }
      for (const balance of combined.values()) {
        expect(balance).toBe(0n)
      }
    }
  })
})
