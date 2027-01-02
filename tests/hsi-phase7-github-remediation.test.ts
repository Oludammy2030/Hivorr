import { describe, expect, it, vi } from "vitest"

import type { FastifyRequest } from "fastify"

import { SecurityController } from "../server/src/api/security.controller"
import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import {
  GitHubError,
  HttpGitHubRemediationClient,
  UnconfiguredGitHubRemediationClient,
  type GitHubRemediationClient,
  type GitHubRemediationIssue,
} from "../server/src/integrations/github"
import type { IdentityService } from "../server/src/modules/identity"
import {
  SecurityService,
  buildRemediationIssuePayload,
  remediationDigest,
  remediationPayloadSemanticError,
  type InvestigationReportContent,
  type OyeReviewContent,
} from "../server/src/modules/security"
import type { RemediationIssueRequestRow } from "../server/src/worker/security-remediation-repository"
import { SecurityRemediationWorker } from "../server/src/worker/security-remediation-worker"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const INCIDENT_ID = "33333333-3333-4333-8333-333333333333"
const REPORT_ID = "44444444-4444-4444-8444-444444444444"
const REVIEW_ID = "55555555-5555-4555-8555-555555555555"
const REQUEST_ID = "66666666-6666-4666-8666-666666666666"
const EVIDENCE_ID = "77777777-7777-4777-8777-777777777777"
const NOW = "2027-01-02T00:00:00.000Z"

const report: InvestigationReportContent = {
  executiveSummary: "Denied API probing was observed and validated.",
  facts: [{ statement: "Denied request was recorded.", evidenceRefs: [EVIDENCE_ID] }],
  hypotheses: [],
  unknowns: ["Actor identity remains unknown."],
  attackerAssessment: {
    assessedObjective: "Probe protected endpoints.",
    assessedTarget: "/v1/control",
    likelyTechnique: "Automated probing",
    accessOrDataRetrievalSupported: "not_supported",
    confidence: "medium",
    unknowns: ["No access confirmed."],
  },
  defensiveAssessment: "Authorization guards rejected the requests.",
  impactAssessment: "No confirmed impact.",
  rootCause: { status: "unknown", description: "Identity unknown." },
  remediationRecommendations: ["Add stricter rate limiting and alerting."],
  outstandingQuestions: ["Were other endpoints targeted?"],
  conclusion: "Denied probing supported; no access confirmed.",
  evidenceRefs: [EVIDENCE_ID],
}

const review: OyeReviewContent = {
  summary: "Independent review accepted the evidence and conclusion.",
  decision: "ACCEPTED",
  attackerAssessmentReview: {
    assessment: "validated",
    commentary: "The assessment is supported by preserved evidence.",
    evidenceRefs: [EVIDENCE_ID],
  },
  validatedFindings: [
    { statement: "Denied probing is supported by evidence.", evidenceRefs: [EVIDENCE_ID] },
  ],
  challengedConclusions: [],
  missingEvidence: [],
  unsupportedConclusions: [],
  additionalRisks: [],
  remediationAssessment: "Recommended rate limiting is reasonable.",
  requiredCorrections: [],
  residualRisks: [],
  evidenceRefs: [EVIDENCE_ID],
}

const payloadInput = {
  incidentRef: "INC-20270102-ABCD1234",
  incidentId: INCIDENT_ID,
  reportId: REPORT_ID,
  reviewId: REVIEW_ID,
  classification: "authorization" as const,
  severity: "high" as const,
  validatedClassification: "authorization" as const,
  validatedSeverity: "high" as const,
  report,
  review,
}

