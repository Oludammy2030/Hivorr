import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { FinanceSplitRefundsController } from "../server/src/api/finance-split-refunds.controller"
import type { ApiConfig } from "../server/src/config"
import type { CancellationRefundService } from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000901"
const REQUEST_ID = "01900000-0000-7000-8000-000000000902"
const REFUND_ID = "01900000-0000-7000-8000-000000000903"
const ENTRY_ID = "01900000-0000-7000-8000-000000000904"
const AT = "2026-12-24T00:00:00.000Z"

const requestView = {
  id: REQUEST_ID,
  reference: "APR-SPLITREFUND1",
  status: "pending" as const,
  settlementId: SETTLEMENT_ID,
  activityId: "market.buy" as const,
  activityRef: "01900000-0000-7000-8000-000000000701",
  currency: "NGN" as const,
  splitState: "held" as const,
  outcome: "FULL_REFUND" as const,
  buyerRefund: "25700.0000",
  sellerPayout: "0.0000",
  riderPayout: "0.0000",
  platformFee: "0.0000",
  sellerReversal: "0.0000",
  riderReversal: "0.0000",
  platformReversal: "0.0000",
  reason: "Synthetic control refund",
  requesterUserId: USER_ID,
  requesterName: "Control One",
  requesterEmail: "control1@example.test",
  createdAt: AT,
  decidedAt: null,
}

const decisionView = {
  requestId: REQUEST_ID,
  requestReference: "APR-SPLITREFUND1",
  requestStatus: "approved" as const,
  decision: "approve" as const,
  settlementId: SETTLEMENT_ID,
  activityId: "market.buy" as const,
  activityRef: "01900000-0000-7000-8000-000000000701",
  currency: "NGN" as const,
  settlementStatus: "refunded" as const,
  outcome: "FULL_REFUND" as const,
  refund: {
    id: REFUND_ID,
    settlementId: SETTLEMENT_ID,
    activityId: "market.buy" as const,
    activityRef: "01900000-0000-7000-8000-000000000701",
    currency: "NGN" as const,
    source: "DUAL_CONTROL" as const,
    splitState: "held" as const,
    outcome: "FULL_REFUND" as const,
    buyerRefund: "25700.0000",
    sellerPayout: "0.0000",
    riderPayout: "0.0000",
    platformFee: "0.0000",
    sellerReversal: "0.0000",
    riderReversal: "0.0000",
    platformReversal: "0.0000",
    refundEntryId: ENTRY_ID,
    releaseEntryId: null,
    reversalEntryId: null,
    approvalRequestId: REQUEST_ID,
    reason: "Synthetic control refund",
    createdAt: AT,
  },
}

function request(): FastifyRequest {
  return {
    audience: "control",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_control_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "corr-1",
    ip: "127.0.0.1",
    url: "/v1/control/finance/split-settlements",
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-control",
  email: "control1@example.test",
  account: { displayName: "Control One" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: Array<{ method: string; input: Record<string, unknown> }> = []
  const refunds = {
    async requestSplitRefund(input: Record<string, unknown>) {
      calls.push({ method: "requestSplitRefund", input })
      return requestView
    },
    async decideSplitRefund(input: Record<string, unknown>) {
      calls.push({ method: "decideSplitRefund", input })
      return decisionView
    },
  } as unknown as CancellationRefundService
  const controller = new FinanceSplitRefundsController(identity, refunds, config)
  return { controller, calls }
}

describe("EP-04 split refund control API", () => {
  it("validates and delegates a full refund request with session identity", async () => {
    const { controller, calls } = harness()
    const result = await controller.requestRefund(
      SETTLEMENT_ID,
      { outcome: "FULL_REFUND", reason: "Synthetic control refund" },
      request(),
    )
    expect(result).toEqual(requestView)
    expect(calls).toEqual([
      {
        method: "requestSplitRefund",
        input: {
          actor: expect.objectContaining({
            accountId: ACCOUNT_ID,
            userId: USER_ID,
            audience: "control",
            environment: "staging",
          }),
          settlementId: SETTLEMENT_ID,
          outcome: "FULL_REFUND",
          buyerRefund: undefined,
          sellerPayout: undefined,
          riderPayout: undefined,
          platformFee: undefined,
          reason: "Synthetic control refund",
        },
      },
    ])
  })

  it("accepts a partial refund amount allocation and rejects client authority fields", async () => {
    const { controller, calls } = harness()
    await controller.requestRefund(
      SETTLEMENT_ID,
      {
        outcome: "PARTIAL_REFUND",
        buyerRefund: "5700.0000",
        sellerPayout: "15000.0000",
        riderPayout: "4000.0000",
        platformFee: "1000.0000",
        reason: "Partial synthetic outcome",
      },
      request(),
    )
    expect(calls[0]?.input).toMatchObject({
      outcome: "PARTIAL_REFUND",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
    })

    await expect(
      controller.requestRefund(
        SETTLEMENT_ID,
        { outcome: "FULL_REFUND", reason: "Injected amount", buyerRefund: "1.0000" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.requestRefund(
        SETTLEMENT_ID,
        { outcome: "FULL_REFUND", reason: "Extra authority", refundAmount: "1.0000" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.requestRefund(SETTLEMENT_ID, { outcome: "FULL_REFUND", reason: "x" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.requestRefund(
        SETTLEMENT_ID,
        { outcome: "OTHER", reason: "Unknown outcome" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(calls).toHaveLength(1)
  })

  it("delegates approve/reject decisions with strict reason/decision validation", async () => {
    const { controller, calls } = harness()
    const approved = await controller.decideRefund(
      REQUEST_ID,
      { decision: "approve", reason: "Second operator verified" },
      request(),
    )
    expect(approved).toEqual(decisionView)
    expect(calls[0]).toEqual({
      method: "decideSplitRefund",
      input: expect.objectContaining({
        requestId: REQUEST_ID,
        decision: "approve",
        reason: "Second operator verified",
        actor: expect.objectContaining({ accountId: ACCOUNT_ID, userId: USER_ID }),
      }),
    })

    await expect(
      controller.decideRefund(
        REQUEST_ID,
        { decision: "approve", reason: "Extra field", actorUserId: USER_ID },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.decideRefund(REQUEST_ID, { decision: "maybe", reason: "Invalid" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.decideRefund(REQUEST_ID, { decision: "approve", reason: "no" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("rate limits repeated control refund writes per user", async () => {
    const { controller, calls } = harness()
    for (let index = 0; index < 30; index += 1) {
      await controller.requestRefund(
        SETTLEMENT_ID,
        { outcome: "FULL_REFUND", reason: "Rate limit synthetic refund" },
        request(),
      )
    }
    await expect(
      controller.requestRefund(
        SETTLEMENT_ID,
        { outcome: "FULL_REFUND", reason: "Rate limit synthetic refund" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    expect(calls).toHaveLength(30)
  })
})
