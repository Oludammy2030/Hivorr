import { createHash, randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type { PoolClient } from "pg"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import { AI_PROVIDER, type AiProvider } from "../../integrations/ai"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import type { RequestContext } from "../identity"
import { appendAudit } from "../platform"
import { defensiveResultForAction, evaluateSecurityDefense, type DefensiveRule } from "./defense"
import {
  OGBON_AGENT_IDENTITY,
  OGBON_TOOL_POLICY,
  collectReportEvidenceRefs,
  investigationReportDigest,
  investigationReportSemanticError,
  ogbonInvestigationReportSchema,
  type InvestigationProviderState,
  type InvestigationReportContent,
  type InvestigationReportListResult,
  type InvestigationReportView,
  type InvestigationRunListFilters,
  type InvestigationRunListResult,
  type InvestigationRunStatus,
  type InvestigationRunView,
  type RegisterInvestigationInput,
} from "./investigation"
import {
  OYE_AGENT_IDENTITY,
  collectReviewEvidenceRefs,
  oyeReviewDigest,
  oyeReviewSchema,
  oyeReviewSemanticError,
  type InvestigationReviewListResult,
  type InvestigationReviewView,
  type OyeDecision,
  type OyeReviewContent,
} from "./review"
import {
  buildRemediationIssuePayload,
  remediationPayloadSemanticError,
  type RemediationIssueAttemptView,
  type RemediationIssueRequestDetailView,
  type RemediationIssueRequestListResult,
  type RemediationIssueRequestView,
} from "./remediation"
import {
  SECURITY_INCIDENT_STATES,
  createSecurityIncidentSchema,
  incidentTransitionAllowed,
  isSecurityIncidentClassification,
  isSecurityIncidentSeverity,
  isSecurityIncidentState,
  securityIncidentSemanticError,
  transitionSecurityIncidentSchema,
  type CreateSecurityIncidentInput,
  type SecurityIncidentClassification,
  type SecurityIncidentListFilters,
  type SecurityIncidentListResult,
  type SecurityIncidentSeverity,
  type SecurityIncidentState,
  type SecurityIncidentTransitionListFilters,
  type SecurityIncidentTransitionListResult,
  type SecurityIncidentView,
  type TransitionSecurityIncidentInput,
  type WorkflowTransitionView,
} from "./workflow"
import {
  SECURITY_EVIDENCE_STATUSES,
  createSecurityEventFingerprint,
  hashNetworkIdentifier,
  isSecurityAuthResult,
  isSecurityClassification,
  isSecurityDefensiveAction,
  isSecurityDefensiveResult,
  isSecurityEventCategory,
  isSecurityEventSource,
  isSecurityRequestMethod,
  isSecurityRetentionClass,
  isSecuritySeverity,
  isSha256Hex,
  isUuid,
  isValidCountryCode,
  isValidEventType,
  isValidRequestResource,
  isValidSecurityStorageKey,
  normalizeSecurityEvidenceContentType,
  securityMetadataError,
  securitySensitiveValueError,
  type SecurityAuthResult,
  type SecurityClassification,
  type SecurityDefensiveAction,
  type SecurityDefensiveResult,
  type SecurityEventCategory,
  type SecurityEventInput,
  type SecurityEventSource,
  type SecurityEventView,
  type SecurityEvidenceStatus,
  type SecurityEvidenceView,
  type SecurityRequestMethod,
  type SecurityRetentionClass,
  type SecurityScanState,
  type SecuritySeverity,
} from "./security"

interface IdentityInput {
  readonly accountId: string
  readonly userId: string
}

export interface SecurityEventListFilters {
  readonly limit?: number
  readonly cursor?: string
  readonly source?: SecurityEventSource
  readonly category?: SecurityEventCategory
  readonly severity?: SecuritySeverity
  readonly correlationId?: string
}

export interface SecurityEvidenceListFilters {
  readonly limit?: number
  readonly cursor?: string
  readonly status?: SecurityEvidenceStatus
}

export interface SecurityEventAppendResult {
  readonly eventId: string
  readonly inserted: boolean
  readonly defensiveAction: SecurityDefensiveAction
  readonly defensiveResult: SecurityDefensiveResult | null
  readonly ruleKey: string | null
}

export interface DefensiveRuleView {
  readonly ruleKey: string
  readonly name: string
  readonly description: string
  readonly category: SecurityEventCategory
  readonly eventType: string | null
  readonly minSeverity: SecuritySeverity
  readonly action: DefensiveRule["action"]
  readonly requiresApproval: boolean
  readonly priority: number
  readonly conditions: Record<string, unknown>
}

export interface DefensiveActionView {
  readonly id: string
  readonly ruleKey: string
  readonly eventId: string
  readonly action: DefensiveRule["action"]
  readonly result: SecurityDefensiveResult
  readonly targetKind: "network_identifier" | "actor_user" | "resource" | "system"
  readonly targetHash: string | null
  readonly reason: string
  readonly correlationId: string | null
  readonly recordedByService: string
  readonly metadata: Record<string, unknown>
  readonly occurredAt: string
}

export interface SecurityDefenseRuleListResult {
  readonly generatedAt: string
  readonly rules: readonly DefensiveRuleView[]
}

export interface SecurityDefenseActionListFilters {
  readonly limit?: number
  readonly cursor?: string
  readonly ruleKey?: string
}

export interface SecurityDefenseActionListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly actions: readonly DefensiveActionView[]
}

export interface SecurityEventListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly events: readonly SecurityEventView[]
}

export interface SecurityEvidenceListResult {
  readonly generatedAt: string
  readonly limit: number
  readonly nextCursor: string | null
  readonly evidence: readonly SecurityEvidenceView[]
}

export interface SecurityEvidenceUploadView {
  readonly evidenceId: string
  readonly uploadUrl: string
  readonly headers: Readonly<Record<string, string>>
  readonly expiresAt: string
  readonly scanState: SecurityScanState
}

export interface SecurityEvidenceUploadInput {
  readonly fileName: string
  readonly mimeType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly classification: SecurityClassification
  readonly retentionClass?: SecurityRetentionClass
  readonly legalHold?: boolean
  readonly sourceEventId?: string | null
  readonly sourceCaseId?: string | null
  readonly reason: string
}

interface SecurityEventRow {
  id: string
  event_source: string
  event_type: string
  category: string
  severity: string
  classification: string
  request_method: string | null
  request_resource: string | null
  auth_result: string | null
  rule_source: string | null
  defensive_action: string
  defensive_result: string | null
  network_identifier_hash: string | null
  country_code: string | null
  actor_user_id: string | null
  correlation_id: string | null
  evidence_ref: string | null
  occurred_at: string | Date
  captured_at: string | Date
  metadata: unknown
}

interface InvestigationRunRow {
  id: string
  agent_identity: string
  status: string
  provider_state: string
  event_ids: unknown
  evidence_ids: unknown
  source_case_id: string | null
  reason: string
  registered_by: string
  registered_at: string | Date
  status_updated_at: string | Date
  latest_report_version?: number | null
}

interface InvestigationReportRow {
  id: string
  run_id: string
  version: number
  report: unknown
  evidence_refs: unknown
  report_digest: string
  validation_status: string
  supersedes_id: string | null
  submitted_by: string
  submitted_at: string | Date
}

interface InvestigationReviewRow {
  id: string
  run_id: string
  report_id: string
  review_round: number
  reviewer_identity: string
  decision: string
  review: unknown
  evidence_refs: unknown
  review_digest: string
  escalation_required: boolean
  validation_status: string
  submitted_by: string
  submitted_at: string | Date
}

interface RemediationIssueRequestRow {
  id: string
  incident_id: string
  report_id: string
  review_id: string
  dedupe_key: string
  github_marker: string
  title: string
  body: string
  payload_digest: string
  status: string
  github_issue_number: number | null
  github_issue_url: string | null
  attempts: number
  last_error_code: string | null
  next_attempt_at: string | Date
  claimed_by: string | null
  claimed_until: string | Date | null
  created_by: string
  created_at: string | Date
  updated_at: string | Date
}

interface RemediationIssueAttemptRow {
  id: string
  request_id: string
  attempt: number
  outcome: string
  github_issue_number: number | null
  github_issue_url: string | null
  error_code: string | null
  actor_kind: string
  worker_id: string | null
  recorded_at: string | Date
}

interface SecurityIncidentRow {
  id: string
  incident_ref: string
  state: string
  classification_candidate: string
  severity_candidate: string
  classification_validated: string | null
  severity_validated: string | null
  event_ids: unknown
  evidence_ids: unknown
  case_id: string | null
  run_id: string | null
  reason: string
  cycle: number
  created_by: string
  created_at: string | Date
  updated_by: string
  updated_at: string | Date
}

interface WorkflowTransitionRow {
  id: string
  incident_id: string
  run_id: string | null
  evidence_ids: unknown
  from_state: string | null
  to_state: string
  actor_type: string
  actor_user_id: string | null
  reason: string
  report_id: string | null
  review_id: string | null
  verification_reference: string | null
  validation_result: string
  correlation_id: string | null
  created_at: string | Date
}

interface DefensiveRuleRow {
  rule_key: string
  name: string
  description: string
  category: string
  event_type: string | null
  min_severity: string
  action: string
  requires_approval: boolean
  priority: number
  conditions: unknown
}

interface DefensiveActionRow {
  id: string
  rule_key: string
  event_id: string
  action: string
  result: string
  target_kind: string
  target_hash: string | null
  reason: string
  correlation_id: string | null
  recorded_by_service: string
  metadata: unknown
  occurred_at: string | Date
}

interface SecurityEvidenceRow {
  id: string
  file_name: string
  mime_type: string
  size_bytes: string | number
  sha256: string
  classification: string
  retention_class: string
  legal_hold: boolean
  status: string
  scan_state: string
  scan_detail: string | null
  scan_attempts: number
  scanned_at: string | Date | null
  supersedes_id: string | null
  source_event_id: string | null
  source_case_id: string | null
  registered_by: string | null
  registered_by_service: string | null
  registered_at: string | Date
  integrity_digest_version: number
}

