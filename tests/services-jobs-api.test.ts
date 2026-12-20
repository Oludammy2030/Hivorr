import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { ServicesApplicationsController } from "../server/src/api/services-applications.controller"
import { ServicesJobsController } from "../server/src/api/services-jobs.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  ServicesApplicationsService,
  ServicesJobsService,
} from "../server/src/modules/services"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const PROFESSION_ID = "01900000-0000-7000-8000-0000000000a1"
const BUSINESS_ID = "01900000-0000-7000-8000-0000000000b1"
const UPDATED_AT = "2026-12-20T01:00:00.000Z"

const jobView = {
  id: JOB_ID,
  clientAccountId: ACCOUNT_ID,
  businessId: null,
  title: "Fix leaking sink",
  description: "Kitchen sink leaks under the cabinet",
  professionId: PROFESSION_ID,
  budgetAmount: "5000.0000",
  currency: "NGN",
  locationText: "Lagos",
  status: "DRAFT" as const,
  publishedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: UPDATED_AT,
}

const applicationView = {
  id: APPLICATION_ID,
  jobId: JOB_ID,
  professionalAccountId: ACCOUNT_ID,
  coverNote: "I can fix this today",
  proposedAmount: null,
  currency: null,
  status: "DRAFT" as const,
  submittedAt: null,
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
    url: overrides.url ?? "/v1/services/jobs",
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
  const jobs = {
    search: record("search", { data: [], page: { hasMore: false, nextCursor: null } }),
    listMine: record("listMine", [jobView]),
    getDetail: record("getDetail", jobView),
    create: record("create", jobView),
    update: record("update", jobView),
    publish: record("publish", { ...jobView, status: "OPEN" }),
    pause: record("pause", { ...jobView, status: "PAUSED" }),
    resume: record("resume", { ...jobView, status: "OPEN" }),
    close: record("close", { ...jobView, status: "CLOSED" }),
    cancel: record("cancel", { ...jobView, status: "CANCELLED" }),
  } as unknown as ServicesJobsService
  const applications = {
    listForJob: record("listForJob", [applicationView]),
    getForJob: record("getForJob", applicationView),
    decide: record("decide", { ...applicationView, status: "SHORTLISTED" }),
    create: record("create", applicationView),
    listMine: record("listMine", [applicationView]),
    getOwn: record("getOwn", applicationView),
    update: record("update", applicationView),
    submit: record("submit", { ...applicationView, status: "SUBMITTED" }),
    withdraw: record("withdraw", { ...applicationView, status: "WITHDRAWN" }),
  } as unknown as ServicesApplicationsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

  return {
    jobsController: new ServicesJobsController(identity, jobs, applications, config),
    applicationsController: new ServicesApplicationsController(identity, applications, config),
    calls,
    session,
  }
}

const createJobBody = {
  title: "Fix leaking sink",
  description: "Kitchen sink leaks under the cabinet",
  professionId: PROFESSION_ID,
  budgetAmount: "5000.0000",
  currency: "NGN",
  locationText: "Lagos",
}

const createApplicationBody = {
  coverNote: "I can fix this today",
  proposedAmount: "4500.0000",
  currency: "NGN",
}

