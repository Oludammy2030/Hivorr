import type { EngagementStatus, MilestoneReleaseEligibility, MilestoneStatus } from "@hivorr/shared"

/**
 * Milestone state machine mirroring the database transition table (EP-03-010).
 * Release/refund outcomes remain governed by BD-D03 and are executed by
 * EP-03-030; this task derives eligibility only.
 */
export const MILESTONE_TRANSITIONS: Readonly<Record<MilestoneStatus, readonly MilestoneStatus[]>> =
  {
    PENDING_FUNDING: ["FUNDED", "CANCELLED"],
    FUNDED: ["SUBMITTED", "DISPUTED", "REFUNDED", "CANCELLED"],
    SUBMITTED: ["APPROVED", "REJECTED", "REVISION_REQUESTED", "RELEASED", "DISPUTED"],
    REVISION_REQUESTED: ["SUBMITTED", "DISPUTED", "CANCELLED"],
    APPROVED: ["RELEASED", "DISPUTED"],
    REJECTED: ["REVISION_REQUESTED", "DISPUTED"],
    DISPUTED: ["RELEASED", "REFUNDED", "PARTIALLY_RELEASED"],
    RELEASED: [],
    REFUNDED: [],
    CANCELLED: [],
    PARTIALLY_RELEASED: [],
  }

export function canTransitionMilestone(from: MilestoneStatus, to: MilestoneStatus): boolean {
  return from === to || MILESTONE_TRANSITIONS[from].includes(to)
}

/** BD-D03: auto-release after 7 calendar days without client action/dispute. */
export const AUTO_RELEASE_WINDOW_DAYS = 7
export const AUTO_RELEASE_WINDOW_MS = AUTO_RELEASE_WINDOW_DAYS * 24 * 60 * 60 * 1_000

export interface MilestoneReleaseEligibilityInput {
  readonly milestoneStatus: MilestoneStatus
  readonly engagementStatus: EngagementStatus
  readonly submittedAt: string | null
  readonly now: string
}

/**
 * Pure BD-D03 release eligibility:
 * - client acceptance (milestone APPROVED on an ACTIVE engagement) releases
 *   immediately;
 * - a SUBMITTED milestone becomes auto-release eligible once 7 calendar days
 *   have elapsed since submission and no dispute is open (engagement/milestone
 *   DISPUTED blocks it);
 * - every other state is ineligible; release execution is EP-03-030.
 */
export function evaluateMilestoneReleaseEligibility(
  input: MilestoneReleaseEligibilityInput,
): MilestoneReleaseEligibility {
  const autoReleaseAt =
    input.submittedAt === null
      ? null
      : new Date(Date.parse(input.submittedAt) + AUTO_RELEASE_WINDOW_MS).toISOString()

  if (input.milestoneStatus === "APPROVED") {
    if (input.engagementStatus === "ACTIVE") {
      return { eligible: true, reasonCode: "CLIENT_ACCEPTED", autoReleaseAt: null }
    }
    return {
      eligible: false,
      reasonCode: input.engagementStatus === "DISPUTED" ? "DISPUTED" : "ENGAGEMENT_NOT_ACTIVE",
      autoReleaseAt: null,
    }
  }

  if (input.milestoneStatus === "SUBMITTED") {
    if (input.engagementStatus === "DISPUTED") {
      return { eligible: false, reasonCode: "DISPUTED", autoReleaseAt }
    }
    if (input.engagementStatus !== "ACTIVE") {
      return { eligible: false, reasonCode: "ENGAGEMENT_NOT_ACTIVE", autoReleaseAt }
    }
    if (input.submittedAt === null || autoReleaseAt === null) {
      return { eligible: false, reasonCode: "AWAITING_CLIENT_DECISION", autoReleaseAt: null }
    }
    if (Date.parse(input.now) >= Date.parse(autoReleaseAt)) {
      return { eligible: true, reasonCode: "AUTO_RELEASE_WINDOW_ELAPSED", autoReleaseAt }
    }
    return { eligible: false, reasonCode: "AUTO_RELEASE_WINDOW_OPEN", autoReleaseAt }
  }

  if (input.milestoneStatus === "DISPUTED" || input.engagementStatus === "DISPUTED") {
    return { eligible: false, reasonCode: "DISPUTED", autoReleaseAt: null }
  }
  if (input.milestoneStatus === "REVISION_REQUESTED") {
    return { eligible: false, reasonCode: "REVISION_REQUESTED", autoReleaseAt: null }
  }
  if (input.milestoneStatus === "REJECTED") {
    return { eligible: false, reasonCode: "REJECTED", autoReleaseAt: null }
  }
  if (input.milestoneStatus === "PENDING_FUNDING") {
    return { eligible: false, reasonCode: "NOT_FUNDED", autoReleaseAt: null }
  }
  if (input.milestoneStatus === "FUNDED") {
    return { eligible: false, reasonCode: "NOT_SUBMITTED", autoReleaseAt: null }
  }
  if (input.milestoneStatus === "CANCELLED") {
    return { eligible: false, reasonCode: "CANCELLED", autoReleaseAt: null }
  }
  return { eligible: false, reasonCode: "ALREADY_TERMINAL", autoReleaseAt: null }
}
