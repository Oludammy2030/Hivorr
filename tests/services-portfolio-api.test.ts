import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { ServicesPortfolioController } from "../server/src/api/services-portfolio.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesPortfolioService } from "../server/src/modules/services"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const PORTFOLIO_ID = "01900000-0000-7000-8000-000000000111"
const PROFESSION_ID = "33333333-3333-4333-8333-333333333333"
const AT = "2026-12-20T10:00:00.000Z"
const MEDIA_KEY = `public-media/portfolio/${ACCOUNT_ID}/01900000-0000-7000-8000-000000000112.jpg`

const portfolioItem = {
  id: PORTFOLIO_ID,
  professionalAccountId: ACCOUNT_ID,
  title: "Bathroom refit",
  description: "Full refit",
  mediaKey: MEDIA_KEY,
  professionId: PROFESSION_ID,
  status: "DRAFT" as const,
  createdAt: AT,
  updatedAt: AT,
}

const publicItem = {
  id: PORTFOLIO_ID,
  title: "Bathroom refit",
  description: "Full refit",
  mediaKey: MEDIA_KEY,
  professionId: PROFESSION_ID,
  status: "PUBLISHED" as const,
}

const uploadView = {
  mediaKey: MEDIA_KEY,
  bucket: "public-media" as const,
  uploadUrl: "https://storage.test/public-upload",
  headers: { "content-type": "image/jpeg" },
  expiresAt: "2026-12-20T10:10:00.000Z",
  publicUrl: "https://media.hivorr.test/portfolio/1.jpg",
}

function request(method = "POST", url = "/v1/services/portfolio"): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url,
    method,
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const reply = { header: () => undefined } as unknown as FastifyReply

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
  const portfolio = {
    listMine: record("listMine", [portfolioItem]),
    getMine: record("getMine", portfolioItem),
    create: record("create", portfolioItem),
    update: record("update", { ...portfolioItem, title: "Kitchen refit" }),
    publish: record("publish", { ...portfolioItem, status: "PUBLISHED" }),
    unpublish: record("unpublish", portfolioItem),
    archive: record("archive", { ...portfolioItem, status: "ARCHIVED" }),
    beginMediaUpload: record("beginMediaUpload", uploadView),
    getPublicItem: record("getPublicItem", publicItem),
    listPublicForProfessional: record("listPublicForProfessional", [publicItem]),
  } as unknown as ServicesPortfolioService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ServicesPortfolioController(identity, portfolio, config),
    calls,
    session,
  }
}

describe("services portfolio controller — owner routes", () => {
  it("lists, creates, reads, updates, publishes, unpublishes and archives with session identity", async () => {
    const { controller, calls } = harness()
    await expect(controller.listMine(request("GET"))).resolves.toEqual([portfolioItem])
    await expect(
      controller.create(
        { title: "Bathroom refit", description: "Full refit", mediaKey: MEDIA_KEY },
        request(),
        reply,
      ),
    ).resolves.toEqual(portfolioItem)
    await expect(controller.getMine(PORTFOLIO_ID, request("GET"))).resolves.toEqual(portfolioItem)
    await expect(
      controller.update(
        PORTFOLIO_ID,
        { title: "Kitchen refit", description: null, mediaKey: null },
        request("PATCH"),
        reply,
      ),
    ).resolves.toMatchObject({ title: "Kitchen refit" })
    await expect(controller.publish(PORTFOLIO_ID, request("POST"), reply)).resolves.toMatchObject({
      status: "PUBLISHED",
    })
    await expect(controller.unpublish(PORTFOLIO_ID, request("POST"), reply)).resolves.toMatchObject(
      { status: "DRAFT" },
    )
    await expect(controller.archive(PORTFOLIO_ID, request("POST"), reply)).resolves.toMatchObject({
      status: "ARCHIVED",
    })

    expect(calls.map((call) => call.method)).toEqual([
      "listMine",
      "create",
      "getMine",
      "update",
      "publish",
      "unpublish",
      "archive",
    ])
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      context: { audience: "app", environment: "staging" },
    })
    expect(calls[1]?.input).toMatchObject({
      title: "Bathroom refit",
      description: "Full refit",
      mediaKey: MEDIA_KEY,
    })
    expect(calls[3]?.input).toMatchObject({
      portfolioItemId: PORTFOLIO_ID,
      title: "Kitchen refit",
      description: null,
      mediaKey: null,
    })
  })

  it("rejects unknown or client-authority fields on create and update", async () => {
    const { controller } = harness()
    for (const bad of [
      { title: "Bathroom refit", status: "PUBLISHED" },
      { title: "Bathroom refit", professionalAccountId: ACCOUNT_ID },
      { title: "Bathroom refit", createdAt: AT },
      { title: "" },
      { title: "x".repeat(161) },
      { title: "Bathroom refit", description: "x".repeat(2001) },
    ]) {
      await expect(controller.create(bad, request(), reply)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      { status: "PUBLISHED" },
      { professionalAccountId: ACCOUNT_ID },
      { title: "" },
      { professionId: "not-a-uuid" },
    ]) {
      await expect(
        controller.update(PORTFOLIO_ID, bad, request("PATCH"), reply),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("validates public media upload requests and rejects client-supplied key or bucket", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.beginMediaUpload(
        { contentType: "image/jpeg", sizeBytes: 2048 },
        request("POST", "/v1/services/portfolio/media-upload"),
      ),
    ).resolves.toMatchObject({ mediaKey: MEDIA_KEY, bucket: "public-media" })
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      contentType: "image/jpeg",
      sizeBytes: 2048,
    })

    for (const bad of [
      { contentType: "image/svg+xml", sizeBytes: 2048 },
      { contentType: "application/pdf", sizeBytes: 2048 },
      { contentType: "image/jpeg", sizeBytes: 0 },
      { contentType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 + 1 },
      { contentType: "image/jpeg", sizeBytes: 2048, mediaKey: MEDIA_KEY },
      { contentType: "image/jpeg", sizeBytes: 2048, bucket: "public-media" },
      { contentType: "image/jpeg", sizeBytes: 2048, accountId: ACCOUNT_ID },
    ]) {
      await expect(controller.beginMediaUpload(bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })
})

describe("services portfolio controller — public routes", () => {
  it("reads only the public projection for published items and professionals", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.getPublicItem(
        PORTFOLIO_ID,
        request("GET", `/v1/services/portfolio/public/${PORTFOLIO_ID}`),
      ),
    ).resolves.toEqual(publicItem)
    await expect(controller.listPublicForProfessional(ACCOUNT_ID, request("GET"))).resolves.toEqual(
      [publicItem],
    )
    expect(calls.map((call) => call.method)).toEqual(["getPublicItem", "listPublicForProfessional"])
    expect(calls[0]?.input).toMatchObject({ portfolioItemId: PORTFOLIO_ID })
    expect(calls[1]?.input).toMatchObject({ professionalAccountId: ACCOUNT_ID })
  })
})
