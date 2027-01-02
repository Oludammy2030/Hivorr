import { readFileSync } from "node:fs"

import { describe, expect, it, vi } from "vitest"

import type { FastifyRequest } from "fastify"

import { SecurityController } from "../server/src/api/security.controller"
import { parseSecurityGithubConfig, type ApiConfig } from "../server/src/config"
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
        title: "Security remediation: contact person@example.test",
        body: "Sensitive test body with enough characters.",
      }),
    ).toContain("email")
  })

  it("requires the approved title template and rejects embedded/namespace markers", () => {
    expect(
      remediationPayloadSemanticError({
        title: "Arbitrary remediation title",
        body: "A valid remediation body with enough characters.",
      }),
    ).toContain("approved remediation template")
    expect(
      remediationPayloadSemanticError({
        title: `Security remediation: marker ${requestRow.github_marker}`,
        body: "A valid remediation body with enough characters.",
      }),
    ).toContain("must not contain a remediation marker")
    expect(
      remediationPayloadSemanticError({
        title: "Security remediation: valid title",
        body: `Body with ${requestRow.github_marker} and <!-- ${requestRow.github_marker} --> embedded.`,
      }),
    ).toContain("embedded remediation markers")
    expect(
      remediationPayloadSemanticError({
        title: "Security remediation: valid title",
        body: "A valid remediation body without any marker text.",
      }),
    ).toContain("must include the remediation marker")
  })

  it("bounds the generated payload within 8000 characters for maximum-size report and review content", () => {
    const payload = buildRemediationIssuePayload({
      ...payloadInput,
      report: {
        ...report,
        executiveSummary: "A".repeat(5000),
        facts: Array.from({ length: 40 }, (_, index) => ({
          statement: `Fact ${index} ${"B".repeat(1000)}`,
          evidenceRefs: [EVIDENCE_ID],
        })),
        unknowns: Array.from({ length: 20 }, () => `Unknown ${"C".repeat(500)}`),
        defensiveAssessment: "D".repeat(5000),
        impactAssessment: "E".repeat(5000),
        rootCause: { status: "confirmed", description: "F".repeat(1000) },
        remediationRecommendations: Array.from(
          { length: 30 },
          (_, index) => `${index} ${"G".repeat(1000)}`,
        ),
        outstandingQuestions: Array.from(
          { length: 30 },
          (_, index) => `${index} ${"H".repeat(1000)}`,
        ),
        conclusion: "I".repeat(5000),
        evidenceRefs: [EVIDENCE_ID],
      } as InvestigationReportContent,
      review: {
        ...review,
        summary: "J".repeat(5000),
        validatedFindings: Array.from({ length: 30 }, (_, index) => ({
          statement: `${index} ${"K".repeat(1000)}`,
          evidenceRefs: Array.from({ length: 20 }, () => EVIDENCE_ID),
        })),
        challengedConclusions: Array.from({ length: 20 }, (_, index) => ({
          statement: `${index} L${"M".repeat(500)}`,
          reason: `R${"N".repeat(500)}`,
          evidenceRefs: [EVIDENCE_ID],
        })),
        missingEvidence: Array.from({ length: 20 }, () => `N${"O".repeat(500)}`),
        unsupportedConclusions: Array.from({ length: 20 }, () => `P${"Q".repeat(500)}`),
        additionalRisks: Array.from({ length: 20 }, () => `R${"S".repeat(500)}`),
        remediationAssessment: "T".repeat(5000),
        requiredCorrections: Array.from({ length: 20 }, () => `U${"V".repeat(500)}`),
        residualRisks: Array.from({ length: 20 }, () => `W${"X".repeat(500)}`),
        evidenceRefs: Array.from({ length: 20 }, () => EVIDENCE_ID),
      } as OyeReviewContent,
    })
    expect(payload.body.length).toBeLessThanOrEqual(8000)
    expect(payload.title.length).toBeLessThanOrEqual(200)
    expect(payload.body).toContain(payload.marker)
    expect(remediationPayloadSemanticError(payload)).toBeNull()
  })

  it("screens credential, secret and PII vectors across generated report/review fields", () => {
    const vectors: readonly (readonly [string, string])[] = [
      ["Bearer abcdef123456", "credentials"],
      ["Basic dXNlcjpwYXNz", "credentials"],
      ["ghp_abcdef1234567890", "credentials"],
      ["github_pat_abcdef1234567890", "credentials"],
      ["sk_live_abc123456", "credentials"],
      ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature", "credentials"],
      [`-----BEGIN ${"RSA PRIVATE KEY-----"}`, "credentials"],
      ["password=hunter2", "credentials"],
      ["api_key: abcdef", "credentials"],
      ["203.0.113.10", "network identifier"],
      ["person@example.test", "email"],
    ]
    for (const [vector, expected] of vectors) {
      expect(
        remediationPayloadSemanticError({
          title: "Security remediation: screening probe",
          body: `Body contains ${vector}.\n\n<!-- ${requestRow.github_marker} -->`,
        }),
      ).toContain(expected)
    }
    const injected = buildRemediationIssuePayload({
      ...payloadInput,
      report: {
        ...report,
        rootCause: { status: "unknown", description: "Contact person@example.test." },
        remediationRecommendations: ["Use password=hunter2 during testing."],
      },
      review: {
        ...review,
        summary: "Review leaked ghp_abcdef1234567890.",
        validatedFindings: [
          { statement: "Bearer abcdef123456 appeared in logs.", evidenceRefs: [EVIDENCE_ID] },
        ],
      },
    })
    expect(remediationPayloadSemanticError(injected)).toContain("credentials")
  })

  it("excludes raw evidence/facts/hypotheses and unapproved review content from the issue body", () => {
    const excluded = {
      facts: [{ statement: "EXCLUDED_FACT_SENTINEL", evidenceRefs: [EVIDENCE_ID] }],
      hypotheses: [
        {
          statement: "EXCLUDED_HYPOTHESIS_SENTINEL",
          rationale: "SENTINEL_RATIONALE",
          evidenceRefs: [EVIDENCE_ID],
        },
      ],
      unknowns: ["EXCLUDED_UNKNOWN_SENTINEL"],
      conclusion: "EXCLUDED_CONCLUSION_SENTINEL",
      challengedConclusions: [
        {
          statement: "EXCLUDED_CHALLENGED_SENTINEL",
          reason: "SENTINEL_CHALLENGE_REASON",
          evidenceRefs: [EVIDENCE_ID],
        },
      ],
      missingEvidence: ["EXCLUDED_MISSING_EVIDENCE_SENTINEL"],
      unsupportedConclusions: ["EXCLUDED_UNSUPPORTED_SENTINEL"],
      additionalRisks: ["EXCLUDED_ADDITIONAL_RISK_SENTINEL"],
      requiredCorrections: ["EXCLUDED_REQUIRED_CORRECTION_SENTINEL"],
      residualRisks: ["EXCLUDED_RESIDUAL_RISK_SENTINEL"],
    } as Partial<InvestigationReportContent> & Partial<OyeReviewContent>
    const payload = buildRemediationIssuePayload({
      ...payloadInput,
      report: { ...report, ...excluded } as InvestigationReportContent,
      review: { ...review, ...excluded } as OyeReviewContent,
    })
    for (const sentinel of [
      "EXCLUDED_FACT_SENTINEL",
      "EXCLUDED_HYPOTHESIS_SENTINEL",
      "SENTINEL_RATIONALE",
      "EXCLUDED_UNKNOWN_SENTINEL",
      "EXCLUDED_CONCLUSION_SENTINEL",
      "EXCLUDED_CHALLENGED_SENTINEL",
      "SENTINEL_CHALLENGE_REASON",
      "EXCLUDED_MISSING_EVIDENCE_SENTINEL",
      "EXCLUDED_UNSUPPORTED_SENTINEL",
      "EXCLUDED_ADDITIONAL_RISK_SENTINEL",
      "EXCLUDED_REQUIRED_CORRECTION_SENTINEL",
      "EXCLUDED_RESIDUAL_RISK_SENTINEL",
    ]) {
      expect(payload.body).not.toContain(sentinel)
    }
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

  it("fails the search when GitHub reports incomplete_results and falls back to labelled issue listing", async () => {
    const urls: string[] = []
    const incompleteClient = new HttpGitHubRemediationClient({
      token: "token",
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) => {
        urls.push(String(url))
        return jsonResponse({ items: [], incomplete_results: true })
      }) as typeof fetch,
    })
    await expect(
      incompleteClient.findIssueByMarker(requestRow.github_marker),
    ).rejects.toMatchObject({
      code: "github_search_incomplete",
    })
    expect(urls).toHaveLength(1)

    urls.length = 0
    const fallbackClient = new HttpGitHubRemediationClient({
      token: "token",
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) => {
        urls.push(String(url))
        if (String(url).includes("/search/issues")) return jsonResponse({ items: [] })
        return jsonResponse([
          {
            number: 90,
            title: "Pull request should be ignored",
            html_url: "https://github.com/Oludammy2030/Hivorr/pull/90",
            state: "open",
            body: requestRow.github_marker,
            pull_request: { url: "https://api.github.com/repos/x/y/pulls/90" },
          },
          {
            number: 91,
            title: "Existing labelled issue",
            html_url: "https://github.com/Oludammy2030/Hivorr/issues/91",
            state: "open",
            body: `<!-- ${requestRow.github_marker} -->`,
          },
        ])
      }) as typeof fetch,
    })
    const found = await fallbackClient.findIssueByMarker(requestRow.github_marker)
    expect(found).toMatchObject({ number: 91 })
    expect(urls[1]).toBe(
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues?labels=security-remediation&state=all&per_page=100&page=1",
    )
  })

  it("paginates the labelled fallback across bounded pages and matches configured repository case-insensitively", async () => {
    const urls: string[] = []
    const fullPage = Array.from({ length: 100 }, (_, index) => ({
      number: index + 1,
      title: `Other issue ${index + 1}`,
      html_url: `https://github.com/Oludammy2030/Hivorr/issues/${index + 1}`,
      state: "open",
      body: "no marker here",
    }))
    const paginatedClient = new HttpGitHubRemediationClient({
      token: "token",
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) => {
        urls.push(String(url))
        if (String(url).includes("/search/issues")) return jsonResponse({ items: [] })
        if (String(url).endsWith("page=1")) return jsonResponse(fullPage)
        return jsonResponse([
          {
            number: 500,
            title: "Found on page two",
            html_url: "https://github.com/Oludammy2030/Hivorr/issues/500",
            state: "open",
            body: `<!-- ${requestRow.github_marker} -->`,
          },
        ])
      }) as typeof fetch,
    })
    await expect(
      paginatedClient.findIssueByMarker(requestRow.github_marker),
    ).resolves.toMatchObject({ number: 500 })
    expect(urls.filter((url) => url.includes("/repos/"))).toEqual([
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues?labels=security-remediation&state=all&per_page=100&page=1",
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues?labels=security-remediation&state=all&per_page=100&page=2",
    ])

    const caseClient = new HttpGitHubRemediationClient({
      token: "token",
      repository: "oludammy2030/hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) => {
        if (String(url).includes("/search/issues")) {
          return jsonResponse({
            items: [
              {
                number: 7,
                title: "Case-insensitive repository match",
                html_url: "https://github.com/Oludammy2030/Hivorr/issues/7",
                state: "open",
                body: `<!-- ${requestRow.github_marker} -->`,
              },
            ],
          })
        }
        throw new Error("fallback should not be called")
      }) as typeof fetch,
    })
    await expect(caseClient.findIssueByMarker(requestRow.github_marker)).resolves.toMatchObject({
      number: 7,
    })
  })

  it("maps rate-limited 403/429 responses to github_rate_limited and sanitises other errors", async () => {
    const makeClient = (status: number, headers?: Record<string, string>) =>
      new HttpGitHubRemediationClient({
        token: "secret-token-value",
        repository: "Oludammy2030/Hivorr",
        timeoutMs: 1000,
        fetchImpl: (async () =>
          new Response(JSON.stringify({ message: "nope" }), {
            status,
            headers: { "content-type": "application/json", ...(headers ?? {}) },
          })) as typeof fetch,
      })
    await expect(
      makeClient(403, { "x-ratelimit-remaining": "0", "retry-after": "60" })
        .findIssueByMarker(requestRow.github_marker)
        .catch((error: unknown) => {
          expect(String(error)).not.toContain("secret-token-value")
          throw error
        }),
    ).rejects.toMatchObject({ code: "github_rate_limited" })
    await expect(
      makeClient(403).createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["security-remediation"],
      }),
    ).rejects.toMatchObject({ code: "github_forbidden" })
    await expect(
      makeClient(429, { "retry-after": "120" }).findIssueByMarker(requestRow.github_marker),
    ).rejects.toMatchObject({ code: "github_rate_limited" })
    await expect(makeClient(500).findIssueByMarker(requestRow.github_marker)).rejects.toMatchObject(
      { code: "github_http_failed" },
    )
  })

  it("handles timeouts, network failures, invalid/oversized responses and constructor validation", async () => {
    const token = "secret-token-value"
    try {
      new HttpGitHubRemediationClient({
        token,
        repository: "bad repo",
        timeoutMs: 1000,
        fetchImpl: vi.fn() as unknown as typeof fetch,
      })
      throw new Error("expected repository validation error")
    } catch (error) {
      expect(error).toMatchObject({ code: "github_repository_invalid" })
    }
    try {
      new HttpGitHubRemediationClient({
        token: "invalid token",
        repository: "Oludammy2030/Hivorr",
        timeoutMs: 1000,
        fetchImpl: vi.fn() as unknown as typeof fetch,
      })
      throw new Error("expected token validation error")
    } catch (error) {
      expect(error).toMatchObject({ code: "github_token_invalid" })
    }

    const timeoutClient = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () => {
        throw Object.assign(new Error("timed out"), { name: "TimeoutError" })
      }) as typeof fetch,
    })
    await expect(timeoutClient.findIssueByMarker(requestRow.github_marker)).rejects.toMatchObject({
      code: "github_timeout",
    })

    const networkClient = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () => {
        throw new Error(`network failed for ${token}`)
      }) as typeof fetch,
    })
    await expect(
      networkClient.findIssueByMarker(requestRow.github_marker).catch((error: unknown) => {
        expect(String(error)).not.toContain(token)
        throw error
      }),
    ).rejects.toMatchObject({ code: "github_network_failed" })

    const invalidJsonClient = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () => new Response("{not json", { status: 200 })) as typeof fetch,
    })
    await expect(
      invalidJsonClient.findIssueByMarker(requestRow.github_marker),
    ).rejects.toMatchObject({ code: "github_response_invalid" })

    const oversizedClient = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () =>
        new Response(`"${"a".repeat(2_100_000)}"`, { status: 200 })) as typeof fetch,
    })
    await expect(oversizedClient.findIssueByMarker(requestRow.github_marker)).rejects.toMatchObject(
      { code: "github_response_too_large" },
    )

    const nonArrayFallback = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) =>
        String(url).includes("/search/issues")
          ? jsonResponse({ items: [] })
          : jsonResponse({ message: "not an array" })) as typeof fetch,
    })
    await expect(
      nonArrayFallback.findIssueByMarker(requestRow.github_marker),
    ).rejects.toMatchObject({ code: "github_response_invalid" })

    const wrongRepositoryIssue = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async (url: unknown) =>
        String(url).includes("/search/issues")
          ? jsonResponse({
              items: [
                {
                  number: 1,
                  title: "x",
                  html_url: "https://github.com/other/repo/issues/1",
                  state: "open",
                  body: requestRow.github_marker,
                },
              ],
            })
          : jsonResponse([])) as typeof fetch,
    })
    await expect(
      wrongRepositoryIssue.findIssueByMarker(requestRow.github_marker),
    ).resolves.toBeNull()
    const wrongRepositoryCreate = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () =>
        jsonResponse(
          {
            number: 1,
            title: "x",
            html_url: "https://github.com/other/repo/issues/1",
            state: "open",
            body: "body",
          },
          201,
        )) as typeof fetch,
    })
    await expect(
      wrongRepositoryCreate.createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["security-remediation"],
      }),
    ).rejects.toMatchObject({ code: "github_response_invalid" })

    const rateClient = new HttpGitHubRemediationClient({
      token,
      repository: "Oludammy2030/Hivorr",
      timeoutMs: 1000,
      fetchImpl: (async () =>
        new Response("{}", { status: 403, headers: { "retry-after": "60" } })) as typeof fetch,
    })
    try {
      await rateClient.findIssueByMarker(requestRow.github_marker)
      throw new Error("expected rate limit error")
    } catch (error) {
      expect(error).toMatchObject({ code: "github_rate_limited", retryAfterSeconds: 60 })
    }
    await expect(
      new UnconfiguredGitHubRemediationClient().createIssue({
        title: "Security remediation: test",
        body: "A sufficiently detailed remediation body.",
        labels: ["security-remediation"],
      }),
    ).rejects.toMatchObject({ code: "github_not_configured" })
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
    expect(harness.claimRequests).toHaveBeenCalledWith(1, 120)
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

  it("logs claim failures without throwing and logs completion failures", async () => {
    const claimRequests = vi.fn(async () => {
      throw new Error("claim unavailable")
    })
    const completeRequest = vi.fn()
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const worker = new SecurityRemediationWorker(
      { claimRequests, completeRequest } as never,
      {
        configured: true,
        findIssueByMarker: vi.fn(),
        createIssue: vi.fn(),
      },
      { pollIntervalMs: 60_000, leaseSeconds: 120, logger },
    )
    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 0,
      created: 0,
      linkedExisting: 0,
      failed: 0,
    })
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: "security.remediation_claim_failed" }),
    )

    const completeFailureHarness = createHarness({
      createError: new GitHubError("github_rate_limited"),
    })
    completeFailureHarness.completeRequest.mockRejectedValue(new Error("complete failed"))
    await expect(completeFailureHarness.worker.runOnce()).resolves.toEqual({
      claimed: 1,
      created: 0,
      linkedExisting: 0,
      failed: 1,
    })
    expect(completeFailureHarness.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "security.remediation_complete_failed",
        requestId: REQUEST_ID,
      }),
    )
    expect(completeFailureHarness.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "security.remediation_issue_failed",
        errorCode: "github_rate_limited",
      }),
    )
  })

  it("records search failures, unexpected errors and long codes without creating issues", async () => {
    const searchFailure = createHarness()
    searchFailure.findIssueByMarker.mockRejectedValueOnce(new GitHubError("github_timeout"))
    await expect(searchFailure.worker.runOnce()).resolves.toEqual({
      claimed: 1,
      created: 0,
      linkedExisting: 0,
      failed: 1,
    })
    expect(searchFailure.createIssue).not.toHaveBeenCalled()
    expect(searchFailure.completeRequest).toHaveBeenCalledWith({
      requestId: REQUEST_ID,
      outcome: "failed",
      issueNumber: null,
      issueUrl: null,
      errorCode: "github_timeout",
    })

    const unexpected = createHarness({ createError: new Error("unexpected failure") })
    await unexpected.worker.runOnce()
    expect(unexpected.completeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: "github_unexpected_error" }),
    )
    const longCode = "x".repeat(150)
    const truncated = createHarness({ createError: new GitHubError(longCode) })
    await truncated.worker.runOnce()
    expect(truncated.completeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: "x".repeat(100) }),
    )
  })

  it("relinks an existing issue after a completion failure instead of creating a duplicate", async () => {
    const harness = createHarness()
    harness.completeRequest.mockRejectedValue(new Error("completion unavailable"))
    await expect(harness.worker.runOnce()).resolves.toEqual({
      claimed: 1,
      created: 0,
      linkedExisting: 0,
      failed: 1,
    })
    expect(harness.createIssue).toHaveBeenCalledTimes(1)
    expect(harness.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: "security.remediation_complete_failed" }),
    )

    harness.completeRequest.mockResolvedValue(requestRow)
    harness.findIssueByMarker.mockResolvedValue({
      number: 77,
      title: requestRow.title,
      htmlUrl: "https://github.com/Oludammy2030/Hivorr/issues/77",
      state: "open",
      body: requestRow.body,
    })
    await expect(harness.worker.runOnce()).resolves.toEqual({
      claimed: 1,
      created: 0,
      linkedExisting: 1,
      failed: 0,
    })
    expect(harness.createIssue).toHaveBeenCalledTimes(1)
    expect(harness.completeRequest).toHaveBeenLastCalledWith({
      requestId: REQUEST_ID,
      outcome: "linked_existing",
      issueNumber: 77,
      issueUrl: "https://github.com/Oludammy2030/Hivorr/issues/77",
      errorCode: null,
    })
  })

  it("does nothing when the client is unconfigured", async () => {
    const repository = { claimRequests: vi.fn(), completeRequest: vi.fn() }
    const worker = new SecurityRemediationWorker(
      repository as never,
      new UnconfiguredGitHubRemediationClient(),
      {
        pollIntervalMs: 60_000,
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

function request(audience = "control"): FastifyRequest {
  const cookie = audience === "control" ? "__Host-hivorr_control_sid" : "__Host-hivorr_app_sid"
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: { [cookie]: "session-token" },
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
  function controllerHarness(permissions: readonly string[], denials: readonly string[] = []) {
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
      if (sql.includes("from admin.access_denials")) {
        return {
          rows: denials.map((permission) => ({
            permission_key: permission,
            scope_type: "platform",
            scope_id: null,
            expires_at: null,
          })),
        }
      }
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
    await expect(
      authorized.controller.listRemediationIssues(INCIDENT_ID, request()),
    ).resolves.toMatchObject({ incidentId: INCIDENT_ID })
    await expect(
      authorized.controller.getRemediationIssue(REQUEST_ID, request()),
    ).resolves.toMatchObject({ request: { id: REQUEST_ID } })
    expect(authorized.serviceList).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      expect.objectContaining({ audience: "control" }),
    )
    expect(authorized.serviceGet).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      REQUEST_ID,
      expect.objectContaining({ audience: "control" }),
    )
    expect(authorized.serviceRetry).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      REQUEST_ID,
      expect.objectContaining({ audience: "control" }),
    )
  })

  it("rejects wrong audience and denials, propagates errors and rate limits remediation requests", async () => {
    const wrongAudience = controllerHarness(["admin.security.remediation", "admin.security.read"])
    await expect(
      wrongAudience.controller.requestRemediationIssue(INCIDENT_ID, request("app")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      wrongAudience.controller.listRemediationIssues(INCIDENT_ID, request("app")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      wrongAudience.controller.getRemediationIssue(REQUEST_ID, request("app")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      wrongAudience.controller.retryRemediationIssue(REQUEST_ID, request("app")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    const denied = controllerHarness(
      ["admin.security.remediation", "admin.security.read"],
      ["admin.security.remediation", "admin.security.read"],
    )
    await expect(
      denied.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      denied.controller.listRemediationIssues(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(denied.serviceRequest).not.toHaveBeenCalled()
    expect(denied.serviceList).not.toHaveBeenCalled()

    const errors = controllerHarness(["admin.security.remediation", "admin.security.read"])
    errors.serviceRequest.mockRejectedValueOnce(
      Object.assign(new Error("conflict"), { code: "CONFLICT", statusCode: 409 }),
    )
    errors.serviceList.mockRejectedValueOnce(
      Object.assign(new Error("not found"), { code: "NOT_FOUND", statusCode: 404 }),
    )
    errors.serviceGet.mockRejectedValueOnce(
      Object.assign(new Error("validation"), { code: "VALIDATION_FAILED", statusCode: 400 }),
    )
    errors.serviceRetry.mockRejectedValueOnce(
      Object.assign(new Error("conflict"), { code: "CONFLICT", statusCode: 409 }),
    )
    await expect(
      errors.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      errors.controller.listRemediationIssues(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      errors.controller.getRemediationIssue(REQUEST_ID, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      errors.controller.retryRemediationIssue(REQUEST_ID, request()),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const rateReader = controllerHarness(["admin.security.read"])
    for (let index = 0; index < 60; index += 1) {
      await rateReader.controller.listRemediationIssues(INCIDENT_ID, request())
    }
    await expect(
      rateReader.controller.listRemediationIssues(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    const rateWriter = controllerHarness(["admin.security.remediation", "admin.security.read"])
    for (let index = 0; index < 30; index += 1) {
      await rateWriter.controller.requestRemediationIssue(INCIDENT_ID, request())
    }
    await expect(
      rateWriter.controller.requestRemediationIssue(INCIDENT_ID, request()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    await expect(
      rateWriter.controller.retryRemediationIssue(REQUEST_ID, request()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
  })
})

describe("Phase 7 configuration fail-closed behavior", () => {
  const token = "ghp_phase7_secret_token_value"

  it("is disabled for the api role and whenever repository/token are missing or invalid", () => {
    const apiConfigured = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        SECURITY_GITHUB_TOKEN: token,
      },
      "api",
    )
    expect(apiConfigured.enabled).toBe(false)
    expect(JSON.stringify(apiConfigured)).not.toContain(token)

    const missingToken = parseSecurityGithubConfig(
      { SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr" },
      "worker",
    )
    expect(missingToken.enabled).toBe(false)
    expect(missingToken.repository).toBeUndefined()

    const invalidRepository = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "not a repo",
        SECURITY_GITHUB_TOKEN: token,
      },
      "worker",
    )
    expect(invalidRepository.enabled).toBe(false)

    const invalidToken = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        SECURITY_GITHUB_TOKEN: "has space",
      },
      "worker",
    )
    expect(invalidToken.enabled).toBe(false)

    const missingRepository = parseSecurityGithubConfig({ SECURITY_GITHUB_TOKEN: token }, "worker")
    expect(missingRepository.enabled).toBe(false)

    const blankValues = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "   ",
        SECURITY_GITHUB_TOKEN: " ",
      },
      "worker",
    )
    expect(blankValues.enabled).toBe(false)

    const invalidTuning = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        SECURITY_GITHUB_TOKEN: token,
        SECURITY_GITHUB_POLL_INTERVAL_MS: "100",
      },
      "worker",
    )
    expect(invalidTuning.enabled).toBe(false)
  })

  it("enables only for a fully valid worker configuration and bounds tuning values", () => {
    const defaults = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        SECURITY_GITHUB_TOKEN: token,
      },
      "worker",
    )
    expect(defaults).toMatchObject({
      enabled: true,
      pollIntervalMs: 60000,
      requestTimeoutMs: 10000,
    })
    const enabled = parseSecurityGithubConfig(
      {
        SECURITY_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        SECURITY_GITHUB_TOKEN: token,
        SECURITY_GITHUB_POLL_INTERVAL_MS: "120000",
        SECURITY_GITHUB_REQUEST_TIMEOUT_MS: "5000",
      },
      "worker",
    )
    expect(enabled).toMatchObject({
      enabled: true,
      repository: "Oludammy2030/Hivorr",
      token,
      pollIntervalMs: 120000,
      requestTimeoutMs: 5000,
    })
    const contract = JSON.parse(readFileSync("config/configuration-contract.json", "utf8")) as {
      keys: { name: string; source: string; classification: string; requiredIn: string[] }[]
    }
    expect(contract.keys.find((entry) => entry.name === "SECURITY_GITHUB_TOKEN")).toMatchObject({
      source: "config",
      classification: "secret",
      requiredIn: [],
    })
    expect(
      contract.keys.find((entry) => entry.name === "SECURITY_GITHUB_REPOSITORY"),
    ).toMatchObject({
      source: "config",
      classification: "public",
      requiredIn: [],
    })
  })
})

describe("SecurityService Phase 7 remediation foundation", () => {
  const remediationRow = {
    id: REQUEST_ID,
    incident_id: INCIDENT_ID,
    report_id: REPORT_ID,
    review_id: REVIEW_ID,
    dedupe_key: `hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`,
    github_marker: `hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`,
    title: "Security remediation: Denied probing is supported by evidence.",
    body: "## Security remediation issue\n\nA detailed screened remediation body.",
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
  const incidentRow = {
    id: INCIDENT_ID,
    incident_ref: "INC-20270102-ABCD1234",
    state: "REVIEW_ACCEPTED",
    classification_candidate: "authorization",
    severity_candidate: "high",
    classification_validated: "authorization",
    severity_validated: "high",
  }
  const bindingRow = {
    report_id: REPORT_ID,
    review_id: REVIEW_ID,
    report,
    review,
    decision: "ACCEPTED",
  }
  const context = {
    audience: "control" as const,
    environment: "staging" as const,
    ip: "127.0.0.1",
    userAgent: "vitest",
    correlationId: "corr-phase7",
  }

  function remediationServiceHarness(options?: {
    readonly incident?: typeof incidentRow | null
    readonly incidentState?: string
    readonly binding?: typeof bindingRow | null
    readonly decision?: string
    readonly report?: InvestigationReportContent
    readonly review?: OyeReviewContent
    readonly requestRow?: typeof remediationRow
    readonly requestError?: { readonly code: string; readonly message: string }
    readonly retryRow?: typeof remediationRow
    readonly retryError?: { readonly code: string; readonly message: string }
    readonly listRows?: readonly (typeof remediationRow)[]
    readonly readRow?: typeof remediationRow | null
    readonly attemptRows?: readonly Record<string, unknown>[]
  }) {
    const auditCalls: unknown[][] = []
    const appendEventCalls: unknown[][] = []
    const queryCalls: { sql: string; values: readonly unknown[] }[] = []
    const query = vi.fn(async (sql: string, values: readonly unknown[] = []) => {
      queryCalls.push({ sql, values })
      if (sql.includes("insert into platform.audit_log")) {
        auditCalls.push([...values])
        return { rows: [] }
      }
      if (sql.includes("security.get_defensive_rules")) return { rows: [] }
      if (sql.includes("security.append_event")) {
        appendEventCalls.push([...values])
        return { rows: [{ event_id: EVIDENCE_ID, inserted: true }] }
      }
      if (sql.includes("from security.request_remediation_issue($1")) {
        if (options?.requestError) {
          throw Object.assign(new Error(options.requestError.message), {
            code: options.requestError.code,
          })
        }
        return { rows: [options?.requestRow ?? remediationRow] }
      }
      if (sql.includes("from security.request_remediation_issue_retry($1")) {
        if (options?.retryError) {
          throw Object.assign(new Error(options.retryError.message), {
            code: options.retryError.code,
          })
        }
        return { rows: [options?.retryRow ?? remediationRow] }
      }
      if (sql.includes("from security.workflow_transitions t")) {
        const binding = options?.binding === undefined ? bindingRow : options.binding
        return {
          rows: binding
            ? [
                {
                  ...binding,
                  report: options?.report ?? report,
                  review: options?.review ?? review,
                  decision: options?.decision ?? binding.decision,
                },
              ]
            : [],
        }
      }
      if (sql.includes("select id from security.incidents where id = $1")) {
        return { rows: options?.incident === null ? [] : [{ id: INCIDENT_ID }] }
      }
      if (sql.includes("from security.incidents where id = $1")) {
        if (options?.incident === null) return { rows: [] }
        return {
          rows: [
            {
              ...(options?.incident ?? incidentRow),
              state: options?.incidentState ?? (options?.incident ?? incidentRow).state,
            },
          ],
        }
      }
      if (sql.includes("from security.remediation_issue_attempts")) {
        return { rows: options?.attemptRows ?? [] }
      }
      if (
        sql.includes("from security.remediation_issue_requests") &&
        sql.includes("where incident_id")
      ) {
        return { rows: options?.listRows ?? [remediationRow] }
      }
      if (sql.includes("from security.remediation_issue_requests where id = $1")) {
        if (options?.readRow === null) return { rows: [] }
        return { rows: [options?.readRow ?? options?.requestRow ?? remediationRow] }
      }
      throw new Error(`unexpected query: ${sql.slice(0, 120)}`)
    })
    const transaction = { query, client: { query } }
    const database = {
      withTransaction: vi.fn(async (_options: unknown, work: (tx: typeof transaction) => unknown) =>
        work(transaction),
      ),
    } as unknown as DatabaseService
    return {
      service: new SecurityService(database, { configured: true } as never, {} as never),
      auditCalls,
      appendEventCalls,
      queryCalls,
    }
  }

  it("requests a deterministic screened issue through the definer function, audits and emits an event", async () => {
    const harness = remediationServiceHarness()
    const result = await harness.service.requestRemediationIssue(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      context,
    )
    expect(result).toMatchObject({
      id: REQUEST_ID,
      incidentId: INCIDENT_ID,
      reportId: REPORT_ID,
      reviewId: REVIEW_ID,
      status: "pending",
      attempts: 0,
      githubIssueNumber: null,
      githubIssueUrl: null,
    })
    const call = harness.queryCalls.find((entry) =>
      entry.sql.includes("from security.request_remediation_issue($1"),
    )
    expect(call?.values[0]).toBe(USER_ID)
    expect(call?.values[1]).toBe(INCIDENT_ID)
    expect(String(call?.values[2])).toMatch(/^Security remediation:/)
    expect(String(call?.values[3])).toContain(`hivorr-remediation:${INCIDENT_ID}:${REVIEW_ID}`)
    expect(call?.values[4]).toBe(
      remediationDigest(String(call?.values[2]), String(call?.values[3])),
    )
    expect(harness.auditCalls[0]?.[4]).toBe("security.remediation_issue_requested")
    expect(harness.auditCalls[0]?.[15]).toBe("admin.security.remediation")
    expect(harness.appendEventCalls).toHaveLength(1)
    const event = JSON.parse(String(harness.appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(event.eventType).toBe("security.remediation_issue_requested")
    expect(JSON.stringify(harness.auditCalls)).not.toContain("Denied probing")
    expect(JSON.stringify(harness.auditCalls)).not.toContain(
      "A detailed screened remediation body.",
    )
    expect(JSON.stringify(event)).not.toContain("Denied probing")
    expect(JSON.stringify(event)).not.toContain("A detailed screened remediation body.")
  })

  it("rejects ineligible incidents, missing/unaccepted reviews and sensitive payloads before the DB request", async () => {
    for (const state of ["DETECTED", "REVIEW_REJECTED", "REVIEW_NEEDS_REVISION"]) {
      const harness = remediationServiceHarness({ incidentState: state })
      await expect(
        harness.service.requestRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          context,
        ),
      ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
      expect(
        harness.queryCalls.some((entry) =>
          entry.sql.includes("from security.request_remediation_issue($1"),
        ),
      ).toBe(false)
    }
    for (const binding of [null, { ...bindingRow, decision: "REJECTED" }]) {
      const harness = remediationServiceHarness({ binding })
      await expect(
        harness.service.requestRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          context,
        ),
      ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
      expect(
        harness.queryCalls.some((entry) =>
          entry.sql.includes("from security.request_remediation_issue($1"),
        ),
      ).toBe(false)
    }
    const sensitive = remediationServiceHarness({
      report: { ...report, executiveSummary: "Observed connection from 203.0.113.10." },
    })
    await expect(
      sensitive.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(
      sensitive.queryCalls.some((entry) =>
        entry.sql.includes("from security.request_remediation_issue($1"),
      ),
    ).toBe(false)
  })

  it("maps DB payload, retry and permission failures to deterministic API errors", async () => {
    const sensitive = remediationServiceHarness({
      requestError: {
        code: "22023",
        message: "security_remediation_payload_sensitive",
      },
    })
    await expect(
      sensitive.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    const retryCap = remediationServiceHarness({
      retryError: {
        code: "23514",
        message: "security_remediation_retry_not_allowed",
      },
    })
    await expect(
      retryCap.service.retryRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        REQUEST_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    const forbidden = remediationServiceHarness({
      requestError: { code: "42501", message: "security_remediation_forbidden" },
    })
    await expect(
      forbidden.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })

  it("lists requests, reads one request with attempts and retries pending/failed requests with audit/event", async () => {
    const harness = remediationServiceHarness({
      attemptRows: [
        {
          id: EVIDENCE_ID,
          request_id: REQUEST_ID,
          attempt: 1,
          outcome: "failed",
          github_issue_number: null,
          github_issue_url: null,
          error_code: "github_timeout",
          actor_kind: "worker",
          worker_id: "phase7-worker",
          recorded_at: NOW,
        },
      ],
    })
    const listed = await harness.service.listRemediationIssues(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      context,
    )
    expect(listed).toMatchObject({
      incidentId: INCIDENT_ID,
      requests: [{ id: REQUEST_ID, incidentId: INCIDENT_ID }],
    })
    const detail = await harness.service.getRemediationIssue(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      REQUEST_ID,
      context,
    )
    expect(detail.request).toMatchObject({ id: REQUEST_ID })
    expect(detail.attempts).toEqual([
      expect.objectContaining({
        attempt: 1,
        outcome: "failed",
        errorCode: "github_timeout",
        workerId: "phase7-worker",
      }),
    ])
    const retried = await harness.service.retryRemediationIssue(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      REQUEST_ID,
      context,
    )
    expect(retried).toMatchObject({ id: REQUEST_ID, status: "pending" })
    expect(harness.auditCalls.map((call) => call[4])).toEqual([
      "security.remediation_issues_read",
      "security.remediation_issue_read",
      "security.remediation_issue_retry_requested",
    ])
    expect(
      harness.appendEventCalls.some((call) =>
        String(call[0]).includes("security.remediation_issue_retry_requested"),
      ),
    ).toBe(true)
  })

  it("accepts every approved post-review incident state and rejects invalid ids/missing records", async () => {
    for (const state of [
      "REVIEW_ACCEPTED",
      "REMEDIATION_INITIATED",
      "REMEDIATION_VERIFIED",
      "INCIDENT_RESOLVED",
      "INCIDENT_CLOSED",
    ]) {
      const harness = remediationServiceHarness({ incidentState: state })
      await expect(
        harness.service.requestRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          context,
        ),
      ).resolves.toMatchObject({ id: REQUEST_ID })
    }
    for (const invalid of ["not-a-uuid", "11111111-1111-4111-8111-11111111111z"]) {
      const harness = remediationServiceHarness()
      await expect(
        harness.service.requestRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          invalid,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
      await expect(
        harness.service.listRemediationIssues(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          invalid,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
      await expect(
        harness.service.getRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          invalid,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
      await expect(
        harness.service.retryRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          invalid,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    const missingIncident = remediationServiceHarness({ incident: null })
    await expect(
      missingIncident.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      missingIncident.service.listRemediationIssues(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    const missingRequest = remediationServiceHarness({ readRow: null })
    await expect(
      missingRequest.service.getRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        REQUEST_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("maps every remediation DB error marker to a deterministic API error", async () => {
    const digest = remediationServiceHarness({
      requestError: { code: "22023", message: "security_remediation_digest_mismatch" },
    })
    await expect(
      digest.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
      message: expect.stringContaining("digest"),
    })
    const payload = remediationServiceHarness({
      requestError: { code: "22023", message: "security_remediation_payload_invalid" },
    })
    await expect(
      payload.service.requestRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
      message: expect.stringContaining("payload"),
    })
    for (const marker of [
      "security_remediation_incident_ineligible",
      "security_remediation_review_required",
    ]) {
      const conflict = remediationServiceHarness({
        requestError: { code: "23514", message: marker },
      })
      await expect(
        conflict.service.requestRemediationIssue(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          context,
        ),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        statusCode: 409,
        message: expect.stringContaining("not eligible"),
      })
    }
    const notFound = remediationServiceHarness({
      retryError: { code: "P0002", message: "security_remediation_request_not_found" },
    })
    await expect(
      notFound.service.retryRemediationIssue(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        REQUEST_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
