import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesEscrowController } from "../server/src/api/services-escrow.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesEscrowService } from "../server/src/modules/services"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"

const statement = {
  engagementId: ENGAGEMENT_ID,
  currency: "NGN",
  escrowIn: "5000.0000",
  held: "5000.0000",
  released: "0.0000",
  refunded: "0.0000",
  platformFee: "0.0000",
  milestones: [
    {
      milestoneId: MILESTONE_ID,
      sequence: 1,
      title: "Full repair",
      amount: "5000.0000",
      currency: "NGN",
      milestoneStatus: "FUNDED",
      escrowId: "01900000-0000-7000-8000-000000000091",
      escrowState: "held",
      escrowIn: "5000.0000",
      held: "5000.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: null,
    },
  ],
}

function request(idempotencyKey: string | null = "fund-key-00000001"): FastifyRequest {
  return {
    audience: "app",
    headers: {
      "user-agent": "vitest",
      ...(idempotencyKey === null ? {} : { "idempotency-key": idempotencyKey }),
    },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: `/v1/services/engagements/${ENGAGEMENT_ID}/fund`,
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Test User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return statement
  }
  const escrow = {
    fundEngagement: record("fundEngagement"),
    releaseMilestone: record("releaseMilestone"),
    getEscrowStatement: record("getEscrowStatement"),
  } as unknown as ServicesEscrowService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

  return {
    controller: new ServicesEscrowController(identity, escrow, config),
    calls,
    session,
  }
}

describe("services escrow controller — funding, release and statement", () => {
  it("funds an engagement with a required Idempotency-Key and rejects client-supplied money fields", async () => {
    const { controller, calls } = harness()

    const view = await controller.fundEngagement(
      ENGAGEMENT_ID,
      { milestoneId: MILESTONE_ID },
      request("fund-key-00000001"),
    )
    expect(view).toMatchObject({ engagementId: ENGAGEMENT_ID, escrowIn: "5000.0000" })
    expect(calls[0]?.method).toBe("fundEngagement")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      idempotencyKey: "fund-key-00000001",
      context: { audience: "app", environment: "staging" },
    })
    expect(typeof calls[0]?.input.requestHash).toBe("string")

    await expect(controller.fundEngagement(ENGAGEMENT_ID, {}, request(null))).rejects.toMatchObject(
      { code: "VALIDATION_FAILED", statusCode: 400 },
    )
    await expect(
      controller.fundEngagement(ENGAGEMENT_ID, {}, request("short")),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    for (const bad of [
      { amount: "1.0000" },
      { currency: "USD" },
      { payerAccountId: CLIENT_ACCOUNT_ID },
      { status: "ACTIVE" },
      { escrowId: MILESTONE_ID },
      { milestoneId: MILESTONE_ID, releaseNow: true },
    ]) {
      await expect(
        controller.fundEngagement(ENGAGEMENT_ID, bad, request("fund-key-00000002")),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("releases a milestone with a required Idempotency-Key and an empty strict body", async () => {
    const { controller, calls } = harness()

    const view = await controller.releaseMilestone(
      ENGAGEMENT_ID,
      MILESTONE_ID,
      {},
      request("release-key-000001"),
    )
    expect(view).toMatchObject({ engagementId: ENGAGEMENT_ID })
    expect(calls[0]?.method).toBe("releaseMilestone")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      idempotencyKey: "release-key-000001",
    })

    await expect(
      controller.releaseMilestone(ENGAGEMENT_ID, MILESTONE_ID, {}, request(null)),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    for (const bad of [{ amount: "1.0000" }, { status: "RELEASED" }, { escrowId: MILESTONE_ID }]) {
      await expect(
        controller.releaseMilestone(
          ENGAGEMENT_ID,
          MILESTONE_ID,
          bad,
          request("release-key-000002"),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("returns the escrow statement with session identity", async () => {
    const { controller, calls } = harness()

    const view = await controller.getEscrowStatement(ENGAGEMENT_ID, request())
    expect(view).toMatchObject({ engagementId: ENGAGEMENT_ID, platformFee: "0.0000" })
    expect(calls[0]?.method).toBe("getEscrowStatement")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
    })
  })

  it("rate limits repeated escrow writes per account with Retry-After", async () => {
    const { controller, calls, session } = harness()

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.fundEngagement(ENGAGEMENT_ID, {}, request("fund-key-00000001"))
    }
    await expect(
      controller.fundEngagement(ENGAGEMENT_ID, {}, request("fund-key-00000001")),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID
    await expect(
      controller.fundEngagement(ENGAGEMENT_ID, {}, request("fund-key-00000001")),
    ).resolves.toMatchObject({ engagementId: ENGAGEMENT_ID })
    expect(calls).toHaveLength(31)
  })
})