const requestRow: RemediationIssueRequestRow = {
  id: REQUEST_ID,
  incident_id: INCIDENT_ID,
  report_id: REPORT_ID,
  review_id: REVIEW_ID,
  dedupe_key: `hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`,
  github_marker: `hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`,
  title: "Security remediation: Denied probing is supported by evidence.",
  body: "body",
  payload_digest: "a".repeat(64),
  status: "pending",
  github_issue_number: null,
  github_issue_url: null,
  attempts: 0,
  last_error_code: null,
  next_attempt_at: NOW,
  claimed_by: null,
  claimed_until: null,
  created_by: USER_ID,
  created_at: NOW,
  updated_at: NOW,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("Phase 7 GitHub remediation payload", () => {
  it("builds deterministic bounded title/body/digest/marker from accepted report and review", () => {
    const first = buildRemediationIssuePayload(payloadInput)
    const second = buildRemediationIssuePayload(payloadInput)
    expect(first).toEqual(second)
    expect(first.title.length).toBeGreaterThanOrEqual(5)
    expect(first.title.length).toBeLessThanOrEqual(200)
    expect(first.body.length).toBeGreaterThanOrEqual(10)
    expect(first.body.length).toBeLessThanOrEqual(8000)
    expect(first.marker).toBe(`hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`)
    expect(first.digest).toBe(remediationDigest(first.title, first.body))
    expect(first.body).toContain(first.marker)
    expect(first.body).toContain("ACCEPTED")
    expect(first.body).toContain("validated")
    expect(remediationPayloadSemanticError(first)).toBeNull()
  })

  it("rejects sensitive values in the generated payload", () => {
    const sensitive = buildRemediationIssuePayload({
      ...payloadInput,
      report: { ...report, executiveSummary: "Observed connection from 203.0.113.10." },
    })
    expect(remediationPayloadSemanticError(sensitive)).toContain("network identifier")
    expect(
      remediationPayloadSemanticError({
        title: "Contact person@example.test about remediation",
        body: "Sensitive test body with enough characters.",
      }),
    ).toContain("email")
  })
})

describe("GitHub remediation adapter", () => {
  it("searches by marker and creates only a fixed-origin issue with allowed labels", async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} })
      if (String(url).includes("/search/issues")) {
        return jsonResponse({
          items: [
            {
              number: 42,
              title: "Existing remediation",
              html_url: "https://github.com/Oludammy2030/Hivorr/issues/42",
              state: "open",
              body: `<!-- ${requestRow.github_marker} -->`,
            },
          ],
        })
      }
      return jsonResponse(
        {
          number: 43,
          title: "Created remediation",
          html_url: "https://github.com/Oludammy2030/Hivorr/issues/43",
          state: "open",
          body: "created",
        },
        201,
      )
    })
    const client = new HttpGitHubRemediationClient({
      token: "test-token",
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: fetchMock as typeof fetch,
    })
    const existing = await client.findIssueByMarker(requestRow.github_marker)
    expect(existing).toMatchObject({ number: 42 })
    const created = await client.createIssue({
      title: "Security remediation: test",
      body: "A sufficiently detailed remediation body.",
      labels: ["security-remediation"],
    })
    expect(created).toMatchObject({ number: 43 })
    expect(calls[0]?.url).toMatch(/^https:\/\/api\.github\.com\/search\/issues\?q=/)
    expect(calls[0]?.init.method).toBe("GET")
    expect(calls[1]?.url).toBe("https://api.github.com/repos/Oludammy2030/Hivorr/issues")
    expect(calls[1]?.init.method).toBe("POST")
    expect(calls[1]?.init.redirect).toBe("error")
    expect(JSON.parse(String(calls[1]?.init.body))).toMatchObject({
      labels: ["security-remediation"],
    })
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers.authorization).toBe("Bearer test-token")
  })

  it("fails closed when unconfigured or given invalid input and never returns write methods beyond issue create", async () => {
    const unconfigured = new UnconfiguredGitHubRemediationClient()
    expect(unconfigured.configured).toBe(false)
    await expect(unconfigured.findIssueByMarker("marker-12345")).rejects.toMatchObject({
      code: "github_not_configured",
    })
    const fetchMock = vi.fn(async () => jsonResponse({ message: "forbidden" }, 403))
    const client = new HttpGitHubRemediationClient({
      token: "token",
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: fetchMock as typeof fetch,
    })
    await expect(client.findIssueByMarker("short")).rejects.toMatchObject({
      code: "github_marker_invalid",
    })
    await expect(
      client.createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["other-label"],
      }),
    ).rejects.toMatchObject({ code: "github_issue_invalid" })
    await expect(
      client.createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["security-remediation"],
      }),
    ).rejects.toBeInstanceOf(GitHubError)
    await expect(
      client.createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["security-remediation"],
      }),
    ).rejects.toMatchObject({ code: "github_forbidden" })
    expect(Object.getOwnPropertyNames(HttpGitHubRemediationClient.prototype).sort()).toEqual([
      "constructor",
      "createIssue",
      "findIssueByMarker",
      "request",
    ])
  })
})

