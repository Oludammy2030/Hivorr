import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import {
  createMessageThreadRequest,
  messageThreadContextSchema,
  messageThreadSchema,
} from "@hivorr/shared"

import { MessagingController } from "../server/src/api/messaging.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { MessagingService } from "../server/src/modules/messaging"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const CONTEXT_ID = "01900000-0000-7000-8000-000000000204"
const THREAD_ID = "01900000-0000-7000-8000-000000000201"
const AT = "2026-12-23T10:00:00.000Z"

function request(
  method = "POST",
  url = "/v1/messaging/threads",
  headers: Record<string, string> = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest", ...headers },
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

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Commerce User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const messaging = {
    async createThread(input: Record<string, unknown>) {
      calls.push({ method: "createThread", input })
      return {
        id: THREAD_ID,
        contextType: input.contextType,
        contextId: input.contextId,
        createdAt: AT,
        updatedAt: AT,
      }
    },
    async sendMessage(input: Record<string, unknown>) {
      calls.push({ method: "sendMessage", input })
      return {
        id: "01900000-0000-7000-8000-000000000205",
        threadId: THREAD_ID,
        senderAccountId: ACCOUNT_ID,
        body: "Hello",
        createdAt: AT,
      }
    },
    async getThread(input: Record<string, unknown>) {
      calls.push({ method: "getThread", input })
      return {
        id: THREAD_ID,
        contextType: "order",
        contextId: CONTEXT_ID,
        createdAt: AT,
        updatedAt: AT,
      }
    },
  } as unknown as MessagingService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return { controller: new MessagingController(identity, messaging, config), calls }
}

describe("EP-04-042 commerce messaging API contracts", () => {
  it("accepts order, errand and delivery context types in strict request schemas", async () => {
    expect(messageThreadContextSchema.options).toEqual([
      "job",
      "engagement",
      "milestone",
      "dispute",
      "order",
      "errand",
      "delivery",
    ])
    const h = harness()
    for (const contextType of ["order", "errand", "delivery"] as const) {
      expect(
        createMessageThreadRequest.safeParse({ contextType, contextId: CONTEXT_ID }).success,
      ).toBe(true)
      await expect(
        h.controller.createThread({ contextType, contextId: CONTEXT_ID }, request()),
      ).resolves.toMatchObject({ contextType, contextId: CONTEXT_ID })
    }
    expect(h.calls.map((call) => call.method)).toEqual([
      "createThread",
      "createThread",
      "createThread",
    ])
    expect(h.calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      contextType: "order",
      contextId: CONTEXT_ID,
    })
    expect(
      messageThreadSchema.safeParse({
        id: THREAD_ID,
        contextType: "delivery",
        contextId: CONTEXT_ID,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
  })

  it("rejects client-supplied participants, unknown contexts and malformed context ids", async () => {
    const h = harness()
    for (const bad of [
      {},
      { contextType: "order" },
      { contextType: "order", contextId: "not-a-uuid" },
      { contextType: "unknown", contextId: CONTEXT_ID },
      { contextType: "order", contextId: CONTEXT_ID, participants: [ACCOUNT_ID] },
      { contextType: "errand", contextId: CONTEXT_ID, participantAccountId: ACCOUNT_ID },
      { contextType: "delivery", contextId: CONTEXT_ID, contextTypeOverride: "order" },
    ]) {
      await expect(h.controller.createThread(bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(0)
  })

  it("keeps send idempotency header and strict body required on commerce threads", async () => {
    const h = harness()
    await expect(
      h.controller.sendMessage(
        THREAD_ID,
        { body: "Commerce message" },
        request("POST", `/v1/messaging/threads/${THREAD_ID}/messages`),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.controller.sendMessage(
        THREAD_ID,
        { body: "Commerce message", recipientAccountId: ACCOUNT_ID },
        request("POST", `/v1/messaging/threads/${THREAD_ID}/messages`, {
          "idempotency-key": "commerce-api-message-key-0001",
        }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    await expect(
      h.controller.sendMessage(
        THREAD_ID,
        { body: "Commerce message" },
        request("POST", `/v1/messaging/threads/${THREAD_ID}/messages`, {
          "idempotency-key": "commerce-api-message-key-0001",
        }),
      ),
    ).resolves.toMatchObject({ senderAccountId: ACCOUNT_ID, body: "Hello" })
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      threadId: THREAD_ID,
      body: "Commerce message",
      idempotencyKey: "commerce-api-message-key-0001",
    })
  })
})
