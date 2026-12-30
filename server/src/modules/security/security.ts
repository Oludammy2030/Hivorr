import { createHash } from "node:crypto"

/**
 * HSI Phase 2 security telemetry and evidence vocabulary.
 *
 * These types and pure helpers belong to the new `security` module. They are
 * deliberately free of AI, agent orchestration, blocking/containment, UI,
 * notification or GitHub behaviour: Phase 2 is the deterministic event and
 * evidence foundation only.
 */
export const SECURITY_EVENT_SOURCES = [
  "api",
  "worker",
  "security_service",
  "admin_audit",
  "identity_auth",
] as const
export type SecurityEventSource = (typeof SECURITY_EVENT_SOURCES)[number]

export const SECURITY_EVENT_CATEGORIES = [
  "authentication",
  "authorization",
  "api_abuse",
  "malware",
  "data_access",
  "configuration",
  "infrastructure",
  "other",
] as const
export type SecurityEventCategory = (typeof SECURITY_EVENT_CATEGORIES)[number]

export const SECURITY_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
  "unknown",
] as const
export type SecuritySeverity = (typeof SECURITY_SEVERITIES)[number]

export const SECURITY_CLASSIFICATIONS = ["internal", "sensitive", "restricted"] as const
export type SecurityClassification = (typeof SECURITY_CLASSIFICATIONS)[number]

export const SECURITY_DEFENSIVE_ACTIONS = [
  "none",
  "observed",
  "rejected",
  "rate_limited",
  "blocked",
  "quarantined",
] as const
export type SecurityDefensiveAction = (typeof SECURITY_DEFENSIVE_ACTIONS)[number]

export const SECURITY_DEFENSIVE_RESULTS = [
  "not_applicable",
  "success",
  "failure",
  "unknown",
] as const
export type SecurityDefensiveResult = (typeof SECURITY_DEFENSIVE_RESULTS)[number]

export const SECURITY_AUTH_RESULTS = [
  "authenticated",
  "unauthenticated",
  "denied",
  "failed",
  "not_applicable",
] as const
export type SecurityAuthResult = (typeof SECURITY_AUTH_RESULTS)[number]

export const SECURITY_REQUEST_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
  "OTHER",
] as const
export type SecurityRequestMethod = (typeof SECURITY_REQUEST_METHODS)[number]

export const SECURITY_RETENTION_CLASSES = ["unset", "standard", "extended"] as const
export type SecurityRetentionClass = (typeof SECURITY_RETENTION_CLASSES)[number]

export const SECURITY_EVIDENCE_STATUSES = [
  "quarantined",
  "active",
  "superseded",
  "released",
] as const
export type SecurityEvidenceStatus = (typeof SECURITY_EVIDENCE_STATUSES)[number]

export const SECURITY_SCAN_STATES = ["PENDING", "CLEAN", "INFECTED", "FAILED"] as const
export type SecurityScanState = (typeof SECURITY_SCAN_STATES)[number]

/**
 * Approved security evidence content types. Security captures are wider than
 * identity documents (which keep the narrower profile allowlist), but the set
 * stays explicit and is enforced both by the API and the database.
 */
export const SECURITY_EVIDENCE_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "text/plain",
  "application/json",
  "application/zip",
  "application/gzip",
  "application/octet-stream",
] as const
export type SecurityEvidenceContentType = (typeof SECURITY_EVIDENCE_CONTENT_TYPES)[number]

export function normalizeSecurityEvidenceContentType(value: string): string | null {
  const bare = value.split(";")[0]?.trim().toLowerCase() ?? ""
  return (SECURITY_EVIDENCE_CONTENT_TYPES as readonly string[]).includes(bare) ? bare : null
}

export function isAllowedSecurityEvidenceContentType(value: string): boolean {
  return normalizeSecurityEvidenceContentType(value) !== null
}

export const SECURITY_ACCESS_TYPES = ["metadata_read", "download", "export"] as const
export type SecurityAccessType = (typeof SECURITY_ACCESS_TYPES)[number]

