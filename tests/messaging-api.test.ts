import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { MessagingController } from "../server/src/api/messaging.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { MessagingService } from "../server/src/modules/messaging"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const THREAD_ID = "01900000-0000-7000-8000-000000000201"
const MESSAGE_ID = "01900000-0000-7000-8000-000000000202"
const ATTACHMENT_ID = "01900000-0000-7000-8000-000000000203"
const CONTEXT_ID = "01900000-0000-7000-8000-000000000204"
const AT = "2026-12-20T10:00:00.000Z"
const SHA256 = "a".repeat(64)
const IDEMPOTENCY_KEY = "message-send-key-000001"

const thread = {
  id: THREAD_ID,
  contextType: "engagement" as const,
  contextId: CONTEXT_ID,
  createdAt: AT,
  updatedAt: AT,
}

const message = {
  id: MESSAGE_ID,
  threadId: THREAD_ID,
  senderAccountId: ACCOUNT_ID,
  body: "Hello",
  createdAt: AT,
}

const readState = {
  threadId: THREAD_ID,
  accountId: ACCOUNT_ID,
  lastReadMessageId: MESSAGE_ID,
  lastReadAt: AT,
}

const attachment = {
  id: ATTACHMENT_ID,
  messageId: MESSAGE_ID,
  fileName: "plans.pdf",
  contentType: "application/pdf",
  sizeBytes: 2048,
  sha256: SHA256,
  scanState: "PENDING" as const,
  createdAt: AT,
}

function request(
  method = "POST",
  url = `/v1/messaging/threads/${THREAD_ID}/messages`,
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
    account: { displayName: "Test User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const messaging = {
    listThreads: record("listThreads", [thread]),
    createThread: record("createThread", thread),
    getThread: record("getThread", thread),
    listMessages: record("listMessages", [message]),
    sendMessage: record("sendMessage", message),
    getReadState: record("getReadState", readState),
    markThreadRead: record("markThreadRead", readState),
    beginAttachmentUpload: record("beginAttachmentUpload", {
      attachmentId: ATTACHMENT_ID,
      uploadUrl: "https://storage.test/upload",
      headers: { "content-type": "application/pdf" },
      expiresAt: AT,
      scanState: "PENDING",
    }),
    listAttachments: record("listAttachments", [attachment]),
    signedAttachmentRead: record("signedAttachmentRead", {
      url: "https://storage.test/read",
      expiresAt: AT,
    }),
  } as unknown as MessagingService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new MessagingController(identity, messaging, config),
    calls,
    session,
  }
}

