/**
 * Shared commerce presentation boundary (EP-04-054).
 *
 * Presentation-only shared surfaces for orders, errands and deliveries:
 * tracking, ratings/reviews and party-only disputes. Composed exclusively from
 * approved `@hivorr/design` tokens/primitives and the generated API client.
 * No new design primitive, palette, font, radius or visual language lives
 * here; this folder is separate from the dormant shadcn kit under
 * `src/components/ui`.
 */
export {
  CommerceBodyText,
  CommerceDetailRow,
  CommerceTabs,
  commercePalette,
  ratingRoleLabel,
  type CommercePalette,
  type CommerceTab,
  type CommerceTone,
} from "./ui"
export {
  appendTrackingEvent,
  deliveryIdFromEvents,
  isTerminalTrackingEvent,
  sanitizeTrackingEvent,
  shouldOpenTrackingStream,
  TRACKING_EVENT_MAX_RETAINED,
  TRACKING_IDENTIFIER_MAX_LENGTH,
  TRACKING_TIMESTAMP_MAX_LENGTH,
  trackingEventMatchesContext,
  trackingResumeRequest,
  type TrackingStreamPhase,
} from "./tracking"
export {
  useTrackingStream,
  type TrackingStreamOptions,
  type TrackingStreamState,
} from "./use-tracking-stream"
export {
  CommerceRatingsPanel,
  CommerceRatingsSection,
  type CommerceRatingSubmission,
  type CommerceRatingsPanelProps,
  type CommerceRatingsSectionProps,
} from "./ratings-panel"
export {
  canOpenCommerceDispute,
  CommerceDisputeCard,
  CommerceDisputeEvidencePanel,
  CommerceDisputesPanel,
  CommerceDisputesSection,
  type CommerceDisputeEvidencePanelProps,
  type CommerceDisputesPanelProps,
  type CommerceDisputesSectionProps,
} from "./disputes-panel"
export {
  CommerceDeliverySummary,
  CommerceTrackingPanel,
  CommerceTrackingSection,
  RecipientConfirmationCodePanel,
  type CommerceTrackingPanelProps,
  type CommerceTrackingSectionProps,
  type RecipientConfirmationCodePanelProps,
} from "./tracking-panel"
export {
  CommerceWorkspaceSection,
  type CommerceWorkspaceSectionProps,
  type CommerceWorkspaceTab,
} from "./workspace"
export {
  isHttpsUrl,
  openDisputeEvidenceRead,
  putSignedUpload,
  sha256Hex,
  uploadDisputeEvidenceFile,
  type DisputeEvidenceOutcome,
} from "./evidence"