export const SECURITY_ACCESS_RESULTS = ["allowed", "denied", "failed"] as const
export type SecurityAccessResult = (typeof SECURITY_ACCESS_RESULTS)[number]

export interface SecurityEventInput {
  readonly eventSource: SecurityEventSource
  readonly eventType: string
  readonly category: SecurityEventCategory
  readonly severity: SecuritySeverity
  readonly classification?: SecurityClassification
  readonly requestMethod?: SecurityRequestMethod | null
  readonly requestResource?: string | null
  readonly authResult?: SecurityAuthResult | null
  readonly ruleSource?: string | null
  readonly defensiveAction?: SecurityDefensiveAction
  readonly defensiveResult?: SecurityDefensiveResult | null
  /** Raw network identifier supplied by an internal caller; hashed before persistence. */
  readonly networkIdentifier?: string | null
  /** Pre-hashed SHA-256 network identifier. Never a raw IP address. */
  readonly networkIdentifierHash?: string | null
  readonly countryCode?: string | null
  readonly actorUserId?: string | null
  readonly correlationId?: string | null
  readonly evidenceRef?: string | null
  readonly occurredAt?: string
  readonly metadata?: Record<string, unknown>
  readonly dedupeFingerprint?: string
}

export interface SecurityEventView {
  readonly id: string
  readonly eventSource: SecurityEventSource
  readonly eventType: string
  readonly category: SecurityEventCategory
  readonly severity: SecuritySeverity
  readonly classification: SecurityClassification
  readonly requestMethod: SecurityRequestMethod | null
  readonly requestResource: string | null
  readonly authResult: SecurityAuthResult | null
  readonly ruleSource: string | null
  readonly defensiveAction: SecurityDefensiveAction
  readonly defensiveResult: SecurityDefensiveResult | null
  readonly networkIdentifierHash: string | null
  readonly countryCode: string | null
  readonly actorUserId: string | null
  readonly correlationId: string | null
  readonly evidenceRef: string | null
  readonly occurredAt: string
  readonly capturedAt: string
  readonly metadata: Record<string, unknown>
}

export interface SecurityEvidenceView {
  readonly id: string
  readonly fileName: string
  readonly mimeType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly classification: SecurityClassification
  readonly retentionClass: SecurityRetentionClass
  readonly legalHold: boolean
  readonly status: SecurityEvidenceStatus
  readonly scanState: SecurityScanState
  readonly scanDetail: string | null
  readonly scanAttempts: number
  readonly scannedAt: string | null
  readonly supersedesId: string | null
  readonly sourceEventId: string | null
  readonly sourceCaseId: string | null
  readonly registeredBy: string | null
  readonly registeredByService: string | null
  readonly registeredAt: string
  readonly integrityDigestVersion: number
}

