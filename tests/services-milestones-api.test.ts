import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesMilestonesController } from "../server/src/api/services-milestones.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  ServicesEvidenceService,
  ServicesMilestonesService,
} from "../server/src/modules/services"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const DELIVERABLE_ID = "01900000-0000-7000-8000-000000000051"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000061"

const milestoneWorkflow = {
  id: MILESTONE_ID,
  engagementId: ENGAGEMENT_ID,
  sequence: 1,
  title: "Full repair",
  description: null,
  amount: "5000.0000",
  currency: "NGN",
  status: "SUBMITTED" as const,
  dueAt: null,
  submittedAt: "2026-12-20T00:00:00.000Z",
  approvedAt: null,
  releasedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  deliverables: [],
  releaseEligibility: {
    eligible: false,
    reasonCode: "AUTO_RELEASE_WINDOW_OPEN" as const,
    autoReleaseAt: "2026-12-27T00:00:00.000Z",
  },
}

const deliverableDetail = {
  id: DELIVERABLE_ID,
  milestoneId: MILESTONE_ID,
  submittedByAccountId: "33333333-3333-4333-8333-333333333333",
  description: "Repair complete",
  evidenceIds: [EVIDENCE_ID],
  status: "SUBMITTED" as const,
  submittedAt: "2026-12-20T00:00:00.000Z",
  reviewedAt: null,
  evidence: [
    {
      evidenceId: EVIDENCE_ID,
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
      scanState: "CLEAN" as const,
    },
  ],
}

function request(): FastifyRequest {
  return {
    audience: "app",
    headers: {},
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: `/v1/services/engagements/${ENGAGEMENT_ID}/milestones`,
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Test User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const milestones = {
    listMilestones: record("listMilestones", [milestoneWorkflow]),
    getMilestone: record("getMilestone", milestoneWorkflow),
    submitDeliverable: record("submitDeliverable", deliverableDetail),
    decideMilestone: record("decideMilestone", {
      ...milestoneWorkflow,
      status: "APPROVED",
      releaseEligibility: {
        eligible: true,
        reasonCode: "CLIENT_ACCEPTED",
        autoReleaseAt: null,
      },
    }),
  } as unknown as ServicesMilestonesService
  const evidence = {
    beginUpload: record("beginUpload", {
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload",
      headers: { "content-type": "application/pdf" },
      expiresAt: "2026-12-20T00:10:00.000Z",
      scanState: "PENDING",
    }),
    signedRead: record("signedRead", {
      url: "https://storage.test/read",
      expiresAt: "2026-12-20T00:05:00.000Z",
    }),
  } as unknown as ServicesEvidenceService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

  return {
    controller: new ServicesMilestonesController(identity, milestones, evidence, config),
    calls,
    session,
  }
}

describe("services milestones controller — participant reads and actions", () => {
  it("lists and reads milestones with session identity", async () => {
    const { controller, calls } = harness()

    await controller.list(ENGAGEMENT_ID, request())
    await controller.detail(ENGAGEMENT_ID, MILESTONE_ID, request())

    expect(calls.map((call) => call.method)).toEqual(["listMilestones", "getMilestone"])
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
    })
    expect(calls[1]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
    })
  })

  it("submits a deliverable and rejects unknown or client-authority fields", async () => {
    const { controller, calls } = harness()
    const body = { description: "Repair complete", evidenceIds: [EVIDENCE_ID] }

    const view = await controller.submitDeliverable(ENGAGEMENT_ID, MILESTONE_ID, body, request())

    expect(view).toMatchObject({ id: DELIVERABLE_ID, status: "SUBMITTED" })
    expect(calls[0]?.method).toBe("submitDeliverable")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      description: "Repair complete",
      evidenceIds: [EVIDENCE_ID],
    })

    for (const bad of [
      { ...body, submittedByAccountId: CLIENT_ACCOUNT_ID },
      { ...body, milestoneId: MILESTONE_ID },
      { ...body, status: "ACCEPTED" },
      { ...body, submittedAt: "2026-12-20T00:00:00.000Z" },
      { ...body, evidenceIds: Array.from({ length: 11 }, () => EVIDENCE_ID) },
      { ...body, evidence: [] },
    ]) {
      await expect(
        controller.submitDeliverable(ENGAGEMENT_ID, MILESTONE_ID, bad, request()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("parses milestone decisions and rejects client-supplied release authority", async () => {
    const { controller, calls } = harness()

    const view = await controller.decideMilestone(
      ENGAGEMENT_ID,
      MILESTONE_ID,
      { decision: "approve", reason: "Work verified" },
      request(),
    )

    expect(view).toMatchObject({ status: "APPROVED" })
    expect(calls[0]?.method).toBe("decideMilestone")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      decision: "approve",
      reason: "Work verified",
    })

    for (const bad of [
      { decision: "approve", releaseNow: true },
      { decision: "approve", releaseEligible: true },
      { decision: "approve", status: "RELEASED" },
      { decision: "approve", amount: "5000.0000" },
      { decision: "release" },
    ]) {
      await expect(
        controller.decideMilestone(ENGAGEMENT_ID, MILESTONE_ID, bad, request()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("records private evidence uploads and reads with session identity", async () => {
    const { controller, calls } = harness()
    const body = {
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
    }

    const upload = await controller.uploadEvidence(ENGAGEMENT_ID, body, request())
    expect(upload).toMatchObject({ evidenceId: EVIDENCE_ID, scanState: "PENDING" })
    expect(calls[0]?.method).toBe("beginUpload")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      engagementId: ENGAGEMENT_ID,
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
    })

    const read = await controller.readEvidence(ENGAGEMENT_ID, EVIDENCE_ID, request())
    expect(read).toMatchObject({ url: "https://storage.test/read" })
    expect(calls[1]?.method).toBe("signedRead")
    expect(calls[1]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      engagementId: ENGAGEMENT_ID,
      evidenceId: EVIDENCE_ID,
    })

    for (const bad of [
      { ...body, ownerAccountId: CLIENT_ACCOUNT_ID },
      { ...body, objectKey: "private/file.pdf" },
      { ...body, bucket: "public-media" },
      { ...body, scanState: "CLEAN" },
    ]) {
      await expect(controller.uploadEvidence(ENGAGEMENT_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("rate limits repeated milestone writes per account with Retry-After", async () => {
    const { controller, calls, session } = harness()
    const body = { description: "Repair complete", evidenceIds: [EVIDENCE_ID] }

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.submitDeliverable(ENGAGEMENT_ID, MILESTONE_ID, body, request())
    }
    await expect(
      controller.submitDeliverable(ENGAGEMENT_ID, MILESTONE_ID, body, request()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID

    await expect(
      controller.submitDeliverable(ENGAGEMENT_ID, MILESTONE_ID, body, request()),
    ).resolves.toMatchObject({ id: DELIVERABLE_ID })
    expect(calls).toHaveLength(31)
  })
})
