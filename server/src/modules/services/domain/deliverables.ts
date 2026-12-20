import type { DeliverableStatus, MilestoneClientDecision, MilestoneStatus } from "@hivorr/shared"

/**
 * Deliverable state machine mirroring the database transition table
 * (EP-03-010). Deliverable content is immutable; only review status changes.
 */
export const DELIVERABLE_TRANSITIONS: Readonly<
  Record<DeliverableStatus, readonly DeliverableStatus[]>
> = {
  SUBMITTED: ["ACCEPTED", "REJECTED", "SUPERSEDED"],
  ACCEPTED: ["SUPERSEDED"],
  REJECTED: ["SUPERSEDED"],
  SUPERSEDED: [],
}

export function canTransitionDeliverable(from: DeliverableStatus, to: DeliverableStatus): boolean {
  return from === to || DELIVERABLE_TRANSITIONS[from].includes(to)
}

export function decisionMilestoneStatus(decision: MilestoneClientDecision): MilestoneStatus {
  switch (decision) {
    case "approve":
      return "APPROVED"
    case "reject":
      return "REJECTED"
    case "request_revision":
      return "REVISION_REQUESTED"
  }
}

export function decisionDeliverableStatus(decision: MilestoneClientDecision): DeliverableStatus {
  return decision === "approve" ? "ACCEPTED" : "REJECTED"
}