describe("messaging controller — thread and message routes", () => {
  it("lists, creates and reads threads and messages with session identity", async () => {
    const { controller, calls } = harness()
    await expect(controller.listThreads(request("GET", "/v1/messaging/threads"))).resolves.toEqual([
      thread,
    ])
    await expect(
      controller.createThread(
        { contextType: "engagement", contextId: CONTEXT_ID },
        request("POST", "/v1/messaging/threads"),
      ),
    ).resolves.toEqual(thread)
    await expect(
      controller.getThread(THREAD_ID, request("GET", `/v1/messaging/threads/${THREAD_ID}`)),
    ).resolves.toEqual(thread)
    await expect(controller.listMessages(THREAD_ID, request("GET"))).resolves.toEqual([message])
    await expect(
      controller.sendMessage(
        THREAD_ID,
        { body: "Hello" },
        request("POST", undefined, { "idempotency-key": IDEMPOTENCY_KEY }),
      ),
    ).resolves.toEqual(message)

    expect(calls.map((call) => call.method)).toEqual([
      "listThreads",
      "createThread",
      "getThread",
      "listMessages",
      "sendMessage",
    ])
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      context: { audience: "app", environment: "staging" },
    })
    expect(calls[1]?.input).toMatchObject({
      contextType: "engagement",
      contextId: CONTEXT_ID,
    })
    expect(calls[4]?.input).toMatchObject({
      threadId: THREAD_ID,
      body: "Hello",
      idempotencyKey: IDEMPOTENCY_KEY,
    })
    expect(String(calls[4]?.input.requestHash)).toMatch(/^[0-9a-f]{64}$/)
  })

  it("requires Idempotency-Key on send and rejects unknown or authority fields", async () => {
    const { controller } = harness()
    await expect(
      controller.sendMessage(THREAD_ID, { body: "Hello" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.sendMessage(
        THREAD_ID,
        { body: "Hello" },
        request("POST", undefined, { "idempotency-key": "short" }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    for (const bad of [
      {},
      { body: "" },
      { body: "x".repeat(4001) },
      { body: "Hello", senderAccountId: ACCOUNT_ID },
      { body: "Hello", threadId: THREAD_ID },
      { body: "Hello", createdAt: AT },
    ]) {
      await expect(
        controller.sendMessage(
          THREAD_ID,
          bad,
          request("POST", undefined, { "idempotency-key": IDEMPOTENCY_KEY }),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      {},
      { contextType: "engagement" },
      { contextType: "unknown", contextId: CONTEXT_ID },
      { contextType: "engagement", contextId: "not-a-uuid" },
      { contextType: "engagement", contextId: CONTEXT_ID, participantAccountId: ACCOUNT_ID },
    ]) {
      await expect(
        controller.createThread(bad, request("POST", "/v1/messaging/threads")),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("rate limits message sends per user", async () => {
    const { controller } = harness()
    for (let index = 0; index < 20; index += 1) {
      await expect(
        controller.sendMessage(
          THREAD_ID,
          { body: `Message ${index}` },
          request("POST", undefined, { "idempotency-key": IDEMPOTENCY_KEY }),
        ),
      ).resolves.toEqual(message)
    }
    await expect(
      controller.sendMessage(
        THREAD_ID,
        { body: "Too many" },
        request("POST", undefined, { "idempotency-key": IDEMPOTENCY_KEY }),
      ),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
  })
})

describe("messaging controller — read state and private attachment routes", () => {
  it("reads and marks read state with strict bodies", async () => {
    const { controller, calls } = harness()
    await expect(controller.getReadState(THREAD_ID, request("GET"))).resolves.toEqual(readState)
    await expect(
      controller.markThreadRead(
        THREAD_ID,
        { lastReadMessageId: MESSAGE_ID },
        request("POST", undefined),
      ),
    ).resolves.toEqual(readState)
    expect(calls.map((call) => call.method)).toEqual(["getReadState", "markThreadRead"])
    expect(calls[1]?.input).toMatchObject({
      threadId: THREAD_ID,
      lastReadMessageId: MESSAGE_ID,
    })
    for (const bad of [
      {},
      { lastReadMessageId: "not-a-uuid" },
      { lastReadMessageId: MESSAGE_ID, accountId: ACCOUNT_ID },
    ]) {
      await expect(controller.markThreadRead(THREAD_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("validates attachment upload requests and lists/signs reads", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.beginAttachmentUpload(
        MESSAGE_ID,
        { fileName: "plans.pdf", contentType: "application/pdf", sizeBytes: 2048, sha256: SHA256 },
        request("POST", undefined),
      ),
    ).resolves.toMatchObject({ attachmentId: ATTACHMENT_ID, scanState: "PENDING" })
    await expect(controller.listAttachments(MESSAGE_ID, request("GET"))).resolves.toEqual([
      attachment,
    ])
    await expect(
      controller.signedAttachmentRead(MESSAGE_ID, ATTACHMENT_ID, request("GET")),
    ).resolves.toMatchObject({ url: "https://storage.test/read" })
    expect(calls.map((call) => call.method)).toEqual([
      "beginAttachmentUpload",
      "listAttachments",
      "signedAttachmentRead",
    ])
    expect(calls[0]?.input).toMatchObject({
      messageId: MESSAGE_ID,
      fileName: "plans.pdf",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: SHA256,
    })
    expect(calls[2]?.input).toMatchObject({ messageId: MESSAGE_ID, attachmentId: ATTACHMENT_ID })

    for (const bad of [
      { fileName: "plans.pdf", contentType: "application/pdf", sizeBytes: 2048, sha256: "short" },
      { fileName: "plans.pdf", contentType: "application/pdf", sizeBytes: 0, sha256: SHA256 },
      {
        fileName: "plans.pdf",
        contentType: "application/pdf",
        sizeBytes: 25 * 1024 * 1024 + 1,
        sha256: SHA256,
      },
      { fileName: "", contentType: "application/pdf", sizeBytes: 2048, sha256: SHA256 },
      {
        fileName: "plans.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA256,
        bucket: "private-documents",
      },
      {
        fileName: "plans.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA256,
        messageId: MESSAGE_ID,
      },
    ]) {
      await expect(
        controller.beginAttachmentUpload(MESSAGE_ID, bad, request()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })
})
