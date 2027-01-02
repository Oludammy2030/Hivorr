import { createHash } from "node:crypto"

import { securitySensitiveValueError } from "./security"
import type { InvestigationReportContent } from "./investigation"
import type { OyeReviewContent } from "./review"
import type { SecurityIncidentClassification, SecurityIncidentSeverity } from "./workflow"

/**
 * HSI Phase 7 deterministic GitHub remediation issue foundation.
 *
 * Pure template/screening helpers and types. No external call is made here;
 * the worker uses a separate least-privilege adapter and durable request rows.
 */
export const REMEDIATION_ISSUE_STATUSES = [
  "pending",
  "claimed",
  "created",
  "linked_existing",
  "failed",
] as const
export type RemediationIssueStatus = (typeof REMEDIATION_ISSUE_STATUSES)[number]

export const REMEDIATION_ISSUE_OUTCOMES = ["created", "linked_existing", "failed"] as const
export type RemediationIssueOutcome = (typeof REMEDIATION_ISSUE_OUTCOMES)[number]

export interface RemediationIssueRequestView {
  readonly id: string
  readonly incidentId: string
  readonly reportId: string
  readonly reviewId: string
  readonly dedupeKey: string
  readonly githubMarker: string
  readonly title: string
  readonly body: string
  readonly payloadDigest: string
  readonly status: RemediationIssueStatus
  readonly githubIssueNumber: number | null
  readonly githubIssueUrl: string | null
  readonly attempts: number
  readonly lastErrorCode: string | null
  readonly nextAttemptAt: string
  readonly claimedBy: string | null
  readonly claimedUntil: string | null
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface RemediationIssueAttemptView {
  readonly id: string
  readonly requestId: string
  readonly attempt: number
  readonly outcome: RemediationIssueOutcome
  readonly githubIssueNumber: number | null
  readonly githubIssueUrl: string | null
  readonly errorCode: string | null
  readonly actorKind: "user" | "worker"
  readonly workerId: string | null
  readonly recordedAt: string
}

export interface RemediationIssueRequestDetailView {
  readonly request: RemediationIssueRequestView
  readonly attempts: readonly RemediationIssueAttemptView[]
}

export interface RemediationIssueRequestListResult {
  readonly generatedAt: string
  readonly incidentId: string
  readonly requests: readonly RemediationIssueRequestView[]
}

export interface RemediationIssuePayload {
  readonly title: string
  readonly body: string
  readonly digest: string
  readonly marker: string
}

function oneLine(value: string, max: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= max) return normalized
  return `${normalized.slice(0, Math.max(0, max - 3))}...`
}

function boundedList(values: readonly string[], maxItems: number, maxLength: number): string[] {
  return values.slice(0, maxItems).map((value) => oneLine(value, maxLength))
}

export function remediationDigest(title: string, body: string): string {
  return createHash("sha256").update(`${title}\n${body}`, "utf8").digest("hex")
}

/**
 * Builds the deterministic screened issue payload from an accepted Phase 4
 * report and Phase 5 review, linked incident identity and incident taxonomy.
 * No arbitrary user title/body input is accepted.
 */
