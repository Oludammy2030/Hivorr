import type { FastifyRequest } from "fastify"
import { describe, expect, it, vi } from "vitest"

import { LogisticsDeliveryController } from "../server/src/api/logistics-delivery.controller"
import { ApiError } from "../server/src/common/errors"
import { requestFingerprint } from "../server/src/common/idempotency"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import {
  podConfirmationCodeFingerprint,
  type LogisticsDeliveryEvidenceService,
  type LogisticsDeliveryService,
} from "../server/src/modules/logistics"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a201"
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e201"
const CONTEXT_ID = "01900000-0000-7000-8000-00000000d201"
const STOP_ONE_ID = "01900000-0000-7000-8000-00000000e202"
const STOP_TWO_ID = "01900000-0000-7000-8000-00000000e203"
const LEG_ID = "01900000-0000-7000-8000-00000000e204"
const EVIDENCE_ID = "01900000-0000-7000-8000-00000000f201"
const NOW = "2026-12-23T00:00:00.000Z"
const SHA = "a".repeat(64)
const POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="
const IDEMPOTENCY_HEADERS = { "idempotency-key": "test-idempotency-key-0001" }

const delivery = {
  id: DELIVERY_ID,
  assignmentId: ASSIGNMENT_ID,
  contextType: "order" as const,
  contextId: CONTEXT_ID,
  status: "ASSIGNED" as const,
  stops: [
    {
      id: STOP_ONE_ID,
      deliveryId: DELIVERY_ID,
      sequence: 1,
      label: "Lagos Storefront",
      status: "PENDING" as const,
      completedAt: null,
    },
    {
      id: STOP_TWO_ID,
      deliveryId: DELIVERY_ID,
      sequence: 2,
      label: "Lagos, Lagos",
      status: "PENDING" as const,
      completedAt: null,
    },
  ],
  legs: [
    {
      id: LEG_ID,
      deliveryId: DELIVERY_ID,
      sequence: 1,
      status: "PENDING" as const,
      startedAt: null,
      completedAt: null,
    },
  ],
  completedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const proofView = {
  deliveryId: DELIVERY_ID,
  note: "Handed over",
  evidence: [
    {
      evidenceId: EVIDENCE_ID,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: SHA,
      scanState: "CLEAN" as const,
    },
  ],
  recordedAt: NOW,
}

function request(
  overrides: {
    query?: Record<string, unknown>
    cookies?: Record<string, string>
    headers?: Record<string, string>
    url?: string
    method?: string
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
    url: overrides.url ?? "/v1/logistics/deliveries",
    method: overrides.method ?? "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  email: "rider@example.test",
  account: { displayName: "Rider" },
}
const identity = { getSession: async () => session } as unknown as IdentityService
const config = {
  environment: "staging",
  logLevel: "silent",
  podConfirmation: { key: POD_CONFIRMATION_KEY, keyId: "v1" },
} as unknown as ApiConfig

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const deliveries = {
    getByAssignment: record("getByAssignment", delivery),
    getById: record("getById", delivery),
    getRecipientConfirmationCode: record("getRecipientConfirmationCode", {
      deliveryId: DELIVERY_ID,
      code: "123456",
    }),
    progress: record("progress", { ...delivery, status: "PICKED_UP" }),
    completeStop: record("completeStop", delivery),
    complete: record("complete", { ...delivery, status: "DELIVERED", completedAt: NOW }),
    listEvents: record("listEvents", []),
  } as unknown as LogisticsDeliveryService
  const evidence = {
    beginUpload: record("beginUpload", {
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload/key",
      headers: { "content-type": "image/jpeg" },
      expiresAt: "2026-12-23T00:10:00.000Z",
      scanState: "PENDING",
    }),
    getProofView: record("getProofView", proofView),
    signedRead: record("signedRead", {
      url: "https://storage.test/read/key",
      expiresAt: "2026-12-23T00:05:00.000Z",
    }),
  } as unknown as LogisticsDeliveryEvidenceService
  return {
    controller: new LogisticsDeliveryController(identity, deliveries, evidence, config),
    calls,
  }
}

describe("logistics delivery API", () => {
  it("delegates participant reads with session identity", async () => {
    const h = harness()
    await expect(h.controller.getByAssignment(ASSIGNMENT_ID, request())).resolves.toEqual(delivery)
    expect(h.calls[0]).toMatchObject({
      method: "getByAssignment",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: { audience: "app" },
        assignmentId: ASSIGNMENT_ID,
      },
    })
    await expect(h.controller.getById(DELIVERY_ID, request())).resolves.toEqual(delivery)
    expect(h.calls[1]).toMatchObject({
      method: "getById",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, deliveryId: DELIVERY_ID },
    })
    await expect(
      h.controller.listEvents(DELIVERY_ID, request({ query: { limit: "5" } })),
    ).resolves.toEqual([])
    expect(h.calls[2]).toMatchObject({
      method: "listEvents",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, deliveryId: DELIVERY_ID, limit: 5 },
    })
    await expect(
      h.controller.listEvents(
        DELIVERY_ID,
        request({ query: { cursor: EVIDENCE_ID, limit: "10" } }),
      ),
    ).resolves.toEqual([])
    expect(h.calls[3]).toMatchObject({
      method: "listEvents",
      input: { deliveryId: DELIVERY_ID, cursor: EVIDENCE_ID, limit: 10 },
    })
  })

  it("validates strict progress, stop-complete and complete bodies before calling services", async () => {
    const h = harness()
    await expect(
      h.controller.progress(
        DELIVERY_ID,
        { action: "ARRIVE", stopId: STOP_TWO_ID },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toMatchObject({ status: "PICKED_UP" })
    expect(h.calls[0]).toMatchObject({
      method: "progress",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        deliveryId: DELIVERY_ID,
        action: "ARRIVE",
        stopId: STOP_TWO_ID,
        idempotencyKey: "test-idempotency-key-0001",
        requestHash: expect.any(String),
      },
    })
    await expect(
      h.controller.progress(DELIVERY_ID, { action: "PICK_UP" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.controller.completeStop(
        DELIVERY_ID,
        { stopId: STOP_ONE_ID },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toEqual(delivery)
    expect(h.calls[1]).toMatchObject({
      method: "completeStop",
      input: {
        deliveryId: DELIVERY_ID,
        stopId: STOP_ONE_ID,
        idempotencyKey: "test-idempotency-key-0001",
        requestHash: expect.any(String),
      },
    })
    await expect(
      h.controller.completeStop(DELIVERY_ID, { stopId: STOP_ONE_ID }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.controller.complete(
        DELIVERY_ID,
        { note: "Handed over", evidenceIds: [EVIDENCE_ID], confirmationCode: "123456" },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" })
    await expect(
      h.controller.complete(
        DELIVERY_ID,
        { confirmationCode: "654321" },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" })
    expect(h.calls[2]).toMatchObject({
      method: "complete",
      input: {
        deliveryId: DELIVERY_ID,
        note: "Handed over",
        evidenceIds: [EVIDENCE_ID],
        confirmationCode: "123456",
        idempotencyKey: "test-idempotency-key-0001",
        requestHash: expect.any(String),
      },
    })
    expect(h.calls[3]).toMatchObject({ method: "complete" })
    const expectedRequestHash = requestFingerprint("GET", "/v1/logistics/deliveries", {
      note: "Handed over",
      evidenceIds: [EVIDENCE_ID],
      confirmationCodeFingerprint: podConfirmationCodeFingerprint(
        POD_CONFIRMATION_KEY,
        DELIVERY_ID,
        "123456",
      ),
    })
    expect(h.calls[2]?.input.requestHash).toBe(expectedRequestHash)
    expect(h.calls[2]?.input.requestHash).not.toBe(
      requestFingerprint("GET", "/v1/logistics/deliveries", {
        note: "Handed over",
        evidenceIds: [EVIDENCE_ID],
        confirmationCode: "123456",
      }),
    )
    await expect(
      h.controller.complete(
        DELIVERY_ID,
        { note: "Handed over", evidenceIds: [EVIDENCE_ID], confirmationCode: "123456" },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" })
    await expect(
      h.controller.complete(
        DELIVERY_ID,
        { note: "Handed over", evidenceIds: [EVIDENCE_ID], confirmationCode: "654321" },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" })
    expect(h.calls[4]?.input.requestHash).toBe(expectedRequestHash)
    expect(h.calls[5]?.input.requestHash).not.toBe(expectedRequestHash)

    for (const bad of [
      undefined,
      {},
      { action: "FLY" },
      { action: "PICK_UP", status: "DELIVERED" },
      { action: "PICK_UP", stopId: "not-a-uuid" },
      { action: "PICK_UP", actorAccountId: ACCOUNT_ID },
    ]) {
      await expect(
        h.controller.progress(DELIVERY_ID, bad, request({ headers: IDEMPOTENCY_HEADERS })),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      undefined,
      {},
      { stopId: "bad-id" },
      { stopId: STOP_ONE_ID, status: "COMPLETED" },
      { stopId: STOP_ONE_ID, completedAt: NOW },
    ]) {
      await expect(
        h.controller.completeStop(DELIVERY_ID, bad, request({ headers: IDEMPOTENCY_HEADERS })),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      {},
      { confirmationCode: "12345" },
      { confirmationCode: "abcdef" },
      { status: "DELIVERED" },
      { deliveredAt: NOW },
      { note: "x".repeat(1001), confirmationCode: "123456" },
      { evidenceIds: ["not-a-uuid"], confirmationCode: "123456" },
      {
        evidenceIds: [EVIDENCE_ID, EVIDENCE_ID, EVIDENCE_ID, EVIDENCE_ID, EVIDENCE_ID, EVIDENCE_ID],
        confirmationCode: "123456",
      },
      { confirmationCode: "123456", currency: "USD" },
    ]) {
      await expect(
        h.controller.complete(DELIVERY_ID, bad, request({ headers: IDEMPOTENCY_HEADERS })),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(6)
  })

  it("authenticates before reporting POD configuration state", async () => {
    const unauthenticated = {
      getSession: vi.fn(async () => {
        throw new ApiError("UNAUTHENTICATED", "Sign in required.", 401)
      }),
    } as unknown as IdentityService
    const controller = new LogisticsDeliveryController(
      unauthenticated,
      {} as LogisticsDeliveryService,
      {} as LogisticsDeliveryEvidenceService,
      {
        environment: "staging",
        logLevel: "silent",
        podConfirmation: { keyId: "v1" },
      } as unknown as ApiConfig,
    )
    await expect(
      controller.complete(
        DELIVERY_ID,
        { confirmationCode: "123456" },
        request({ headers: IDEMPOTENCY_HEADERS }),
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })
  })

  it("serves the recipient-only confirmation-code view with no-store caching", async () => {
    const h = harness()
    const reply = { header: vi.fn() }
    await expect(
      h.controller.getConfirmationCode(DELIVERY_ID, request(), reply as never),
    ).resolves.toEqual({ deliveryId: DELIVERY_ID, code: "123456" })
    expect(reply.header).toHaveBeenCalledWith("cache-control", "no-store")
    expect(h.calls[0]).toMatchObject({
      method: "getRecipientConfirmationCode",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, deliveryId: DELIVERY_ID },
    })
  })

  it("validates proof upload/read delegation and strict query/body fields", async () => {
    const h = harness()
    await expect(
      h.controller.uploadProof(
        DELIVERY_ID,
        { contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA },
        request(),
      ),
    ).resolves.toMatchObject({ evidenceId: EVIDENCE_ID, scanState: "PENDING" })
    expect(h.calls[0]).toMatchObject({
      method: "beginUpload",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        deliveryId: DELIVERY_ID,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: SHA,
      },
    })
    await expect(h.controller.proofView(DELIVERY_ID, request())).resolves.toEqual(proofView)
    expect(h.calls[1]).toMatchObject({
      method: "getProofView",
      input: { accountId: ACCOUNT_ID, userId: USER_ID, deliveryId: DELIVERY_ID },
    })
    await expect(
      h.controller.readProof(DELIVERY_ID, EVIDENCE_ID, request()),
    ).resolves.toMatchObject({ url: expect.stringMatching(/^https:\/\/storage\.test\/read\//) })
    expect(h.calls[2]).toMatchObject({
      method: "signedRead",
      input: { deliveryId: DELIVERY_ID, evidenceId: EVIDENCE_ID },
    })

    for (const bad of [
      undefined,
      {},
      { contentType: "image/jpeg", sizeBytes: 2048 },
      { contentType: "application/jpeg", sizeBytes: 2048, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 0, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 25 * 1024 * 1024 + 1, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: "bad" },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA, bucket: "private-documents" },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA, objectKey: "logistics/x" },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA, scanState: "CLEAN" },
    ]) {
      await expect(h.controller.uploadProof(DELIVERY_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const query of [{ offset: "1" }, { limit: "0" }, { limit: "101" }, { cursor: "" }]) {
      await expect(h.controller.listEvents(DELIVERY_ID, request({ query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.calls).toHaveLength(3)
  })
})
