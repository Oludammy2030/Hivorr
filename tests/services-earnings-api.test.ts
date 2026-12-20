import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesEarningsController } from "../server/src/api/services-earnings.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesFeesService } from "../server/src/modules/services"

const ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const USER_ID = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"

const view = {
  summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
  entries: [
    {
      id: "01900000-0000-7000-8000-000000000091",
      engagementId: "01900000-0000-7000-8000-000000000031",
      milestoneId: "01900000-0000-7000-8000-000000000041",
      ledgerEntryId: "01900000-0000-7000-8000-000000000071",
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      activityId: "services.offer",
      occurredAt: "2026-12-20T10:00:00.000Z",
    },
  ],
}

function request(): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: "/v1/services/earnings",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const engagementView = {
  engagementId: "01900000-0000-7000-8000-000000000031",
  summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
  entries: view.entries,
}

const eligibility = {
  eligible: true,
  tier: "tier_1",
  payoutAccountRequired: false,
  reasonCode: null,
}

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "pro@example.test",
    account: { displayName: "Pro" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const fees = {
    getEarningsView: record("getEarningsView", view),
    getEngagementEarnings: record("getEngagementEarnings", engagementView),
    getWithdrawalEligibility: record("getWithdrawalEligibility", eligibility),
  } as unknown as ServicesFeesService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ServicesEarningsController(identity, fees, config),
    calls,
    session,
  }
}

describe("services earnings controller", () => {
  it("returns the caller's earnings view with session identity", async () => {
    const { controller, calls } = harness()
    const result = await controller.getEarnings(request())
    expect(result).toEqual(view)
    expect(calls[0]).toEqual({
      method: "getEarningsView",
      input: { accountId: ACCOUNT_ID, userId: USER_ID },
    })
  })

  it("returns per-engagement earnings with session identity", async () => {
    const { controller, calls } = harness()
    const result = await controller.getEngagementEarnings(engagementView.engagementId, request())
    expect(result).toEqual(engagementView)
    expect(calls[0]).toEqual({
      method: "getEngagementEarnings",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        engagementId: engagementView.engagementId,
      },
    })
  })

  it("returns the withdrawal eligibility projection with session tier and environment", async () => {
    const { controller, calls } = harness()
    const result = await controller.getWithdrawalEligibility(request())
    expect(result).toEqual(eligibility)
    expect(calls[0]).toEqual({
      method: "getWithdrawalEligibility",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        tier: "tier_1",
        environment: "staging",
      },
    })
  })

  it("rate limits repeated reads per user with Retry-After", async () => {
    const { controller, calls, session } = harness()
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await controller.getEarnings(request())
    }
    await expect(controller.getEarnings(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(calls).toHaveLength(60)

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID
    await expect(controller.getEarnings(request())).resolves.toEqual(view)
    expect(calls).toHaveLength(61)
    expect(calls[60]).toEqual({
      method: "getEarningsView",
      input: { accountId: OTHER_ACCOUNT_ID, userId: OTHER_USER_ID },
    })
  })
})
