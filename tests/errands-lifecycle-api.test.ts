import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { ErrandsLifecycleController } from "../server/src/api/errands-lifecycle.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ErrandsLifecycleService } from "../server/src/modules/errands"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ERRAND_ID = "01900000-0000-7000-8000-00000000e001"
const EVENT_ID = "01900000-0000-7000-8000-00000000e003"
const NOW = "2026-12-23T00:00:00.000Z"
const AUTO_RELEASE_AT = "2026-12-25T00:00:00.000Z"

const lifecycle = {
  errandId: ERRAND_ID,
  status: "DELIVERED" as const,
  title: "Pick up sealed documents",
  pickupArea: "Lagos, Lagos",
  dropoffArea: "Abuja, FCT",
  weightKg: "1.500",
  distanceKm: "5.000",
  quotedFeeAmount: "700.0000",
  quotedRiderPayout: "560.0000",
  currency: "NGN" as const,
  refundRoute: null,
  submittedAt: NOW,
  deliveredAt: NOW,
  confirmedAt: null,
  completedAt: null,
  cancelledAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  releaseEligibility: {
    eligible: false,
    reasonCode: "AWAITING_WINDOW" as const,
    autoReleaseAt: AUTO_RELEASE_AT,
  },
  events: [
    {
      id: EVENT_ID,
      errandId: ERRAND_ID,
      status: "DELIVERED" as const,
      summary: "Errand delivered",
      occurredAt: NOW,
    },
  ],
}

function request(
  overrides: {
    readonly cookies?: Record<string, string>
    readonly headers?: Record<string, string>
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest", ...(overrides.headers ?? {}) },
    cookies: overrides.cookies ?? { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: `/v1/errands/${ERRAND_ID}/lifecycle`,
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: unknown[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_0",
    email: "requester@example.test",
    account: { displayName: "Requester" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const service = {
    async getLifecycle(input: unknown) {
      calls.push(input)
      return lifecycle
    },
  } as unknown as ErrandsLifecycleService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ErrandsLifecycleController(identity, service, config),
    calls,
    session,
  }
}

describe("errands lifecycle controller — participant lifecycle read", () => {
  it("returns the session participant lifecycle projection with session-derived identity", async () => {
    const h = harness()
    await expect(h.controller.getLifecycle(ERRAND_ID, request())).resolves.toEqual(lifecycle)
    expect(h.calls[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      errandId: ERRAND_ID,
      context: {
        audience: "app",
        environment: "staging",
        ip: "127.0.0.1",
        userAgent: "vitest",
      },
    })
    expect(h.calls[0]).not.toHaveProperty("accountIdOverride")
    expect(h.session.accountId).toBe(ACCOUNT_ID)
  })

  it("requires a session cookie and rate-limits lifecycle reads", async () => {
    const h = harness()
    await expect(
      h.controller.getLifecycle(ERRAND_ID, request({ cookies: {} })),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await expect(h.controller.getLifecycle(ERRAND_ID, request())).resolves.toEqual(lifecycle)
    }
    await expect(h.controller.getLifecycle(ERRAND_ID, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(h.calls).toHaveLength(60)
  })

  it("propagates service not-found errors and returns the projection schema shape", async () => {
    const h = harness()
    const controller = new ErrandsLifecycleController(
      { getSession: async () => h.session } as unknown as IdentityService,
      {
        async getLifecycle() {
          throw Object.assign(new Error("The errand was not found."), {
            code: "NOT_FOUND",
            statusCode: 404,
          })
        },
      } as unknown as ErrandsLifecycleService,
      { environment: "staging", logLevel: "silent" } as unknown as ApiConfig,
    )
    await expect(controller.getLifecycle(ERRAND_ID, request())).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    expect(Object.keys(lifecycle).sort()).toContain("releaseEligibility")
    expect(lifecycle).not.toHaveProperty("pickupAddress")
    expect(lifecycle).not.toHaveProperty("dropoffAddress")
    expect(lifecycle).not.toHaveProperty("requesterAccountId")
    expect(lifecycle.releaseEligibility.reasonCode).toBe("AWAITING_WINDOW")
    expect(lifecycle.events.map((event) => event.status)).toEqual(["DELIVERED"])
  })
})
