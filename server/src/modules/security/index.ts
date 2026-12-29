/**
 * Hivorr Security Intelligence (HSI) telemetry and evidence module boundary.
 *
 * Owns the `security` schema: bounded append-only security events, private
 * evidence metadata and append-only evidence access audit. Phase 2 is
 * deterministic infrastructure only; no AI, agent, blocking, UI or notification
 * behaviour lives here.
 */
export {
  DEFENSIVE_RULE_ACTIONS,
  defensiveResultForAction,
  evaluateSecurityDefense,
  isDefensiveRuleAction,
} from "./defense"
export type {
  DefensiveDecision,
  DefensiveEventFacts,
  DefensiveRule,
  DefensiveRuleAction,
} from "./defense"
export {
  SECURITY_ACCESS_RESULTS,
  SECURITY_ACCESS_TYPES,
  SECURITY_AUTH_RESULTS,
  SECURITY_CLASSIFICATIONS,
  SECURITY_DEFENSIVE_ACTIONS,
  SECURITY_DEFENSIVE_RESULTS,
  SECURITY_EVENT_CATEGORIES,
  SECURITY_EVENT_SOURCES,
  SECURITY_EVIDENCE_CONTENT_TYPES,
  SECURITY_EVIDENCE_STATUSES,
  SECURITY_REQUEST_METHODS,
  SECURITY_RETENTION_CLASSES,
  SECURITY_SCAN_STATES,
  SECURITY_SEVERITIES,
  canonicalSecurityJson,
  createSecurityEventFingerprint,
  hashNetworkIdentifier,
  isAllowedSecurityEvidenceContentType,
  isSecurityAccessResult,
  isSecurityAccessType,
  isSecurityClassification,
  isSecurityEventCategory,
  isSecurityEventSource,
  isSecurityRetentionClass,
  isSecuritySeverity,
  isSha256Hex,
  isValidSecurityStorageKey,
  normalizeSecurityEvidenceContentType,
  securityMetadataError,
} from "./security"
export type {
  SecurityAccessResult,
  SecurityAccessType,
  SecurityAuthResult,
  SecurityClassification,
  SecurityDefensiveAction,
  SecurityDefensiveResult,
  SecurityEventCategory,
  SecurityEventInput,
  SecurityEventSource,
  SecurityEventView,
  SecurityEvidenceAccessView,
  SecurityEvidenceStatus,
  SecurityEvidenceView,
  SecurityRequestMethod,
  SecurityRetentionClass,
  SecurityScanState,
  SecuritySeverity,
} from "./security"
export { SecurityService } from "./security.service"
export type {
  DefensiveActionView,
  DefensiveRuleView,
  SecurityDefenseActionListFilters,
  SecurityDefenseActionListResult,
  SecurityDefenseRuleListResult,
  SecurityEventAppendResult,
  SecurityEventListFilters,
  SecurityEventListResult,
  SecurityEvidenceListFilters,
  SecurityEvidenceListResult,
  SecurityEvidenceUploadInput,
  SecurityEvidenceUploadView,
} from "./security.service"
