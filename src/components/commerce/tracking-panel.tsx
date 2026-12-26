import { useEffect, useRef, useState, type ReactNode } from "react"

import { MapPin, Navigation, RefreshCw, ShieldCheck, Truck } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import {
  Button,
  DenialNotice,
  InfoNote,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDateTime,
  statusLabel,
} from "@hivorr/design"
import {
  denialFor,
  type Delivery,
  type DeliveryConfirmationCodeView,
  type DenialCopy,
  type TrackingEvent,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

import {
  deliveryIdFromEvents,
  shouldOpenTrackingStream,
  type TrackingStreamPhase,
} from "./tracking"
import { useTrackingStream, type TrackingStreamState } from "./use-tracking-stream"
import { CommerceDetailRow, commercePalette, type CommerceTone } from "./ui"

const TRACKING_ERROR_DENIAL = denialFor(
  "SERVICE_UNAVAILABLE",
  "The participant-only tracking stream could not be reached. Events already received remain shown; reconnect to resume from the last cursor.",
)

export interface RecipientConfirmationCodePanelProps {
  readonly busy?: boolean
  readonly revealed?: DeliveryConfirmationCodeView | null
  readonly denial?: DenialCopy
  readonly tone?: CommerceTone
  readonly onReveal: () => void
  readonly onHide: () => void
}

/**
 * Recipient-only D-04-11 confirmation-code view. The code is requested only
 * when the buyer/requester explicitly reveals it and lives only in component
 * memory until hidden or unmounted. The rider path never fetches or renders it.
 */
export function RecipientConfirmationCodePanel({
  busy = false,
  revealed,
  denial,
  tone = "brand",
  onReveal,
  onHide,
}: RecipientConfirmationCodePanelProps) {
  const palette = commercePalette(tone)
  const shown = revealed !== undefined && revealed !== null
  return (
    <div
      style={{
        background: colorTokens.surfaceMuted,
        borderRadius: 14,
        padding: 14,
        marginTop: 12,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink }}>
            Recipient confirmation code
          </p>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4, lineHeight: 1.5 }}>
            Shown only to the buyer/requester account. Share the single-use 6-digit code with the
            rider at handoff; the rider API never returns it.
          </p>
        </div>
        {shown ? (
          <>
            <Pill tone={palette.pillTone}>RECIPIENT VIEW</Pill>
            <Button type="button" variant="ghost" size="sm" onClick={onHide}>
              Hide code
            </Button>
          </>
        ) : null}
      </div>

      {denial ? (
        <div style={{ marginTop: 10 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      {shown ? (
        revealed?.code ? (
          <div
            style={{
              marginTop: 12,
              background: colorTokens.surface,
              borderRadius: 12,
              border: `1px solid ${colorTokens.border}`,
              padding: 14,
              textAlign: "center",
            }}
          >
            <p style={{ fontSize: 10, color: colorTokens.mutedText, letterSpacing: 1 }}>
              CONFIRMATION CODE
            </p>
            <p
              style={{
                fontFamily: fontTokens.display,
                fontSize: 28,
                fontWeight: 800,
                letterSpacing: 6,
                color: palette.accent,
                marginTop: 4,
              }}
            >
              {revealed.code}
            </p>
            <p
              style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 6, lineHeight: 1.5 }}
            >
              Single-use and bound to this delivery. It is invalidated on completion, failure or
              cancellation.
            </p>
          </div>
        ) : (
          <div style={{ marginTop: 10 }}>
            <InfoNote tone="attention" title="No active confirmation code">
              A code is shown only while the delivery is active and unused. The server returns no
              code after completion, failure or cancellation.
            </InfoNote>
          </div>
        )
      ) : (
        <div style={{ marginTop: 12 }}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onReveal}
            disabled={busy}
            icon={<ShieldCheck size={13} />}
          >
            {busy ? "Loading code…" : "Show confirmation code"}
          </Button>
        </div>
      )}
    </div>
  )
}

