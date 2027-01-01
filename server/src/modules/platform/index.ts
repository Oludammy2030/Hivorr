/**
 * Public interface of the shared platform module.
 *
 * Other modules import from this file only. Direct access to `platform.*`
 * tables is enforced against by `scripts/lint-boundaries.mjs`.
 */
export { GEO_PROVIDER, GeoProviderError, isGeoProviderError } from "./geo"
export {
  GEO_EARTH_RADIUS_METRES,
  GEO_PROVIDER_FAILURE_REASONS,
  GEO_RADIUS_ORDER,
  computeGeoDistance,
  computeGeoRadius,
  eligibleGeoRadiusCandidates,
  geoDistanceMetres,
} from "./geo"
export type { GeoProvider, GeoProviderFailureReason } from "./geo"
export { GeoService } from "./geo.service"
export { appendAudit, listAuditEntries, requiresReason } from "./audit"
export type { AuditEntry, AuditEntryView, AuditPage, AuditQuery } from "./audit"
export {
  EP02_AUDIT_ACTION_LIST,
  EP02_AUDIT_ACTION_NAMES,
  findEp02AuditAction,
} from "./audit-actions"
export type { AuditAuthority, Ep02AuditAction } from "./audit-actions"
export { claimIdempotency, completeIdempotency } from "./idempotency"
export type { IdempotencyClaim, IdempotencyClaimInput } from "./idempotency"
export { appendOutbox, replacePendingOutbox, supersedePendingOutbox } from "./outbox"
export type { AppendOutboxOptions, OutboxEntryInput, SupersedeOutboxInput } from "./outbox"
export { PaymentProviderSettingsService } from "./payment-provider-settings.service"
export type {
  PaymentProviderConfigured,
  PaymentProviderSettingView,
  SetPaymentProviderInput,
} from "./payment-provider-settings.service"
export { ModuleRegistryService } from "./module-registry.service"
export { AiFoundationService } from "./ai-foundation.service"
export type {
  AiApprovalRequestInput,
  AiApprovalRequestView,
  AiUsageEventView,
} from "./ai-foundation.service"
export { loadActiveTaxonomy } from "./taxonomy-read"
export type { TaxonomyReadAttribute, TaxonomyReadNode, TaxonomyReadRegistry } from "./taxonomy-read"
export {
  TAXONOMY_ATTRIBUTE_TYPES,
  TAXONOMY_KINDS,
  TAXONOMY_LEVELS,
  TAXONOMY_LEVELS_BY_KIND,
  createsCycle,
  expectedParentLevel,
  isRootLevel,
  isTaxonomyKind,
  isTaxonomyLevel,
  validateTaxonomyAttribute,
  validateTaxonomyNode,
} from "./taxonomy"
export type {
  TaxonomyAttributeInput,
  TaxonomyAttributeType,
  TaxonomyAttributeValidationCode,
  TaxonomyAttributeValidationError,
  TaxonomyKind,
  TaxonomyLevel,
  TaxonomyNodeInput,
  TaxonomyParent,
  TaxonomyValidationCode,
  TaxonomyValidationError,
} from "./taxonomy"