const EVENT_COLUMNS = `id, event_source, event_type, category, severity, classification,
  request_method, request_resource, auth_result, rule_source, defensive_action,
  defensive_result, network_identifier_hash, country_code, actor_user_id,
  correlation_id, evidence_ref, occurred_at, captured_at, metadata`

const EVIDENCE_COLUMNS = `id, file_name, mime_type, size_bytes, sha256, classification,
  retention_class, legal_hold, status, scan_state, scan_detail, scan_attempts,
  scanned_at, supersedes_id, source_event_id, source_case_id, registered_by,
  registered_by_service, registered_at, integrity_digest_version`

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value)
}

function metadataObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function defensiveConditions(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  // Malformed or non-object conditions must fail closed rather than become {}.
  return { __invalidConditions: true }
}

function stringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === "string")
}

function toInvestigationRunView(row: InvestigationRunRow): InvestigationRunView {
  return {
    id: row.id,
    agentIdentity: OGBON_AGENT_IDENTITY,
    status: row.status as InvestigationRunStatus,
    providerState: row.provider_state as InvestigationProviderState,
    eventIds: stringArray(row.event_ids),
    evidenceIds: stringArray(row.evidence_ids),
    sourceCaseId: row.source_case_id,
    reason: row.reason,
    registeredBy: row.registered_by,
    registeredAt: iso(row.registered_at),
    statusUpdatedAt: iso(row.status_updated_at),
    latestReportVersion:
      row.latest_report_version === null || row.latest_report_version === undefined
        ? null
        : Number(row.latest_report_version),
    toolPolicy: OGBON_TOOL_POLICY.map((tool) => ({ ...tool })),
  }
}

function toInvestigationReportView(row: InvestigationReportRow): InvestigationReportView {
  return {
    id: row.id,
    runId: row.run_id,
    version: row.version,
    report: row.report as InvestigationReportContent,
    evidenceRefs: stringArray(row.evidence_refs),
    reportDigest: row.report_digest,
    validationStatus: "validated",
    supersedesId: row.supersedes_id,
    submittedBy: row.submitted_by,
    submittedAt: iso(row.submitted_at),
  }
}

function toInvestigationReviewView(row: InvestigationReviewRow): InvestigationReviewView {
  return {
    id: row.id,
    runId: row.run_id,
    reportId: row.report_id,
    reviewRound: row.review_round,
    reviewerIdentity: OYE_AGENT_IDENTITY,
    decision: row.decision as OyeDecision,
    review: row.review as OyeReviewContent,
    evidenceRefs: stringArray(row.evidence_refs),
    reviewDigest: row.review_digest,
    escalationRequired: row.escalation_required,
    validationStatus: "validated",
    submittedBy: row.submitted_by,
    submittedAt: iso(row.submitted_at),
  }
}

function toRemediationIssueRequestView(
  row: RemediationIssueRequestRow,
): RemediationIssueRequestView {
  return {
    id: row.id,
    incidentId: row.incident_id,
    reportId: row.report_id,
    reviewId: row.review_id,
    dedupeKey: row.dedupe_key,
    githubMarker: row.github_marker,
    title: row.title,
    body: row.body,
    payloadDigest: row.payload_digest,
    status: row.status as RemediationIssueRequestView["status"],
    githubIssueNumber: row.github_issue_number === null ? null : Number(row.github_issue_number),
    githubIssueUrl: row.github_issue_url,
    attempts: Number(row.attempts),
    lastErrorCode: row.last_error_code,
    nextAttemptAt: iso(row.next_attempt_at),
    claimedBy: row.claimed_by,
    claimedUntil: isoOrNull(row.claimed_until),
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }
}

function toRemediationIssueAttemptView(
  row: RemediationIssueAttemptRow,
): RemediationIssueAttemptView {
  return {
    id: row.id,
    requestId: row.request_id,
    attempt: Number(row.attempt),
    outcome: row.outcome as RemediationIssueAttemptView["outcome"],
    githubIssueNumber: row.github_issue_number === null ? null : Number(row.github_issue_number),
    githubIssueUrl: row.github_issue_url,
    errorCode: row.error_code,
    actorKind: row.actor_kind as RemediationIssueAttemptView["actorKind"],
    workerId: row.worker_id,
    recordedAt: iso(row.recorded_at),
  }
}

function toSecurityIncidentView(row: SecurityIncidentRow): SecurityIncidentView {
  return {
    id: row.id,
    incidentRef: row.incident_ref,
    state: row.state as SecurityIncidentState,
    classificationCandidate: row.classification_candidate as SecurityIncidentClassification,
    severityCandidate: row.severity_candidate as SecurityIncidentSeverity,
    classificationValidated:
      row.classification_validated === null
        ? null
        : (row.classification_validated as SecurityIncidentClassification),
    severityValidated:
      row.severity_validated === null ? null : (row.severity_validated as SecurityIncidentSeverity),
    eventIds: stringArray(row.event_ids),
    evidenceIds: stringArray(row.evidence_ids),
    caseId: row.case_id,
    runId: row.run_id,
    reason: row.reason,
    cycle: Number(row.cycle),
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedBy: row.updated_by,
    updatedAt: iso(row.updated_at),
  }
}

function toWorkflowTransitionView(row: WorkflowTransitionRow): WorkflowTransitionView {
  return {
    id: row.id,
    incidentId: row.incident_id,
    runId: row.run_id ?? null,
    evidenceIds: stringArray(row.evidence_ids),
    fromState: row.from_state as SecurityIncidentState | null,
    toState: row.to_state as SecurityIncidentState,
    actorType: row.actor_type as WorkflowTransitionView["actorType"],
    actorUserId: row.actor_user_id,
    reason: row.reason,
    reportId: row.report_id,
    reviewId: row.review_id,
    verificationReference: row.verification_reference,
    validationResult: "accepted",
    correlationId: row.correlation_id,
    createdAt: iso(row.created_at),
  }
}

function toDefensiveRule(row: DefensiveRuleRow): DefensiveRule {
  return {
    ruleKey: row.rule_key,
    name: row.name,
    description: row.description,
    category: row.category as SecurityEventCategory,
    eventType: row.event_type,
    minSeverity: row.min_severity as SecuritySeverity,
    action: row.action as DefensiveRule["action"],
    requiresApproval: row.requires_approval,
    priority: row.priority,
    conditions: defensiveConditions(row.conditions),
  }
}

function toDefensiveRuleView(row: DefensiveRuleRow): DefensiveRuleView {
  const rule = toDefensiveRule(row)
  return {
    ruleKey: rule.ruleKey,
    name: rule.name,
    description: rule.description,
    category: rule.category,
    eventType: rule.eventType,
    minSeverity: rule.minSeverity,
    action: rule.action,
    requiresApproval: rule.requiresApproval,
    priority: rule.priority,
    conditions: { ...rule.conditions },
  }
}

function toDefensiveActionView(row: DefensiveActionRow): DefensiveActionView {
  return {
    id: row.id,
    ruleKey: row.rule_key,
    eventId: row.event_id,
    action: row.action as DefensiveRule["action"],
    result: row.result as SecurityDefensiveResult,
    targetKind: row.target_kind as DefensiveActionView["targetKind"],
    targetHash: row.target_hash,
    reason: row.reason,
    correlationId: row.correlation_id,
    recordedByService: row.recorded_by_service,
    metadata: metadataObject(row.metadata),
    occurredAt: iso(row.occurred_at),
  }
}

function toEventView(row: SecurityEventRow): SecurityEventView {
  return {
    id: row.id,
    eventSource: row.event_source as SecurityEventSource,
    eventType: row.event_type,
    category: row.category as SecurityEventCategory,
    severity: row.severity as SecuritySeverity,
    classification: row.classification as SecurityClassification,
    requestMethod: row.request_method as SecurityRequestMethod | null,
    requestResource: row.request_resource,
    authResult: row.auth_result as SecurityAuthResult | null,
    ruleSource: row.rule_source,
    defensiveAction: row.defensive_action as SecurityDefensiveAction,
    defensiveResult: row.defensive_result as SecurityDefensiveResult | null,
    networkIdentifierHash: row.network_identifier_hash,
    countryCode: row.country_code,
    actorUserId: row.actor_user_id,
    correlationId: row.correlation_id,
    evidenceRef: row.evidence_ref,
    occurredAt: iso(row.occurred_at),
    capturedAt: iso(row.captured_at),
    metadata: metadataObject(row.metadata),
  }
}