function RecipientConfirmationCode({
  deliveryId,
  tone = "brand",
}: {
  readonly deliveryId: string
  readonly tone?: CommerceTone
}) {
  const [revealed, setRevealed] = useState<DeliveryConfirmationCodeView | null | undefined>()
  const [busy, setBusy] = useState(false)
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const requestRef = useRef(0)

  useEffect(() => {
    requestRef.current += 1
    setRevealed(undefined)
    setDenial(undefined)
    setBusy(false)
  }, [deliveryId])

  async function reveal() {
    if (busy) return
    const requestId = ++requestRef.current
    setBusy(true)
    setDenial(undefined)
    try {
      const view = expectResult(
        await apiClient.getDeliveryConfirmationCode({ id: deliveryId }),
      ) as unknown as DeliveryConfirmationCodeView
      if (requestRef.current === requestId) setRevealed(view)
    } catch (error) {
      if (requestRef.current === requestId) {
        setRevealed(undefined)
        setDenial(denialFrom(error))
      }
    } finally {
      if (requestRef.current === requestId) setBusy(false)
    }
  }

  return (
    <RecipientConfirmationCodePanel
      busy={busy}
      revealed={revealed}
      denial={denial}
      tone={tone}
      onReveal={() => void reveal()}
      onHide={() => {
        setRevealed(undefined)
        setDenial(undefined)
      }}
    />
  )
}

export function CommerceDeliverySummary({
  delivery,
  loading = false,
  denial,
  onRetry,
  tone = "brand",
}: {
  readonly delivery?: Delivery
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRetry?: () => void
  readonly tone?: CommerceTone
}) {
  const palette = commercePalette(tone)
  if (loading) {
    return (
      <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
        Loading delivery details…
      </p>
    )
  }
  if (denial) {
    return (
      <div style={{ marginTop: 12 }}>
        <DenialNotice denial={denial} />
        {onRetry ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onRetry}
            icon={<RefreshCw size={12} />}
          >
            Retry delivery
          </Button>
        ) : null}
      </div>
    )
  }
  if (!delivery) return null
  return (
    <div
      style={{
        background: colorTokens.surfaceMuted,
        borderRadius: 14,
        padding: 14,
        marginTop: 12,
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Pill tone={palette.pillTone}>DELIVERY</Pill>
        <StatusFor value={delivery.status} />
        <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
          Updated {formatDateTime(delivery.updatedAt)}
        </span>
      </div>
      <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink, marginTop: 12 }}>
        Ordered stops
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
        {delivery.stops.map((stop) => (
          <div
            key={stop.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  background: palette.tint,
                  color: palette.accent,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {stop.sequence}
              </span>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                  {stop.label}
                </p>
                <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                  {stop.completedAt
                    ? `Completed ${formatDateTime(stop.completedAt)}`
                    : "Completion not recorded"}
                </p>
              </div>
            </div>
            <StatusFor value={stop.status} />
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <CommerceDetailRow
          label="Legs"
          value={delivery.legs
            .map((leg) => `${leg.sequence}: ${statusLabel(leg.status)}`)
            .join(" · ")}
        />
        <CommerceDetailRow
          label="Completed"
          value={delivery.completedAt ? formatDateTime(delivery.completedAt) : "Not completed"}
        />
      </div>
      <p style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 8 }}>
        Stops show server-recorded area labels and status events only. No GPS, coordinates, exact
        addresses, contacts or ETA are collected, inferred or displayed.
      </p>
    </div>
  )
}

function TrackingEventRow({ event }: { readonly event: TrackingEvent }) {
  return (
    <div
      style={{
        display: "flex",
        gap: 11,
        alignItems: "flex-start",
        paddingTop: 10,
        marginTop: 10,
        borderTop: `1px solid ${colorTokens.border}`,
      }}
    >
      <span
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          background: colorTokens.brandTint,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Navigation size={14} color={colorTokens.brand} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <StatusFor value={event.deliveryStatus} />
          <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
            Sequence {event.sequence}
            {event.stopSequence === null ? "" : ` · Stop ${event.stopSequence}`}
          </span>
        </div>
        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 5 }}>
          {statusLabel(event.eventType)}
        </p>
        <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
          {formatDateTime(event.occurredAt)}
        </p>
      </div>
    </div>
  )
}

