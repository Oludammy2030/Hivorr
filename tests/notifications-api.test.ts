import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { NotificationsController } from "../server/src/api/notifications.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { NotificationsService } from "../server/src/modules/messaging"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const NOTIFICATION_ID = "01900000-0000-7000-8000-000000000101"
const AT = "2026-12-20T10:00:00.000Z"

const notification = {
  id: NOTIFICATION_ID,
  recipientAccountId: ACCOUNT_ID,
  eventType: "milestone.submitted" as const,
  templateKey: "milestone.submitted",
  templateVersion: 1,
  title: "Deliverable submitted",
  body: "A deliverable has been submitted for your review.",
  readAt: null,
  createdAt: AT,
}

const page = {
  data: [notification],
  page: { hasMore: false, nextCursor: null },
}

function request(query: Record<string, unknown> = {}): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query,
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: "/v1/notifications",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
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
  const notifications = {
    listNotifications: record("listNotifications", page),
    markRead: record("markRead", { ...notification, readAt: AT }),
  } as unknown as NotificationsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new NotificationsController(identity, notifications, config),
    calls,
  }
}

describe("notifications controller — feed and mark-read routes", () => {
  it("lists the session account's notifications with parsed pagination", async () => {
    const { controller, calls } = harness()
    await expect(controller.list(request())).resolves.toEqual(page)
    await expect(controller.list(request({ limit: "2", cursor: "abc" }))).resolves.toEqual(page)

    expect(calls.map((call) => call.method)).toEqual(["listNotifications", "listNotifications"])
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      limit: 20,
      context: { audience: "app", environment: "staging" },
    })
    expect(calls[0]?.input.cursor).toBeUndefined()
    expect(calls[1]?.input).toMatchObject({ limit: 2, cursor: "abc" })
  })

  it("rejects unknown query fields and invalid pagination values", async () => {
    const { controller } = harness()
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { limit: "two" },
      { cursor: "" },
      { cursor: "x".repeat(1025) },
      { status: "unread" },
      { recipientAccountId: ACCOUNT_ID },
    ]) {
      await expect(controller.list(request(query)), JSON.stringify(query)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("marks one notification read using session identity and rate limits writes", async () => {
    const { controller, calls } = harness()
    await expect(controller.markRead(NOTIFICATION_ID, request({}))).resolves.toMatchObject({
      id: NOTIFICATION_ID,
      readAt: AT,
    })
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      notificationId: NOTIFICATION_ID,
      context: { audience: "app", environment: "staging" },
    })

    const { controller: limited } = harness()
    for (let index = 0; index < 30; index += 1) {
      await expect(limited.markRead(NOTIFICATION_ID, request())).resolves.toBeDefined()
    }
    await expect(limited.markRead(NOTIFICATION_ID, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    })
  })
})