describe("SecurityRemediationWorker", () => {
  function createHarness(options?: {
    readonly existing?: GitHubRemediationIssue | null
    readonly createError?: Error
  }) {
    const claimRequests = vi.fn(async () => [requestRow])
    const completeRequest = vi.fn(async () => requestRow)
    const repository = { claimRequests, completeRequest }
    const findIssueByMarker = vi.fn(async () => options?.existing ?? null)
    const createIssue = vi.fn(async () => {
      if (options?.createError) throw options.createError
      return {
        number: 77,
        title: requestRow.title,
        htmlUrl: "https://github.com/Oludammy2030/Hivorr/issues/77",
        state: "open",
        body: requestRow.body,
      }
    })
    const client: GitHubRemediationClient = {
      configured: true,
      findIssueByMarker,
      createIssue,
    }
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const worker = new SecurityRemediationWorker(repository as never, client, {
      pollIntervalMs: 60_000,
      batchSize: 10,
      leaseSeconds: 120,
      logger,
    })
    return { worker, claimRequests, completeRequest, findIssueByMarker, createIssue, logger }
  }

  it("links an existing issue before creating and never duplicates", async () => {
    const harness = createHarness({
      existing: {
        number: 42,
        title: "Existing",
        htmlUrl: "https://github.com/Oludammy2030/Hivorr/issues/42",
        state: "open",
        body: requestRow.github_marker,
      },
    })
    const result = await harness.worker.runOnce()
    expect(result).toEqual({ claimed: 1, created: 0, linkedExisting: 1, failed: 0 })
    expect(harness.createIssue).not.toHaveBeenCalled()
    expect(harness.completeRequest).toHaveBeenCalledWith({
      requestId: REQUEST_ID,
      outcome: "linked_existing",
      issueNumber: 42,
      issueUrl: "https://github.com/Oludammy2030/Hivorr/issues/42",
      errorCode: null,
    })
  })

  it("creates a screened GitHub issue and records the result", async () => {
    const harness = createHarness()
    const result = await harness.worker.runOnce()
    expect(result).toEqual({ claimed: 1, created: 1, linkedExisting: 0, failed: 0 })
    expect(harness.createIssue).toHaveBeenCalledWith({
      title: requestRow.title,
      body: requestRow.body,
      labels: ["security-remediation"],
    })
    expect(harness.completeRequest).toHaveBeenCalledWith({
      requestId: REQUEST_ID,
      outcome: "created",
      issueNumber: 77,
      issueUrl: "https://github.com/Oludammy2030/Hivorr/issues/77",
      errorCode: null,
    })
  })

  it("records failures without throwing or mutating any incident", async () => {
    const harness = createHarness({ createError: new GitHubError("github_forbidden") })
    const result = await harness.worker.runOnce()
    expect(result).toEqual({ claimed: 1, created: 0, linkedExisting: 0, failed: 1 })
    expect(harness.completeRequest).toHaveBeenCalledWith({
      requestId: REQUEST_ID,
      outcome: "failed",
      issueNumber: null,
      issueUrl: null,
      errorCode: "github_forbidden",
    })
    expect(harness.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "security.remediation_issue_failed" }),
    )
  })

  it("does nothing when the client is unconfigured", async () => {
    const repository = { claimRequests: vi.fn(), completeRequest: vi.fn() }
    const worker = new SecurityRemediationWorker(
      repository as never,
      new UnconfiguredGitHubRemediationClient(),
      {
        pollIntervalMs: 60_000,
        batchSize: 10,
        leaseSeconds: 120,
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    )
    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 0,
      created: 0,
      linkedExisting: 0,
      failed: 0,
    })
    expect(repository.claimRequests).not.toHaveBeenCalled()
  })
})