export function buildRemediationIssuePayload(input: {
  readonly incidentRef: string
  readonly incidentId: string
  readonly reportId: string
  readonly reviewId: string
  readonly classification: SecurityIncidentClassification
  readonly severity: SecurityIncidentSeverity
  readonly validatedClassification: SecurityIncidentClassification | null
  readonly validatedSeverity: SecurityIncidentSeverity | null
  readonly report: InvestigationReportContent
  readonly review: OyeReviewContent
}): RemediationIssuePayload {
  const marker = `hivorr-remediation:${input.incidentId}:${input.reviewId}`
  const findingSummary =
    input.review.validatedFindings.length > 0
      ? (input.review.validatedFindings[0]?.statement ?? input.report.executiveSummary)
      : input.report.executiveSummary
  const title = oneLine(`Security remediation: ${findingSummary}`, 200)
  const validatedFindings =
    input.review.validatedFindings.length > 0
      ? input.review.validatedFindings
          .slice(0, 3)
          .map(
            (finding, index) =>
              `${index + 1}. ${oneLine(finding.statement, 200)} (evidence: ${finding.evidenceRefs.slice(0, 3).join(", ")})`,
          )
          .join("\n")
      : "- No additional validated findings were listed by the reviewer."
  const remediationRecommendations =
    input.report.remediationRecommendations.length > 0
      ? boundedList(input.report.remediationRecommendations, 4, 200)
          .map((item, index) => `${index + 1}. ${item}`)
          .join("\n")
      : "- No specific remediation recommendation was recorded in the report."
  const outstandingQuestions =
    input.report.outstandingQuestions.length > 0
      ? boundedList(input.report.outstandingQuestions, 2, 150)
          .map((item, index) => `${index + 1}. ${item}`)
          .join("\n")
      : "- None recorded."
  const requiredTests = [
    "Add a regression test that reproduces each validated finding or records why it is not reproducible.",
    "Add or update security tests covering the affected component, authorization boundary and root cause.",
    "Confirm the acceptance criteria below are met with executed test evidence.",
  ]
    .map((item, index) => `${index + 1}. ${item}`)
    .join("\n")
  const body = [
    `## Security remediation issue`,
    ``,
    `- Incident: ${input.incidentRef} (${input.incidentId})`,
    `- Primary report: ${input.reportId}`,
    `- Independent review: ${input.reviewId}`,
    `- Review decision: ${input.review.decision}`,
    `- Classification: ${input.validatedClassification ?? input.classification}${input.validatedClassification ? " (validated)" : " (candidate)"}`,
    `- Severity: ${input.validatedSeverity ?? input.severity}${input.validatedSeverity ? " (validated)" : " (candidate)"}`,
    ``,
    `### Problem`,
    oneLine(input.report.executiveSummary, 800),
    ``,
    `### Validated findings`,
    validatedFindings,
    ``,
    `### Reviewer summary`,
    oneLine(input.review.summary, 800),
    ``,
    `### Defensive assessment`,
    oneLine(input.report.defensiveAssessment, 500),
    ``,
    `### Impact assessment`,
    oneLine(input.report.impactAssessment, 500),
    ``,
    `### Root cause`,
    oneLine(input.report.rootCause.description, 400),
    ``,
    `### Remediation recommendations`,
    remediationRecommendations,
    ``,
    `### Outstanding questions`,
    outstandingQuestions,
    ``,
    `### Acceptance criteria`,
    `1. Every validated finding and remediation recommendation above is addressed or explicitly dispositioned.`,
    `2. Affected component and authorization boundary behavior is covered by executed tests.`,
    `3. Independent verification confirms the fix and no regression in the affected security control.`,
    ``,
    `### Required tests`,
    requiredTests,
    ``,
    `<!-- ${marker} -->`,
  ].join("\n")
  return {
    title,
    body,
    digest: remediationDigest(title, body),
    marker,
  }
}

export function remediationPayloadSemanticError(payload: {
  readonly title: string
  readonly body: string
}): string | null {
  if (payload.title.length < 5 || payload.title.length > 200) {
    return "The remediation issue title must be between 5 and 200 characters."
  }
  if (payload.body.length < 10 || payload.body.length > 8000) {
    return "The remediation issue body must be between 10 and 8000 characters."
  }
  if (payload.title.includes("hivorr-remediation:")) {
    return "The remediation issue title must not contain a remediation marker."
  }
  if (!payload.title.startsWith("Security remediation:")) {
    return "The remediation issue title must use the approved remediation template."
  }
  const titleProblem = securitySensitiveValueError(payload.title)
  if (titleProblem) return titleProblem
  for (const line of payload.body.split("\n")) {
    const lineProblem = securitySensitiveValueError(line)
    if (lineProblem) return lineProblem
  }
  const markerOccurrences = payload.body.split("hivorr-remediation:").length - 1
  if (markerOccurrences === 0) {
    return "The remediation issue body must include the remediation marker."
  }
  if (markerOccurrences > 1) {
    return "The remediation issue body must not contain embedded remediation markers."
  }
  return null
}

export function remediationDedupeKey(incidentId: string, reviewId: string): string {
  return `hivorr-remediation:${incidentId}:${reviewId}`
}