export interface SecurityEvidenceAccessView {
  readonly id: string
  readonly evidenceId: string
  readonly actorUserId: string | null
  readonly actorSystem: string | null
  readonly accessType: SecurityAccessType
  readonly result: SecurityAccessResult
  readonly purpose: string
  readonly correlationId: string | null
  readonly occurredAt: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX64_PATTERN = /^[0-9a-f]{64}$/
const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$/
const STORAGE_KEY_PATTERN = /^security\/[A-Za-z0-9][A-Za-z0-9._/-]*$/
const COUNTRY_PATTERN = /^[A-Z]{2}$/
const FORBIDDEN_METADATA_KEY =
  /(password|passwd|secret|token|api[_-]?key|apikey|authorization|cookie|private[_-]?key|credential|card[_-]?number|cvv)/i
const OBVIOUS_SECRET_VALUE =
  /(bearer\s+\S+|basic\s+\S+|(?:token|password|passwd|secret|api[_-]?key)\s*[=:]\s*\S+|sk_(live|test)_[a-z0-9]+|ghp_[a-z0-9]+|github_pat_[a-z0-9_]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i
const RAW_IPV4_VALUE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/
const EMAIL_VALUE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/

export function isSecurityEventSource(value: unknown): value is SecurityEventSource {
  return typeof value === "string" && (SECURITY_EVENT_SOURCES as readonly string[]).includes(value)
}
export function isSecurityEventCategory(value: unknown): value is SecurityEventCategory {
  return (
    typeof value === "string" && (SECURITY_EVENT_CATEGORIES as readonly string[]).includes(value)
  )
}
export function isSecuritySeverity(value: unknown): value is SecuritySeverity {
  return typeof value === "string" && (SECURITY_SEVERITIES as readonly string[]).includes(value)
}
export function isSecurityClassification(value: unknown): value is SecurityClassification {
  return (
    typeof value === "string" && (SECURITY_CLASSIFICATIONS as readonly string[]).includes(value)
  )
}
export function isSecurityDefensiveAction(value: unknown): value is SecurityDefensiveAction {
  return (
    typeof value === "string" && (SECURITY_DEFENSIVE_ACTIONS as readonly string[]).includes(value)
  )
}
export function isSecurityDefensiveResult(value: unknown): value is SecurityDefensiveResult {
  return (
    typeof value === "string" && (SECURITY_DEFENSIVE_RESULTS as readonly string[]).includes(value)
  )
}
export function isSecurityAuthResult(value: unknown): value is SecurityAuthResult {
  return typeof value === "string" && (SECURITY_AUTH_RESULTS as readonly string[]).includes(value)
}
export function isSecurityRequestMethod(value: unknown): value is SecurityRequestMethod {
  return (
    typeof value === "string" && (SECURITY_REQUEST_METHODS as readonly string[]).includes(value)
  )
}
export function isSecurityRetentionClass(value: unknown): value is SecurityRetentionClass {
  return (
    typeof value === "string" && (SECURITY_RETENTION_CLASSES as readonly string[]).includes(value)
  )
}
export function isSecurityAccessType(value: unknown): value is SecurityAccessType {
  return typeof value === "string" && (SECURITY_ACCESS_TYPES as readonly string[]).includes(value)
}
export function isSecurityAccessResult(value: unknown): value is SecurityAccessResult {
  return typeof value === "string" && (SECURITY_ACCESS_RESULTS as readonly string[]).includes(value)
}
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}
export function isSha256Hex(value: unknown): value is string {
  return typeof value === "string" && HEX64_PATTERN.test(value)
}
export function isValidEventType(value: unknown): value is string {
  return typeof value === "string" && value.length <= 120 && EVENT_TYPE_PATTERN.test(value)
}
export function isValidSecurityStorageKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 3 &&
    value.length <= 500 &&
    STORAGE_KEY_PATTERN.test(value) &&
    !value.includes("..") &&
    !value.includes("//")
  )
}
export function isValidCountryCode(value: unknown): value is string {
  return typeof value === "string" && COUNTRY_PATTERN.test(value)
}

/** SHA-256 of a normalized network identifier. The raw identifier is discarded. */
export function hashNetworkIdentifier(value: string): string {
  const normalized = value.trim().toLowerCase()
  if (!normalized) throw new Error("network identifier is empty")
  return createHash("sha256").update(normalized, "utf8").digest("hex")
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, canonicalize(record[key])]),
    )
  }
  return value
}

/**
 * Deterministic canonical JSON used for dedupe fingerprints.
 */
export function canonicalSecurityJson(value: unknown): string {
  return JSON.stringify(canonicalize(value))
}

/**
 * Returns a bounded, stable SHA-256 dedupe fingerprint for an event. The caller
 * supplies the normalized event fields so retries of the same observation
 * collapse instead of duplicating telemetry.
 */
