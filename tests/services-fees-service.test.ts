import { describe, expect, it } from "vitest"

import { ApiError } from "../server/src/common/errors"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext } from "../server/src/db/transaction"
import { mapServicesError } from "../server/src/modules/services/errors"
import { ServicesFeesService } from "../server/src/modules/services/fees.service"

const PROFESSIONAL_ID = "33333333-3333-4333-8333-333333333333"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const LEDGER_ENTRY_ID = "01900000-0000-7000-8000-000000000071"
const CONFIG_ID = "01900000-0000-7000-8000-000000000081"
const AT = "2026-12-20T10:00:00.000Z"

interface ConfigurationRow {
  id: string
  rate_bps: number
  currency: string
  effective_from: string | Date
  effective_to: string | Date | null
  created_at: string | Date
}

interface HarnessOptions {
  readonly configurations?: readonly ConfigurationRow[]
  readonly evaluatedAt?: string
  readonly eligibility?: {
    offer_active: boolean
    identity_approved: boolean
    trade_approved: boolean
  }
  readonly kycTier?: string | null
  readonly earningsRows?: readonly Record<string, unknown>[]
  readonly engagement?: { id: string } | null
  readonly payoutAccountBound?: boolean
  readonly hold?: string | null
  readonly configError?: Error
  readonly earningsWriteError?: Error
  readonly recordedId?: string
}

function configuration(overrides: Partial<ConfigurationRow> = {}): ConfigurationRow {
  return {
    id: CONFIG_ID,
    rate_bps: 500,
    currency: "NGN",
    effective_from: "2026-01-01T00:00:00.000Z",
    effective_to: null,
    created_at: "2025-12-20T00:00:00.000Z",
    ...overrides,
  }
}

function harness(options: HarnessOptions = {}) {
  const calls: { text: string; values: readonly unknown[] | undefined }[] = []
  const transaction: TransactionContext = {
    client: {} as TransactionContext["client"],
    async query(text: string, values?: readonly unknown[]) {
      calls.push({ text, values })
      if (text.includes("from services.fee_configurations")) {
        if (options.configError) throw options.configError
        const all = options.configurations ?? [configuration()]
        if (text.includes("now() as evaluated_at")) {
          const evaluatedAt = options.evaluatedAt ?? AT
          const at = Date.parse(evaluatedAt)
          const rows = all
            .filter((row) => {
              const from = Date.parse(String(row.effective_from))
              const to = row.effective_to === null ? null : Date.parse(String(row.effective_to))
              return from <= at && (to === null || to > at)
            })
            .map((row) => ({ ...row, evaluated_at: evaluatedAt }))
          return { rows, rowCount: rows.length } as never
        }
        if (text.includes("where id = $1::uuid")) {
          const id = values?.[0]
          const rows = all.filter((row) => row.id === id)
          return { rows, rowCount: rows.length } as never
        }
        return { rows: all, rowCount: all.length } as never
      }
      if (text.includes("profile.public_account_service_eligibility")) {
        return {
          rows: [
            options.eligibility ?? {
              offer_active: true,
              identity_approved: true,
              trade_approved: true,
            },
          ],
          rowCount: 1,
        } as never
      }
      if (text.includes("identity.public_account_kyc_tier")) {
        return {
          rows: [{ kyc_tier: options.kycTier === undefined ? "tier_1" : options.kycTier }],
          rowCount: 1,
        } as never
      }
      if (text.includes("services.record_earnings_entry")) {
        if (options.earningsWriteError) throw options.earningsWriteError
        return { rows: [{ id: options.recordedId ?? "earnings-entry-1" }], rowCount: 1 } as never
      }
      if (text.includes("from services.engagements")) {
        const row = options.engagement === undefined ? { id: ENGAGEMENT_ID } : options.engagement
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 } as never
      }
      if (text.includes("from finance.payout_accounts")) {
        return {
          rows: [{ bound: options.payoutAccountBound === true }],
          rowCount: 1,
        } as never
      }
      if (text.includes("identity.account_financial_hold")) {
        return { rows: [{ hold: options.hold ?? null }], rowCount: 1 } as never
      }
      if (text.includes("from services.earnings_entries")) {
        const rows = options.earningsRows ?? []
        return { rows, rowCount: rows.length } as never
      }
      return { rows: [], rowCount: 0 } as never
    },
    async setIdentity() {},
  }
  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: TransactionContext) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService
  return { service: new ServicesFeesService(database), calls, transaction }
}

