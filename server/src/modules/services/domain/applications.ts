import type { ApplicationReviewDecision, ApplicationStatus } from "@hivorr/shared"

/**
 * Application state machine mirroring the database transition table
 * (EP-03-010). Hiring is EP-03-020; this task ends at ACCEPTED.
 */
export const APPLICATION_TRANSITIONS: Readonly<
  Record<ApplicationStatus, readonly ApplicationStatus[]>
> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["SHORTLISTED", "REJECTED", "WITHDRAWN", "ACCEPTED"],
  SHORTLISTED: ["ACCEPTED", "REJECTED", "WITHDRAWN"],
  REJECTED: [],
  WITHDRAWN: [],
  ACCEPTED: [],
}

export function canTransitionApplication(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return from === to || APPLICATION_TRANSITIONS[from].includes(to)
}

export function decisionToStatus(decision: ApplicationReviewDecision): ApplicationStatus {
  switch (decision) {
    case "SHORTLIST":
      return "SHORTLISTED"
    case "REJECT":
      return "REJECTED"
    case "ACCEPT":
      return "ACCEPTED"
  }
}
