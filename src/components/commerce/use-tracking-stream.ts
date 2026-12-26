import { useCallback, useEffect, useRef, useState } from "react"

import type { DenialCopy, TrackingEvent } from "@hivorr/shared"

import { apiClient, denialFrom } from "@/app/client"

import {
  appendTrackingEvent,
  isTerminalTrackingEvent,
  sanitizeTrackingEvent,
  trackingEventMatchesContext,
  trackingResumeRequest,
  type TrackingStreamPhase,
} from "./tracking"

export interface TrackingStreamOptions {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly enabled: boolean
  readonly onEvent?: (event: TrackingEvent) => void
  readonly onTerminal?: (event: TrackingEvent) => void
}

export interface TrackingStreamState {
  readonly events: readonly TrackingEvent[]
  readonly phase: TrackingStreamPhase
  readonly denial?: DenialCopy
  readonly reconnect: () => void
}

/**
 * One participant-only SSE consumer for both the Errand tracking screen
 * (EP-04-052) and the shared commerce tracking workspace (EP-04-054).
 *
 * Events are de-duplicated by id, filtered to the requested context and
 * resumed from the last received server event cursor. No location, ETA or
 * status inference lives here.
 */
export function useTrackingStream({
  contextType,
  contextId,
  enabled,
  onEvent,
  onTerminal,
}: TrackingStreamOptions): TrackingStreamState {
  const [events, setEvents] = useState<readonly TrackingEvent[]>([])
  const [phase, setPhase] = useState<TrackingStreamPhase>("idle")
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const [reconnectNonce, setReconnectNonce] = useState(0)
  const cursorRef = useRef<string | null>(null)
  const onEventRef = useRef(onEvent)
  const onTerminalRef = useRef(onTerminal)
  onEventRef.current = onEvent
  onTerminalRef.current = onTerminal

  useEffect(() => {
    setEvents([])
    setDenial(undefined)
    setPhase("idle")
    cursorRef.current = null
    setReconnectNonce(0)
  }, [contextType, contextId])

  useEffect(() => {
    if (!enabled || !contextId) {
      setPhase("idle")
      return
    }
    let cancelled = false
    const resume = trackingResumeRequest(cursorRef.current)
    setPhase("connecting")
    setDenial(undefined)
    const stream = apiClient.openTrackingStream(
      { contextType, contextId },
      resume.query,
      resume.headers,
    )

    async function consume() {
      try {
        for await (const rawEvent of stream) {
          if (cancelled) break
          const event = sanitizeTrackingEvent(rawEvent)
          if (!event) continue
          if (!trackingEventMatchesContext(event, contextType, contextId)) continue
          cursorRef.current = event.id
          setEvents((current) => appendTrackingEvent(current, event))
          setPhase("live")
          onEventRef.current?.(event)
          if (isTerminalTrackingEvent(event)) {
            setPhase("ended")
            onTerminalRef.current?.(event)
            break
          }
        }
        if (!cancelled) {
          setPhase((current) => (current === "error" ? current : "ended"))
        }
      } catch (error) {
        if (cancelled) return
        setDenial(denialFrom(error))
        setPhase("error")
      }
    }

    void consume()
    return () => {
      cancelled = true
      void stream.return(undefined).catch(() => undefined)
    }
  }, [contextType, contextId, enabled, reconnectNonce])

  const reconnect = useCallback(() => setReconnectNonce((value) => value + 1), [])

  return { events, phase, denial, reconnect }
}
