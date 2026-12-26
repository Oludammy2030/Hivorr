import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { CommerceDisputesController } from "../server/src/api/commerce-disputes.controller"
import type { ApiConfig } from "../server/src/config"
import type { CommerceDisputeService } from "../server/src/modules/admin"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-000000000811"
const ERRAND_ID = "01900000-0000-7000-8000-000000000812"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000813"
const REQUEST_ID = "01900000-0000-7000-8000-000000000814"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000815"
const AT = "2026-12-24T00:00:00.000Z"

const disputeView = {
  id: DISPUTE_ID,
  reference: "DSP-0001",
  caseId: DISPUTE_ID,
  caseReference: "CASE-0001",
  caseStatus: "OPENED",
  activityId: "market.buy" as const,
  activityRef: ORDER_ID,
  escrowId: DISPUTE_ID,
  deliveryId: null,
  openedByAccountId: ACCOUNT_ID,
  respondentAccountId: USER_ID,
  currency: "NGN",
  disputedAmount: "25700.0000",
  status: "OPENED" as const,
  outcome: null,
  releaseAmount: null,
  refundAmount: null,
  createdAt: AT,
  updatedAt: AT,
  resolvedAt: null,
}

const uploadView = {
  evidenceId: EVIDENCE_ID,
  uploadUrl: "https://storage.example.test/upload",
  headers: { "content-type": "image/jpeg" },
  expiresAt: AT,
  scanState: "PENDING" as const,
}

const readView = { url: "https://storage.example.test/read", expiresAt: AT }

const outcomeRequestView = {
  id: REQUEST_ID,
  reference: "APR-0001",
  actionType: "commerce.dispute_outcome",
  targetType: "commerce_dispute",
  targetId: DISPUTE_ID,
  status: "pending",
  reason: "Verified evidence supports full release",
  requesterUserId: USER_ID,
  requesterName: "Control One",
  requesterEmail: "control1@example.test",
  createdAt: AT,
  decidedAt: null,
}