function toEvidenceView(row: SecurityEvidenceRow): SecurityEvidenceView {
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    classification: row.classification as SecurityClassification,
    retentionClass: row.retention_class as SecurityRetentionClass,
    legalHold: row.legal_hold,
    status: row.status as SecurityEvidenceStatus,
    scanState: row.scan_state as SecurityScanState,
    scanDetail: row.scan_detail,
    scanAttempts: row.scan_attempts,
    scannedAt: isoOrNull(row.scanned_at),
    supersedesId: row.supersedes_id,
    sourceEventId: row.source_event_id,
    sourceCaseId: row.source_case_id,
    registeredBy: row.registered_by,
    registeredByService: row.registered_by_service,
    registeredAt: iso(row.registered_at),
    integrityDigestVersion: row.integrity_digest_version,
  }
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function mapSecurityError(error: unknown): never {
  const message = error instanceof Error ? error.message : ""
  switch (codeOf(error)) {
    case "42501":
      if (message.includes("security_oye_review_self_approval_forbidden")) {
        throw new ApiError(
          "FORBIDDEN",
          "An actor cannot independently review their own submitted report.",
          403,
        )
      }
      if (message.includes("security_oye_review_registrant_forbidden")) {
        throw new ApiError(
          "FORBIDDEN",
          "An actor cannot independently review an investigation they registered.",
          403,
        )
      }
      if (message.includes("security_incident_forbidden")) {
        throw new ApiError(
          "FORBIDDEN",
          "You do not have permission to perform this security workflow action.",
          403,
        )
      }
      if (message.includes("security_incident_verification_independent_required")) {
        throw new ApiError(
          "FORBIDDEN",
          "Remediation verification must be recorded by an independent workflow actor.",
          403,
        )
      }
      if (message.includes("security_remediation_forbidden")) {
        throw new ApiError(
          "FORBIDDEN",
          "You do not have permission to perform this security remediation action.",
          403,
        )
      }
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to work with security telemetry or evidence.",
        403,
      )
    case "P0002":
      throw new ApiError("NOT_FOUND", "The security record was not found.", 404)
    case "23505":
      throw new ApiError(
        "CONFLICT",
        message.includes("incident_ref")
          ? "A security incident with this reference already exists."
          : "The security storage key or event fingerprint already exists.",
        409,
      )
    case "23503":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The referenced source event or case does not exist.",
        400,
      )
    case "22001":
    case "22023":
    case "22007":
    case "22P02":
      throw new ApiError(
        "VALIDATION_FAILED",
        message.includes("security_oye_review_stale_report")
          ? "The independent review must target the latest report version."
          : message.includes("security_oye_review_revision_required")
            ? "A new independent review round must target a newer report version."
            : message.includes("security_remediation_payload_sensitive")
              ? "The remediation issue payload contains sensitive values and cannot be sent to GitHub."
              : message.includes("security_remediation_digest")
                ? "The remediation issue payload digest is not valid."
                : message.includes("security_remediation_payload")
                  ? "The remediation issue payload is not valid."
                  : message.includes("security_incident_verification_required")
                    ? "A verification reference is required for this security incident transition."
                    : message.includes("security_incident_report_stale")
                      ? "The incident transition must reference the latest validated report version."
                      : message.includes("security_incident_report")
                        ? "The incident report reference is not valid for this transition."
                        : message.includes("security_incident_review")
                          ? "The incident review reference is not valid for this transition."
                          : message.includes("security_incident_evidence")
                            ? "Incident evidence must be linked, active and clean."
                            : message.includes("security_incident_run")
                              ? "A valid investigation run is required for this transition."
                              : message.includes("security_incident_")
                                ? "The security incident request is not valid."
                                : message.includes("reason")
                                  ? "A reason of at least five characters is required."
                                  : "The security record is not valid.",
        400,
      )
    case "23514":
      throw new ApiError(
        "CONFLICT",
        message.includes("security_oye_review_terminal") ||
          message.includes("security_investigation_report_review_terminal")
          ? "The investigation already has a terminal independent review decision."
          : message.includes("security_oye_review_cycle_exhausted") ||
              message.includes("security_incident_cycle_exhausted")
            ? "The bounded independent review cycle is exhausted; human escalation is required."
            : message.includes("security_remediation_incident_ineligible") ||
                message.includes("security_remediation_review_required")
              ? "The security incident is not eligible for remediation issue creation."
              : message.includes("security_remediation_retry_not_allowed")
                ? "This remediation issue request cannot be retried in its current state."
                : message.includes("security_incident_transition_invalid")
                  ? "This security incident state transition is not allowed."
                  : message.includes("security_incident_validation_immutable")
                    ? "The validated incident classification or severity is immutable."
                    : message.includes("security_incident_cycle_invalid")
                      ? "The security incident cycle state is not valid."
                      : message.includes("already_decided") || message.includes("not_active")
                        ? "The security evidence state does not allow this operation."
                        : "The security record failed a data integrity check.",
        409,
      )
    default:
      throw error instanceof Error ? error : new Error("The security operation failed.")
  }
}

function validation(message: string): ApiError {
  return new ApiError("VALIDATION_FAILED", message, 400)
}

function limitFrom(value: number | undefined): number {
  if (value === undefined) return 50
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw validation("The limit must be an integer between 1 and 100.")
  }
  return value
}

function parseListCursor(
  value: string | undefined,
): { readonly at: string; readonly id: string } | null {
  if (value === undefined) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const separator = trimmed.indexOf("|")
  if (separator <= 0) throw validation("The cursor is not valid.")
  const at = trimmed.slice(0, separator)
  const id = trimmed.slice(separator + 1)
  if (Number.isNaN(Date.parse(at)) || !isUuid(id)) {
    throw validation("The cursor is not valid.")
  }
  return { at, id }
}

function cursorFor(
  hasMore: boolean,
  rows: readonly { readonly at: string | Date; readonly id: string }[],
): string | null {
  if (!hasMore || rows.length === 0) return null
  const last = rows[rows.length - 1]
  return last ? `${iso(last.at)}|${last.id}` : null
}

function prepareEvent(
  input: SecurityEventInput,
  override?: {
    readonly defensiveAction: SecurityDefensiveAction
    readonly defensiveResult: SecurityDefensiveResult | null
  },
): Record<string, unknown> {
  if (!isSecurityEventSource(input.eventSource)) {
    throw validation("The security event source is not in the approved catalogue.")
  }
  if (!isValidEventType(input.eventType)) {
    throw validation("The security event type is not valid.")
  }
  if (!isSecurityEventCategory(input.category)) {
    throw validation("The security event category is not valid.")
  }
  if (!isSecuritySeverity(input.severity)) {
    throw validation("The security event severity is not valid.")
  }
  const classification = input.classification ?? "internal"
  if (!isSecurityClassification(classification)) {
    throw validation("The security event classification is not valid.")
  }

  let requestMethod: SecurityRequestMethod | null = null
  if (input.requestMethod !== undefined && input.requestMethod !== null) {
    const normalized = String(input.requestMethod).trim().toUpperCase()
    if (!isSecurityRequestMethod(normalized)) {
      throw validation("The security event request method is not valid.")
    }
    requestMethod = normalized
  }

  let requestResource: string | null = null
  if (input.requestResource !== undefined && input.requestResource !== null) {
    const normalized = input.requestResource.trim()
    if (!isValidRequestResource(normalized)) {
      throw validation(
        "The request resource must be a bounded path without query strings or fragments.",
      )
    }
    requestResource = normalized
  }

  let authResult: SecurityAuthResult | null = null
  if (input.authResult !== undefined && input.authResult !== null) {
    if (!isSecurityAuthResult(input.authResult)) {
      throw validation("The security event auth result is not valid.")
    }
    authResult = input.authResult
  }

  let ruleSource: string | null = null
  if (input.ruleSource !== undefined && input.ruleSource !== null) {
    const normalized = input.ruleSource.trim()
    if (normalized.length < 1 || normalized.length > 120) {
      throw validation("The rule source must be between 1 and 120 characters.")
    }
    ruleSource = normalized
  }

  const requestedAction = input.defensiveAction ?? "none"
  if (!isSecurityDefensiveAction(requestedAction)) {
    throw validation("The defensive action is not valid.")
  }
  let requestedResult: SecurityDefensiveResult | null = null
  if (input.defensiveResult !== undefined && input.defensiveResult !== null) {
    if (!isSecurityDefensiveResult(input.defensiveResult)) {
      throw validation("The defensive result is not valid.")
    }
    requestedResult = input.defensiveResult
  }
  const defensiveAction = override?.defensiveAction ?? requestedAction
  if (!isSecurityDefensiveAction(defensiveAction)) {
    throw validation("The defensive action is not valid.")
  }
  const defensiveResult = override ? override.defensiveResult : requestedResult
  if (defensiveResult !== null && !isSecurityDefensiveResult(defensiveResult)) {
    throw validation("The defensive result is not valid.")
  }

  let networkIdentifierHash: string | null = null
  if (input.networkIdentifier !== undefined && input.networkIdentifier !== null) {
    const raw = input.networkIdentifier.trim()
    if (raw.length < 1 || raw.length > 200) {
      throw validation("The network identifier is not valid.")
    }
    networkIdentifierHash = hashNetworkIdentifier(raw)
  }
  if (input.networkIdentifierHash !== undefined && input.networkIdentifierHash !== null) {
    const supplied = input.networkIdentifierHash.trim().toLowerCase()
    if (!isSha256Hex(supplied)) {
      throw validation("The network identifier hash must be a SHA-256 hex digest.")
    }
    if (networkIdentifierHash !== null && networkIdentifierHash !== supplied) {
      throw validation("The network identifier and its hash do not match.")
    }
    networkIdentifierHash = supplied
  }

  let countryCode: string | null = null
  if (input.countryCode !== undefined && input.countryCode !== null) {
    const normalized = input.countryCode.trim().toUpperCase()
    if (!isValidCountryCode(normalized)) {
      throw validation("The country code must be a two-letter uppercase code.")
    }
    countryCode = normalized
  }

  let actorUserId: string | null = null
  if (input.actorUserId !== undefined && input.actorUserId !== null) {
    if (!isUuid(input.actorUserId)) {
      throw validation("The security event actor id is not valid.")
    }
    actorUserId = input.actorUserId
  }

  let correlationId: string | null = null
  if (input.correlationId !== undefined && input.correlationId !== null) {
    const normalized = input.correlationId.trim()
    if (normalized.length < 1 || normalized.length > 120) {
      throw validation("The correlation id must be between 1 and 120 characters.")
    }
    correlationId = normalized
  }

  let evidenceRef: string | null = null
  if (input.evidenceRef !== undefined && input.evidenceRef !== null) {
    const normalized = input.evidenceRef.trim()
    if (normalized.length < 1 || normalized.length > 200) {
      throw validation("The evidence reference must be between 1 and 200 characters.")
    }
    evidenceRef = normalized
  }

  const occurredAtDate = input.occurredAt === undefined ? new Date() : new Date(input.occurredAt)
  if (Number.isNaN(occurredAtDate.getTime())) {
    throw validation("The occurredAt timestamp is not valid.")
  }
  if (occurredAtDate.getTime() > Date.now() + 5 * 60 * 1000) {
    throw validation("The occurredAt timestamp must not be in the future.")
  }
  const occurredAt = occurredAtDate.toISOString()

  const metadata = input.metadata ?? {}
  const metadataProblem = securityMetadataError(metadata)
  if (metadataProblem) throw validation(metadataProblem)

  const normalizedForFingerprint: SecurityEventInput = {
    eventSource: input.eventSource,
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    classification,
    requestMethod,
    requestResource,
    authResult,
    ruleSource,
    defensiveAction,
    defensiveResult,
    networkIdentifierHash,
    countryCode,
    actorUserId,
    correlationId,
    evidenceRef,
    occurredAt,
    metadata,
  }

  let dedupeFingerprint: string
  if (input.dedupeFingerprint !== undefined) {
    const supplied = input.dedupeFingerprint.trim().toLowerCase()
    if (!isSha256Hex(supplied)) {
      throw validation("The dedupe fingerprint must be a SHA-256 hex digest.")
    }
    dedupeFingerprint = supplied
  } else {
    dedupeFingerprint = createSecurityEventFingerprint(normalizedForFingerprint)
  }

  return {
    eventSource: input.eventSource,
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    classification,
    requestMethod,
    requestResource,
    authResult,
    ruleSource,
    defensiveAction,
    defensiveResult,
    networkIdentifierHash,
    countryCode,
    actorUserId,
    correlationId,
    evidenceRef,
    occurredAt,
    metadata,
    dedupeFingerprint,
  }
}

