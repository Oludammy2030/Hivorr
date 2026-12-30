import { createHash } from "node:crypto"

import { z } from "zod"

import { canonicalSecurityJson, securitySensitiveValueError } from "./security"

/**
 * HSI Phase 4 ỌGBỌ́N investigation foundation.
 *
 * Read-only tool boundaries, structured report contract helpers and
 * deterministic canonical digest. No AI execution, external call or write
 * capability is present here.
 */
export const OGBON_AGENT_IDENTITY = "ogbon" as const
export type OgBonAgentIdentity = typeof OGBON_AGENT_IDENTITY

export const OGBON_TOOL_POLICY = [
  {
    toolKey: "security.events.read",
    description: "Read bounded minimised security events under admin.security.read",
    accessMode: "read_only",
  },
  {
    toolKey: "security.evidence.metadata.read",
    description: "Read private security evidence metadata under admin.security.read",
    accessMode: "read_only",
  },
  {
    toolKey: "security.defense.read",
    description:
      "Read approved deterministic defensive rules and actions under admin.security.read",
    accessMode: "read_only",
  },
] as const
export type OgBonTool = (typeof OGBON_TOOL_POLICY)[number]
export type OgBonToolKey = OgBonTool["toolKey"]

export const INVESTIGATION_RUN_STATUSES = ["registered", "report_submitted"] as const
export type InvestigationRunStatus = (typeof INVESTIGATION_RUN_STATUSES)[number]

export const INVESTIGATION_PROVIDER_STATES = ["not_configured", "configured"] as const
export type InvestigationProviderState = (typeof INVESTIGATION_PROVIDER_STATES)[number]

export const REPORT_CONFIDENCE_LEVELS = ["low", "medium", "high", "unknown"] as const
export type ReportConfidence = (typeof REPORT_CONFIDENCE_LEVELS)[number]

export const REPORT_ACCESS_SUPPORT = ["confirmed", "suspected", "not_supported", "unknown"] as const
export type ReportAccessSupport = (typeof REPORT_ACCESS_SUPPORT)[number]

export const REPORT_ROOT_CAUSE_STATUSES = ["confirmed", "suspected", "unknown"] as const
export type ReportRootCauseStatus = (typeof REPORT_ROOT_CAUSE_STATUSES)[number]

const confidenceSchema = z.enum(REPORT_CONFIDENCE_LEVELS)
const accessSupportSchema = z.enum(REPORT_ACCESS_SUPPORT)
const rootCauseStatusSchema = z.enum(REPORT_ROOT_CAUSE_STATUSES)

/**
 * Strict structured ỌGBỌ́N report contract. Any future model/provider output
 * is untrusted data and must parse through this schema (and the semantic
 * checks below) before it can be stored as a validated report.
 */
export const ogbonInvestigationReportSchema = z.strictObject({
  executiveSummary: z.string().min(5).max(2000),
  facts: z
    .array(
      z.strictObject({
        statement: z.string().min(5).max(1000),
        evidenceRefs: z.array(z.string().uuid()).min(1).max(20),
      }),
    )
    .min(1)
    .max(50),
  hypotheses: z
    .array(
      z.strictObject({
        statement: z.string().min(5).max(1000),
        confidence: confidenceSchema,
        evidenceRefs: z.array(z.string().uuid()).min(1).max(20),
      }),
    )
    .max(50),
  unknowns: z.array(z.string().min(1).max(1000)).max(50),
  attackerAssessment: z.strictObject({
    assessedObjective: z.string().min(5).max(1000),
    assessedTarget: z.string().min(1).max(1000),
    likelyTechnique: z.string().min(1).max(1000),
    accessOrDataRetrievalSupported: accessSupportSchema,
    confidence: confidenceSchema,
    unknowns: z.array(z.string().min(1).max(1000)).max(20),
  }),
  defensiveAssessment: z.string().min(5).max(2000),
  impactAssessment: z.string().min(5).max(2000),
  rootCause: z.strictObject({
    status: rootCauseStatusSchema,
    description: z.string().min(1).max(1000),
  }),
  remediationRecommendations: z.array(z.string().min(1).max(1000)).max(50),
  outstandingQuestions: z.array(z.string().min(1).max(1000)).max(30),
  conclusion: z.string().min(5).max(2000),
  evidenceRefs: z.array(z.string().uuid()).min(1).max(100),
})

export interface InvestigationReportFact {
  readonly statement: string
  readonly evidenceRefs: readonly string[]
}

export interface InvestigationReportHypothesis {
  readonly statement: string
  readonly confidence: ReportConfidence
  readonly evidenceRefs: readonly string[]
}

