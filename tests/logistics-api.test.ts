import type { FastifyReply, FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { LogisticsPoolController } from "../server/src/api/logistics-pool.controller"
import { LogisticsProviderController } from "../server/src/api/logistics-provider.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  LogisticsProviderService,
  LogisticsRequestPoolService,
} from "../server/src/modules/logistics"
import {
  ACCOUNT_ID,
  DELIVERY_ORDER_ID,
  ERRAND_ID,
  USER_ID,
  profileInput,
} from "./helpers/logistics-harness"

const NOW = "2026-12-23T00:00:00.000Z"
const LATER = "2026-12-23T01:00:00.000Z"

const profileView = {
  id: "01900000-0000-7000-8000-00000000f001",
  accountId: ACCOUNT_ID,
  displayName: "Kemi Adisa",
  serviceAreaText: "Lagos Island",
  transportType: "MOTORCYCLE" as const,
  availability: "AVAILABLE" as const,
  active: true,
  createdAt: NOW,
  updatedAt: LATER,
}

const deliveryItem = {
  id: DELIVERY_ORDER_ID,
  kind: "delivery" as const,
  pickupArea: "Lagos Storefront",
  dropoffArea: "Lagos, Lagos",
  itemSummary: "1x Indigo Basket",
  weightKg: "1.500",
  distanceKm: "5.000",
  quotedDeliveryFee: "700.0000",
  quotedRiderPayout: "560.0000",
  currency: "NGN" as const,
  expiresAt: null,
  createdAt: NOW,
}

const errandItem = {
  id: ERRAND_ID,
  kind: "errand" as const,
  pickupArea: "Lagos, Lagos",
  dropoffArea: "Abuja, FCT",
  itemSummary: "Pick up sealed documents",
  weightKg: "1.500",
  distanceKm: "5.000",
  quotedDeliveryFee: "700.0000",
  quotedRiderPayout: "560.0000",
  currency: "NGN" as const,
  expiresAt: null,
  createdAt: LATER,
}