export interface CommerceTrackingPanelProps {
  readonly events: readonly TrackingEvent[]
  readonly phase: TrackingStreamPhase
  readonly streamDenial?: DenialCopy
  readonly streamUnavailable?: boolean
  readonly onReconnect: () => void
  readonly delivery?: Delivery
  readonly deliveryLoading?: boolean
  readonly deliveryDenial?: DenialCopy
  readonly onRetryDelivery?: () => void
  readonly confirmationSlot?: ReactNode
  readonly showDeliverySummary?: boolean
  readonly tone?: CommerceTone
}

export function CommerceTrackingPanel({
  events,
  phase,
  streamDenial,
  streamUnavailable = false,
  onReconnect,
  delivery,
  deliveryLoading = false,
  deliveryDenial,
  onRetryDelivery,
  confirmationSlot,
  showDeliverySummary = true,
  tone = "brand",
}: CommerceTrackingPanelProps) {
  const palette = commercePalette(tone)
  return (
    <div>
      <SectionHeader
        title="Delivery tracking"
        description="Participant-only status-event stream · no GPS or coordinate tracking"
      />

      <InfoNote tone="brand" icon={<MapPin size={16} />} title="Status-event tracking only">
        Tracking events contain only delivery status, event type, sequence, optional stop sequence
        and timestamp. No GPS, continuous location, coordinates, addresses, contacts or ETA are
        collected, calculated or shown.
      </InfoNote>

      <div style={{ marginTop: 12 }}>
        {streamUnavailable ? (
          <InfoNote
            tone="attention"
            icon={<Truck size={16} />}
            title="Live delivery tracking is not active"
          >
            This order or errand status has no active delivery tracking stream. Delivery details and
            server-recorded status remain available without opening a participant stream.
          </InfoNote>
        ) : phase === "error" ? (
          <div>
            <DenialNotice denial={streamDenial ?? TRACKING_ERROR_DENIAL} />
            <p
              style={{
                fontSize: 11,
                color: colorTokens.mutedText,
                lineHeight: 1.5,
                marginBottom: 10,
              }}
            >
              Tracking stream unavailable. Reconnecting resumes from the last received event cursor,
              so already delivered events are not lost.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onReconnect}
              icon={<RefreshCw size={12} />}
            >
              Reconnect stream
            </Button>
          </div>
        ) : phase === "ended" ? (
          <div>
            <InfoNote tone="brand" title="Tracking stream ended">
              The stream closed after its final delivery status event. Reconnect to resume from the
              last received cursor.
            </InfoNote>
            <div style={{ marginTop: 10 }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onReconnect}
                icon={<RefreshCw size={12} />}
              >
                Reconnect stream
              </Button>
            </div>
          </div>
        ) : phase === "live" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Pill tone={palette.pillTone}>LIVE STATUS UPDATES</Pill>
            <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
              Connected to the participant-only status-event stream
            </span>
          </div>
        ) : (
          <div>
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Connecting to participant-only tracking stream…
            </p>
            {events.length === 0 ? (
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  lineHeight: 1.5,
                  marginTop: 6,
                }}
              >
                No delivery status events have been recorded yet. Updates appear here when the
                assigned rider progresses the delivery.
              </p>
            ) : null}
          </div>
        )}

        {events.length > 0 ? (
          <div style={{ marginTop: 12 }}>
            {events.map((event) => (
              <TrackingEventRow key={event.id} event={event} />
            ))}
            <p
              style={{
                fontSize: 10,
                color: colorTokens.mutedText,
                lineHeight: 1.5,
                marginTop: 10,
              }}
            >
              Events are append-only and resumed from the last received server cursor. Reconnects
              never infer or duplicate events.
            </p>
          </div>
        ) : phase === "live" || phase === "ended" ? (
          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8, lineHeight: 1.5 }}>
            No delivery status events have been returned for this order or errand yet.
          </p>
        ) : null}
      </div>

      {showDeliverySummary ? (
        <CommerceDeliverySummary
          delivery={delivery}
          loading={deliveryLoading}
          denial={deliveryDenial}
          onRetry={onRetryDelivery}
          tone={tone}
        />
      ) : null}

      {confirmationSlot}
    </div>
  )
}