const releaseInput = {
  professionalAccountId: PROFESSIONAL_ID,
  currency: "NGN",
  gross: "5000.0000",
  feeConfigurationId: CONFIG_ID,
  pinnedRateBps: 500,
  environment: "staging",
}

const fundingInput = { currency: "NGN" }

describe("services fees service — funding fee pin preflight", () => {
  it("resolves the single effective configuration at database time", async () => {
    const h = harness()
    const pin = await h.service.prepareFundingFeePinInTransaction(h.transaction, fundingInput)
    expect(pin).toEqual({
      feeConfigurationId: CONFIG_ID,
      rateBps: 500,
      pinnedAt: AT,
    })
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]?.text).toContain("from services.fee_configurations")
    expect(h.calls[0]?.text).toContain("now() as evaluated_at")
    expect(h.calls[0]?.values).toEqual(["NGN"])
  })

  it("denies missing, ambiguous and expired configuration at funding", async () => {
    const missing = harness({ configurations: [] })
    await expect(
      missing.service.prepareFundingFeePinInTransaction(missing.transaction, fundingInput),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    expect(missing.calls).toHaveLength(1)

    const ambiguous = harness({
      configurations: [
        configuration(),
        configuration({ id: "01900000-0000-7000-8000-000000000082", rate_bps: 800 }),
      ],
    })
    await expect(
      ambiguous.service.prepareFundingFeePinInTransaction(ambiguous.transaction, fundingInput),
    ).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
      message: expect.stringContaining("ambiguous"),
    })
    expect(ambiguous.calls).toHaveLength(1)

    const expired = harness({
      configurations: [
        configuration({ effective_from: "2025-01-01T00:00:00.000Z", effective_to: AT }),
      ],
    })
    await expect(
      expired.service.prepareFundingFeePinInTransaction(expired.transaction, fundingInput),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
  })

  it("validates currency and maps database permission errors", async () => {
    const h = harness()
    await expect(
      h.service.prepareFundingFeePinInTransaction(h.transaction, { currency: "USD" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const denied = harness({
      configError: Object.assign(new Error("permission denied"), { code: "42501" }),
    })
    await expect(
      denied.service.prepareFundingFeePinInTransaction(denied.transaction, fundingInput),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })
})

describe("services fees service — release proceeds", () => {
  it("validates the pinned configuration, checks earnings capability and computes from the pinned rate", async () => {
    const h = harness()
    const assessment = await h.service.prepareReleaseProceedsInTransaction(
      h.transaction,
      releaseInput,
    )
    expect(assessment).toMatchObject({
      feeConfigurationId: CONFIG_ID,
      rateBps: 500,
      computation: {
        gross: "5000.0000",
        fee: "250.0000",
        net: "4750.0000",
      },
    })
    expect(h.calls[0]?.text).toContain("from services.fee_configurations")
    expect(h.calls[0]?.text).toContain("where id = $1::uuid")
    expect(h.calls[0]?.text).not.toContain("effective_from <=")
    expect(h.calls[0]?.values).toEqual([CONFIG_ID])
    expect(h.calls[1]?.values).toEqual([PROFESSIONAL_ID])
    expect(h.calls[2]?.values).toEqual([PROFESSIONAL_ID])
  })

  it("computes release from the pinned rate even when the pinned configuration is no longer effective", async () => {
    const h = harness({
      configurations: [
        configuration({
          effective_from: "2025-01-01T00:00:00.000Z",
          effective_to: "2026-01-01T00:00:00.000Z",
        }),
      ],
    })
    const assessment = await h.service.prepareReleaseProceedsInTransaction(
      h.transaction,
      releaseInput,
    )
    expect(assessment).toMatchObject({
      feeConfigurationId: CONFIG_ID,
      rateBps: 500,
      computation: { fee: "250.0000", net: "4750.0000" },
    })
  })

  it("fails closed when the pinned configuration is missing, mismatched or invalid", async () => {
    const missing = harness({ configurations: [] })
    await expect(
      missing.service.prepareReleaseProceedsInTransaction(missing.transaction, releaseInput),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    expect(missing.calls).toHaveLength(1)

    const rateMismatch = harness({
      configurations: [configuration({ rate_bps: 1000 })],
    })
    await expect(
      rateMismatch.service.prepareReleaseProceedsInTransaction(
        rateMismatch.transaction,
        releaseInput,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const currencyMismatch = harness({
      configurations: [configuration({ currency: "USD" })],
    })
    await expect(
      currencyMismatch.service.prepareReleaseProceedsInTransaction(
        currencyMismatch.transaction,
        releaseInput,
      ),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })

    const invalidId = harness()
    await expect(
      invalidId.service.prepareReleaseProceedsInTransaction(invalidId.transaction, {
        ...releaseInput,
        feeConfigurationId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    expect(invalidId.calls).toHaveLength(0)

    const invalidRate = harness()
    await expect(
      invalidRate.service.prepareReleaseProceedsInTransaction(invalidRate.transaction, {
        ...releaseInput,
        pinnedRateBps: 20_000,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(invalidRate.calls).toHaveLength(0)
  })

  it("denies inactive Offer, missing verification and tier_0 professionals", async () => {
    const inactive = harness({
      eligibility: { offer_active: false, identity_approved: true, trade_approved: true },
    })
    await expect(
      inactive.service.prepareReleaseProceedsInTransaction(inactive.transaction, releaseInput),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const noIdentity = harness({
      eligibility: { offer_active: true, identity_approved: false, trade_approved: true },
    })
    await expect(
      noIdentity.service.prepareReleaseProceedsInTransaction(noIdentity.transaction, releaseInput),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const noTrade = harness({
      eligibility: { offer_active: true, identity_approved: true, trade_approved: false },
    })
    await expect(
      noTrade.service.prepareReleaseProceedsInTransaction(noTrade.transaction, releaseInput),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    for (const tier of ["tier_0", null]) {
      const tierZero = harness({ kycTier: tier })
      await expect(
        tierZero.service.prepareReleaseProceedsInTransaction(tierZero.transaction, releaseInput),
      ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })
    }
  })

  it("validates currency and gross amount", async () => {
    const h = harness()
    await expect(
      h.service.prepareReleaseProceedsInTransaction(h.transaction, {
        ...releaseInput,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.prepareReleaseProceedsInTransaction(h.transaction, {
        ...releaseInput,
        gross: "0.0000",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("maps database permission errors to forbidden", async () => {
    const denied = harness({
      configError: Object.assign(new Error("permission denied"), { code: "42501" }),
    })
    await expect(
      denied.service.prepareReleaseProceedsInTransaction(denied.transaction, releaseInput),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })
})

describe("services fees service — earnings projection and read model", () => {
  it("records the earnings projection once per release ledger entry through the narrow function", async () => {
    const h = harness({ recordedId: "earnings-entry-9" })
    const id = await h.service.recordEarningsEntryInTransaction(h.transaction, {
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      professionalAccountId: PROFESSIONAL_ID,
      ledgerEntryId: LEDGER_ENTRY_ID,
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
    })
    expect(id).toBe("earnings-entry-9")
    expect(h.calls[0]?.text).toContain("services.record_earnings_entry")
    expect(h.calls[0]?.values).toEqual([
      LEDGER_ENTRY_ID,
      ENGAGEMENT_ID,
      MILESTONE_ID,
      PROFESSIONAL_ID,
      "NGN",
      "5000.0000",
      "250.0000",
      "4750.0000",
    ])
  })

  it("maps an earnings write conflict and missing result", async () => {
    const conflict = harness({
      earningsWriteError: Object.assign(new Error("conflict"), { code: "23514" }),
    })
    await expect(
      conflict.service.recordEarningsEntryInTransaction(conflict.transaction, {
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        professionalAccountId: PROFESSIONAL_ID,
        ledgerEntryId: LEDGER_ENTRY_ID,
        currency: "NGN",
        gross: "5000.0000",
        fee: "250.0000",
        net: "4750.0000",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const empty = harness({ recordedId: "" })
    await expect(
      empty.service.recordEarningsEntryInTransaction(empty.transaction, {
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        professionalAccountId: PROFESSIONAL_ID,
        ledgerEntryId: LEDGER_ENTRY_ID,
        currency: "NGN",
        gross: "5000.0000",
        fee: "250.0000",
        net: "4750.0000",
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
  })

  it("returns only the caller's entries with a server-computed summary", async () => {
    const h = harness({
      earningsRows: [
        {
          id: "01900000-0000-7000-8000-000000000091",
          engagement_id: ENGAGEMENT_ID,
          milestone_id: MILESTONE_ID,
          professional_account_id: PROFESSIONAL_ID,
          ledger_entry_id: LEDGER_ENTRY_ID,
          currency: "NGN",
          gross_amount: "16000.0000",
          fee_amount: "800.0000",
          net_amount: "15200.0000",
          activity_id: "services.offer",
          occurred_at: "2026-12-20T10:00:00.000Z",
        },
        {
          id: "01900000-0000-7000-8000-000000000092",
          engagement_id: ENGAGEMENT_ID,
          milestone_id: "01900000-0000-7000-8000-000000000042",
          professional_account_id: PROFESSIONAL_ID,
          ledger_entry_id: "01900000-0000-7000-8000-000000000072",
          currency: "NGN",
          gross_amount: "5000.0000",
          fee_amount: "250.0000",
          net_amount: "4750.0000",
          activity_id: "services.offer",
          occurred_at: "2026-12-19T10:00:00.000Z",
        },
      ],
    })
    const view = await h.service.getEarningsView({
      accountId: PROFESSIONAL_ID,
      userId: "44444444-4444-4444-8444-444444444444",
    })
    expect(view.summary).toEqual({
      currency: "NGN",
      gross: "21000.0000",
      fee: "1050.0000",
      net: "19950.0000",
    })
    expect(view.entries).toHaveLength(2)
    expect(view.entries[0]).toMatchObject({
      id: "01900000-0000-7000-8000-000000000091",
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      ledgerEntryId: LEDGER_ENTRY_ID,
      currency: "NGN",
      gross: "16000.0000",
      fee: "800.0000",
      net: "15200.0000",
      activityId: "services.offer",
      occurredAt: "2026-12-20T10:00:00.000Z",
    })
    expect(h.calls[0]?.text).toContain("where professional_account_id = $1")
    expect(h.calls[0]?.values).toEqual([PROFESSIONAL_ID])
  })

  it("returns an NGN zero summary when the caller has no earnings", async () => {
    const h = harness({ earningsRows: [] })
    const view = await h.service.getEarningsView({
      accountId: PROFESSIONAL_ID,
      userId: "44444444-4444-4444-8444-444444444444",
    })
    expect(view).toEqual({
      summary: { currency: "NGN", gross: "0.0000", fee: "0.0000", net: "0.0000" },
      entries: [],
    })
  })

  it("returns per-engagement and per-milestone earnings only to the engagement professional", async () => {
    const h = harness({
      engagement: { id: ENGAGEMENT_ID },
      earningsRows: [
        {
          id: "01900000-0000-7000-8000-000000000091",
          engagement_id: ENGAGEMENT_ID,
          milestone_id: MILESTONE_ID,
          professional_account_id: PROFESSIONAL_ID,
          ledger_entry_id: LEDGER_ENTRY_ID,
          currency: "NGN",
          gross_amount: "5000.0000",
          fee_amount: "250.0000",
          net_amount: "4750.0000",
          activity_id: "services.offer",
          occurred_at: "2026-12-20T10:00:00.000Z",
        },
      ],
    })
    const view = await h.service.getEngagementEarnings({
      accountId: PROFESSIONAL_ID,
      userId: "44444444-4444-4444-8444-444444444444",
      engagementId: ENGAGEMENT_ID,
    })
    expect(view).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
      entries: [
        { milestoneId: MILESTONE_ID, gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
      ],
    })
    expect(h.calls[0]?.text).toContain("from services.engagements")
    expect(h.calls[0]?.text).toContain("professional_account_id = $2")
    expect(h.calls[0]?.values).toEqual([ENGAGEMENT_ID, PROFESSIONAL_ID])
    expect(h.calls[1]?.text).toContain("from services.earnings_entries")
    expect(h.calls[1]?.text).toContain("engagement_id = $1 and professional_account_id = $2")
    expect(h.calls[1]?.values).toEqual([ENGAGEMENT_ID, PROFESSIONAL_ID])

    const empty = harness({ engagement: { id: ENGAGEMENT_ID }, earningsRows: [] })
    await expect(
      empty.service.getEngagementEarnings({
        accountId: PROFESSIONAL_ID,
        userId: "44444444-4444-4444-8444-444444444444",
        engagementId: ENGAGEMENT_ID,
      }),
    ).resolves.toEqual({
      engagementId: ENGAGEMENT_ID,
      summary: { currency: "NGN", gross: "0.0000", fee: "0.0000", net: "0.0000" },
      entries: [],
    })
  })

  it("denies engagement earnings to a client, outsider or unknown engagement", async () => {
    const notOwner = harness({ engagement: null })
    await expect(
      notOwner.service.getEngagementEarnings({
        accountId: "55555555-5555-4555-8555-555555555555",
        userId: "66666666-6666-4666-8666-666666666666",
        engagementId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const invalid = harness()
    await expect(
      invalid.service.getEngagementEarnings({
        accountId: PROFESSIONAL_ID,
        userId: "44444444-4444-4444-8444-444444444444",
        engagementId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(invalid.calls).toHaveLength(0)
  })
})

describe("services fees service — withdrawal eligibility projection", () => {
  const baseInput = {
    accountId: PROFESSIONAL_ID,
    userId: "44444444-4444-4444-8444-444444444444",
    environment: "staging",
  }

  it("denies tier_0 and missing tiers before considering a destination", async () => {
    const tierZero = harness({ payoutAccountBound: false })
    await expect(
      tierZero.service.getWithdrawalEligibility({ ...baseInput, tier: "tier_0" }),
    ).resolves.toEqual({
      eligible: false,
      tier: "tier_0",
      payoutAccountRequired: true,
      reasonCode: "KYC_REQUIRED",
    })

    const missing = harness({ payoutAccountBound: true })
    await expect(
      missing.service.getWithdrawalEligibility({ ...baseInput, tier: null }),
    ).resolves.toEqual({
      eligible: false,
      tier: "tier_0",
      payoutAccountRequired: false,
      reasonCode: "KYC_REQUIRED",
    })
  })

  it("requires a verified bound payout destination for tier_1+ withdrawal", async () => {
    const unbound = harness({ payoutAccountBound: false })
    await expect(
      unbound.service.getWithdrawalEligibility({ ...baseInput, tier: "tier_1" }),
    ).resolves.toEqual({
      eligible: false,
      tier: "tier_1",
      payoutAccountRequired: true,
      reasonCode: "PAYOUT_ACCOUNT_REQUIRED",
    })
    expect(unbound.calls[0]?.text).toContain("from finance.payout_accounts")
    expect(unbound.calls[0]?.text).toContain("status = 'verified'")
    expect(unbound.calls[0]?.values).toEqual([PROFESSIONAL_ID])
    expect(unbound.calls[1]?.text).toContain("identity.account_financial_hold")

    const bound = harness({ payoutAccountBound: true })
    await expect(
      bound.service.getWithdrawalEligibility({ ...baseInput, tier: "tier_1" }),
    ).resolves.toEqual({
      eligible: true,
      tier: "tier_1",
      payoutAccountRequired: false,
      reasonCode: null,
    })

    const tierTwo = harness({ payoutAccountBound: true })
    await expect(
      tierTwo.service.getWithdrawalEligibility({ ...baseInput, tier: "tier_2" }),
    ).resolves.toMatchObject({ eligible: true, tier: "tier_2" })
  })

  it("blocks eligibility while an account financial hold is active", async () => {
    const held = harness({ payoutAccountBound: true, hold: "kyc_upgrade_required" })
    await expect(
      held.service.getWithdrawalEligibility({ ...baseInput, tier: "tier_1" }),
    ).resolves.toEqual({
      eligible: false,
      tier: "tier_1",
      payoutAccountRequired: false,
      reasonCode: "FINANCIAL_HOLD",
    })
  })
})

describe("services fees service — error mapping", () => {
  it("preserves ApiError codes", async () => {
    const error = new ApiError("CONFLICT", "conflict", 409)
    const h = harness({ configError: error })
    await expect(
      h.service.prepareReleaseProceedsInTransaction(h.transaction, releaseInput),
    ).rejects.toBe(error)
  })

  it("maps trigger fee-pin configuration failures to CONFIGURATION_MISSING and other pin guards to invalid state", () => {
    for (const marker of ["milestone_fee_config_missing", "milestone_fee_config_ambiguous"]) {
      let mapped: unknown
      try {
        mapServicesError({ code: "23514", message: `trigger: ${marker}` })
      } catch (error) {
        mapped = error
      }
      expect(mapped).toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    }
    for (const marker of [
      "milestone_fee_pin_premature",
      "milestone_fee_pin_managed",
      "milestone_fee_pin_immutable",
    ]) {
      let mapped: unknown
      try {
        mapServicesError({ code: "23514", message: `trigger: ${marker}` })
      } catch (error) {
        mapped = error
      }
      expect(mapped).toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    }
  })
})
