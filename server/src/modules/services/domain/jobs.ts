import type { JobStatus } from "@hivorr/shared"

/**
 * Job state machine mirroring the database transition table (EP-03-010).
 * Same-state requests are handled idempotently by the service, not as a
 * transition.
 */
export const JOB_TRANSITIONS: Readonly<Record<JobStatus, readonly JobStatus[]>> = {
  DRAFT: ["OPEN", "CANCELLED"],
  OPEN: ["PAUSED", "CLOSED", "CANCELLED"],
  PAUSED: ["OPEN", "CLOSED", "CANCELLED"],
  CLOSED: [],
  CANCELLED: [],
}

export function canTransitionJob(from: JobStatus, to: JobStatus): boolean {
  return from === to || JOB_TRANSITIONS[from].includes(to)
}
