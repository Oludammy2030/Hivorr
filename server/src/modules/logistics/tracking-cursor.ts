import { LogisticsValidationError, isUuid } from "./domain/logistics"

/**
 * Pure tracking-stream cursor rules (EP-04-022).
 *
 * The cursor is the last tracking event id the client received. It may arrive
 * as the explicit `cursor` query parameter or as the standard SSE
 * `Last-Event-ID` header on reconnect. The stream service validates that the
 * id exists inside the requested context before the stream opens.
 */
export const TRACKING_STREAM_CURSOR_MAX_LENGTH = 1024

export function resolveTrackingStreamCursor(
  queryCursor: string | undefined,
  lastEventId: string | undefined,
): string | null {
  const fromQuery = (queryCursor ?? "").trim()
  const fromHeader = (lastEventId ?? "").trim()
  if (fromQuery.length > 0 && fromHeader.length > 0 && fromQuery !== fromHeader) {
    throw new LogisticsValidationError(
      "The tracking stream cursor and Last-Event-ID header must agree.",
    )
  }
  const value = fromQuery.length > 0 ? fromQuery : fromHeader
  if (value.length === 0) return null
  if (value.length > TRACKING_STREAM_CURSOR_MAX_LENGTH || !isUuid(value)) {
    throw new LogisticsValidationError("The tracking stream cursor is invalid.")
  }
  return value.toLowerCase()
}