export interface CommerceTrackingSectionProps {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly viewer: "recipient" | "rider" | "seller"
  readonly accountId: string
  readonly initialDeliveryId?: string
  readonly initialDelivery?: Delivery
  readonly externalStream?: TrackingStreamState
  readonly trackingAvailable?: boolean
  readonly showDeliverySummary?: boolean
  readonly tone?: CommerceTone
}

export function CommerceTrackingSection({
  contextType,
  contextId,
  viewer,
  accountId,
  initialDeliveryId,
  initialDelivery,
  externalStream,
  trackingAvailable = true,
  showDeliverySummary = true,
  tone = "brand",
}: CommerceTrackingSectionProps) {
  const enabled = shouldOpenTrackingStream({
    viewer,
    contextId,
    hasExternalStream: externalStream !== undefined,
  })
  const internalStream = useTrackingStream({
    contextType,
    contextId,
    enabled,
  })
  const stream = externalStream ?? internalStream
  const streamUnavailable = externalStream !== undefined && !trackingAvailable
  const deliveryId = initialDeliveryId ?? initialDelivery?.id ?? deliveryIdFromEvents(stream.events)
  const deliveryQuery = useQuery({
    queryKey: ["commerce", accountId, "delivery", deliveryId ?? "none"],
    enabled: viewer !== "seller" && Boolean(deliveryId) && !initialDelivery,
    queryFn: async () =>
      expectResult(await apiClient.getDelivery({ id: deliveryId ?? "" })) as unknown as Delivery,
  })

  if (viewer === "seller") {
    return (
      <InfoNote tone="attention" icon={<Truck size={16} />} title="Tracking is participant-only">
        Live delivery status-event tracking is available only to the buyer/requester and the
        assigned rider. Order status, fulfilment events and seller actions remain visible in this
        order detail.
      </InfoNote>
    )
  }

  const delivery = initialDelivery ?? deliveryQuery.data
  return (
    <CommerceTrackingPanel
      events={stream.events}
      phase={stream.phase}
      streamDenial={stream.denial}
      streamUnavailable={streamUnavailable}
      onReconnect={stream.reconnect}
      delivery={delivery}
      deliveryLoading={Boolean(deliveryId) && !initialDelivery && deliveryQuery.isPending}
      deliveryDenial={
        !initialDelivery && deliveryQuery.error ? denialFrom(deliveryQuery.error) : undefined
      }
      onRetryDelivery={() => void deliveryQuery.refetch()}
      showDeliverySummary={showDeliverySummary}
      tone={tone}
      confirmationSlot={
        viewer === "recipient" ? (
          deliveryId ? (
            <RecipientConfirmationCode key={deliveryId} deliveryId={deliveryId} tone={tone} />
          ) : (
            <div style={{ marginTop: 12 }}>
              <InfoNote
                tone="attention"
                icon={<ShieldCheck size={16} />}
                title="Recipient confirmation code unavailable"
              >
                {streamUnavailable
                  ? "The server issues the confirmation code only for an active delivery. Live delivery tracking is not active for this errand status; the code is never derived in the browser."
                  : "The server issues the confirmation code only for an active delivery. This view needs the participant tracking stream to return the active delivery reference; reconnect the tracking stream above. The code is never derived in the browser."}
              </InfoNote>
            </div>
          )
        ) : null
      }
    />
  )
}
