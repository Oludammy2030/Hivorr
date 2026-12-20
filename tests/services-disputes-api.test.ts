import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesDisputesController } from "../server/src/api/services-disputes.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesDisputesService } from "../server/src/modules/services"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000051"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000061"
const REQUEST_ID = "01900000-0000-7000-8000-000000000071"

const dispute = {
  id: DISPUTE_ID,
  engagementId: ENGAGEMENT_ID,
  milestoneId: MILESTONE_ID,
  escrowId: "01900000-0000-7000-8000-000000000081",
  openedByAccountId: ACCOUNT_ID,
  respondentAccountId: "33333333-3333-4333-8333-333333333333",
  status: "OPENED",
  outcome: null,
  releaseAmount: null,
  refundAmount: null,
  currency: "NGN",
  disputedAmount: "5000.0000",
  createdAt: "2026-12-20T10:00:00.000Z",
  updatedAt: "2026-12-20T10:00:00.000Z",
  resolvedAt: null,
}

const approvalRequest = {
  id: REQUEST_ID,
  reference: "APR-ABC123456",
  actionType: "service.dispute_outcome",
  targetType: "service_dispute",
  targetId: DISPUTE_ID,
  status: "pending",
  reason: "Evidence supports a partial split",
  requesterUserId: USER_ID,
  requesterName: "Operator",
  requesterEmail: "operator@example.test",
  createdAt: "2026-12-20T10:00:00.000Z",
  decidedAt: null,
}

const decision = {
  requestId: REQUEST_ID,
  requestReference: "APR-ABC123456",
  requestStatus: "approved",
  decision: "approve",
  dispute: {
    ...dispute,
    outcome: "PARTIAL_RELEASE_REFUND",
    releaseAmount: "2000.0000",
    refundAmount: "3000.0000",
    resolvedAt: "2026-12-20T11:00:00.000Z",
  },
}

const evidence = {
  evidenceId: EVIDENCE_ID,
  contentType: "application/pdf",
  sizeBytes: 1024,
  sha256: "a".repeat(64),
  scanState: "PENDING",
}

function request(method = "POST", url = "/v1/services/engagements/x/disputes"): FastifyRequest {
  return {
    audience: url.includes("/control/") ? "control" : "app",
    headers: { "user-agent": "vitest" },
    cookies: {
      "__Host-hivorr_app_sid": "session-token",
      "__Host-hivorr_control_sid": "session-token",
    },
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
    account: { displayName: "User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const disputes = {
    openDispute: record("openDispute", dispute),
    listEngagementDisputes: record("listEngagementDisputes", [dispute]),
    getDispute: record("getDispute", dispute),
    beginEvidenceUpload: record("beginEvidenceUpload", {
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload",
      headers: { "content-type": "application/pdf" },
      expiresAt: "2026-12-20T10:10:00.000Z",
      scanState: "PENDING",
    }),
    listEvidence: record("listEvidence", [evidence]),
    signedEvidenceRead: record("signedEvidenceRead", {
      url: "https://storage.test/read",
      expiresAt: "2026-12-20T10:05:00.000Z",
    }),
    getControlDispute: record("getControlDispute", dispute),
    changeStatus: record("changeStatus", { ...dispute, status: "UNDER_REVIEW" }),
    requestOutcome: record("requestOutcome", approvalRequest),
    decideOutcome: record("decideOutcome", decision),
  } as unknown as ServicesDisputesService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ServicesDisputesController(identity, disputes, config),
    calls,
    session,
  }
}

