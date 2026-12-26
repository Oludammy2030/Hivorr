import type { FastifyReply, FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { ErrandsController } from "../server/src/api/errands.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ErrandsService } from "../server/src/modules/errands"
import {
  ACCOUNT_ID,
  ERAND_ID,
  USER_ID,
  dropoffAddress,
  errandDraftInput,
  pickupAddress,
} from "./helpers/errands-harness"

const NOW = "2026-12-21T00:00:00.000Z"
const LATER = "2026-12-21T01:00:00.000Z"

const errandView = {
  id: ERAND_ID,
  requesterAccountId: ACCOUNT_ID,
  title: "Pick up sealed documents",
  description: "Collect the sealed envelope from reception and deliver it.",
  pickupAddress,
  dropoffAddress,
  weightKg: "1.500",
  status: "DRAFT" as const,
  quotedFeeAmount: null,
  quotedRiderPayout: null,
  distanceKm: null,
  currency: "NGN" as const,
  assignedProviderAccountId: null,
  submittedAt: null,
  completedAt: null,
  refundRoute: null,
  cancelledAt: null,
  createdAt: NOW,
  updatedAt: LATER,
}

const reviewView = {
  errandId: ERAND_ID,
  status: "DRAFT" as const,
  title: "Pick up sealed documents",
  pickupArea: "Lagos, Lagos",
  dropoffArea: "Lagos, Lagos",
  weightKg: "1.500",
  distanceKm: "5.000",
  quotedFeeAmount: "700.0000",
  quotedRiderPayout: "560.0000",
  currency: "NGN" as const,
}

const eventView = {
  id: "01900000-0000-7000-8000-00000000e003",
  errandId: ERAND_ID,
  status: "DRAFT" as const,
  summary: "Errand draft created",
  occurredAt: NOW,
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
    url: overrides.url ?? "/v1/errands",
    method: overrides.method ?? "POST",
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
    kycTier: "tier_0",
    email: "requester@example.test",
    account: { displayName: "Requester" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const errands = {
    create: record("create", errandView),
    listMine: record("listMine", {
      data: [
        {
          id: ERAND_ID,
          title: errandView.title,
          status: "DRAFT",
          pickupArea: "Lagos, Lagos",
          dropoffArea: "Lagos, Lagos",
          weightKg: "1.500",
          quotedFeeAmount: null,
          currency: "NGN",
          createdAt: NOW,
          updatedAt: LATER,
        },
      ],
      page: { hasMore: false, nextCursor: null },
    }),
    getDetail: record("getDetail", errandView),
    review: record("review", reviewView),
    updateDraft: record("updateDraft", { ...errandView, title: "Updated errand" }),
    submit: record("submit", {
      ...errandView,
      status: "SUBMITTED",
      submittedAt: LATER,
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
    }),
    cancel: record("cancel", {
      ...errandView,
      status: "CANCELLED",
      refundRoute: "FULL_REFUND",
      cancelledAt: LATER,
    }),
    confirmCompletion: record("confirmCompletion", {
      ...errandView,
      status: "COMPLETED",
      completedAt: LATER,
    }),
    listEvents: record("listEvents", [eventView]),
  } as unknown as ErrandsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ErrandsController(identity, errands, config),
    calls,
    session,
  }
}

describe("errands controller", () => {
  it("creates a draft from session identity and strict body fields only", async () => {
    const h = harness()
    const response = reply()
    const created = await h.controller.create(
      {
        ...errandDraftInput,
        pickupAddress: { ...pickupAddress, recipientName: "Amara Diallo" },
      },
      request(),
      response,
    )
    expect(created.id).toBe(ERAND_ID)
    expect(response.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[0]).toMatchObject({
      method: "create",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: { audience: "app", environment: "staging", correlationId: "request-1" },
        ...errandDraftInput,
      },
    })
  })

  it("rejects client authority/unknown fields on create and update", async () => {
    const h = harness()
    for (const forbidden of [
      { status: "SUBMITTED" },
      { requesterAccountId: ACCOUNT_ID },
      { quotedFeeAmount: "1.0000" },
      { quotedRiderPayout: "1.0000" },
      { distanceKm: "1.000" },
      { assignedProviderAccountId: ACCOUNT_ID },
      { refundRoute: "FULL_REFUND" },
      { pickupArea: "Lagos" },
      { feeAmount: "1.0000" },
      { score: 99 },
    ]) {
      await expect(
        h.controller.create({ ...errandDraftInput, ...forbidden }, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.create({ ...errandDraftInput, weightKg: "not-a-weight" }, request(), reply()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.controller.create(
        { ...errandDraftInput, pickupAddress: { ...pickupAddress, country: "Nigeria" } },
        request(),
        reply(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)

    for (const forbidden of [
      { status: "SUBMITTED" },
      { requesterAccountId: ACCOUNT_ID },
      { quotedFeeAmount: "1.0000" },
      { distanceKm: "1.000" },
      { assignedProviderAccountId: ACCOUNT_ID },
      { refundRoute: "FULL_REFUND" },
      { providerId: ACCOUNT_ID },
    ]) {
      await expect(
        h.controller.updateDraft(
          ERAND_ID,
          { title: "Valid title", ...forbidden },
          request({ method: "PATCH" }),
          reply(),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(h.calls).toHaveLength(0)
  })

  it("parses list queries strictly and returns owner summaries without address data", async () => {
    const h = harness()
    const page = await h.controller.listMine(
      request({
        method: "GET",
        query: { status: "SUBMITTED", cursor: "opaque", limit: "25" },
        url: "/v1/errands?status=SUBMITTED",
      }),
    )
    expect(page.data).toHaveLength(1)
    expect(page.data[0]).not.toHaveProperty("pickupAddress")
    expect(h.calls[0]).toMatchObject({
      method: "listMine",
      input: {
        accountId: ACCOUNT_ID,
        status: "SUBMITTED",
        cursor: "opaque",
        limit: 25,
      },
    })
    for (const query of [
      { status: "UNKNOWN" },
      { status: "SUBMITTED", score: "1" },
      { sort: "fee" },
      { requesterAccountId: ACCOUNT_ID },
      { limit: "0" },
      { limit: "101" },
    ]) {
      await expect(h.controller.listMine(request({ method: "GET", query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(1)
  })

  it("reads detail, review and events with owner identity and ETag on detail", async () => {
    const h = harness()
    const detailReply = reply()
    await expect(
      h.controller.getDetail(
        ERAND_ID,
        request({ method: "GET", url: `/v1/errands/${ERAND_ID}` }),
        detailReply,
      ),
    ).resolves.toEqual(errandView)
    expect(detailReply.headers.etag).toBe(`"${LATER}"`)
    await expect(
      h.controller.review(
        ERAND_ID,
        request({ method: "GET", url: `/v1/errands/${ERAND_ID}/review` }),
      ),
    ).resolves.toEqual(reviewView)
    await expect(
      h.controller.listEvents(
        ERAND_ID,
        request({ method: "GET", url: `/v1/errands/${ERAND_ID}/events` }),
      ),
    ).resolves.toEqual([eventView])
    expect(h.calls.map((entry) => entry.method)).toEqual(["getDetail", "review", "listEvents"])
  })

  it("passes If-Match and returns ETags for draft edit, submit, cancel and confirm", async () => {
    const h = harness()
    const updateReply = reply()
    const updated = await h.controller.updateDraft(
      ERAND_ID,
      {
        title: "Deliver sealed envelope",
        description: "Updated description",
        pickupAddress: { ...pickupAddress, city: "Abuja", state: "FCT" },
        dropoffAddress,
        weightKg: "2.250",
      },
      request({ method: "PATCH", headers: { "if-match": `"${NOW}"` } }),
      updateReply,
    )
    expect(updated.title).toBe("Updated errand")
    expect(updateReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[0]?.input).toMatchObject({
      errandId: ERAND_ID,
      title: "Deliver sealed envelope",
      ifMatch: `"${NOW}"`,
    })

    const submitReply = reply()
    const submitted = await h.controller.submit(
      ERAND_ID,
      {},
      request({ headers: { "if-match": `"${LATER}"` } }),
      submitReply,
    )
    expect(submitted.status).toBe("SUBMITTED")
    expect(submitReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[1]?.input).toMatchObject({
      errandId: ERAND_ID,
      ifMatch: `"${LATER}"`,
    })

    const cancelReply = reply()
    const cancelled = await h.controller.cancel(
      ERAND_ID,
      { reason: "Changed my mind" },
      request({ headers: { "if-match": `"${LATER}"` } }),
      cancelReply,
    )
    expect(cancelled.status).toBe("CANCELLED")
    expect(cancelReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[2]?.input).toMatchObject({
      errandId: ERAND_ID,
      reason: "Changed my mind",
      ifMatch: `"${LATER}"`,
    })

    const confirmReply = reply()
    const confirmed = await h.controller.confirmCompletion(
      ERAND_ID,
      undefined,
      request({ headers: { "if-match": `"${LATER}"` } }),
      confirmReply,
    )
    expect(confirmed.status).toBe("COMPLETED")
    expect(confirmReply.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[3]?.input).toMatchObject({
      errandId: ERAND_ID,
      ifMatch: `"${LATER}"`,
    })
  })

  it("rejects unknown fields and client refund/status/assignment authority on transitions", async () => {
    const h = harness()
    for (const bad of [{ status: "COMPLETED" }, { refundAmount: "1.0000" }]) {
      await expect(h.controller.submit(ERAND_ID, bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
      await expect(
        h.controller.confirmCompletion(ERAND_ID, bad, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      {},
      { reason: "no" },
      { reason: "x".repeat(1001) },
      { reason: "Valid reason", refundAmount: "1.0000" },
      { reason: "Valid reason", refundRoute: "FULL_REFUND" },
      { reason: "Valid reason", status: "REFUNDED" },
      { reason: "Valid reason", assignedProviderAccountId: ACCOUNT_ID },
    ]) {
      await expect(h.controller.cancel(ERAND_ID, bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(0)
  })

  it("requires a session cookie and rate-limits write requests", async () => {
    const h = harness()
    await expect(
      h.controller.create(errandDraftInput, request({ cookies: {} }), reply()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await h.controller.create(errandDraftInput, request(), reply())
    }
    await expect(h.controller.create(errandDraftInput, request(), reply())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(h.calls).toHaveLength(30)
  })
})
