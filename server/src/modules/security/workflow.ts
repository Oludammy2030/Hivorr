import { z } from "zod"

import { securitySensitiveValueError } from "./security"

/**
 * HSI Phase 6 deterministic security workflow foundation.
 *
 * Explicit incident state machine, strict transition contract, deterministic
 * review-decision mapping and bounded-cycle helpers. No AI execution, external
 * call, notification, GitHub write or blocking capability is present here.
 */
export const SECURITY_INCIDENT_STATES = [
  "DETECTED",
  "EVIDENCE_PRESERVED",
  "INVESTIGATION_INITIATED",
  "PRIMARY_INVESTIGATION_COMPLETED",
  "INDEPENDENT_REVIEW_INITIATED",
  "REVIEW_ACCEPTED",
  "REVIEW_NEEDS_REVISION",
  "REVIEW_REJECTED",
  "ESCALATED_TO_HUMAN",
  "REMEDIATION_INITIATED",
  "REMEDIATION_VERIFIED",
  "INCIDENT_RESOLVED",
  "INCIDENT_CLOSED",
  "REOPENED",
] as const
export type SecurityIncidentState = (typeof SECURITY_INCIDENT_STATES)[number]

export const SECURITY_INCIDENT_CLASSIFICATIONS = [
  "authentication",
  "authorization",
  "api_abuse",
  "malware",
  "data_access",
  "configuration",
  "infrastructure",
  "other",
] as const
export type SecurityIncidentClassification = (typeof SECURITY_INCIDENT_CLASSIFICATIONS)[number]

export const SECURITY_INCIDENT_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
  "unknown",
] as const
export type SecurityIncidentSeverity = (typeof SECURITY_INCIDENT_SEVERITIES)[number]

export const SECURITY_INCIDENT_MAX_REVIEW_ROUNDS = 3

export const SECURITY_INCIDENT_TRANSITIONS: Readonly<
  Record<SecurityIncidentState, readonly SecurityIncidentState[]>
> = {
  DETECTED: ["EVIDENCE_PRESERVED"],
  EVIDENCE_PRESERVED: ["INVESTIGATION_INITIATED"],
  INVESTIGATION_INITIATED: ["PRIMARY_INVESTIGATION_COMPLETED"],
  PRIMARY_INVESTIGATION_COMPLETED: ["INDEPENDENT_REVIEW_INITIATED"],
  INDEPENDENT_REVIEW_INITIATED: ["REVIEW_ACCEPTED", "REVIEW_NEEDS_REVISION", "REVIEW_REJECTED"],
  REVIEW_ACCEPTED: ["REMEDIATION_INITIATED", "INCIDENT_RESOLVED"],
  REVIEW_NEEDS_REVISION: ["INVESTIGATION_INITIATED", "ESCALATED_TO_HUMAN"],
  REVIEW_REJECTED: ["ESCALATED_TO_HUMAN"],
  ESCALATED_TO_HUMAN: [
    "INVESTIGATION_INITIATED",
    "REMEDIATION_INITIATED",
    "INCIDENT_RESOLVED",
    "INCIDENT_CLOSED",
  ],
  REMEDIATION_INITIATED: ["REMEDIATION_VERIFIED"],
  REMEDIATION_VERIFIED: ["INCIDENT_RESOLVED"],
  INCIDENT_RESOLVED: ["INCIDENT_CLOSED"],
  INCIDENT_CLOSED: ["REOPENED"],
  REOPENED: ["INVESTIGATION_INITIATED"],
}

export const SECURITY_INCIDENT_REVIEW_DECISION_TARGETS: Readonly<
  Record<"ACCEPTED" | "NEEDS REVISION" | "REJECTED", SecurityIncidentState>
> = {
  ACCEPTED: "REVIEW_ACCEPTED",
  "NEEDS REVISION": "REVIEW_NEEDS_REVISION",
  REJECTED: "REVIEW_REJECTED",
}

export const securityIncidentStateSchema = z.enum(SECURITY_INCIDENT_STATES)
export const securityIncidentClassificationSchema = z.enum(SECURITY_INCIDENT_CLASSIFICATIONS)
export const securityIncidentSeveritySchema = z.enum(SECURITY_INCIDENT_SEVERITIES)

export const createSecurityIncidentSchema = z.strictObject({
  eventIds: z.array(z.string().uuid()).min(1).max(20),
  evidenceIds: z.array(z.string().uuid()).max(100).optional(),
  caseId: z.string().uuid().nullable().optional(),
  runId: z.string().uuid().nullable().optional(),
  classification: securityIncidentClassificationSchema,
  severity: securityIncidentSeveritySchema,
  reason: z.string().min(5).max(2000),
})

