import { DELIVERY_STATUSES, TRACKING_EVENT_TYPES, type TrackingEvent } from "@hivorr/shared"

/**
 * Pure shared tracking helpers (EP-04-054, D-04-12).
 *
 * The participant-only tracking stream sends minimal allowlisted status events
 * (status, event type, sequence, optional stop sequence and timestamp). These
 * helpers only validate/sanitise, de-duplicate, bound retained events, detect
 * final delivery states and shape the cursor resume request. They never infer
 * status, ETA, location, distance or fees.
 */
export type TrackingStreamPhase = "idle" | "connecting" | "live" | "ended" | "error"

export const TRACKING_EVENT_MAX_RETAINED = 500
export const TRACKING_IDENTIFIER_MAX_LENGTH = 128
export const TRACKING_TIMESTAMP_MAX_LENGTH = 40

function isBoundedIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= TRACKING_IDENTIFIER_MAX_LENGTH
  )
}

/**
 * Reconstruct only the allowlisted event fields with type/range validation so
 * unknown server fields are never retained in browser state.
 */
export function sanitizeTrackingEvent(event: TrackingEvent): TrackingEvent | undefined {
  if (typeof event !== "object" || event === null) return undefined
  const candidate = event as unknown as Record<string, unknown>
  const id = candidate.id
  const contextType = candidate.contextType
  const contextId = candidate.contextId
  const deliveryId = candidate.deliveryId
  const sequence = candidate.sequence
  const eventType = candidate.eventType
  const deliveryStatus = candidate.deliveryStatus
  const stopSequence = candidate.stopSequence
  const occurredAt = candidate.occurredAt
  if (!isBoundedIdentifier(id)) return undefined
  if (contextType !== "order" && contextType !== "errand") return undefined
  if (!isBoundedIdentifier(contextId)) return undefined
  if (!isBoundedIdentifier(deliveryId)) return undefined
  if (typeof sequence !== "number" || !Number.isSafeInteger(sequence) || sequence < 1) {
    return undefined
  }
  if (
    typeof eventType !== "string" ||
    !(TRACKING_EVENT_TYPES as readonly string[]).includes(eventType)
  ) {
    return undefined
  }
  if (
    typeof deliveryStatus !== "string" ||
    !(DELIVERY_STATUSES as readonly string[]).includes(deliveryStatus)
  ) {
    return undefined
  }
  if (
    stopSequence !== null &&
    (typeof stopSequence !== "number" || !Number.isSafeInteger(stopSequence) || stopSequence < 1)
  ) {
    return undefined
  }
  if (
    typeof occurredAt !== "string" ||
    occurredAt.length === 0 ||
    occurredAt.length > TRACKING_TIMESTAMP_MAX_LENGTH ||
    Number.isNaN(Date.parse(occurredAt))
  ) {
    return undefined
  }
  return {
    id,
    contextType,
    contextId,
    deliveryId,
    sequence,
    eventType: eventType as TrackingEvent["eventType"],
    deliveryStatus: deliveryStatus as TrackingEvent["deliveryStatus"],
    stopSequence: stopSequence as number | null,
    occurredAt,
  }
}

export function appendTrackingEvent(
  events: readonly TrackingEvent[],
  event: TrackingEvent,
): readonly TrackingEvent[] {
  if (events.some((existing) => existing.id === event.id)) return events
  if (events.length >= TRACKING_EVENT_MAX_RETAINED) return events
  return [...events, event]
}

export function isTerminalTrackingEvent(event: TrackingEvent): boolean {
  return (
    event.eventType === "DELIVERY_COMPLETED" ||
    event.eventType === "DELIVERY_FAILED" ||
    event.eventType === "ASSIGNMENT_CANCELLED" ||
    event.deliveryStatus === "DELIVERED" ||
    event.deliveryStatus === "FAILED" ||
    event.deliveryStatus === "CANCELLED"
  )
}

export function trackingResumeRequest(cursor: string | null): {
  readonly query?: { readonly cursor: string }
  readonly headers?: { readonly "Last-Event-ID": string }
} {
  if (!cursor) return {}
  return { query: { cursor }, headers: { "Last-Event-ID": cursor } }
}

/** Defensive scope check: ignore any event carrying another context. */
export function trackingEventMatchesContext(
  event: Pick<TrackingEvent, "contextType" | "contextId">,
  contextType: "order" | "errand",
  contextId: string,
): boolean {
  return event.contextType === contextType && event.contextId === contextId
}

/**
 * Decide whether the shared tracking section should own an internal SSE
 * stream. An external stream is owned by the host screen (Errand tracking
 * detail), so the embedded workspace only consumes it and never opens a second
 * participant stream; seller views open none.
 */
export function shouldOpenTrackingStream(input: {
  readonly viewer: "recipient" | "rider" | "seller"
  readonly contextId: string
  readonly hasExternalStream?: boolean
}): boolean {
  return input.viewer !== "seller" && Boolean(input.contextId) && !input.hasExternalStream
}

export function deliveryIdFromEvents(events: readonly TrackingEvent[]): string | undefined {
  const match = events.find((event) => Boolean(event.deliveryId))
  return match?.deliveryId
}