interface RegistrationInput {
  readonly storageKey: string
  readonly fileName: string
  readonly mimeType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly classification: SecurityClassification
  readonly retentionClass?: SecurityRetentionClass
  readonly legalHold?: boolean
  readonly sourceEventId?: string | null
  readonly sourceCaseId?: string | null
  readonly reason: string
}

function validateRegistration(input: RegistrationInput): {
  readonly storageKey: string
  readonly fileName: string
  readonly mimeType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly classification: SecurityClassification
  readonly retentionClass: SecurityRetentionClass
  readonly legalHold: boolean
  readonly sourceEventId: string | null
  readonly sourceCaseId: string | null
  readonly reason: string
} {
  const storageKey = input.storageKey.trim()
  if (!isValidSecurityStorageKey(storageKey)) {
    throw validation("The storage key must be a bounded private security/ object key.")
  }
  const fileName = input.fileName.trim()
  if (fileName.length < 1 || fileName.length > 255) {
    throw validation("The file name must be between 1 and 255 characters.")
  }
  const mimeType = normalizeSecurityEvidenceContentType(input.mimeType)
  if (mimeType === null) {
    throw validation("The security evidence MIME type is not in the approved allowlist.")
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > 104857600) {
    throw validation("The evidence size must be between 1 and 104857600 bytes.")
  }
  const sha256 = input.sha256.trim().toLowerCase()
  if (!isSha256Hex(sha256)) {
    throw validation("The SHA-256 digest must be 64 lowercase hexadecimal characters.")
  }
  if (!isSecurityClassification(input.classification)) {
    throw validation("The evidence classification is not valid.")
  }
  const retentionClass = input.retentionClass ?? "unset"
  if (!isSecurityRetentionClass(retentionClass)) {
    throw validation("The retention class is not valid.")
  }
  if (input.legalHold !== undefined && typeof input.legalHold !== "boolean") {
    throw validation("The legal hold flag must be a boolean.")
  }
  const sourceEventId = input.sourceEventId?.trim() || null
  if (sourceEventId !== null && !isUuid(sourceEventId)) {
    throw validation("The source event id is not valid.")
  }
  const sourceCaseId = input.sourceCaseId?.trim() || null
  if (sourceCaseId !== null && !isUuid(sourceCaseId)) {
    throw validation("The source case id is not valid.")
  }
  const reason = input.reason.trim()
  if (reason.length < 5 || reason.length > 2000) {
    throw validation("A reason of at least five characters is required.")
  }
  return {
    storageKey,
    fileName,
    mimeType,
    sizeBytes: input.sizeBytes,
    sha256,
    classification: input.classification,
    retentionClass,
    legalHold: input.legalHold === true,
    sourceEventId,
    sourceCaseId,
    reason,
  }
}

type ValidatedRegistration = ReturnType<typeof validateRegistration>

