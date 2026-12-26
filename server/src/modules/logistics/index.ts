/**
 * Public interface of the Logistics module.
 *
 * Owns the `logistics` schema: provider profiles, availability events, the
 * shared request pool read model, dispatch and assignments. Other modules
 * import from this file only; the schema stays private to the module.
 */
export { LogisticsProviderService, LOGISTICS_AUDIT_ACTIONS } from "./provider.service"
export { LogisticsRiderPerformanceService } from "./rider-performance.service"
export type { RiderPerformanceInput } from "./rider-performance.service"
export type {
  CreateProviderProfileInput,
  ProviderProfileReadInput,
  UpdateProviderAvailabilityInput,
  UpdateProviderProfileInput,
} from "./provider.service"
export { LogisticsRequestPoolService } from "./request-pool.service"
export type { BrowseRequestPoolInput } from "./request-pool.service"
export { LogisticsDispatchService, LOGISTICS_DISPATCH_AUDIT_ACTIONS } from "./dispatch.service"
export type { BroadcastDispatchInput, DispatchBroadcastResult } from "./dispatch.service"
export { LogisticsAssignmentExpiryService, LogisticsAssignmentService } from "./assignment.service"
export type {
  AssignmentActionInput,
  ExpireScheduledOffersInput,
  ListAssignmentsInput,
} from "./assignment.service"
export {
  LogisticsDeliveryService,
  LOGISTICS_ASSIGNMENT_AUDIT_ACTIONS,
  LOGISTICS_DELIVERY_AUDIT_ACTIONS,
  LOGISTICS_DELIVERY_IDEMPOTENCY_SCOPES,
} from "./delivery.service"
export type {
  CompleteDeliveryInput,
  CompleteStopInput,
  DeliveryByAssignmentInput,
  DeliveryReadInput,
  ListDeliveryEventsInput,
  ProgressDeliveryInput,
  RecipientConfirmationCodeInput,
} from "./delivery.service"
export {
  POD_CONFIRMATION_CODE_PATTERN,
  POD_CONFIRMATION_HASH_PATTERN,
  PodConfirmationConfigurationError,
  assertPodConfirmationKey,
  derivePodConfirmationCode,
  hashPodConfirmationCode,
  podConfirmationCodeFingerprint,
  verifyPodConfirmationCode,
} from "./pod-confirmation"
export {
  LogisticsDeliveryEvidenceService,
  LOGISTICS_DELIVERY_EVIDENCE_AUDIT_ACTIONS,
  MAX_PROOF_OF_DELIVERY_FILES,
  PROOF_OF_DELIVERY_READ_TTL_SECONDS,
  PROOF_OF_DELIVERY_UPLOAD_TTL_SECONDS,
} from "./delivery-evidence.service"
export type {
  ProofOfDeliveryReadInput,
  ProofOfDeliveryReadView,
  ProofOfDeliveryUploadInput,
  ProofOfDeliveryUploadView,
  ProofOfDeliveryViewInput,
} from "./delivery-evidence.service"
export {
  LogisticsTrackingStreamService,
  TRACKING_STREAM_AUDIT_ACTIONS,
  TRACKING_STREAM_DEFAULTS,
  TRACKING_STREAM_NOTIFIER,
  TRACKING_STREAM_OPTIONS,
  TrackingStreamSession,
} from "./tracking-stream.service"
export type {
  OpenTrackingStreamInput,
  TrackingStreamItem,
  TrackingStreamNotifier,
  TrackingStreamOptions,
  TrackingStreamScope,
} from "./tracking-stream.service"
export { resolveDeliveryMessagingContextInTransaction } from "./messaging-context"
export type { DeliveryMessagingContext } from "./messaging-context"
export { TRACKING_STREAM_CURSOR_MAX_LENGTH, resolveTrackingStreamCursor } from "./tracking-cursor"
export {
  LogisticsValidationError,
  canTransitionAssignment,
  comparePoolItems,
  containsControlCharacters,
  containsPrivateReference,
  encodeRequestPoolCursor,
  evaluateProviderAcceptanceEligibility,
  evaluateProviderPoolVisibility,
  isApprovedLaneState,
  isAssignmentContextType,
  isKnownAssignmentStatus,
  isKnownDispatchExclusionReason,
  isRequestDispatchEligible,
  isSharedRequestPoolKind,
  isUuid,
  normaliseProviderAvailability,
  normaliseProviderDisplayName,
  normaliseProviderServiceArea,
  normaliseProviderTransportType,
  parseRequestPoolCursor,
  providerServiceAreaMatches,
  providerTransportMatches,
} from "./domain/logistics"
export type {
  ProviderAcceptanceEligibility,
  ProviderAcceptanceEligibilityInput,
  ProviderPoolVisibility,
  ProviderPoolVisibilityInput,
  ProviderPoolVisibilityReason,
  RequestPoolCursor,
} from "./domain/logistics"
export {
  DELIVERY_LEG_TRANSITIONS,
  DELIVERY_STOP_TRANSITIONS,
  DELIVERY_TRANSITIONS,
  canTransitionDelivery,
  canTransitionDeliveryLeg,
  canTransitionDeliveryStop,
  isTerminalDeliveryStatus,
  normaliseDeliveryStopLabel,
  normaliseProofNote,
  parseTrackingEventCursor,
  progressActionTarget,
  validateProofOfDeliveryFile,
} from "./domain/delivery"
export type { NormalisedProofOfDeliveryFile } from "./domain/delivery"
export type { LogisticsActor, LogisticsContext } from "./actor"
export { entityEtag } from "./etag"