function request(): FastifyRequest {
  return {
    audience: "control",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_control_sid": "session-token" },
    query: {},
    id: "request-phase7",
    correlationId: "corr-phase7",
    ip: "127.0.0.1",
    url: "/v1/control/security/incidents",
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

describe("SecurityController Phase 7 remediation gating", () => {
  function controllerHarness(permissions: readonly string[]) {
    const serviceRequest = vi.fn(async () => ({ id: REQUEST_ID, status: "pending" }))
    const serviceList = vi.fn(async () => ({
      generatedAt: NOW,
      incidentId: INCIDENT_ID,
      requests: [],
    }))
    const serviceGet = vi.fn(async () => ({ request: { id: REQUEST_ID }, attempts: [] }))
    const serviceRetry = vi.fn(async () => ({ id: REQUEST_ID, status: "pending" }))
    const security = {
      requestRemediationIssue: serviceRequest,
      listRemediationIssues: serviceList,
      getRemediationIssue: serviceGet,
      retryRemediationIssue: serviceRetry,
    } as unknown as SecurityService
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("from identity.grants")) return { rows: [] }
      if (sql.includes("from profile.activity_activations")) return { rows: [] }
      if (sql.includes("from profile.verification_cases")) return { rows: [] }
      if (sql.includes("from identity.memberships")) return { rows: [{ present: false }] }
      if (sql.includes("from identity.accounts")) return { rows: [{ kyc_tier: "tier_0" }] }
      if (sql.includes("from admin.role_assignments ra")) {
        return {
          rows: permissions.map((permission) => ({
            source: "role",
            role_key: "founder",
            permission_key: permission,
            scope_type: "platform",
            scope_id: null,
            expires_at: null,
          })),
        }
      }
      if (sql.includes("from admin.access_denials")) return { rows: [] }
      throw new Error(`unexpected query: ${sql.slice(0, 80)}`)
    })
    const database = {
      withTransaction: vi.fn(
        async (
          _options: unknown,
          work: (transaction: { client: { query: typeof query } }) => Promise<unknown>,
        ) => work({ client: { query } }),
      ),
    } as unknown as DatabaseService
    const identity = {
      getSession: async () => ({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        kycTier: "tier_0",
        email: "founder@example.test",
        account: { displayName: "Founder" },
      }),
    } as unknown as IdentityService
    const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
    return {
      controller: new SecurityController(identity, database, security, config),
      serviceRequest,
      serviceList,
      serviceGet,
      serviceRetry,
    }
  }

  it("requires admin.security.remediation plus read for requests/retries and read for reads", async () => {
    const reader = controllerHarness(["admin.security.read"])
    await expect(
      reader.controller.listRemediationIssues(INCIDENT_ID, request()),
    ).resolves.toMatchObject({ incidentId: INCIDENT_ID })
    await expect(
      reader.controller.getRemediationIssue(REQUEST_ID, request()),
    ).resolves.toMatchObject({ request: { id: REQUEST_ID } })
    await expect(
      reader.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      reader.controller.retryRemediationIssue(REQUEST_ID, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const remediationOnly = controllerHarness(["admin.security.remediation"])
    await expect(
      remediationOnly.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const authorized = controllerHarness(["admin.security.remediation", "admin.security.read"])
    await expect(
      authorized.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).resolves.toMatchObject({ id: REQUEST_ID })
    await expect(
      authorized.controller.retryRemediationIssue(REQUEST_ID, request()),
    ).resolves.toMatchObject({ id: REQUEST_ID })
    expect(authorized.serviceRequest).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      expect.objectContaining({ audience: "control" }),
    )
  })
})