describe("services jobs controller — reads and validation", () => {
  it("parses the job discovery query and takes the account from the session", async () => {
    const { jobsController, calls } = harness()

    await jobsController.search(
      request({
        query: {
          q: "sink",
          professionId: PROFESSION_ID,
          locationText: "Lagos",
          limit: "25",
        },
      }),
    )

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
        q: "sink",
        professionId: PROFESSION_ID,
        locationText: "Lagos",
        limit: 25,
      },
    })
  })

  it("rejects unknown ranking-authority job query fields and invalid limits", async () => {
    const { jobsController, calls } = harness()

    for (const query of [
      { score: "99" },
      { weight: "1" },
      { eligibility: "true" },
      { rank: "1" },
      { skills: "plumbing" },
      { limit: "0" },
      { limit: "101" },
      { professionId: "not-a-uuid" },
    ]) {
      await expect(jobsController.search(request({ query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it("lists own jobs, reads detail and owner application views with the session identity", async () => {
    const { jobsController, calls } = harness()

    await jobsController.listMine(request({ url: "/v1/services/jobs/mine" }))
    await jobsController.detail(JOB_ID, request({ url: `/v1/services/jobs/${JOB_ID}` }))
    await jobsController.listApplications(
      JOB_ID,
      request({ url: `/v1/services/jobs/${JOB_ID}/applications` }),
    )
    await jobsController.getApplication(
      JOB_ID,
      APPLICATION_ID,
      request({ url: `/v1/services/jobs/${JOB_ID}/applications/${APPLICATION_ID}` }),
    )

    expect(calls.map((call) => call.method)).toEqual([
      "listMine",
      "getDetail",
      "listForJob",
      "getForJob",
    ])
    expect(calls[2]?.input).toMatchObject({ accountId: ACCOUNT_ID, jobId: JOB_ID })
    expect(calls[3]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      jobId: JOB_ID,
      applicationId: APPLICATION_ID,
    })
  })
})

describe("services jobs controller — mutations and review", () => {
  it("creates a job draft with session ownership and returns an ETag", async () => {
    const { jobsController, calls } = harness()
    const response = reply()

    const view = await jobsController.create(
      { ...createJobBody, businessId: BUSINESS_ID },
      request(),
      response,
    )

    expect(view).toMatchObject({ id: JOB_ID, status: "DRAFT" })
    expect(calls[0]?.method).toBe("create")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      businessId: BUSINESS_ID,
      title: "Fix leaking sink",
      budgetAmount: "5000.0000",
      currency: "NGN",
    })
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("rejects unknown job body fields, client ownership and non-NGN currency", async () => {
    const { jobsController, calls } = harness()

    for (const body of [
      { ...createJobBody, clientAccountId: ACCOUNT_ID },
      { ...createJobBody, status: "OPEN" },
      { ...createJobBody, publishedAt: UPDATED_AT },
      { ...createJobBody, currency: "USD" },
    ]) {
      await expect(jobsController.create(body, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it("passes If-Match on job update and lifecycle actions and returns the new ETag", async () => {
    const { jobsController, calls } = harness()

    await jobsController.update(
      JOB_ID,
      { title: "Emergency sink repair" },
      request({ headers: { "if-match": `W/"${UPDATED_AT}"` } }),
      reply(),
    )
    await jobsController.publish(
      JOB_ID,
      request({ headers: { "if-match": `"${UPDATED_AT}"` } }),
      reply(),
    )
    await jobsController.pause(JOB_ID, request({ headers: { "if-match": "*" } }), reply())
    await jobsController.resume(JOB_ID, request(), reply())
    await jobsController.close(JOB_ID, request(), reply())
    await jobsController.cancel(JOB_ID, request(), reply())

    expect(calls.map((call) => call.method)).toEqual([
      "update",
      "publish",
      "pause",
      "resume",
      "close",
      "cancel",
    ])
    for (const call of calls) {
      expect(call.input).toMatchObject({ accountId: ACCOUNT_ID, userId: USER_ID, id: JOB_ID })
    }
    expect(calls[0]?.input.ifMatch).toBe(`W/"${UPDATED_AT}"`)
    expect(calls[1]?.input.ifMatch).toBe(`"${UPDATED_AT}"`)
    expect(calls[2]?.input.ifMatch).toBe("*")
    expect(calls[3]?.input.ifMatch).toBeUndefined()

    const updated = reply()
    await jobsController.update(JOB_ID, { title: "Emergency sink repair" }, request(), updated)
    expect(updated.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("parses application review decisions and rejects unknown fields", async () => {
    const { jobsController, calls } = harness()
    const response = reply()

    const view = await jobsController.decideApplication(
      JOB_ID,
      APPLICATION_ID,
      { decision: "SHORTLIST", reason: "Strong fit" },
      request(),
      response,
    )

    expect(view).toMatchObject({ id: APPLICATION_ID, status: "SHORTLISTED" })
    expect(calls[0]?.method).toBe("decide")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      jobId: JOB_ID,
      applicationId: APPLICATION_ID,
      decision: "SHORTLIST",
      reason: "Strong fit",
    })
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)

    for (const body of [
      { decision: "HIRE" },
      { decision: "ACCEPT", status: "ACCEPTED" },
      { decision: "ACCEPT", applicationId: APPLICATION_ID },
    ]) {
      await expect(
        jobsController.decideApplication(JOB_ID, APPLICATION_ID, body, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })
})

describe("services applications controller — draft, submit and withdraw", () => {
  it("creates a draft application for the job with session ownership and ETag", async () => {
    const { applicationsController, calls } = harness()
    const response = reply()

    const view = await applicationsController.createForJob(
      JOB_ID,
      createApplicationBody,
      request(),
      response,
    )

    expect(view).toMatchObject({ id: APPLICATION_ID, status: "DRAFT" })
    expect(calls[0]?.method).toBe("create")
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      jobId: JOB_ID,
      coverNote: "I can fix this today",
      proposedAmount: "4500.0000",
      currency: "NGN",
    })
    expect(response.headers.etag).toBe(`"${UPDATED_AT}"`)
  })

  it("rejects unknown application fields, client authority, USD and incomplete amount pairs", async () => {
    const { applicationsController, calls } = harness()

    for (const body of [
      { ...createApplicationBody, professionalAccountId: ACCOUNT_ID },
      { ...createApplicationBody, status: "SUBMITTED" },
      { ...createApplicationBody, currency: "USD" },
      { coverNote: "Help", proposedAmount: "100.0000" },
      { coverNote: "Help", currency: "NGN" },
    ]) {
      await expect(
        applicationsController.createForJob(JOB_ID, body, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(calls).toHaveLength(0)
  })

  it("updates drafts, submits and withdraws with If-Match and returns ETags", async () => {
    const { applicationsController, calls } = harness()

    await applicationsController.update(
      APPLICATION_ID,
      { coverNote: "Updated note", proposedAmount: null, currency: null },
      request({ headers: { "if-match": `W/"${UPDATED_AT}"` } }),
      reply(),
    )
    await applicationsController.submit(
      APPLICATION_ID,
      request({ headers: { "if-match": `"${UPDATED_AT}"` } }),
      reply(),
    )
    await applicationsController.withdraw(
      APPLICATION_ID,
      request({ headers: { "if-match": "*" } }),
      reply(),
    )

    expect(calls.map((call) => call.method)).toEqual(["update", "submit", "withdraw"])
    for (const call of calls) {
      expect(call.input).toMatchObject({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        id: APPLICATION_ID,
      })
    }
    expect(calls[0]?.input).toMatchObject({
      coverNote: "Updated note",
      proposedAmount: null,
      currency: null,
    })
    expect(calls[0]?.input.ifMatch).toBe(`W/"${UPDATED_AT}"`)
    expect(calls[1]?.input.ifMatch).toBe(`"${UPDATED_AT}"`)
    expect(calls[2]?.input.ifMatch).toBe("*")

    const updated = reply()
    await applicationsController.update(
      APPLICATION_ID,
      { coverNote: "Updated note" },
      request(),
      updated,
    )
    expect(updated.headers.etag).toBe(`"${UPDATED_AT}"`)

    for (const body of [
      { status: "SUBMITTED" },
      { coverNote: "Help", proposedAmount: "100.0000" },
      { coverNote: "Help", proposedAmount: null, currency: "NGN" },
    ]) {
      await expect(
        applicationsController.update(APPLICATION_ID, body, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("lists and reads only the caller's applications through the session", async () => {
    const { applicationsController, calls } = harness()

    await applicationsController.listMine(request({ url: "/v1/services/applications/mine" }))
    await applicationsController.getOwn(
      APPLICATION_ID,
      request({ url: `/v1/services/applications/${APPLICATION_ID}` }),
    )

    expect(calls.map((call) => call.method)).toEqual(["listMine", "getOwn"])
    expect(calls[0]?.input).toMatchObject({ accountId: ACCOUNT_ID, userId: USER_ID })
    expect(calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      id: APPLICATION_ID,
    })
  })
})

describe("services jobs and applications controllers — rate limits", () => {
  it("rate limits repeated job reads per account with Retry-After", async () => {
    const { jobsController, calls } = harness()

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await jobsController.search(request())
    }
    await expect(jobsController.search(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(calls).toHaveLength(60)
  })

  it("rate limits application writes per account and preserves another account's budget", async () => {
    const { applicationsController, calls, session } = harness()

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await applicationsController.createForJob(
        JOB_ID,
        { coverNote: "I can help" },
        request(),
        reply(),
      )
    }
    await expect(
      applicationsController.createForJob(JOB_ID, { coverNote: "I can help" }, request(), reply()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID

    await expect(
      applicationsController.createForJob(JOB_ID, { coverNote: "I can help" }, request(), reply()),
    ).resolves.toMatchObject({ id: APPLICATION_ID })
    expect(calls).toHaveLength(31)
  })
})