export function createSecurityEventFingerprint(input: SecurityEventInput): string {
  const fingerprintInput = {
    eventSource: input.eventSource,
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    requestMethod: input.requestMethod ?? null,
    requestResource: input.requestResource ?? null,
    authResult: input.authResult ?? null,
    ruleSource: input.ruleSource ?? null,
    // Defensive action/result are derived from the append-only rule catalogue and
    // are intentionally excluded so a catalogue change cannot change the
    // observation dedupe identity.
    networkIdentity: input.networkIdentifierHash ?? null,
    countryCode: input.countryCode ?? null,
    actorUserId: input.actorUserId ?? null,
    correlationId: input.correlationId ?? null,
    evidenceRef: input.evidenceRef ?? null,
    occurredAt: input.occurredAt ?? null,
    metadata: input.metadata ?? {},
  }
  return createHash("sha256").update(canonicalSecurityJson(fingerprintInput), "utf8").digest("hex")
}

/**
 * Validates bounded JSON metadata and rejects obvious secret material. Returns
 * a safe validation message, or null when the metadata is acceptable.
 */
export function securityMetadataError(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "Security event metadata must be a JSON object."
  }
  let entries = 0
  const visit = (current: unknown, depth: number): string | null => {
    if (depth > 5) return "Security event metadata is nested too deeply."
    if (
      current === null ||
      typeof current === "boolean" ||
      (typeof current === "number" && Number.isFinite(current))
    ) {
      return null
    }
    if (typeof current === "string") {
      if (current.length > 2000) return "Security event metadata contains an overlong value."
      if (OBVIOUS_SECRET_VALUE.test(current)) {
        return "Security event metadata must not contain credentials or secrets."
      }
      if (RAW_IPV4_VALUE.test(current)) {
        return "Security event metadata must not contain raw network identifiers; hash them first."
      }
      if (EMAIL_VALUE.test(current)) {
        return "Security event metadata must not contain email addresses."
      }
      return null
    }
    if (Array.isArray(current)) {
      entries += current.length
      if (entries > 200) return "Security event metadata is too large."
      for (const item of current) {
        const problem = visit(item, depth + 1)
        if (problem) return problem
      }
      return null
    }
    if (typeof current === "object") {
      const record = current as Record<string, unknown>
      const keys = Object.keys(record)
      entries += keys.length
      if (entries > 200) return "Security event metadata is too large."
      for (const key of keys) {
        if (key.length > 80) return "Security event metadata contains an overlong key."
        if (FORBIDDEN_METADATA_KEY.test(key)) {
          return "Security event metadata must not contain credential or secret fields."
        }
        const problem = visit(record[key], depth + 1)
        if (problem) return problem
      }
      return null
    }
    return "Security event metadata must contain only JSON values."
  }
  const initial = visit(value, 1)
  if (initial) return initial
  try {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > 16384) {
      return "Security event metadata exceeds the 16 KB limit."
    }
  } catch {
    return "Security event metadata is not serializable."
  }
  return null
}

/**
 * Recursively rejects obvious secret, raw network identifier and email values
 * in free-text report fields. Bounded depth/length; callers apply their own
 * structural/size schema.
 */
export function securitySensitiveValueError(value: unknown, depth = 0): string | null {
  if (depth > 6) return "Value is nested too deeply."
  if (value === null || typeof value === "boolean" || typeof value === "number") return null
  if (typeof value === "string") {
    if (value.length > 2000) return "Value is overlong."
    if (OBVIOUS_SECRET_VALUE.test(value)) {
      return "Value must not contain credentials or secrets."
    }
    if (RAW_IPV4_VALUE.test(value)) {
      return "Value must not contain raw network identifiers."
    }
    if (EMAIL_VALUE.test(value)) return "Value must not contain email addresses."
    return null
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const problem = securitySensitiveValueError(item, depth + 1)
      if (problem) return problem
    }
    return null
  }
  if (typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key.length > 80) return "Object contains an overlong key."
      const problem = securitySensitiveValueError(entry, depth + 1)
      if (problem) return problem
    }
    return null
  }
  return "Value is not a supported JSON value."
}

export function isValidRequestResource(value: string): boolean {
  const trimmed = value.trim()
  return (
    trimmed.length >= 1 &&
    trimmed.length <= 500 &&
    !trimmed.includes("?") &&
    !trimmed.includes("#") &&
    !trimmed.includes("\n") &&
    !trimmed.includes("\r")
  )
}