function request(audience: "app" | "control" = "app"): FastifyRequest {
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: { [`__Host-hivorr_${audience}_sid`]: "session-token" },
    query: {},
    id: "request-1",
    correlationId: "corr-1",
    ip: "127.0.0.1",
    url: "/v1/commerce/disputes",
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-app",
  email: "buyer@example.test",
  account: { displayName: "Buyer" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: Array<{ method: string; input: Record<string, unknown> }> = []
  const disputes = {
    async openDispute(input: Record<string, unknown>) {
      calls.push({ method: "openDispute", input })
      return disputeView
    },
    async listPartyDisputes(input: Record<string, unknown>) {
      calls.push({ method: "listPartyDisputes", input })
      return [disputeView]
    },
    async getPartyDispute(input: Record<string, unknown>) {
      calls.push({ method: "getPartyDispute", input })
      return disputeView
    },
    async beginEvidenceUpload(input: Record<string, unknown>) {
      calls.push({ method: "beginEvidenceUpload", input })
      return uploadView
    },
    async listEvidence(input: Record<string, unknown>) {
      calls.push({ method: "listEvidence", input })
      return [
        {
          evidenceId: EVIDENCE_ID,
          contentType: "image/jpeg",
          sizeBytes: 2048,
          sha256: "a".repeat(64),
          scanState: "PENDING",
          uploadedAt: AT,
        },
      ]
    },
    async signedEvidenceRead(input: Record<string, unknown>) {
      calls.push({ method: "signedEvidenceRead", input })
      return readView
    },
    async listControlDisputes(input: Record<string, unknown>) {
      calls.push({ method: "listControlDisputes", input })
      return [disputeView]
    },
    async getControlDispute(input: Record<string, unknown>) {
      calls.push({ method: "getControlDispute", input })
      return disputeView
    },
    async changeStatus(input: Record<string, unknown>) {
      calls.push({ method: "changeStatus", input })
      return disputeView
    },
    async requestOutcome(input: Record<string, unknown>) {
      calls.push({ method: "requestOutcome", input })
      return outcomeRequestView
    },
    async decideOutcome(input: Record<string, unknown>) {
      calls.push({ method: "decideOutcome", input })
      return {
        requestId: REQUEST_ID,
        requestReference: "APR-0001",
        requestStatus: "approved",
        decision: "approve",
        dispute: { ...disputeView, outcome: "FULL_RELEASE", resolvedAt: AT },
      }
    },
  } as unknown as CommerceDisputeService
  return { controller: new CommerceDisputesController(identity, disputes, config), calls }
}

describe("EP-04 commerce and errand dispute API", () => {
  it("opens and lists order/errand disputes with session identity and strict bodies", async () => {
    const { controller, calls } = harness()
    const opened = await controller.openOrderDispute(
      ORDER_ID,
      { reason: "Goods arrived damaged and not as described" },
      request(),
    )
    expect(opened).toEqual(disputeView)
    expect(calls[0]).toEqual({
      method: "openDispute",
      input: expect.objectContaining({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        activityId: "market.buy",
        activityRef: ORDER_ID,
        reason: "Goods arrived damaged and not as described",
        context: expect.objectContaining({ audience: "app", environment: "staging" }),
      }),
    })
    await controller.openErrandDispute(
      ERRAND_ID,
      { reason: "Rider did not complete the errand" },
      request(),
    )
    expect(calls[1]?.input).toMatchObject({
      activityId: "errands.request",
      activityRef: ERRAND_ID,
    })
    await controller.listOrderDisputes(ORDER_ID, request())
    await controller.listErrandDisputes(ERRAND_ID, request())
    await controller.getDispute(DISPUTE_ID, request())
    expect(calls.map((call) => call.method)).toEqual([
      "openDispute",
      "openDispute",
      "listPartyDisputes",
      "listPartyDisputes",
      "getPartyDispute",
    ])
    await expect(
      controller.openOrderDispute(ORDER_ID, { reason: "no" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.openOrderDispute(
        ORDER_ID,
        { reason: "Valid reason text", outcome: "FULL_RELEASE" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("validates private evidence upload, metadata list and signed read inputs", async () => {
    const { controller, calls } = harness()
    const uploaded = await controller.uploadEvidence(
      DISPUTE_ID,
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: "a".repeat(64) },
      request(),
    )
    expect(uploaded).toEqual(uploadView)
    await controller.listEvidence(DISPUTE_ID, request())
    const read = await controller.readEvidence(DISPUTE_ID, EVIDENCE_ID, request())
    expect(read).toEqual(readView)
    expect(calls.map((call) => call.method)).toEqual([
      "beginEvidenceUpload",
      "listEvidence",
      "signedEvidenceRead",
    ])
    await expect(
      controller.uploadEvidence(
        DISPUTE_ID,
        {
          contentType: "image/jpeg",
          sizeBytes: 2048,
          sha256: "a".repeat(64),
          objectKey: "commerce/disputes/forced",
        },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.uploadEvidence(
        DISPUTE_ID,
        { contentType: "image/jpeg", sizeBytes: 2048, sha256: "short" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("delegates scoped control reads, status and dual-control outcome operations", async () => {
    const { controller, calls } = harness()
    await controller.listControlDisputes(
      { activityId: "market.buy", activityRef: ORDER_ID, status: "OPENED", limit: "10" },
      request("control"),
    )
    expect(calls[0]?.input).toMatchObject({
      activityId: "market.buy",
      activityRef: ORDER_ID,
      status: "OPENED",
      limit: 10,
    })
    await controller.getControlDispute(DISPUTE_ID, request("control"))
    await controller.changeStatus(
      DISPUTE_ID,
      { status: "UNDER_REVIEW", reason: "Triage the dispute formally" },
      request("control"),
    )
    const requested = await controller.requestOutcome(
      DISPUTE_ID,
      { outcome: "FULL_RELEASE", reason: "Verified evidence supports full release" },
      request("control"),
    )
    expect(requested).toEqual(outcomeRequestView)
    const decided = await controller.decideOutcome(
      DISPUTE_ID,
      REQUEST_ID,
      { decision: "approve", reason: "Second operator approves the outcome" },
      request("control"),
    )
    expect(decided).toMatchObject({ requestStatus: "approved", decision: "approve" })
    expect(calls.map((call) => call.method)).toEqual([
      "listControlDisputes",
      "getControlDispute",
      "changeStatus",
      "requestOutcome",
      "decideOutcome",
    ])
    await expect(
      controller.listControlDisputes({ activityId: "services.hire" }, request("control")),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.requestOutcome(
        DISPUTE_ID,
        {
          outcome: "PARTIAL_REFUND",
          buyerRefund: "5700.0000",
          sellerPayout: "15000.0000",
          riderPayout: "4000.0000",
          platformFee: "1000.0000",
          reason: "Partial split approved by control",
        },
        request("control"),
      ),
    ).resolves.toEqual(outcomeRequestView)
    await expect(
      controller.requestOutcome(
        DISPUTE_ID,
        {
          outcome: "PARTIAL_REFUND",
          buyerRefund: "5700.0000",
          riderPayout: "4000.0000",
          platformFee: "1000.0000",
          reason: "Missing seller leg",
        },
        request("control"),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.requestOutcome(
        DISPUTE_ID,
        {
          outcome: "FULL_RELEASE",
          buyerRefund: "1.0000",
          reason: "Client supplied allocation must be refused",
        },
        request("control"),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.decideOutcome(
        DISPUTE_ID,
        REQUEST_ID,
        { decision: "approve", reason: "Self decides", actorUserId: USER_ID },
        request("control"),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("rate limits repeated app and control writes per user", async () => {
    const { controller, calls } = harness()
    for (let index = 0; index < 30; index += 1) {
      await controller.changeStatus(
        DISPUTE_ID,
        { status: "UNDER_REVIEW", reason: "Rate limit synthetic status" },
        request("control"),
      )
    }
    await expect(
      controller.changeStatus(
        DISPUTE_ID,
        { status: "UNDER_REVIEW", reason: "Rate limit synthetic status" },
        request("control"),
      ),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    expect(calls).toHaveLength(30)
  })
})
