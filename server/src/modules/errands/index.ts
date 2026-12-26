/**
 * Errands module boundary.
 *
 * Owns the `errands` schema: errand requests, offers, assignment and task
 * status. EP-01 creates the boundary only. It has no tables and no endpoints
 * until its owning phase.
 */
export {
  ERRAND_TRANSITIONS,
  ErrandValidationError,
  PRE_ASSIGNMENT_CANCELLABLE_STATUSES,
  canRequesterCancelErrand,
  canTransitionErrand,
  containsControlCharacters,
  containsPrivateReference,
  deriveErrandArea,
  distanceKmFromMetres,
  encodeErrandListCursor,
  evaluateErrandReleaseEligibility,
  isUuid,
  minimalErrandGeocodingQuery,
  normaliseErrandAddress,
  normaliseErrandCancelReason,
  normaliseErrandDescription,
  normaliseErrandTitle,
  normaliseErrandWeight,
  parseErrandListCursor,
  refundRouteForCancellation,
} from "./domain/errands"
export type { ErrandListCursor } from "./domain/errands"
export type { ErrandPoolReadOptions } from "./pool-read"
export { listErrandPoolCandidates } from "./pool-read"
export { assignErrandProvider, getErrandDispatchContext } from "./dispatch"
export type {
  AssignedErrandProvider,
  AssignErrandProviderInput,
  ErrandDispatchContext,
} from "./dispatch"
export { resolveErrandMessagingContextInTransaction } from "./messaging-context"
export type { ErrandMessagingContext } from "./messaging-context"
export { ErrandsService, ERRAND_AUDIT_ACTIONS, ERRAND_OUTBOX_EVENTS } from "./errands.service"
export { ErrandsRatingsService } from "./ratings.service"
export type {
  ErrandRatingSummaryInput,
  ErrandRatingsInput,
  ErrandRiderRatingStats,
  ModerateErrandRatingInput,
  PostErrandRatingResponseInput,
  SubmitErrandRatingInput,
} from "./ratings.service"
export type {
  CancelErrandInput,
  CreateErrandInput,
  ErrandActionInput,
  ErrandPoolReadInput,
  ErrandReadInput,
  FundErrandInput,
  ListErrandsInput,
  SystemErrandReleaseInput,
  SystemErrandReleaseResult,
  UpdateErrandDraftInput,
} from "./errands.service"
export {
  ErrandsLifecycleService,
  ERRAND_LIFECYCLE_AUDIT_ACTIONS,
  ERRAND_LIFECYCLE_OUTBOX_EVENTS,
  recordErrandAssignedSideEffects,
  recordErrandDeliveryCompleted,
  recordErrandDeliveryProgress,
} from "./lifecycle.service"
export type {
  ErrandDeliveryLifecycleInput,
  ErrandLifecycleReadInput,
  ErrandLifecycleTransitionResult,
} from "./lifecycle.service"
export type { ErrandActor, ErrandContext } from "./actor"
export { entityEtag } from "./etag"