@Injectable()
export class SecurityService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  /**
   * Deterministic internal ingestion entry point. No public HTTP route exposes
   * this method; server components and workers call it directly.
   */
  async recordEvent(input: SecurityEventInput): Promise<SecurityEventAppendResult> {
    try {
      return await this.database.withTransaction({}, async (transaction) => {
        const { row, prepared, decision } = await this.evaluateAndAppendEvent(
          transaction.client,
          input,
        )
        let defensiveAction = prepared.defensiveAction as SecurityDefensiveAction
        let defensiveResult = prepared.defensiveResult as SecurityDefensiveResult | null
        let ruleKey = row.inserted ? (decision?.ruleKey ?? null) : null
        if (!row.inserted) {
          const stored = await transaction.query<{
            defensive_action: string
            defensive_result: string | null
            rule_key: string | null
          }>(
            "select defensive_action, defensive_result, rule_key from security.get_event_defense_state($1)",
            [row.event_id],
          )
          if (stored.rows[0]) {
            defensiveAction = stored.rows[0].defensive_action as SecurityDefensiveAction
            defensiveResult = stored.rows[0].defensive_result as SecurityDefensiveResult | null
            ruleKey = stored.rows[0].rule_key
          }
        }
        return {
          eventId: row.event_id,
          inserted: row.inserted,
          defensiveAction,
          defensiveResult,
          ruleKey,
        }
      })
    } catch (error) {
      mapSecurityError(error)
    }
  }

  private async evaluateAndAppendEvent(
    client: PoolClient,
    input: SecurityEventInput,
  ): Promise<{
    readonly row: { event_id: string; inserted: boolean }
    readonly prepared: Record<string, unknown>
    readonly decision: ReturnType<typeof evaluateSecurityDefense>
  }> {
    const candidate = prepareEvent(input)
    const rulesResult = await client.query<DefensiveRuleRow>(
      `select rule_key, name, description, category, event_type, min_severity,
              action, requires_approval, priority, conditions
         from security.get_defensive_rules()`,
    )
    const decision = evaluateSecurityDefense(
      {
        category: candidate.category as SecurityEventCategory,
        eventType: candidate.eventType as string,
        severity: candidate.severity as SecuritySeverity,
      },
      rulesResult.rows.map(toDefensiveRule),
    )
    const prepared = decision
      ? prepareEvent(input, {
          defensiveAction: decision.action,
          defensiveResult: defensiveResultForAction(decision.action),
        })
      : prepareEvent(input, {
          defensiveAction: "none",
          defensiveResult: "not_applicable",
        })
    const result = await client.query<{ event_id: string; inserted: boolean }>(
      "select event_id, inserted from security.append_event($1::jsonb)",
      [JSON.stringify(prepared)],
    )
    const row = result.rows[0]
    if (!row) throw new Error("The security event was not returned by the database.")

    if (decision && row.inserted) {
      const networkHash =
        typeof prepared.networkIdentifierHash === "string" ? prepared.networkIdentifierHash : null
      const actorId = typeof prepared.actorUserId === "string" ? prepared.actorUserId : null
      const targetKind = networkHash ? "network_identifier" : actorId ? "actor_user" : "system"
      const targetHash = networkHash
        ? networkHash
        : actorId
          ? createHash("sha256").update(actorId, "utf8").digest("hex")
          : null
      await client.query(
        `select security.record_defensive_action(
           $1, $2, $3, $4, $5, $6, $7, $8, $9
         )`,
        [
          row.event_id,
          decision.ruleKey,
          decision.action,
          defensiveResultForAction(decision.action),
          targetKind,
          targetHash,
          decision.description.slice(0, 500),
          typeof prepared.correlationId === "string" ? prepared.correlationId : null,
          JSON.stringify({
            category: prepared.category,
            severity: prepared.severity,
            eventType: prepared.eventType,
            requiresApproval: decision.requiresApproval,
          }),
        ],
      )
    }
    return { row, prepared, decision }
  }

  private async appendEventInTransaction(
    client: PoolClient,
    input: SecurityEventInput,
  ): Promise<void> {
    await this.evaluateAndAppendEvent(client, input)
  }

  async listEvents(
    identity: IdentityInput,
    filters: SecurityEventListFilters,
    context: RequestContext,
  ): Promise<SecurityEventListResult> {
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    if (filters.source !== undefined && !isSecurityEventSource(filters.source)) {
      throw validation("The event source filter is not in the approved catalogue.")
    }
    if (filters.category !== undefined && !isSecurityEventCategory(filters.category)) {
      throw validation("The event category filter is not valid.")
    }
    if (filters.severity !== undefined && !isSecuritySeverity(filters.severity)) {
      throw validation("The event severity filter is not valid.")
    }
    if (
      filters.correlationId !== undefined &&
      (filters.correlationId.trim().length < 1 || filters.correlationId.trim().length > 120)
    ) {
      throw validation("The correlation id filter must be between 1 and 120 characters.")
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const clauses: string[] = []
          const parameters: unknown[] = []
          const add = (column: string, value: unknown) => {
            parameters.push(value)
            clauses.push(`${column} = $${parameters.length}`)
          }
          if (filters.source !== undefined) add("event_source", filters.source)
          if (filters.category !== undefined) add("category", filters.category)
          if (filters.severity !== undefined) add("severity", filters.severity)
          if (filters.correlationId !== undefined) {
            add("correlation_id", filters.correlationId.trim())
          }
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            clauses.push(`(occurred_at, id) < ($${atParam}::timestamptz, $${idParam}::uuid)`)
          }
          parameters.push(limit + 1)
          const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : ""
          const result = await transaction.query<SecurityEventRow>(
            `select ${EVENT_COLUMNS}
               from security.events
               ${where}
              order by occurred_at desc, id desc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          const events = page.map(toEventView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.occurred_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.events_read",
            targetType: "security_events",
            targetId: "recent",
            afterSummary: {
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              source: filters.source ?? null,
              category: filters.category ?? null,
              severity: filters.severity ?? null,
              correlationId: filters.correlationId ?? null,
              count: events.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), limit, nextCursor, events }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listEvidence(
    identity: IdentityInput,
    filters: SecurityEvidenceListFilters,
    context: RequestContext,
  ): Promise<SecurityEvidenceListResult> {
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    if (
      filters.status !== undefined &&
      !(SECURITY_EVIDENCE_STATUSES as readonly string[]).includes(filters.status)
    ) {
      throw validation("The evidence status filter is not valid.")
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const parameters: unknown[] = []
          const clauses: string[] = []
          if (filters.status !== undefined) {
            parameters.push(filters.status)
            clauses.push(`status = $${parameters.length}`)
          }
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            clauses.push(`(registered_at, id) < ($${atParam}::timestamptz, $${idParam}::uuid)`)
          }
          parameters.push(limit + 1)
          const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : ""
          const result = await transaction.query<SecurityEvidenceRow>(
            `select ${EVIDENCE_COLUMNS}
               from security.evidence
               ${where}
              order by registered_at desc, id desc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          for (const row of page) {
            await transaction.query(
              `select security.record_evidence_access($1, $2, 'metadata_read', $3, $4, 'allowed')`,
              [
                identity.userId,
                row.id,
                "control portal security evidence metadata list read",
                context.correlationId ?? null,
              ],
            )
          }
          const evidence = page.map(toEvidenceView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.registered_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.evidence_listed",
            targetType: "security_evidence",
            targetId: "recent",
            afterSummary: {
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              status: filters.status ?? null,
              count: evidence.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), limit, nextCursor, evidence }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async getEvidence(
    identity: IdentityInput,
    evidenceId: string,
    context: RequestContext,
  ): Promise<SecurityEvidenceView> {
    if (!isUuid(evidenceId)) {
      throw validation("The evidence id is not valid.")
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<SecurityEvidenceRow>(
            `select ${EVIDENCE_COLUMNS} from security.evidence where id = $1`,
            [evidenceId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The security evidence was not found.", 404)

          await transaction.query(
            `select security.record_evidence_access($1, $2, 'metadata_read', $3, $4, 'allowed')`,
            [
              identity.userId,
              evidenceId,
              "control portal security evidence metadata read",
              context.correlationId ?? null,
            ],
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.evidence_accessed",
            targetType: "security_evidence",
            targetId: evidenceId,
            afterSummary: {
              evidenceId,
              status: row.status,
              scanState: row.scan_state,
              classification: row.classification,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return toEvidenceView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  private async registerEvidenceInTransaction(
    client: PoolClient,
    identity: IdentityInput,
    validated: ValidatedRegistration,
    context: RequestContext,
  ): Promise<SecurityEvidenceRow> {
    const result = await client.query<SecurityEvidenceRow>(
      `select ${EVIDENCE_COLUMNS}
         from security.register_evidence(
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
         )`,
      [
        identity.userId,
        validated.storageKey,
        validated.fileName,
        validated.mimeType,
        validated.sizeBytes,
        validated.sha256,
        validated.classification,
        validated.retentionClass,
        validated.legalHold,
        validated.sourceEventId,
        validated.sourceCaseId,
        validated.reason,
      ],
    )
    const row = result.rows[0]
    if (!row) throw new Error("The security evidence was not returned by the database.")

    await appendAudit(client, {
      actorType: "admin",
      actorId: identity.userId,
      actorAudience: context.audience,
      environment: context.environment,
      action: "security.evidence_registered",
      targetType: "security_evidence",
      targetId: row.id,
      afterSummary: {
        evidenceId: row.id,
        fileName: row.file_name,
        sha256: row.sha256,
        classification: row.classification,
        retentionClass: row.retention_class,
        legalHold: row.legal_hold,
        status: row.status,
        scanState: row.scan_state,
      },
      reason: validated.reason,
      capability: "admin.security.manage",
      ip: context.ip,
      userAgent: context.userAgent,
      correlationId: context.correlationId,
    })
    await this.appendEventInTransaction(client, {
      eventSource: "security_service",
      eventType: "security.evidence_registered",
      category: "data_access",
      severity: "informational",
      classification: "internal",
      authResult: "authenticated",
      defensiveAction: "none",
      defensiveResult: "not_applicable",
      actorUserId: identity.userId,
      correlationId: context.correlationId ?? null,
      evidenceRef: row.id,
      metadata: {
        evidenceId: row.id,
        classification: row.classification,
        retentionClass: row.retention_class,
        legalHold: row.legal_hold,
      },
    })
    return row
  }

  async registerEvidence(
    identity: IdentityInput,
    input: RegistrationInput,
    context: RequestContext,
  ): Promise<SecurityEvidenceView> {
    const validated = validateRegistration(input)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const row = await this.registerEvidenceInTransaction(
            transaction.client,
            identity,
            validated,
            context,
          )
          return toEvidenceView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  /**
   * Creates the quarantined metadata record and returns a short-lived private
   * R2 pre-signed PUT URL. The API never handles the evidence bytes.
   */
  async beginEvidenceUpload(
    identity: IdentityInput,
    input: SecurityEvidenceUploadInput,
    context: RequestContext,
  ): Promise<SecurityEvidenceUploadView> {
    if (!this.storage.configured) {
      throw new ApiError(
        "SERVICE_UNAVAILABLE",
        "Private security evidence storage is not configured.",
        503,
      )
    }
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, "")
    const storageKey = `security/${day}/${randomUUID()}`
    const validated = validateRegistration({ ...input, storageKey })
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const row = await this.registerEvidenceInTransaction(
            transaction.client,
            identity,
            validated,
            context,
          )
          const upload = this.storage.presignUpload({
            key: validated.storageKey,
            contentType: validated.mimeType,
            expiresIn: 600,
          })
          return {
            evidenceId: row.id,
            uploadUrl: upload.url,
            headers: upload.headers,
            expiresAt: upload.expiresAt,
            scanState: row.scan_state as SecurityScanState,
          }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async supersedeEvidence(
    identity: IdentityInput,
    input: {
      evidenceId: string
      replacementId: string
      reason: string
      context: RequestContext
    },
  ): Promise<SecurityEvidenceView> {
    if (!isUuid(input.evidenceId) || !isUuid(input.replacementId)) {
      throw validation("The evidence id or replacement id is not valid.")
    }
    const reason = input.reason.trim()
    if (reason.length < 5 || reason.length > 2000) {
      throw validation("A reason of at least five characters is required.")
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<SecurityEvidenceRow>(
            `select ${EVIDENCE_COLUMNS}
               from security.supersede_evidence($1, $2, $3, $4)`,
            [identity.userId, input.evidenceId, input.replacementId, reason],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The replacement security evidence was not returned.")

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "security.evidence_superseded",
            targetType: "security_evidence",
            targetId: input.replacementId,
            beforeSummary: {
              originalEvidenceId: input.evidenceId,
              replacementId: input.replacementId,
            },
            afterSummary: {
              supersededId: input.evidenceId,
              replacementId: input.replacementId,
              replacementStatus: row.status,
              supersedesId: row.supersedes_id,
            },
            reason,
            capability: "admin.security.manage",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.evidence_superseded",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: input.context.correlationId ?? null,
            evidenceRef: row.id,
            metadata: {
              supersededEvidenceId: input.evidenceId,
              replacementEvidenceId: row.id,
            },
          })
          return toEvidenceView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listDefenseRules(
    identity: IdentityInput,
    context: RequestContext,
  ): Promise<SecurityDefenseRuleListResult> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<DefensiveRuleRow>(
            `select rule_key, name, description, category, event_type, min_severity,
                    action, requires_approval, priority, conditions
               from security.defensive_rules
              order by priority, rule_key
              limit 100`,
          )
          const rules = result.rows.map(toDefensiveRuleView)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.defense_rules_read",
            targetType: "security_defensive_rules",
            targetId: "catalogue",
            afterSummary: { count: rules.length },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), rules }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listDefenseActions(
    identity: IdentityInput,
    filters: SecurityDefenseActionListFilters,
    context: RequestContext,
  ): Promise<SecurityDefenseActionListResult> {
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    const ruleKey = filters.ruleKey?.trim()
    if (ruleKey !== undefined && !/^[a-z][a-z0-9_.-]{2,99}$/.test(ruleKey)) {
      throw validation("The defensive rule key filter is not valid.")
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const parameters: unknown[] = []
          const clauses: string[] = []
          if (ruleKey !== undefined) {
            parameters.push(ruleKey)
            clauses.push(`rule_key = $${parameters.length}`)
          }
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            clauses.push(`(occurred_at, id) < ($${atParam}::timestamptz, $${idParam}::uuid)`)
          }
          parameters.push(limit + 1)
          const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : ""
          const result = await transaction.query<DefensiveActionRow>(
            `select id, rule_key, event_id, action, result, target_kind, target_hash,
                    reason, correlation_id, recorded_by_service, metadata, occurred_at
               from security.defensive_actions
               ${where}
              order by occurred_at desc, id desc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          const actions = page.map(toDefensiveActionView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.occurred_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.defense_actions_read",
            targetType: "security_defensive_actions",
            targetId: "recent",
            afterSummary: {
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              ruleKey: ruleKey ?? null,
              count: actions.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), limit, nextCursor, actions }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async registerInvestigation(
    identity: IdentityInput,
    input: RegisterInvestigationInput,
    context: RequestContext,
  ): Promise<InvestigationRunView> {
    const eventIds = [...new Set(input.eventIds)].sort()
    const evidenceIds = [...new Set(input.evidenceIds)].sort()
    if (eventIds.length < 1 || eventIds.length > 20 || !eventIds.every(isUuid)) {
      throw validation("Investigation event refs must be 1 to 20 valid identifiers.")
    }
    if (evidenceIds.length < 1 || evidenceIds.length > 100 || !evidenceIds.every(isUuid)) {
      throw validation("Investigation evidence refs must be 1 to 100 valid identifiers.")
    }
    const reason = input.reason.trim()
    if (reason.length < 5 || reason.length > 2000) {
      throw validation("An investigation reason of between 5 and 2000 characters is required.")
    }
    const reasonSensitive = securitySensitiveValueError(reason)
    if (reasonSensitive) throw validation(reasonSensitive)
    const caseId = input.caseId?.trim() || null
    if (caseId !== null && !isUuid(caseId)) {
      throw validation("The investigation case id is not valid.")
    }
    if (this.aiProvider.configured) {
      throw validation("No approved AI provider migration is active for HSI investigations.")
    }
    const providerState: InvestigationProviderState = "not_configured"

    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const eventsResult = await transaction.query<{ id: string }>(
            "select id from security.events where id = any($1::uuid[])",
            [eventIds],
          )
          if (eventsResult.rows.length !== eventIds.length) {
            throw validation("One or more investigation events were not found.")
          }
          const evidenceResult = await transaction.query<{ id: string }>(
            `select id from security.evidence
              where id = any($1::uuid[])
                and status = 'active'
                and scan_state = 'CLEAN'`,
            [evidenceIds],
          )
          if (evidenceResult.rows.length !== evidenceIds.length) {
            throw validation("Investigation evidence must exist and be active and clean.")
          }
          const result = await transaction.query<InvestigationRunRow>(
            `select * from security.register_investigation_run(
               $1, $2::jsonb, $3::jsonb, $4, $5, $6
             )`,
            [
              identity.userId,
              JSON.stringify(eventIds),
              JSON.stringify(evidenceIds),
              caseId,
              reason,
              providerState,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The investigation run was not returned by the database.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigation_registered",
            targetType: "security_investigation",
            targetId: row.id,
            afterSummary: {
              investigationId: row.id,
              agentIdentity: OGBON_AGENT_IDENTITY,
              status: row.status,
              providerState: row.provider_state,
              eventCount: eventIds.length,
              evidenceCount: evidenceIds.length,
              caseId,
            },
            reason,
            capability: "admin.security.investigate",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.investigation_registered",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              investigationId: row.id,
              agentIdentity: OGBON_AGENT_IDENTITY,
              providerState: row.provider_state,
              eventCount: eventIds.length,
              evidenceCount: evidenceIds.length,
            },
          })
          return toInvestigationRunView({ ...row, latest_report_version: null })
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listInvestigations(
    identity: IdentityInput,
    filters: InvestigationRunListFilters,
    context: RequestContext,
  ): Promise<InvestigationRunListResult> {
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    if (
      filters.status !== undefined &&
      filters.status !== "registered" &&
      filters.status !== "report_submitted"
    ) {
      throw validation("The investigation status filter is not valid.")
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const parameters: unknown[] = []
          const clauses: string[] = []
          if (filters.status !== undefined) {
            parameters.push(filters.status)
            clauses.push(`r.status = $${parameters.length}`)
          }
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            clauses.push(`(r.registered_at, r.id) < ($${atParam}::timestamptz, $${idParam}::uuid)`)
          }
          parameters.push(limit + 1)
          const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : ""
          const result = await transaction.query<InvestigationRunRow>(
            `select r.*,
                    (select max(p.version)
                       from security.investigation_reports p
                      where p.run_id = r.id) as latest_report_version
               from security.investigation_runs r
               ${where}
              order by r.registered_at desc, r.id desc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          const investigations = page.map(toInvestigationRunView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.registered_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigations_read",
            targetType: "security_investigation",
            targetId: "recent",
            afterSummary: {
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              status: filters.status ?? null,
              count: investigations.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), limit, nextCursor, investigations }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async getInvestigation(
    identity: IdentityInput,
    investigationId: string,
    context: RequestContext,
  ): Promise<InvestigationRunView> {
    if (!isUuid(investigationId)) throw validation("The investigation id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<InvestigationRunRow>(
            `select r.*,
                    (select max(p.version)
                       from security.investigation_reports p
                      where p.run_id = r.id) as latest_report_version
               from security.investigation_runs r
              where r.id = $1`,
            [investigationId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The investigation was not found.", 404)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigation_read",
            targetType: "security_investigation",
            targetId: investigationId,
            afterSummary: {
              investigationId,
              status: row.status,
              providerState: row.provider_state,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return toInvestigationRunView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listInvestigationReports(
    identity: IdentityInput,
    investigationId: string,
    context: RequestContext,
  ): Promise<InvestigationReportListResult> {
    if (!isUuid(investigationId)) throw validation("The investigation id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const run = await transaction.query<{ id: string }>(
            "select id from security.investigation_runs where id = $1",
            [investigationId],
          )
          if (!run.rows[0]) throw new ApiError("NOT_FOUND", "The investigation was not found.", 404)
          const result = await transaction.query<InvestigationReportRow>(
            `select * from security.investigation_reports
              where run_id = $1
              order by version desc
              limit 100`,
            [investigationId],
          )
          const reports = result.rows.map(toInvestigationReportView)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigation_reports_read",
            targetType: "security_investigation",
            targetId: investigationId,
            afterSummary: { investigationId, count: reports.length },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), investigationId, reports }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async submitInvestigationReport(
    identity: IdentityInput,
    investigationId: string,
    input: { readonly report: unknown },
    context: RequestContext,
  ): Promise<InvestigationReportView> {
    if (!isUuid(investigationId)) throw validation("The investigation id is not valid.")
    const parsedReport = ogbonInvestigationReportSchema.safeParse(input.report)
    if (!parsedReport.success) {
      throw validation("The investigation report does not match the structured report contract.")
    }
    const report = parsedReport.data as InvestigationReportContent
    const semanticError = investigationReportSemanticError(report)
    if (semanticError) throw validation(semanticError)
    const evidenceRefs = collectReportEvidenceRefs(report)
    const digest = investigationReportDigest(report)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const run = await transaction.query<{ evidence_ids: unknown }>(
            "select evidence_ids from security.investigation_runs where id = $1",
            [investigationId],
          )
          if (!run.rows[0]) throw new ApiError("NOT_FOUND", "The investigation was not found.", 404)
          const runEvidenceIds = new Set(stringArray(run.rows[0].evidence_ids))
          if (evidenceRefs.some((id) => !runEvidenceIds.has(id))) {
            throw validation("Report evidence must be linked to the investigation run.")
          }
          const evidenceResult = await transaction.query<{ id: string }>(
            `select id from security.evidence
              where id = any($1::uuid[])
                and status = 'active'
                and scan_state = 'CLEAN'`,
            [evidenceRefs],
          )
          if (evidenceResult.rows.length !== evidenceRefs.length) {
            throw validation("Report evidence must exist and be active and clean.")
          }
          const result = await transaction.query<InvestigationReportRow>(
            `select * from security.submit_investigation_report(
               $1, $2, $3::jsonb, $4::jsonb, $5
             )`,
            [
              identity.userId,
              investigationId,
              JSON.stringify(report),
              JSON.stringify(evidenceRefs),
              digest,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The investigation report was not returned by the database.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigation_report_submitted",
            targetType: "security_investigation_report",
            targetId: row.id,
            afterSummary: {
              reportId: row.id,
              investigationId,
              version: row.version,
              reportDigest: row.report_digest,
              evidenceCount: evidenceRefs.length,
            },
            capability: "admin.security.investigate",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.investigation_report_submitted",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              investigationId,
              reportId: row.id,
              version: row.version,
              reportDigest: row.report_digest,
            },
          })
          return toInvestigationReportView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listInvestigationReviews(
    identity: IdentityInput,
    investigationId: string,
    context: RequestContext,
  ): Promise<InvestigationReviewListResult> {
    if (!isUuid(investigationId)) throw validation("The investigation id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const run = await transaction.query<{ id: string }>(
            "select id from security.investigation_runs where id = $1",
            [investigationId],
          )
          if (!run.rows[0]) throw new ApiError("NOT_FOUND", "The investigation was not found.", 404)
          const result = await transaction.query<InvestigationReviewRow>(
            `select * from security.investigation_reviews
              where run_id = $1
              order by review_round desc
              limit 100`,
            [investigationId],
          )
          const reviews = result.rows.map(toInvestigationReviewView)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.investigation_reviews_read",
            targetType: "security_investigation",
            targetId: investigationId,
            afterSummary: { investigationId, count: reviews.length },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), investigationId, reviews }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async submitOyeReview(
    identity: IdentityInput,
    investigationId: string,
    input: { readonly reportId: string; readonly review: unknown },
    context: RequestContext,
  ): Promise<InvestigationReviewView> {
    if (!isUuid(investigationId)) throw validation("The investigation id is not valid.")
    if (!isUuid(input.reportId)) throw validation("The investigation report id is not valid.")
    const parsedReview = oyeReviewSchema.safeParse(input.review)
    if (!parsedReview.success) {
      throw validation("The independent review does not match the structured review contract.")
    }
    const review = parsedReview.data as OyeReviewContent
    const semanticError = oyeReviewSemanticError(review)
    if (semanticError) throw validation(semanticError)
    const evidenceRefs = collectReviewEvidenceRefs(review)
    const digest = oyeReviewDigest(review)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const run = await transaction.query<{
            evidence_ids: unknown
            registered_by: string
          }>("select evidence_ids, registered_by from security.investigation_runs where id = $1", [
            investigationId,
          ])
          if (!run.rows[0]) throw new ApiError("NOT_FOUND", "The investigation was not found.", 404)
          if (run.rows[0].registered_by === identity.userId) {
            throw new ApiError(
              "FORBIDDEN",
              "An actor cannot independently review an investigation they registered.",
              403,
            )
          }
          const runEvidenceIds = new Set(stringArray(run.rows[0].evidence_ids))
          if (evidenceRefs.some((id) => !runEvidenceIds.has(id))) {
            throw validation("Review evidence must be linked to the investigation run.")
          }
          const report = await transaction.query<{ submitted_by: string }>(
            `select submitted_by from security.investigation_reports
              where id = $1 and run_id = $2`,
            [input.reportId, investigationId],
          )
          if (!report.rows[0]) {
            throw new ApiError("NOT_FOUND", "The investigation report was not found.", 404)
          }
          if (report.rows[0].submitted_by === identity.userId) {
            throw new ApiError(
              "FORBIDDEN",
              "An actor cannot independently review their own submitted report.",
              403,
            )
          }
          const evidenceResult = await transaction.query<{ id: string }>(
            `select id from security.evidence
              where id = any($1::uuid[])
                and status = 'active'
                and scan_state = 'CLEAN'`,
            [evidenceRefs],
          )
          if (evidenceResult.rows.length !== evidenceRefs.length) {
            throw validation("Review evidence must exist and be active and clean.")
          }
          const result = await transaction.query<InvestigationReviewRow>(
            `select * from security.submit_oye_review(
               $1, $2, $3, $4::jsonb, $5::jsonb, $6
             )`,
            [
              identity.userId,
              investigationId,
              input.reportId,
              JSON.stringify(review),
              JSON.stringify(evidenceRefs),
              digest,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The independent review was not returned by the database.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.oye_review_submitted",
            targetType: "security_investigation_review",
            targetId: row.id,
            afterSummary: {
              reviewId: row.id,
              investigationId,
              reportId: input.reportId,
              reviewRound: row.review_round,
              decision: row.decision,
              reviewDigest: row.review_digest,
              escalationRequired: row.escalation_required,
              evidenceCount: evidenceRefs.length,
            },
            capability: "admin.security.review",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.oye_review_submitted",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              investigationId,
              reportId: input.reportId,
              reviewId: row.id,
              reviewRound: row.review_round,
              decision: row.decision,
              reviewDigest: row.review_digest,
              escalationRequired: row.escalation_required,
            },
          })
          return toInvestigationReviewView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async createSecurityIncident(
    identity: IdentityInput,
    input: CreateSecurityIncidentInput,
    context: RequestContext,
  ): Promise<SecurityIncidentView> {
    const parsed = createSecurityIncidentSchema.safeParse(input)
    if (!parsed.success) {
      throw validation("The security incident does not match the incident contract.")
    }
    const eventIds = [...new Set(parsed.data.eventIds)].sort()
    const evidenceIds = [...new Set(parsed.data.evidenceIds ?? [])].sort()
    if (eventIds.length !== parsed.data.eventIds.length) {
      throw validation("Incident event references must be unique.")
    }
    if (evidenceIds.length !== (parsed.data.evidenceIds ?? []).length) {
      throw validation("Incident evidence references must be unique.")
    }
    const reason = parsed.data.reason.trim()
    if (reason.length < 5 || reason.length > 2000) {
      throw validation("An incident reason of between 5 and 2000 characters is required.")
    }
    const semanticError = securityIncidentSemanticError({
      reason,
      correlationId: context.correlationId ?? null,
    })
    if (semanticError) throw validation(semanticError)
    if (
      !isSecurityIncidentClassification(parsed.data.classification) ||
      !isSecurityIncidentSeverity(parsed.data.severity)
    ) {
      throw validation("The incident classification or severity is not valid.")
    }
    const caseId = parsed.data.caseId?.trim() || null
    if (caseId !== null && !isUuid(caseId)) {
      throw validation("The incident case id is not valid.")
    }
    const runId = parsed.data.runId?.trim() || null
    if (runId !== null && !isUuid(runId)) {
      throw validation("The incident run id is not valid.")
    }
    const dateStamp = new Date().toISOString().slice(0, 10).split("-").join("")
    const incidentRef = `INC-${dateStamp}-${randomUUID().split("-").join("").slice(0, 8).toUpperCase()}`

    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const eventsResult = await transaction.query<{ id: string }>(
            "select id from security.events where id = any($1::uuid[])",
            [eventIds],
          )
          if (eventsResult.rows.length !== eventIds.length) {
            throw validation("One or more incident events were not found.")
          }
          if (evidenceIds.length > 0) {
            const evidenceResult = await transaction.query<{ id: string }>(
              `select id from security.evidence
                where id = any($1::uuid[])
                  and status = 'active'
                  and scan_state = 'CLEAN'`,
              [evidenceIds],
            )
            if (evidenceResult.rows.length !== evidenceIds.length) {
              throw validation("Incident evidence must exist and be active and clean.")
            }
          }
          if (runId !== null) {
            const runResult = await transaction.query<{ id: string }>(
              "select id from security.investigation_runs where id = $1",
              [runId],
            )
            if (!runResult.rows[0])
              throw validation("The incident investigation run was not found.")
          }
          const result = await transaction.query<SecurityIncidentRow>(
            `select * from security.create_incident(
               $1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $10
             )`,
            [
              identity.userId,
              incidentRef,
              JSON.stringify(eventIds),
              JSON.stringify(evidenceIds),
              caseId,
              runId,
              parsed.data.classification,
              parsed.data.severity,
              reason,
              context.correlationId ?? null,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The security incident was not returned by the database.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.incident_created",
            targetType: "security_incident",
            targetId: row.id,
            afterSummary: {
              incidentId: row.id,
              incidentRef: row.incident_ref,
              state: row.state,
              classificationCandidate: row.classification_candidate,
              severityCandidate: row.severity_candidate,
              eventCount: eventIds.length,
              evidenceCount: evidenceIds.length,
              caseId,
              runId,
            },
            reason,
            capability: "admin.security.workflow",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.incident_created",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              incidentId: row.id,
              incidentRef: row.incident_ref,
              state: row.state,
              eventCount: eventIds.length,
              evidenceCount: evidenceIds.length,
            },
          })
          return toSecurityIncidentView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listSecurityIncidents(
    identity: IdentityInput,
    filters: SecurityIncidentListFilters,
    context: RequestContext,
  ): Promise<SecurityIncidentListResult> {
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    if (filters.state !== undefined && !isSecurityIncidentState(filters.state)) {
      throw validation("The incident state filter is not valid.")
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const parameters: unknown[] = []
          const clauses: string[] = []
          if (filters.state !== undefined) {
            parameters.push(filters.state)
            clauses.push(`i.state = $${parameters.length}`)
          }
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            clauses.push(`(i.created_at, i.id) < ($${atParam}::timestamptz, $${idParam}::uuid)`)
          }
          parameters.push(limit + 1)
          const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : ""
          const result = await transaction.query<SecurityIncidentRow>(
            `select i.*
               from security.incidents i
               ${where}
              order by i.created_at desc, i.id desc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          const incidents = page.map(toSecurityIncidentView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.created_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.incidents_read",
            targetType: "security_incident",
            targetId: "recent",
            afterSummary: {
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              state: filters.state ?? null,
              count: incidents.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), limit, nextCursor, incidents }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async getSecurityIncident(
    identity: IdentityInput,
    incidentId: string,
    context: RequestContext,
  ): Promise<SecurityIncidentView> {
    if (!isUuid(incidentId)) throw validation("The incident id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<SecurityIncidentRow>(
            "select * from security.incidents where id = $1",
            [incidentId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The security incident was not found.", 404)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.incident_read",
            targetType: "security_incident",
            targetId: incidentId,
            afterSummary: {
              incidentId,
              incidentRef: row.incident_ref,
              state: row.state,
              cycle: Number(row.cycle),
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return toSecurityIncidentView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listSecurityIncidentTransitions(
    identity: IdentityInput,
    incidentId: string,
    filters: SecurityIncidentTransitionListFilters,
    context: RequestContext,
  ): Promise<SecurityIncidentTransitionListResult> {
    if (!isUuid(incidentId)) throw validation("The incident id is not valid.")
    const limit = limitFrom(filters.limit)
    const cursor = parseListCursor(filters.cursor)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const incident = await transaction.query<{ id: string }>(
            "select id from security.incidents where id = $1",
            [incidentId],
          )
          if (!incident.rows[0]) {
            throw new ApiError("NOT_FOUND", "The security incident was not found.", 404)
          }
          const parameters: unknown[] = [incidentId]
          let cursorClause = ""
          if (cursor) {
            parameters.push(cursor.at)
            const atParam = parameters.length
            parameters.push(cursor.id)
            const idParam = parameters.length
            cursorClause = `and (created_at, id) > ($${atParam}::timestamptz, $${idParam}::uuid)`
          }
          parameters.push(limit + 1)
          const result = await transaction.query<WorkflowTransitionRow>(
            `select * from security.workflow_transitions
              where incident_id = $1
              ${cursorClause}
              order by created_at asc, id asc
              limit $${parameters.length}`,
            parameters,
          )
          const hasMore = result.rows.length > limit
          const page = result.rows.slice(0, limit)
          const transitions = page.map(toWorkflowTransitionView)
          const nextCursor = cursorFor(
            hasMore,
            page.map((row) => ({ at: row.created_at, id: row.id })),
          )
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.incident_transitions_read",
            targetType: "security_incident",
            targetId: incidentId,
            afterSummary: {
              incidentId,
              limit,
              cursor: filters.cursor ?? null,
              nextCursor,
              count: transitions.length,
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return {
            generatedAt: new Date().toISOString(),
            limit,
            nextCursor,
            incidentId,
            transitions,
          }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async transitionSecurityIncident(
    identity: IdentityInput,
    incidentId: string,
    input: TransitionSecurityIncidentInput,
    context: RequestContext,
  ): Promise<SecurityIncidentView> {
    if (!isUuid(incidentId)) throw validation("The incident id is not valid.")
    const parsed = transitionSecurityIncidentSchema.safeParse(input)
    if (!parsed.success) {
      throw validation("The incident transition does not match the transition contract.")
    }
    const reason = parsed.data.reason.trim()
    if (reason.length < 5 || reason.length > 2000) {
      throw validation("A transition reason of between 5 and 2000 characters is required.")
    }
    if (!SECURITY_INCIDENT_STATES.includes(parsed.data.targetState)) {
      throw validation("The incident target state is not valid.")
    }
    const verificationReference = parsed.data.verificationReference?.trim() || null
    if (verificationReference !== null && verificationReference.length > 500) {
      throw validation("The verification reference is too long.")
    }
    const evidenceIds = parsed.data.evidenceIds
      ? [...new Set(parsed.data.evidenceIds)].sort()
      : null
    if (evidenceIds !== null && evidenceIds.length !== (parsed.data.evidenceIds ?? []).length) {
      throw validation("Incident evidence references must be unique.")
    }
    const semanticError = securityIncidentSemanticError({
      reason,
      verificationReference,
      correlationId: context.correlationId ?? null,
    })
    if (semanticError) throw validation(semanticError)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const current = await transaction.query<{ state: string }>(
            "select state from security.incidents where id = $1",
            [incidentId],
          )
          const currentState = current.rows[0]?.state
          if (!currentState) {
            throw new ApiError("NOT_FOUND", "The security incident was not found.", 404)
          }
          if (
            !isSecurityIncidentState(currentState) ||
            !incidentTransitionAllowed(currentState, parsed.data.targetState)
          ) {
            throw new ApiError(
              "CONFLICT",
              "This security incident state transition is not allowed.",
              409,
            )
          }
          const result = await transaction.query<SecurityIncidentRow>(
            `select * from security.transition_incident(
               $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
             )`,
            [
              identity.userId,
              incidentId,
              parsed.data.targetState,
              reason,
              parsed.data.runId ?? null,
              parsed.data.reportId ?? null,
              parsed.data.reviewId ?? null,
              verificationReference,
              parsed.data.validatedClassification ?? null,
              parsed.data.validatedSeverity ?? null,
              context.correlationId ?? null,
              evidenceIds === null ? null : JSON.stringify(evidenceIds),
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The security incident was not returned by the database.")
          const transitionResult = await transaction.query<WorkflowTransitionRow>(
            `select * from security.workflow_transitions
              where incident_id = $1
              order by created_at desc, id desc
              limit 1`,
            [incidentId],
          )
          const transition = transitionResult.rows[0]
          const fromState = transition?.from_state ?? null
          const capability =
            fromState === "INDEPENDENT_REVIEW_INITIATED" &&
            ["REVIEW_ACCEPTED", "REVIEW_NEEDS_REVISION", "REVIEW_REJECTED"].includes(row.state)
              ? "admin.security.review"
              : fromState === "INVESTIGATION_INITIATED" &&
                  row.state === "PRIMARY_INVESTIGATION_COMPLETED"
                ? "admin.security.investigate"
                : "admin.security.workflow"
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.incident_transitioned",
            targetType: "security_incident",
            targetId: row.id,
            afterSummary: {
              incidentId: row.id,
              incidentRef: row.incident_ref,
              fromState,
              toState: row.state,
              cycle: Number(row.cycle),
              reportId: transition?.report_id ?? null,
              reviewId: transition?.review_id ?? null,
              classificationValidated: row.classification_validated,
              severityValidated: row.severity_validated,
              hasVerificationReference:
                transition?.verification_reference !== undefined &&
                transition.verification_reference !== null,
            },
            reason,
            capability,
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.incident_transitioned",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              incidentId: row.id,
              incidentRef: row.incident_ref,
              fromState,
              toState: row.state,
              cycle: Number(row.cycle),
              reportId: transition?.report_id ?? null,
              reviewId: transition?.review_id ?? null,
              classificationValidated: row.classification_validated,
              severityValidated: row.severity_validated,
            },
          })
          return toSecurityIncidentView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async requestRemediationIssue(
    identity: IdentityInput,
    incidentId: string,
    context: RequestContext,
  ): Promise<RemediationIssueRequestView> {
    if (!isUuid(incidentId)) throw validation("The incident id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const incidentResult = await transaction.query<SecurityIncidentRow>(
            "select * from security.incidents where id = $1",
            [incidentId],
          )
          const incident = incidentResult.rows[0]
          if (!incident) {
            throw new ApiError("NOT_FOUND", "The security incident was not found.", 404)
          }
          if (
            ![
              "REVIEW_ACCEPTED",
              "REMEDIATION_INITIATED",
              "REMEDIATION_VERIFIED",
              "INCIDENT_RESOLVED",
              "INCIDENT_CLOSED",
            ].includes(incident.state)
          ) {
            throw new ApiError(
              "CONFLICT",
              "The security incident is not eligible for remediation issue creation until an independent review is ACCEPTED.",
              409,
            )
          }
          const bindingResult = await transaction.query<{
            report_id: string
            review_id: string
            report: unknown
            review: unknown
            decision: string
          }>(
            `select t.report_id, t.review_id, p.report, r.review, r.decision
               from security.workflow_transitions t
               join security.investigation_reports p on p.id = t.report_id
               join security.investigation_reviews r on r.id = t.review_id and r.report_id = t.report_id
              where t.incident_id = $1
                and t.to_state = 'REVIEW_ACCEPTED'
                and t.report_id is not null
                and t.review_id is not null
              order by t.created_at desc, t.id desc
              limit 1`,
            [incidentId],
          )
          const binding = bindingResult.rows[0]
          if (!binding || binding.decision !== "ACCEPTED") {
            throw new ApiError(
              "CONFLICT",
              "A validated ACCEPTED independent review is required before requesting a remediation issue.",
              409,
            )
          }
          const payload = buildRemediationIssuePayload({
            incidentRef: incident.incident_ref,
            incidentId,
            reportId: binding.report_id,
            reviewId: binding.review_id,
            classification: incident.classification_candidate as SecurityIncidentClassification,
            severity: incident.severity_candidate as SecurityIncidentSeverity,
            validatedClassification:
              incident.classification_validated === null
                ? null
                : (incident.classification_validated as SecurityIncidentClassification),
            validatedSeverity:
              incident.severity_validated === null
                ? null
                : (incident.severity_validated as SecurityIncidentSeverity),
            report: binding.report as InvestigationReportContent,
            review: binding.review as OyeReviewContent,
          })
          const semanticError = remediationPayloadSemanticError(payload)
          if (semanticError) throw validation(semanticError)
          const result = await transaction.query<RemediationIssueRequestRow>(
            `select * from security.request_remediation_issue($1, $2, $3, $4, $5)`,
            [identity.userId, incidentId, payload.title, payload.body, payload.digest],
          )
          const row = result.rows[0]
          if (!row)
            throw new Error("The remediation issue request was not returned by the database.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.remediation_issue_requested",
            targetType: "security_remediation_issue",
            targetId: row.id,
            afterSummary: {
              requestId: row.id,
              incidentId,
              reportId: row.report_id,
              reviewId: row.review_id,
              status: row.status,
              payloadDigest: row.payload_digest,
              attempts: Number(row.attempts),
            },
            reason: `Remediation issue requested for incident ${incident.incident_ref}`,
            capability: "admin.security.remediation",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.remediation_issue_requested",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              requestId: row.id,
              incidentId,
              reportId: row.report_id,
              reviewId: row.review_id,
              status: row.status,
              attempts: Number(row.attempts),
            },
          })
          return toRemediationIssueRequestView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async listRemediationIssues(
    identity: IdentityInput,
    incidentId: string,
    context: RequestContext,
  ): Promise<RemediationIssueRequestListResult> {
    if (!isUuid(incidentId)) throw validation("The incident id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const incident = await transaction.query<{ id: string }>(
            "select id from security.incidents where id = $1",
            [incidentId],
          )
          if (!incident.rows[0]) {
            throw new ApiError("NOT_FOUND", "The security incident was not found.", 404)
          }
          const result = await transaction.query<RemediationIssueRequestRow>(
            `select * from security.remediation_issue_requests
              where incident_id = $1
              order by created_at desc, id desc
              limit 100`,
            [incidentId],
          )
          const requests = result.rows.map(toRemediationIssueRequestView)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.remediation_issues_read",
            targetType: "security_incident",
            targetId: incidentId,
            afterSummary: { incidentId, count: requests.length },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { generatedAt: new Date().toISOString(), incidentId, requests }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async getRemediationIssue(
    identity: IdentityInput,
    requestId: string,
    context: RequestContext,
  ): Promise<RemediationIssueRequestDetailView> {
    if (!isUuid(requestId)) throw validation("The remediation issue request id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const requestResult = await transaction.query<RemediationIssueRequestRow>(
            "select * from security.remediation_issue_requests where id = $1",
            [requestId],
          )
          const requestRow = requestResult.rows[0]
          if (!requestRow) {
            throw new ApiError("NOT_FOUND", "The remediation issue request was not found.", 404)
          }
          const attemptsResult = await transaction.query<RemediationIssueAttemptRow>(
            `select * from security.remediation_issue_attempts
              where request_id = $1
              order by attempt asc
              limit 50`,
            [requestId],
          )
          const request = toRemediationIssueRequestView(requestRow)
          const attempts = attemptsResult.rows.map(toRemediationIssueAttemptView)
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.remediation_issue_read",
            targetType: "security_remediation_issue",
            targetId: requestId,
            afterSummary: {
              requestId,
              incidentId: requestRow.incident_id,
              status: requestRow.status,
              attempts: Number(requestRow.attempts),
            },
            capability: "admin.security.read",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          return { request, attempts }
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }

  async retryRemediationIssue(
    identity: IdentityInput,
    requestId: string,
    context: RequestContext,
  ): Promise<RemediationIssueRequestView> {
    if (!isUuid(requestId)) throw validation("The remediation issue request id is not valid.")
    try {
      return await this.database.withTransaction(
        { identity: { accountId: identity.accountId, userId: identity.userId } },
        async (transaction) => {
          const result = await transaction.query<RemediationIssueRequestRow>(
            `select * from security.request_remediation_issue_retry($1, $2)`,
            [identity.userId, requestId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new Error("The remediation issue request was not returned by the database.")
          }
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: identity.userId,
            actorAudience: context.audience,
            environment: context.environment,
            action: "security.remediation_issue_retry_requested",
            targetType: "security_remediation_issue",
            targetId: row.id,
            afterSummary: {
              requestId: row.id,
              incidentId: row.incident_id,
              status: row.status,
              attempts: Number(row.attempts),
            },
            reason: "Security remediation issue retry requested",
            capability: "admin.security.remediation",
            ip: context.ip,
            userAgent: context.userAgent,
            correlationId: context.correlationId,
          })
          await this.appendEventInTransaction(transaction.client, {
            eventSource: "security_service",
            eventType: "security.remediation_issue_retry_requested",
            category: "data_access",
            severity: "informational",
            classification: "internal",
            authResult: "authenticated",
            defensiveAction: "none",
            defensiveResult: "not_applicable",
            actorUserId: identity.userId,
            correlationId: context.correlationId ?? null,
            evidenceRef: null,
            metadata: {
              requestId: row.id,
              incidentId: row.incident_id,
              status: row.status,
              attempts: Number(row.attempts),
            },
          })
          return toRemediationIssueRequestView(row)
        },
      )
    } catch (error) {
      mapSecurityError(error)
    }
  }
}
