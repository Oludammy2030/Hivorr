import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { ServicesListingController } from "../server/src/api/services-listing.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesListingService } from "../server/src/modules/services"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
const LISTING_ID = "01900000-0000-7000-8000-000000000001"
const PROFESSION_ID = "01900000-0000-7000-8000-0000000000a1"
const UPDATED_AT = "2026-12-20T01:00:00.000Z"

const listingView = {
  id: LISTING_ID,
  professionalAccountId: ACCOUNT_ID,
  title: "Plumbing repair",
  description: "Fix a leaking sink",
  professionId: PROFESSION_ID,
  skills: ["plumbing"],
  rateAmount: "15000.0000",
  currency: "NGN",
  status: "DRAFT" as const,
  publishedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: UPDATED_AT,
}

function request(
  overrides: {
    headers?: Record<string, string>
    query?: Record<string, unknown>
    url?: string
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: overrides.headers ?? {},
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/services/listings",
    method: "POST",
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

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Test User" },
  }

  const identity = {
    getSession: async () => session,
  } as unknown as IdentityService

  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }

  const listings = {
    search: record("search", {
      data: [],
      page: { hasMore: false, nextCursor: null },
    }),
    listMine: record("listMine", [listingView]),
    getPublicDetail: record("getPublicDetail", { ...listingView, portfolio: [] }),
    create: record("create", listingView),
    update: record("update", listingView),
    publish: record("publish", { ...listingView, status: "PUBLISHED" }),
    pause: record("pause", { ...listingView, status: "PAUSED" }),
    archive: record("archive", { ...listingView, status: "ARCHIVED" }),
  } as unknown as ServicesListingService

  const config = {
    environment: "staging",
    logLevel: "silent",
  } as unknown as ApiConfig

  return {
    controller: new ServicesListingController(identity, listings, config),
    calls,
    session,
  }
}

const createBody = {
  title: "Plumbing repair",
  description: "Fix a leaking sink",
  professionId: PROFESSION_ID,
  skills: ["plumbing"],
  rateAmount: "15000.0000",
  currency: "NGN",
}

describe("services listing controller — reads and search", () => {
  it("parses the discovery query and takes the account from the session", async () => {
    const { controller, calls } = harness()

    await controller.search(
      request({
        query: {
          q: "plumbing",
          professionId: PROFESSION_ID,
          skills: "plumbing",
          limit: "25",
        },
      }),
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]?.method).toBe("search")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      context: {
        audience: "app",
        environment: "staging",
        correlationId: "request-1",
        ip: "127.0.0.1",
      },
      query: {
        q: "plumbing",
        professionId: PROFESSION_ID,
        skills: "plumbing",
        limit: 25,
      },
    })
  })

  it("rejects unknown ranking-authority query fields and invalid limits", async () => {
    const { controller, calls } = harness()

    for (const query of [
      { score: "99" },
      { weight: "1" },
      { eligibility: "true" },
      { rank: "1" },
      { limit: "0" },
      { limit: "101" },
      { professionId: "not-a-uuid" },
    ]) {
      await expect(controller.search(request({ query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it("lists the caller's listings and reads public detail with the session identity", async () => {
    const { controller, calls } = harness()

    await controller.listMine(request({ url: "/v1/services/listings/mine" }))
    await controller.publicDetail(
      LISTING_ID,
      request({ url: `/v1/services/listings/${LISTING_ID}` }),
    )

    expect(calls.map((call) => call.method)).toEqual(["listMine", "getPublicDetail"])
    expect(calls[0]?.input).toMatchObject({ accountId: ACCOUNT_ID, userId: USER_ID })
    expect(calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      id: LISTING_ID,
    })
  })
})

describe("services listing controller — mutations", () => {
  it("creates a draft with session ownership and returns an ETag", async () => {
    const { controller, calls } = harness()
    const response = reply()

    const view = await controller.create(createBody, request(), response)

    expect(view).toMatchObject({ id: LISTING_ID, status: "DRAFT" })
    expect(calls[0]?.method).toBe("create")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      title: "Plumbing repair",
      description: "Fix a leaking sink",
      professionId: PROFESSION_ID,
      skills: ["plumbing"],
      rateAmount: "15000.0000",
      currency: "NGN",
    })
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("rejects unknown body fields, client ownership and non-NGN currency", async () => {
    const { controller, calls } = harness()
    const response = reply()

    for (const body of [
      { ...createBody, professionalAccountId: ACCOUNT_ID },
      { ...createBody, status: "PUBLISHED" },
      { ...createBody, currency: "USD" },
    ]) {
      await expect(controller.create(body, request(), response)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it("passes If-Match on update and state changes and returns the new ETag", async () => {
    const { controller, calls } = harness()

    await controller.update(
      LISTING_ID,
      { title: "Emergency plumbing" },
      request({ headers: { "if-match": `W/"${UPDATED_AT}"` } }),
      reply(),
    )
    await controller.publish(
      LISTING_ID,
      request({ headers: { "if-match": `"${UPDATED_AT}"` } }),
      reply(),
    )
    await controller.pause(LISTING_ID, request({ headers: { "if-match": "*" } }), reply())
    await controller.archive(LISTING_ID, request(), reply())

    expect(calls.map((call) => call.method)).toEqual(["update", "publish", "pause", "archive"])
    for (const call of calls) {
      expect(call.input).toMatchObject({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        id: LISTING_ID,
      })
    }
    expect(calls[0]?.input.ifMatch).toBe(`W/"${UPDATED_AT}"`)
    expect(calls[1]?.input.ifMatch).toBe(`"${UPDATED_AT}"`)
    expect(calls[2]?.input.ifMatch).toBe("*")
    expect(calls[3]?.input.ifMatch).toBeUndefined()

    const updated = reply()
    await controller.update(LISTING_ID, { title: "Emergency plumbing" }, request(), updated)
    expect(updated.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("rejects unknown update fields and USD on update", async () => {
    const { controller, calls } = harness()

    for (const body of [{ status: "PUBLISHED" }, { currency: "USD" }, { rankingScore: 10 }]) {
      await expect(controller.update(LISTING_ID, body, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })
})

describe("services listing controller — rate limits", () => {
  it("rate limits repeated reads per account with Retry-After", async () => {
    const { controller, calls } = harness()

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await controller.search(request())
    }

    await expect(controller.search(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(calls).toHaveLength(60)
  })

  it("rate limits repeated writes per account and keeps another account's budget", async () => {
    const { controller, calls, session } = harness()

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.create(createBody, request(), reply())
    }

    await expect(controller.create(createBody, request(), reply())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID

    await expect(controller.create(createBody, request(), reply())).resolves.toMatchObject({
      id: LISTING_ID,
    })
    expect(calls).toHaveLength(31)
  })
})
