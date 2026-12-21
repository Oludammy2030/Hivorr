import type { EngagementStatus } from "@hivorr/shared"

/**
 * Engagement state machine mirroring the database transition table
 * (EP-03-010). States and transitions reflect only the approved BD-D03
 * decisions; release/refund execution is owned by later tasks.
 */
export const ENGAGEMENT_TRANSITIONS: Readonly<
  Record<EngagementStatus, readonly EngagementStatus[]>
> = {
  PENDING_FUNDING: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["COMPLETED", "CANCELLED", "DISPUTED"],
  COMPLETED: [],
  CANCELLED: [],
  DISPUTED: ["COMPLETED", "CANCELLED"],
}

export function canTransitionEngagement(from: EngagementStatus, to: EngagementStatus): boolean {
  return from === to || ENGAGEMENT_TRANSITIONS[from].includes(to)
}