export interface InvestigationReportAttackerAssessment {
  readonly assessedObjective: string
  readonly assessedTarget: string
  readonly likelyTechnique: string
  readonly accessOrDataRetrievalSupported: ReportAccessSupport
  readonly confidence: ReportConfidence
  readonly unknowns: readonly string[]
}

export interface InvestigationReportRootCause {
  readonly status: ReportRootCauseStatus
  readonly description: string
}

export interface InvestigationReportContent {
  readonly executiveSummary: string
  readonly facts: readonly InvestigationReportFact[]
  readonly hypotheses: readonly InvestigationReportHypothesis[]
  readonly unknowns: readonly string[]
  readonly attackerAssessment: InvestigationReportAttackerAssessment
  readonly defensiveAssessment: string
  readonly impactAssessment: string
  readonly rootCause: InvestigationReportRootCause
  readonly remediationRecommendations: readonly string[]
  readonly outstandingQuestions: readonly string[]
  readonly conclusion: string
  readonly evidenceRefs: readonly string[]
}

export interface InvestigationRunView {
  readonly id: string
  readonly agentIdentity: OgBonAgentIdentity
  readonly status: InvestigationRunStatus
  readonly providerState: InvestigationProviderState
  readonly eventIds: readonly string[]
  readonly evidenceIds: readonly string[]
  readonly sourceCaseId: string | null
  readonly reason: string
  readonly registeredBy: string
  readonly registeredAt: string
  readonly statusUpdatedAt: string
  readonly latestReportVersion: number | null
  readonly toolPolicy: readonly OgBonTool[]
}

export interface InvestigationReportView {
  readonly id: string
  readonly runId: string
  readonly version: number
  readonly report: InvestigationReportContent
  readonly evidenceRefs: readonly string[]
  readonly reportDigest: string
  readonly validationStatus: "validated"
  readonly supersedesId: string | null
  readonly submittedBy: string
  readonly submittedAt: string
}

export interface InvestigationRunListFilters {
  readonly limit?: number
  readonly cursor?: string
  readonly status?: InvestigationRunStatus
}

export interface InvestigationRunListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly investigations: readonly InvestigationRunView[]
}

export interface InvestigationReportListResult {
  readonly generatedAt: string
  readonly investigationId: string
  readonly reports: readonly InvestigationReportView[]
}

export interface RegisterInvestigationInput {
  readonly eventIds: readonly string[]
  readonly evidenceIds: readonly string[]
  readonly caseId?: string | null
  readonly reason: string
}

/**
 * Returns the canonical evidence reference set for a structured report,
 * sorted and deduplicated. Top-level references are combined with fact and
 * hypothesis evidence references.
 */
export function collectReportEvidenceRefs(report: InvestigationReportContent): readonly string[] {
  const refs = new Set<string>(report.evidenceRefs)
  for (const fact of report.facts) for (const id of fact.evidenceRefs) refs.add(id)
  for (const hypothesis of report.hypotheses) for (const id of hypothesis.evidenceRefs) refs.add(id)
  return [...refs].sort()
}

/**
 * Deterministic semantic checks beyond structural Zod validation:
 * every nested fact/hypothesis evidence reference must be included in the
 * report's top-level evidenceRefs, and free-text values must not contain
 * secrets, raw IPv4 identifiers or email addresses.
 */
export function investigationReportSemanticError(
  report: InvestigationReportContent,
): string | null {
  if (report.evidenceRefs.length < 1) return "At least one evidence reference is required."
  const allowed = new Set(report.evidenceRefs)
  for (const fact of report.facts) {
    if (fact.evidenceRefs.length < 1) {
      return "Every fact must cite at least one preserved evidence reference."
    }
  }
  for (const hypothesis of report.hypotheses) {
    if (hypothesis.evidenceRefs.length < 1) {
      return "Every hypothesis must cite at least one preserved evidence reference."
    }
    for (const id of hypothesis.evidenceRefs) {
      if (!allowed.has(id)) {
        return "Hypothesis evidence references must be included in the report evidenceRefs."
      }
    }
  }
  for (const fact of report.facts) {
    for (const id of fact.evidenceRefs) {
      if (!allowed.has(id)) {
        return "Fact evidence references must be included in the report evidenceRefs."
      }
    }
  }
  return securitySensitiveValueError(report)
}

export function investigationReportDigest(report: InvestigationReportContent): string {
  return createHash("sha256").update(canonicalSecurityJson(report), "utf8").digest("hex")
}
