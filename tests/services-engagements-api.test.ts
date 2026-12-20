import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { ServicesEngagementsController } from "../server/src/api/services-engagements.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesEngagementsService } from "../server/src/modules/services"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const UPDATED_AT = "2026-12-20T01:00:00.000Z"

const snapshot = {
  version: 1,
  title: "Fix leaking sink",
  description: "Kitchen sink leaks under the cabinet",
  clientAccountId: ACCOUNT_ID,
  professionalAccountId: OTHER_ACCOUNT_ID,
  jobId: "01900000-0000-7000-8000-000000000011",
  applicationId: APPLICATION_ID,
  totalAmount: "5000.0000",
  currency: "NGN",
  releaseArrangement: "milestone" as const,
  milestones: [
    {
      sequence: 1,
      title: "Fix leaking sink",
      description: null,
      amount: "5000.0000",
      currency: "NGN",
      dueAt: null,
    },
  ],
}

const engagementDetail = {
  id: ENGAGEMENT_ID,
  jobId: snapshot.jobId,
  applicationId: APPLICATION_ID,
  clientAccountId: ACCOUNT_ID,
  professionalAccountId: OTHER_ACCOUNT_ID,
  title: "Fix leaking sink",
  totalAmount: "5000.0000",
  currency: "NGN",
  releaseArrangement: "milestone" as const,
  status: "PENDING_FUNDING" as const,
  termsReference: "ep03-terms-v1:abc",
  termsVersion: 1,
  termsSnapshot: snapshot,
  completedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: UPDATED_AT,
  milestones: [
    {
      id: "01900000-0000-7000-8000-000000000041",
      engagementId: ENGAGEMENT_ID,
      sequence: 1,
      title: "Fix leaking sink",
      description: null,
      amount: "5000.0000",
      currency: "NGN",
      status: "PENDING_FUNDING" as const,
      dueAt: null,
      submittedAt: null,
      approvedAt: null,
      releasedAt: null,
      createdAt: "2026-12-20T00:00:00.000Z",
      updatedAt: UPDATED_AT,
    },
  ],
}

function request(
  overrides: {
    headers?: Record<string, string>
    url?: string
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: overrides.headers ?? {},
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/services/engagements",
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
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const engagements = {
    create: record("create", engagementDetail),
    listMine: record("listMine", [engagementDetail]),
    getDetail: record("getDetail", engagementDetail),
    cancel: record("cancel", { ...engagementDetail, status: "CANCELLED" }),
  } as unknown as ServicesEngagementsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

  return {
    controller: new ServicesEngagementsController(identity, engagements, config),
    calls,
    session,
  }
}

const createBody = {
  applicationId: APPLICATION_ID,
  releaseArrangement: "milestone",
  milestones: [{ title: "Full repair", amount: "5000.0000" }],
}

describe("services engagements controller", () => {
  it("requires a valid Idempotency-Key header before creating", async () => {
    const { controller, calls } = harness()

    await expect(controller.create(createBody, request(), reply())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(
      controller.create(createBody, request({ headers: { "idempotency-key": "short" } }), reply()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(calls).toHaveLength(0)
  })

  it("creates an engagement with session ownership, request fingerprint and ETag", async () => {
    const { controller, calls } = harness()
    const response = reply()
    const headers = { "idempotency-key": "idem-key-0000000001" }

    const view = await controller.create(createBody, request({ headers }), response)

    expect(view).toMatchObject({ id: ENGAGEMENT_ID, status: "PENDING_FUNDING" })
    expect(calls[0]?.method).toBe("create")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      applicationId: APPLICATION_ID,
      releaseArrangement: "milestone",
      milestones: [{ title: "Full repair", amount: "5000.0000" }],
      idempotencyKey: "idem-key-0000000001",
      context: {
        audience: "app",
        environment: "staging",
        correlationId: "request-1",
        ip: "127.0.0.1",
      },
    })
    expect(calls[0]?.input.requestHash).toMatch(/^[0-9a-f]{64}$/)
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)

    const again = harness()
    await again.controller.create(
      { ...createBody, milestones: [...createBody.milestones] },
      request({ headers }),
      reply(),
    )
    expect(again.calls[0]?.input.requestHash).toBe(calls[0]?.input.requestHash)
  })

  it("rejects unknown fields and client-supplied authority on hire", async () => {
    const { controller, calls } = harness()
    const headers = { "idempotency-key": "idem-key-0000000001" }

    for (const body of [
      { applicationId: APPLICATION_ID },
      { ...createBody, clientAccountId: ACCOUNT_ID },
      { ...createBody, professionalAccountId: OTHER_ACCOUNT_ID },
      { ...createBody, totalAmount: "1.0000" },
      { ...createBody, currency: "NGN" },
      { ...createBody, status: "ACTIVE" },
      { ...createBody, releaseArrangement: "hourly" },
      {
        ...createBody,
        milestones: [{ title: "Full repair", amount: "5000.0000", currency: "NGN" }],
      },
      { ...createBody, milestones: [] },
    ]) {
      await expect(controller.create(body, request({ headers }), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it("lists and reads participant engagements through the session", async () => {
    const { controller, calls } = harness()

    await controller.listMine(request({ url: "/v1/services/engagements" }))
    await controller.detail(
      ENGAGEMENT_ID,
      request({ url: `/v1/services/engagements/${ENGAGEMENT_ID}` }),
    )

    expect(calls.map((call) => call.method)).toEqual(["listMine", "getDetail"])
    expect(calls[0]?.input).toMatchObject({ accountId: ACCOUNT_ID, userId: USER_ID })
    expect(calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      id: ENGAGEMENT_ID,
    })
  })

  it("passes If-Match on cancel and returns the new ETag", async () => {
    const { controller, calls } = harness()
    const response = reply()

    const view = await controller.cancel(
      ENGAGEMENT_ID,
      request({ headers: { "if-match": `W/"${UPDATED_AT}"` } }),
      response,
    )

    expect(view).toMatchObject({ id: ENGAGEMENT_ID, status: "CANCELLED" })
    expect(calls[0]?.method).toBe("cancel")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      id: ENGAGEMENT_ID,
      ifMatch: `W/"${UPDATED_AT}"`,
    })
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("rate limits repeated engagement writes per account with Retry-After", async () => {
    const { controller, calls, session } = harness()
    const headers = { "idempotency-key": "idem-key-0000000001" }

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.create(createBody, request({ headers }), reply())
    }
    await expect(
      controller.create(createBody, request({ headers }), reply()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID

    await expect(
      controller.create(createBody, request({ headers }), reply()),
    ).resolves.toMatchObject({ id: ENGAGEMENT_ID })
    expect(calls).toHaveLength(31)
  })
})
