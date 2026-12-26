/**
 * Administration and governance module boundary.
 *
 * Owns the `admin` schema: governance roles, assignments, staff, departments,
 * partner organisations, cases, evidence, approvals, configuration, reporting
 * read models and audit access policy. Other modules import from this file
 * only; the boundary linter enforces it.
 */
export {
  EMPTY_AUTHORITY,
  composeAuthority,
  loadAdminAuthority,
  permissionScopes,
  platformPermissions,
  withPlatformAuthority,
} from "./authorization"
export type {
  GovernanceAssignment,
  GovernanceAuthority,
  GovernanceDenial,
  GovernanceScopeType,
} from "./authorization"
export { DisputeService } from "./dispute.service"
export type {
  DisputeEvidenceAccessInput,
  DisputeStatusInput,
  OpenDisputeInput,
  ServicesDisputeOutcomeDecision,
  ServicesDisputeOutcomeRequestView,
  ServicesDisputeView,
} from "./dispute.service"
export { CommerceDisputeAdminService } from "./commerce-dispute-admin.service"
export type {
  CommerceDisputeEvidenceReadRow,
  CommerceDisputeEvidenceView,
  CommerceDisputeOutcomeDecision,
  CommerceDisputeOutcomeRequestView,
  CommerceDisputePartyView,
  CommerceDisputeView,
} from "./commerce-dispute-admin.service"
export { COMMERCE_DISPUTE_AUDIT_ACTIONS, CommerceDisputeService } from "./commerce-dispute.service"
export type {
  ChangeCommerceDisputeStatusInput,
  CommerceDisputeActor,
  CommerceDisputeContext,
  CommerceDisputeEvidenceReadInput,
  CommerceDisputeEvidenceUploadInput,
  CommerceDisputeReadInput,
  ControlCommerceDisputeListInput,
  DecideCommerceDisputeOutcomeInput,
  OpenCommerceDisputeInput,
  PartyCommerceDisputeListInput,
  RequestCommerceDisputeOutcomeInput,
} from "./commerce-dispute.service"