describe("services disputes controller — party routes", () => {
  it("opens a dispute with a strict body and session identity", async () => {
    const { controller, calls } = harness()
    const result = await controller.openDispute(
      ENGAGEMENT_ID,
      { milestoneId: MILESTONE_ID, reason: "The work does not match the brief" },
      request(),
    )
    expect(result).toEqual(dispute)
    expect(calls[0]).toEqual({
      method: "openDispute",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        context: expect.objectContaining({ audience: "app", environment: "staging" }),
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        reason: "The work does not match the brief",
      },
    })

    for (const bad of [
      {},
      { reason: "tiny" },
      { reason: "The work does not match the brief", amount: "5000.0000" },
      { reason: "The work does not match the brief", status: "UNDER_REVIEW" },
      { reason: "The work does not match the brief", openedByAccountId: ACCOUNT_ID },
    ]) {
      await expect(controller.openDispute(ENGAGEMENT_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("lists and reads disputes with session identity", async () => {
    const { controller, calls } = harness()
    await expect(controller.listEngagementDisputes(ENGAGEMENT_ID, request("GET"))).resolves.toEqual(
      [dispute],
    )
    await expect(controller.getDispute(DISPUTE_ID, request("GET"))).resolves.toEqual(dispute)
    expect(calls.map((call) => call.method)).toEqual(["listEngagementDisputes", "getDispute"])
    expect(calls[0]?.input).toMatchObject({ engagementId: ENGAGEMENT_ID })
    expect(calls[1]?.input).toMatchObject({ disputeId: DISPUTE_ID })
  })

  it("records private evidence metadata and reads clean evidence", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.uploadEvidence(
        DISPUTE_ID,
        {
          contentType: "application/pdf",
          sizeBytes: 1024,
          sha256: "a".repeat(64),
        },
        request(),
      ),
    ).resolves.toMatchObject({ evidenceId: EVIDENCE_ID, scanState: "PENDING" })
    await expect(controller.listEvidence(DISPUTE_ID, request("GET"))).resolves.toEqual([evidence])
    await expect(
      controller.readEvidence(DISPUTE_ID, EVIDENCE_ID, request("GET")),
    ).resolves.toMatchObject({ url: "https://storage.test/read" })
    expect(calls.map((call) => call.method)).toEqual([
      "beginEvidenceUpload",
      "listEvidence",
      "signedEvidenceRead",
    ])

    for (const bad of [
      { contentType: "application/pdf", sizeBytes: 1024, sha256: "short" },
      { contentType: "application/pdf", sizeBytes: 1024, sha256: "a".repeat(64), fileName: "x" },
      { contentType: "x", sizeBytes: 1024, sha256: "a".repeat(64) },
    ]) {
      await expect(controller.uploadEvidence(DISPUTE_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })
})

describe("services disputes controller — control routes", () => {
  it("reads and changes procedural status with a strict body", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.getControlDispute(DISPUTE_ID, request("GET", "/v1/control/services/disputes/x")),
    ).resolves.toEqual(dispute)
    await expect(
      controller.changeStatus(
        DISPUTE_ID,
        { status: "UNDER_REVIEW", reason: "Review has started" },
        request("POST", "/v1/control/services/disputes/x/status"),
      ),
    ).resolves.toMatchObject({ status: "UNDER_REVIEW" })
    expect(calls[1]?.input).toMatchObject({
      disputeId: DISPUTE_ID,
      status: "UNDER_REVIEW",
      reason: "Review has started",
    })

    for (const bad of [
      { status: "RESOLVED", reason: "Not a procedural status" },
      { status: "UNDER_REVIEW", reason: "no" },
      { status: "UNDER_REVIEW", reason: "Review has started", outcome: "REFUND_TO_CLIENT" },
    ]) {
      await expect(
        controller.changeStatus(
          DISPUTE_ID,
          bad,
          request("POST", "/v1/control/services/disputes/x/status"),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("requests and decides an outcome with strict bodies", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.requestOutcome(
        DISPUTE_ID,
        {
          outcome: "PARTIAL_RELEASE_REFUND",
          releaseAmount: "2000.0000",
          refundAmount: "3000.0000",
          reason: "Evidence supports a partial split",
        },
        request("POST", "/v1/control/services/disputes/x/outcomes"),
      ),
    ).resolves.toEqual(approvalRequest)
    await expect(
      controller.decideOutcome(
        DISPUTE_ID,
        REQUEST_ID,
        { decision: "approve", reason: "Independently reviewed the evidence" },
        request("POST", "/v1/control/services/disputes/x/outcomes/y/decide"),
      ),
    ).resolves.toEqual(decision)
    expect(calls[0]?.input).toMatchObject({
      disputeId: DISPUTE_ID,
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "3000.0000",
    })
    expect(calls[1]?.input).toMatchObject({
      disputeId: DISPUTE_ID,
      requestId: REQUEST_ID,
      decision: "approve",
    })

    for (const bad of [
      { outcome: "REFUND_TO_CLIENT", reason: "ok" },
      { outcome: "REFUND_TO_CLIENT", reason: "ok reason", releaseAmount: "1.0000", extra: true },
      { outcome: "INVALID_OUTCOME", reason: "ok reason" },
    ]) {
      await expect(
        controller.requestOutcome(
          DISPUTE_ID,
          bad,
          request("POST", "/v1/control/services/disputes/x/outcomes"),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      { decision: "approve", reason: "no" },
      { decision: "cancel", reason: "Independently reviewed" },
      { decision: "approve", reason: "Independently reviewed", outcome: "REFUND_TO_CLIENT" },
    ]) {
      await expect(
        controller.decideOutcome(
          DISPUTE_ID,
          REQUEST_ID,
          bad,
          request("POST", "/v1/control/services/disputes/x/outcomes/y/decide"),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("rate limits repeated writes per user with Retry-After", async () => {
    const { controller, session } = harness()
    const body = { status: "UNDER_REVIEW", reason: "Review has started" }
    const controlRequest = request("POST", "/v1/control/services/disputes/x/status")
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.changeStatus(DISPUTE_ID, body, controlRequest)
    }
    await expect(controller.changeStatus(DISPUTE_ID, body, controlRequest)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    session.userId = "99999999-9999-4999-8999-999999999999"
    await expect(controller.changeStatus(DISPUTE_ID, body, controlRequest)).resolves.toMatchObject({
      status: "UNDER_REVIEW",
    })
  })
})