function request(
  overrides: {
    headers?: Record<string, string>
    query?: Record<string, unknown>
    url?: string
    method?: string
    cookies?: Record<string, string>
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: overrides.headers ?? {},
    cookies: overrides.cookies ?? { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/logistics",
    method: overrides.method ?? "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function reply(): FastifyReply & { readonly headers: Record<string, string> } {
  const headers: Record<string, string> = {}
  return {
    headers,
    header(name: string, value: string) {
      headers[name.toLowerCase()] = value
      return this
    },
  } as unknown as FastifyReply & { readonly headers: Record<string, string> }
}

function providerHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "provider@example.test",
    account: { displayName: "Provider" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const provider = {
    getProfile: record("getProfile", profileView),
    createProfile: record("createProfile", profileView),
    updateProfile: record("updateProfile", { ...profileView, availability: "BUSY" }),
    updateAvailability: record("updateAvailability", { ...profileView, availability: "BUSY" }),
  } as unknown as LogisticsProviderService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new LogisticsProviderController(identity, provider, config),
    calls,
    session,
    provider,
  }
}

function poolHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "provider@example.test",
    account: { displayName: "Provider" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const pool = {
    browse: async (input: Record<string, unknown>) => {
      calls.push({ method: "browse", input })
      return {
        data: [deliveryItem, errandItem],
        page: { hasMore: false, nextCursor: null },
      }
    },
  } as unknown as LogisticsRequestPoolService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return { controller: new LogisticsPoolController(identity, pool, config), calls, session }
}

describe("logistics provider controller", () => {
  it("reads, creates, edits and updates availability with session identity and ETags", async () => {
    const h = providerHarness()
    const getReply = reply()
    const read = await h.controller.getProfile(request(), getReply)
    expect(read).toEqual(profileView)
    expect(getReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[0]).toMatchObject({
      method: "getProfile",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, context: { audience: "app" } },
    })

    const createReply = reply()
    const created = await h.controller.createProfile(
      { ...profileInput, displayName: "  Kemi Adisa  " },
      request({ method: "POST" }),
      createReply,
    )
    expect(created).toEqual(profileView)
    expect(createReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[1]).toMatchObject({
      method: "createProfile",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        ...profileInput,
        displayName: "  Kemi Adisa  ",
      },
    })

    const updateReply = reply()
    const updated = await h.controller.updateProfile(
      { ...profileInput, availability: "BUSY" },
      request({ method: "PATCH", headers: { "if-match": `"${NOW}"` } }),
      updateReply,
    )
    expect(updated.availability).toBe("BUSY")
    expect(updateReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[2]).toMatchObject({
      method: "updateProfile",
      input: { accountId: ACCOUNT_ID, availability: "BUSY", ifMatch: `"${NOW}"` },
    })

    const availabilityReply = reply()
    const availability = await h.controller.updateAvailability(
      { availability: "BUSY" },
      request({ method: "PATCH", headers: { "if-match": `"${NOW}"` } }),
      availabilityReply,
    )
    expect(availability.availability).toBe("BUSY")
    expect(availabilityReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[3]).toMatchObject({
      method: "updateAvailability",
      input: { accountId: ACCOUNT_ID, availability: "BUSY", ifMatch: `"${NOW}"` },
    })
  })

  it("returns null without an ETag when the provider has no profile", async () => {
    const h = providerHarness()
    ;(h.provider as unknown as { getProfile: () => Promise<null> }).getProfile = async () => null
    const response = reply()
    await expect(h.controller.getProfile(request(), response)).resolves.toBeNull()
    expect(response.headers.etag).toBeUndefined()
  })

  it("rejects client authority fields, unknown fields and invalid values on profile mutations", async () => {
    const h = providerHarness()
    const forbiddenFields = [
      { accountId: ACCOUNT_ID },
      { active: false },
      { kycTier: "tier_3" },
      { identityApproved: true },
      { logisticsApproved: true },
      { payoutAccountBound: true },
      { eligibility: "eligible" },
      { score: 99 },
      { radiusKm: 10 },
      { feeAmount: "1.0000" },
    ]
    for (const forbidden of forbiddenFields) {
      await expect(
        h.controller.createProfile(
          { ...profileInput, ...forbidden },
          request({ method: "POST" }),
          reply(),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
      await expect(
        h.controller.updateProfile(
          { ...profileInput, ...forbidden },
          request({ method: "PATCH" }),
          reply(),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      { displayName: "K" },
      { serviceAreaText: "L" },
      { transportType: "BIKE" },
      { availability: "ONLINE" },
      {},
    ]) {
      await expect(
        h.controller.createProfile(bad, request({ method: "POST" }), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.updateAvailability(
        { availability: "ONLINE" },
        request({ method: "PATCH" }),
        reply(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.controller.updateAvailability(
        { availability: "BUSY", accountId: ACCOUNT_ID },
        request({ method: "PATCH" }),
        reply(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)
  })

  it("requires a session and rate-limits provider writes", async () => {
    const h = providerHarness()
    await expect(
      h.controller.createProfile(profileInput, request({ method: "POST", cookies: {} }), reply()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await h.controller.createProfile(profileInput, request({ method: "POST" }), reply())
    }
    await expect(
      h.controller.createProfile(profileInput, request({ method: "POST" }), reply()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(h.calls).toHaveLength(30)
  })
})

describe("logistics pool controller", () => {
  it("parses the strict shared-pool query and forwards session identity", async () => {
    const h = poolHarness()
    const page = await h.controller.browse(
      request({
        query: { kind: "errand", cursor: "opaque", limit: "25" },
        url: "/v1/logistics/request-pool?kind=errand&cursor=opaque&limit=25",
      }),
    )
    expect(page.data.map((item) => item.kind)).toEqual(["delivery", "errand"])
    expect(page.page).toEqual({ hasMore: false, nextCursor: null })
    expect(h.calls[0]).toMatchObject({
      method: "browse",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: { audience: "app" },
        kind: "errand",
        cursor: "opaque",
        limit: 25,
      },
    })
  })

  it("rejects ranking, eligibility, distance, fee and authority fields in the query", async () => {
    const h = poolHarness()
    for (const query of [
      { kind: "parcel" },
      { score: "100" },
      { weight: "0.8" },
      { rank: "1" },
      { eligibility: "approved" },
      { radiusKm: "5" },
      { distanceKm: "5" },
      { feeAmount: "100" },
      { payoutAccountBound: "true" },
      { providerAccountId: ACCOUNT_ID },
      { limit: "0" },
      { limit: "101" },
      { cursor: "" },
    ]) {
      await expect(h.controller.browse(request({ query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(0)
  })

  it("requires a session and rate-limits pool reads", async () => {
    const h = poolHarness()
    await expect(h.controller.browse(request({ cookies: {} }))).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      statusCode: 401,
    })
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await h.controller.browse(request())
    }
    await expect(h.controller.browse(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(h.calls).toHaveLength(60)
  })
})
