import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { LogisticsEarningsController } from "../server/src/api/logistics-earnings.controller"
import { MarketEarningsController } from "../server/src/api/market-earnings.controller"
import type { ApiConfig } from "../server/src/config"
import type { FinanceEarningsService } from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const ERRAND_ID = "01900000-0000-7000-8000-000000000e01"
const PAYOUT_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000901"
const LEDGER_ENTRY_ID = "01900000-0000-7000-8000-000000000902"
const REQUEST_ID = "44444444-4444-4444-8444-444444444444"
const AT = "2026-12-23T00:00:00.000Z"

const sellerView = {
  summary: { currency: "NGN", gross: "25000.0000", fee: "1250.0000", net: "23750.0000" },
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
}

const riderView = {
  summary: { currency: "NGN", gross: "700.0000", fee: "140.0000", net: "560.0000" },
  entries: [
    {
      settlementId: SETTLEMENT_ID,
      activityId: "errands.request",
      activityRef: ERRAND_ID,
      ledgerEntryId: LEDGER_ENTRY_ID,
      currency: "NGN",
      deliveryFee: "700.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      releaseTrigger: "AUTO_RELEASE_DUE",
      releasedAt: AT,
    },
  ],
}

const eligibility = {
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
}

const payout = {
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

const withdrawBody = {
  payoutAccountId: PAYOUT_ACCOUNT_ID,
  amount: "100.0000",
  currency: "NGN",
}

function request(
  overrides: {
    readonly headers?: Record<string, string>
    readonly query?: Record<string, unknown>
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: {
      "user-agent": "vitest",
      "idempotency-key": "earnings-withdraw-key-0001",
      ...(overrides.headers ?? {}),
    },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: "/v1/market/earnings",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-earnings",
  email: "seller@example.test",
  account: { displayName: "Seller" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const earnings = {
    listSellerEarnings: record("listSellerEarnings", sellerView),
    getSellerOrderEarnings: record("getSellerOrderEarnings", sellerView.entries[0]),
    getSellerWithdrawalEligibility: record("getSellerWithdrawalEligibility", eligibility),
    withdrawSellerEarnings: record("withdrawSellerEarnings", payout),
    listRiderEarnings: record("listRiderEarnings", riderView),
    getRiderActivityEarnings: record("getRiderActivityEarnings", riderView.entries[0]),
    getRiderWithdrawalEligibility: record("getRiderWithdrawalEligibility", {
      ...eligibility,
      role: "rider",
    }),
    withdrawRiderEarnings: record("withdrawRiderEarnings", payout),
  } as unknown as FinanceEarningsService
  return {
    market: new MarketEarningsController(identity, earnings, config),
    logistics: new LogisticsEarningsController(identity, earnings, config),
    calls,
  }
}

describe("EP-04-032 earnings controller contract", () => {
  it("passes strict seller earnings filters and session identity to the service", async () => {
    const h = harness()
    const result = await h.market.list(
      request({
        query: {
          from: "2026-01-01T00:00:00.000Z",
          to: "2027-01-01T00:00:00.000Z",
          before: "2026-12-23T00:00:00.000Z",
          beforeId: SETTLEMENT_ID,
          limit: "25",
        },
      }),
    )

    expect(result).toEqual(sellerView)
    expect(h.calls[0]).toEqual({
      method: "listSellerEarnings",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        from: "2026-01-01T00:00:00.000Z",
        to: "2027-01-01T00:00:00.000Z",
        before: "2026-12-23T00:00:00.000Z",
        beforeId: SETTLEMENT_ID,
        limit: 25,
      },
    })
  })

  it("rejects malformed query periods, cursor pairs and limits before calling the service", async () => {
    const h = harness()
    await expect(h.market.list(request({ query: { from: "not-a-date" } }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(
      h.market.list(request({ query: { before: "2026-12-23T00:00:00.000Z" } })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.logistics.list(
        request({
          query: {
            from: "2026-07-01T00:00:00.000Z",
            to: "2026-07-01T00:00:00.000Z",
          },
        }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(h.logistics.list(request({ query: { limit: "101" } }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(h.market.list(request({ query: { unknown: "field" } }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    expect(h.calls).toHaveLength(0)
  })

  it("returns per-order and per-activity earnings with session account only", async () => {
    const h = harness()
    await expect(h.market.detail(ORDER_ID, request())).resolves.toMatchObject({
      orderId: ORDER_ID,
    })
    expect(h.calls[0]).toEqual({
      method: "getSellerOrderEarnings",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, orderId: ORDER_ID },
    })

    await expect(h.logistics.detail(ERRAND_ID, request())).resolves.toMatchObject({
      activityId: "errands.request",
    })
    expect(h.calls[1]).toEqual({
      method: "getRiderActivityEarnings",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, activityRef: ERRAND_ID },
    })
  })

  it("returns seller and rider withdrawal eligibility projections", async () => {
    const h = harness()
    await expect(h.market.eligibility(request())).resolves.toEqual(eligibility)
    await expect(h.logistics.eligibility(request())).resolves.toMatchObject({ role: "rider" })
    expect(h.calls).toEqual([
      {
        method: "getSellerWithdrawalEligibility",
        input: { accountId: ACCOUNT_ID, userId: USER_ID },
      },
      {
        method: "getRiderWithdrawalEligibility",
        input: { accountId: ACCOUNT_ID, userId: USER_ID },
      },
    ])
  })

  it("delegates withdrawal with strict body, idempotency key and session tier", async () => {
    const h = harness()
    await expect(h.market.withdraw(withdrawBody, request())).resolves.toEqual(payout)
    expect(h.calls[0]).toMatchObject({
      method: "withdrawSellerEarnings",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        tier: "tier_1",
        payoutAccountId: PAYOUT_ACCOUNT_ID,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-withdraw-key-0001",
        context: { audience: "app", environment: "staging" },
      },
    })

    await expect(h.logistics.withdraw(withdrawBody, request())).resolves.toEqual(payout)
    expect(h.calls[1]).toMatchObject({
      method: "withdrawRiderEarnings",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        tier: "tier_1",
        payoutAccountId: PAYOUT_ACCOUNT_ID,
        amount: "100.0000",
        currency: "NGN",
        idempotencyKey: "earnings-withdraw-key-0001",
      },
    })
  })

  it("rejects missing Idempotency-Key, malformed or client-supplied financial fields", async () => {
    const h = harness()
    await expect(
      h.market.withdraw(withdrawBody, request({ headers: { "idempotency-key": "" } })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.market.withdraw({ ...withdrawBody, balance: "999999.0000" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.logistics.withdraw({ ...withdrawBody, amount: "-1.0000" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.logistics.withdraw({ ...withdrawBody, currency: "usd" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.market.withdraw({ ...withdrawBody, payoutAccountId: "not-a-uuid" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)
  })

  it("rate limits repeated earnings reads per user without spending another user's budget", async () => {
    const h = harness()
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await h.market.eligibility(request())
    }
    await expect(h.market.eligibility(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    session.accountId = "99999999-9999-4999-8999-999999999999"
    session.userId = "88888888-8888-4888-8888-888888888888"
    await expect(h.market.eligibility(request())).resolves.toEqual(eligibility)
    session.accountId = ACCOUNT_ID
    session.userId = USER_ID
  })
})