export const transitionSecurityIncidentSchema = z.strictObject({
  targetState: securityIncidentStateSchema,
  reason: z.string().min(5).max(2000),
  runId: z.string().uuid().nullable().optional(),
  reportId: z.string().uuid().nullable().optional(),
  reviewId: z.string().uuid().nullable().optional(),
  evidenceIds: z.array(z.string().uuid()).min(1).max(100).nullable().optional(),
  verificationReference: z.string().min(1).max(500).nullable().optional(),
  validatedClassification: securityIncidentClassificationSchema.nullable().optional(),
  validatedSeverity: securityIncidentSeveritySchema.nullable().optional(),
})

export interface SecurityIncidentView {
  readonly id: string
  readonly incidentRef: string
  readonly state: SecurityIncidentState
  readonly classificationCandidate: SecurityIncidentClassification
  readonly severityCandidate: SecurityIncidentSeverity
  readonly classificationValidated: SecurityIncidentClassification | null
  readonly severityValidated: SecurityIncidentSeverity | null
  readonly eventIds: readonly string[]
  readonly evidenceIds: readonly string[]
  readonly caseId: string | null
  readonly runId: string | null
  readonly reason: string
  readonly cycle: number
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedBy: string
  readonly updatedAt: string
}

export interface WorkflowTransitionView {
  readonly id: string
  readonly incidentId: string
  readonly runId: string | null
  readonly evidenceIds: readonly string[]
  readonly fromState: SecurityIncidentState | null
  readonly toState: SecurityIncidentState
  readonly actorType: "user" | "system"
  readonly actorUserId: string | null
  readonly reason: string
  readonly reportId: string | null
  readonly reviewId: string | null
  readonly verificationReference: string | null
  readonly validationResult: "accepted"
  readonly correlationId: string | null
  readonly createdAt: string
}

export interface SecurityIncidentListFilters {
  readonly limit?: number
  readonly cursor?: string
  readonly state?: SecurityIncidentState
}

export interface SecurityIncidentListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly incidents: readonly SecurityIncidentView[]
}

export interface SecurityIncidentTransitionListFilters {
  readonly limit?: number
  readonly cursor?: string
}

export interface SecurityIncidentTransitionListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly incidentId: string
  readonly transitions: readonly WorkflowTransitionView[]
}

export interface CreateSecurityIncidentInput {
  readonly eventIds: readonly string[]
  readonly evidenceIds?: readonly string[]
  readonly caseId?: string | null
  readonly runId?: string | null
  readonly classification: SecurityIncidentClassification
  readonly severity: SecurityIncidentSeverity
  readonly reason: string
}

export interface TransitionSecurityIncidentInput {
  readonly targetState: SecurityIncidentState
  readonly reason: string
  readonly runId?: string | null
  readonly reportId?: string | null
  readonly reviewId?: string | null
  readonly evidenceIds?: readonly string[] | null
  readonly verificationReference?: string | null
  readonly validatedClassification?: SecurityIncidentClassification | null
  readonly validatedSeverity?: SecurityIncidentSeverity | null
}

export function isSecurityIncidentState(value: unknown): value is SecurityIncidentState {
  return (
    typeof value === "string" && (SECURITY_INCIDENT_STATES as readonly string[]).includes(value)
  )
}

export function isSecurityIncidentClassification(
  value: unknown,
): value is SecurityIncidentClassification {
  return (
    typeof value === "string" &&
    (SECURITY_INCIDENT_CLASSIFICATIONS as readonly string[]).includes(value)
  )
}

export function isSecurityIncidentSeverity(value: unknown): value is SecurityIncidentSeverity {
  return (
    typeof value === "string" && (SECURITY_INCIDENT_SEVERITIES as readonly string[]).includes(value)
  )
}

export function incidentTransitionAllowed(
  from: SecurityIncidentState,
  to: SecurityIncidentState,
): boolean {
  return SECURITY_INCIDENT_TRANSITIONS[from].includes(to)
}

export function reviewDecisionTargetState(decision: string): SecurityIncidentState | null {
  if (decision === "ACCEPTED") return "REVIEW_ACCEPTED"
  if (decision === "NEEDS REVISION") return "REVIEW_NEEDS_REVISION"
  if (decision === "REJECTED") return "REVIEW_REJECTED"
  return null
}

export function securityIncidentSemanticError(input: {
  readonly reason?: string
  readonly verificationReference?: string | null
  readonly correlationId?: string | null
}): string | null {
  if (input.reason !== undefined) {
    const reasonProblem = securitySensitiveValueError(input.reason)
    if (reasonProblem) return reasonProblem
  }
  if (input.verificationReference !== undefined && input.verificationReference !== null) {
    const referenceProblem = securitySensitiveValueError(input.verificationReference)
    if (referenceProblem) return referenceProblem
  }
  if (input.correlationId !== undefined && input.correlationId !== null) {
    const correlationProblem = securitySensitiveValueError(input.correlationId)
    if (correlationProblem) return correlationProblem
  }
  return null
}
