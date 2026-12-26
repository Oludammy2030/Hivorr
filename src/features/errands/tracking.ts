import type { TrackingEvent } from "@hivorr/shared"

export {
  appendTrackingEvent,
  isTerminalTrackingEvent,
  trackingEventMatchesContext,
  trackingResumeRequest,
} from "@/components/commerce"

/**
 * Errand-specific tracking helpers (EP-04-052/EP-04-054).
 *
 * The participant-only tracking stream sends minimal allowlisted events. The
 * pure event helpers are shared with the commerce workspace (EP-04-054);
 * this module keeps only the errand lifecycle stream eligibility rule.
 */
export type ErrandStreamPhase = "idle" | "connecting" | "live" | "ended" | "error" | "unavailable"

export function canOpenErrandTrackingStream(status: string): boolean {
  return status !== "DRAFT" && status !== "CANCELLED" && status !== "REFUNDED"
}

export type { TrackingEvent }
