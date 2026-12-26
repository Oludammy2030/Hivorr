import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { FinanceFeeConfigurationController } from "../server/src/api/finance-fee-configuration.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { FeeConfigService } from "../server/src/modules/market"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const NOW = "2026-12-23T00:00:00.000Z"
const LATER = "2026-12-23T00:01:00.000Z"
const FEE_ID = "01900000-0000-7000-8000-000000000501"
const COMMISSION_ID = "01900000-0000-7000-8000-000000000502"

function request(): FastifyRequest {
  return {
    audience: "control",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_control_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: "/v1/control/finance/fee-configurations",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  sessionId: "33333333-3333-4333-8333-333333333333",
  kycTier: "tier_1",
  email: "admin@example.test",
  account: { displayName: "Admin" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const fee = {
    id: FEE_ID,
    currency: "NGN" as const,
    baseFee: "500.0000",
    includedKm: "3.000",
    perKmFee: "100.0000",
    includedKg: "5.000",
    perKgFee: "50.0000",
    riderShareBps: 8000,
    effectiveFrom: NOW,
    effectiveTo: null,
    reason: "Synthetic staging schedule",
    createdBy: USER_ID,
    createdAt: NOW,
  }
  const commission = {
    id: COMMISSION_ID,
    sellerCommissionBps: 0,
    currency: "NGN" as const,
    effectiveFrom: NOW,
    effectiveTo: LATER,
    reason: "Synthetic launch zero-commission window",
    createdBy: USER_ID,
    createdAt: NOW,
  }
  const fees = {
    listConfigurations: record("listConfigurations", {
      deliveryFeeConfigurations: [fee],
      sellerCommissionConfigurations: [commission],
    }),
    createDeliveryFeeConfiguration: record("createDeliveryFeeConfiguration", fee),
    createSellerCommissionConfiguration: record("createSellerCommissionConfiguration", commission),
  } as unknown as FeeConfigService
  const controller = new FinanceFeeConfigurationController(identity, fees, config)
  return { controller, calls }
}

describe("control finance fee configuration API", () => {
  it("lists configuration history through the session identity", async () => {
    const { controller, calls } = harness()
    const result = await controller.list(request())
    expect(result).toMatchObject({
      deliveryFeeConfigurations: [{ id: FEE_ID, currency: "NGN", riderShareBps: 8000 }],
      sellerCommissionConfigurations: [{ id: COMMISSION_ID, sellerCommissionBps: 0 }],
    })
    expect(calls).toEqual([
      {
        method: "listConfigurations",
        input: { accountId: ACCOUNT_ID, userId: USER_ID },
      },
    ])
  })

  it("creates a delivery fee row with session actor and strict request fields", async () => {
    const { controller, calls } = harness()
    const result = await controller.createDeliveryFee(
      {
        baseFee: "500.0000",
        includedKm: "3.000",
        perKmFee: "100.0000",
        includedKg: "5.000",
        perKgFee: "50.0000",
        riderShareBps: 8000,
        effectiveFrom: NOW,
        effectiveTo: null,
        reason: "Synthetic staging schedule",
      },
      request(),
    )
    expect(result.id).toBe(FEE_ID)
    expect(calls[0]).toMatchObject({
      method: "createDeliveryFeeConfiguration",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        baseFee: "500.0000",
        riderShareBps: 8000,
        effectiveFrom: NOW,
        effectiveTo: null,
        reason: "Synthetic staging schedule",
        context: {
          audience: "control",
          environment: "staging",
          sessionId: "33333333-3333-4333-8333-333333333333",
        },
      },
    })
  })

  it("creates a seller commission row with session actor and reason", async () => {
    const { controller, calls } = harness()
    const result = await controller.createSellerCommission(
      {
        sellerCommissionBps: 0,
        effectiveFrom: NOW,
        effectiveTo: LATER,
        reason: "Synthetic launch zero-commission window",
      },
      request(),
    )
    expect(result.id).toBe(COMMISSION_ID)
    expect(calls[0]).toMatchObject({
      method: "createSellerCommissionConfiguration",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        sellerCommissionBps: 0,
        effectiveFrom: NOW,
        effectiveTo: LATER,
        reason: "Synthetic launch zero-commission window",
        context: {
          audience: "control",
          sessionId: "33333333-3333-4333-8333-333333333333",
        },
      },
    })
  })

  it("rejects client-supplied currency, split amounts, fees and unknown fields", async () => {
    const { controller, calls } = harness()
    const base = {
      baseFee: "500.0000",
      includedKm: "3.000",
      perKmFee: "100.0000",
      includedKg: "5.000",
      perKgFee: "50.0000",
      riderShareBps: 8000,
      effectiveFrom: NOW,
      effectiveTo: null,
      reason: "Synthetic staging schedule",
    }
    await expect(
      controller.createDeliveryFee({ ...base, currency: "USD" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, buyerPayment: "99999.0000" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, platformFee: "1.0000" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, baseFee: "-1.0000" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, riderShareBps: 10_001 }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, effectiveFrom: "not-a-date" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createDeliveryFee({ ...base, reason: "no" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createSellerCommission(
        {
          sellerCommissionBps: 10_001,
          effectiveFrom: NOW,
          reason: "Synthetic launch window",
        },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.createSellerCommission(
        {
          sellerCommissionBps: 500,
          effectiveFrom: NOW,
          effectiveTo: LATER,
          reason: "Synthetic launch window",
          split: "client-authority",
        },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(calls).toHaveLength(0)
  })
})
