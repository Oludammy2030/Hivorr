import { useEffect, useRef, useState, type ReactNode } from "react"

import { MapPin, Navigation, Plus, Wallet } from "lucide-react"
import { useParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiClientError } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  LinkButton,
  Pill,
  SectionHeader,
  StatusFor,
  TextAreaField,
  colorTokens,
  fontTokens,
  formatDateTime,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type {
  DenialCopy,
  ErrandLifecycle,
  ErrandPage,
  ErrandRequest,
  ErrandSummary,
  SplitSettlement,
  TrackingEvent,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import {
  canOpenCommerceDispute,
  CommerceWorkspaceSection,
  useTrackingStream,
} from "@/components/commerce"
import { ErrandScreen } from "@/app/shells/errand-shell"

import { canOpenErrandTrackingStream, type ErrandStreamPhase } from "./tracking"
import { ErrandBackLink, ErrandEventTimeline } from "./ui"

const CANCEL_REASON_DENIAL: DenialCopy = {
  title: "Add a cancellation reason",
  explanation: "Enter at least 3 characters explaining why you are cancelling this errand.",
}

const TRACKING_ERROR_DENIAL: DenialCopy = {
  title: "Tracking is unavailable",
  explanation:
    "The participant-only tracking stream could not be reached. Events already received remain shown; reconnect to resume from the last cursor.",
}

const FUNDABLE_STATUSES = ["SUBMITTED", "ASSIGNED", "IN_PROGRESS", "DELIVERED"]

export interface ErrandTrackingLandingViewProps {
  readonly errands: readonly ErrandSummary[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function ErrandTrackingLandingView({
  errands,
  loading = false,
  denial,
}: ErrandTrackingLandingViewProps) {
  const { isMobile } = useBreakpoint()
  return (
    <main
      style={{
        maxWidth: 1000,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "30px 32px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Pill tone="attention">ACTIVE TRACKING</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 10,
            }}
          >
            Track an errand
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Choose an errand to open its server-recorded lifecycle and live delivery updates.
          </p>
        </div>
        <LinkButton to="/explore/errands/new" icon={<Plus size={13} color={colorTokens.surface} />}>
          New errand
        </LinkButton>
      </div>
      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}
      <Card style={{ marginTop: 20 }}>
        {loading && errands.length === 0 ? (
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading your errands…
          </p>
        ) : errands.length === 0 ? (
          <EmptyState
            icon={<Navigation size={22} color={colorTokens.attention} />}
            title="No errands to track"
            description="Create an errand request first. Once submitted, its server lifecycle and provider delivery updates appear here."
            action={
              <LinkButton to="/explore/errands/new" size="sm">
                Create New Errand
              </LinkButton>
            }
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {errands.map((errand, index) => {
              const destination =
                errand.status === "DRAFT"
                  ? `/explore/errands/${errand.id}/review`
                  : `/explore/errands/${errand.id}/tracking`
              return (
                <div
                  key={errand.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "14px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    flexWrap: isMobile ? "wrap" : "nowrap",
                  }}
                >
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      background: colorTokens.attentionTint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Navigation size={17} color={colorTokens.attention} />
                  </span>
                  <div style={{ flex: 1, minWidth: isMobile ? 170 : 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {errand.title}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      {errand.pickupArea} → {errand.dropoffArea}
                    </p>
                  </div>
                  <StatusFor value={errand.status} />
                  <LinkButton to={destination} size="sm" variant="secondary">
                    {errand.status === "DRAFT" ? "Review draft" : "Track errand"}
                  </LinkButton>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </main>
  )
}

function ErrandTrackingLandingContainer() {
  const errandsQuery = useQuery({
    queryKey: ["errands", "tracking", "list"],
    queryFn: async () =>
      expectResult(await apiClient.listMyErrands({ limit: "50" })) as unknown as ErrandPage,
  })
  return (
    <ErrandTrackingLandingView
      errands={errandsQuery.data?.data ?? []}
      loading={errandsQuery.isPending}
      denial={errandsQuery.error ? denialFrom(errandsQuery.error) : undefined}
    />
  )
}

export function ErrandTrackingScreen() {
  return (
    <ErrandScreen active="errand-tracking">{() => <ErrandTrackingLandingContainer />}</ErrandScreen>
  )
}

function DetailRow({
  label,
  value,
  strong = false,
}: {
  readonly label: string
  readonly value: string
  readonly strong?: boolean
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 8,
        fontSize: 12,
        fontWeight: strong ? 800 : 500,
        color: strong ? colorTokens.ink : colorTokens.gray,
      }}
    >
      <span>{label}</span>
      <span style={{ textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  )
}

function TrackingEventList({ events }: { readonly events: readonly TrackingEvent[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {events.map((event, index) => (
        <div
          key={event.id}
          style={{
            display: "flex",
            gap: 11,
            alignItems: "flex-start",
            paddingTop: index === 0 ? 0 : 12,
            marginTop: index === 0 ? 0 : 12,
            borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: colorTokens.attentionTint,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Navigation size={15} color={colorTokens.attention} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <StatusFor value={event.deliveryStatus} />
              <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                Sequence {event.sequence}
                {event.stopSequence === null ? "" : ` · Stop ${event.stopSequence}`}
              </span>
            </div>
            <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 5 }}>
              {statusLabel(event.eventType)}
            </p>
            <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
              {formatDateTime(event.occurredAt)}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

export type ErrandTrackingDialog = "fund" | "confirm" | "cancel" | null

export interface ErrandTrackingViewProps {
  readonly lifecycle: ErrandLifecycle | null
  readonly settlement: SplitSettlement | null
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly settlementLoading?: boolean
  readonly settlementDenial?: DenialCopy
  readonly trackingEvents: readonly TrackingEvent[]
  readonly streamPhase: ErrandStreamPhase
  readonly streamDenial?: DenialCopy
  readonly onReconnect?: () => void
  readonly dialog: ErrandTrackingDialog
  readonly funding?: boolean
  readonly fundDenial?: DenialCopy
  readonly confirming?: boolean
  readonly confirmDenial?: DenialCopy
  readonly cancelling?: boolean
  readonly cancelDenial?: DenialCopy
  readonly cancelReason: string
  readonly onCancelReasonChange: (value: string) => void
  readonly onOpenDialog: (dialog: Exclude<ErrandTrackingDialog, null>) => void
  readonly onCloseDialog: () => void
  readonly onFund: () => void
  readonly onConfirm: () => void
  readonly onCancel: () => void
  readonly workspace?: ReactNode
}

export function ErrandTrackingView({
  lifecycle,
  settlement,
  loading = false,
  denial,
  settlementLoading = false,
  settlementDenial,
  trackingEvents,
  streamPhase,
  streamDenial,
  onReconnect,
  dialog,
  funding = false,
  fundDenial,
  confirming = false,
  confirmDenial,
  cancelling = false,
  cancelDenial,
  cancelReason,
  onCancelReasonChange,
  onOpenDialog,
  onCloseDialog,
  onFund,
  onConfirm,
  onCancel,
  workspace,
}: ErrandTrackingViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()

  if (loading && !lifecycle) {
    return (
      <main
        style={{
          maxWidth: 1020,
          margin: "0 auto",
          padding: isMobile ? "22px 16px 90px" : "30px 32px",
        }}
      >
        <ErrandBackLink to="/explore/errands/tracking">Active tracking</ErrandBackLink>
        <Card>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading errand tracking…
          </p>
        </Card>
      </main>
    )
  }

  if (!lifecycle) {
    return (
      <main
        style={{
          maxWidth: 1020,
          margin: "0 auto",
          padding: isMobile ? "22px 16px 90px" : "30px 32px",
        }}
      >
        <ErrandBackLink to="/explore/errands/tracking">Active tracking</ErrandBackLink>
        {denial ? <DenialNotice denial={denial} /> : null}
        <Card>
          <EmptyState
            icon={<Navigation size={22} color={colorTokens.attention} />}
            title="Errand not available"
            description="Only the requester or assigned provider can read this errand lifecycle. The errand may have been removed or belongs to another account."
            action={
              <LinkButton to="/explore/errands/tracking" size="sm">
                Active tracking
              </LinkButton>
            }
          />
        </Card>
      </main>
    )
  }

  const canCancel = lifecycle.status === "DRAFT" || lifecycle.status === "SUBMITTED"
  const canFund =
    FUNDABLE_STATUSES.includes(lifecycle.status) &&
    !settlement &&
    !settlementLoading &&
    !settlementDenial
  const canConfirm = lifecycle.status === "DELIVERED"
  const trackingEligible = canOpenErrandTrackingStream(lifecycle.status)
  const cancellationClosed =
    !canCancel &&
    (lifecycle.status === "ASSIGNED" ||
      lifecycle.status === "IN_PROGRESS" ||
      lifecycle.status === "DELIVERED")

  return (
    <main
      style={{
        maxWidth: 1020,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "30px 32px",
      }}
    >
      <ErrandBackLink to="/explore/errands/tracking">Active tracking</ErrandBackLink>
      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Pill tone="attention">ERRAND TRACKING</Pill>
            <StatusFor value={lifecycle.status} />
          </div>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 23 : 27,
              color: colorTokens.ink,
              marginTop: 10,
              overflowWrap: "anywhere",
            }}
          >
            Track your errand
          </h1>
          <p
            style={{
              fontSize: 13,
              color: colorTokens.gray,
              marginTop: 4,
              overflowWrap: "anywhere",
            }}
          >
            Request {lifecycle.errandId}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <LinkButton
            to="/explore/errands/new"
            size="sm"
            variant="secondary"
            icon={<Plus size={13} color={colorTokens.brand} />}
          >
            New errand
          </LinkButton>
          <LinkButton to="/explore/errands/history" size="sm" variant="ghost">
            My errands
          </LinkButton>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.1fr 0.9fr" : "1fr",
          gap: 18,
          marginTop: 22,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card>
            <SectionHeader
              title="Request status"
              description="Append-only errand events returned by the server"
            />
            <ErrandEventTimeline events={lifecycle.events} />
          </Card>

          <Card>
            <SectionHeader
              title="Live delivery updates"
              description="Participant-only tracking stream with minimal event fields"
            />
            {!trackingEligible ? (
              <InfoNote tone="attention" title="Live delivery tracking is not active">
                {lifecycle.status === "DRAFT"
                  ? "Submit the errand to make it available to eligible providers. Delivery tracking begins after submission and provider assignment."
                  : "This errand status has no active delivery tracking stream. Server lifecycle events remain visible above."}
              </InfoNote>
            ) : streamPhase === "error" ? (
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
                  Tracking stream unavailable. Reconnecting resumes from the last received event
                  cursor, so already delivered events are not lost.
                </p>
                <Button variant="secondary" size="sm" onClick={onReconnect}>
                  Reconnect stream
                </Button>
              </div>
            ) : streamPhase === "ended" ? (
              <div>
                <InfoNote tone="brand" title="Tracking stream ended">
                  The stream closed after its final delivery event. Reconnect to replay from the
                  last received cursor.
                </InfoNote>
                <div style={{ marginTop: 10 }}>
                  <Button variant="secondary" size="sm" onClick={onReconnect}>
                    Reconnect stream
                  </Button>
                </div>
              </div>
            ) : streamPhase === "live" ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Pill tone="success">Live updates</Pill>
                <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                  Connected to the participant-only tracking stream
                </span>
              </div>
            ) : (
              <div>
                <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                  Connecting to participant-only tracking stream…
                </p>
                {trackingEvents.length === 0 ? (
                  <p
                    style={{
                      fontSize: 11,
                      color: colorTokens.mutedText,
                      lineHeight: 1.5,
                      marginTop: 6,
                    }}
                  >
                    No delivery events have been recorded yet. Updates appear here when the assigned
                    provider progresses the delivery.
                  </p>
                ) : null}
              </div>
            )}

            {trackingEvents.length > 0 ? (
              <div style={{ marginTop: 14 }}>
                <TrackingEventList events={trackingEvents} />
                <p
                  style={{
                    fontSize: 10,
                    color: colorTokens.mutedText,
                    marginTop: 12,
                    lineHeight: 1.5,
                  }}
                >
                  Tracking events contain only status, event type, sequence, optional stop sequence
                  and timestamp. Reconnects resume from the last received event cursor.
                </p>
              </div>
            ) : null}
          </Card>

          <Card>
            <SectionHeader
              title="Completion and release"
              description="Server-computed release eligibility (no money calculation in the browser)"
            />
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Pill
                tone={
                  lifecycle.releaseEligibility.eligible
                    ? "success"
                    : lifecycle.releaseEligibility.reasonCode === "DISPUTE_OPEN"
                      ? "danger"
                      : "attention"
                }
              >
                {lifecycle.releaseEligibility.eligible
                  ? "Eligible"
                  : statusLabel(lifecycle.releaseEligibility.reasonCode)}
              </Pill>
            </div>
            <div style={{ marginTop: 8 }}>
              <DetailRow
                label="Reason code"
                value={statusLabel(lifecycle.releaseEligibility.reasonCode)}
              />
              <DetailRow
                label="Auto-release at"
                value={
                  lifecycle.releaseEligibility.autoReleaseAt
                    ? formatDateTime(lifecycle.releaseEligibility.autoReleaseAt)
                    : "Not scheduled"
                }
              />
              <DetailRow label="Submitted" value={formatDateTime(lifecycle.submittedAt)} />
              <DetailRow label="Delivered" value={formatDateTime(lifecycle.deliveredAt)} />
              <DetailRow label="Confirmed" value={formatDateTime(lifecycle.confirmedAt)} />
              <DetailRow label="Completed" value={formatDateTime(lifecycle.completedAt)} />
              <DetailRow label="Cancelled" value={formatDateTime(lifecycle.cancelledAt)} />
              <DetailRow
                label="Refund route"
                value={
                  lifecycle.refundRoute ? statusLabel(lifecycle.refundRoute) : "Not applicable"
                }
              />
            </div>
          </Card>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              {lifecycle.title}
            </h2>
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <MapPin size={15} color={colorTokens.success} />
                <div
                  style={{
                    height: 34,
                    width: 2,
                    background: colorTokens.border,
                    margin: "3px auto",
                  }}
                />
                <MapPin size={15} color={colorTokens.danger} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                  {lifecycle.pickupArea}
                </p>
                <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 26 }}>
                  {lifecycle.dropoffArea}
                </p>
              </div>
            </div>
            <div
              style={{
                borderTop: `1px solid ${colorTokens.border}`,
                marginTop: 16,
                paddingTop: 12,
              }}
            >
              <DetailRow label="Weight" value={`${lifecycle.weightKg} kg`} />
              <DetailRow
                label="Distance"
                value={lifecycle.distanceKm ? `${lifecycle.distanceKm} km` : "Not quoted"}
              />
              <DetailRow
                label="Quoted fee"
                value={
                  lifecycle.quotedFeeAmount
                    ? moneyLabel(lifecycle.quotedFeeAmount, lifecycle.currency)
                    : "Quote pending"
                }
                strong
              />
              <DetailRow
                label="Provider payout"
                value={
                  lifecycle.quotedRiderPayout
                    ? moneyLabel(lifecycle.quotedRiderPayout, lifecycle.currency)
                    : "Not quoted"
                }
              />
            </div>
            <p
              style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 10 }}
            >
              This participant projection shows route areas only. Exact addresses and contact
              details stay private to the requester view.
            </p>
          </Card>

          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Payment & settlement
            </h2>
            {settlementLoading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 10 }}>
                Loading errand settlement…
              </p>
            ) : settlementDenial ? (
              <div style={{ marginTop: 12 }}>
                <DenialNotice denial={settlementDenial} />
              </div>
            ) : settlement ? (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <Pill tone={settlement.escrowState === "released" ? "success" : "attention"}>
                    Escrow {statusLabel(settlement.escrowState)}
                  </Pill>
                  <Pill tone={settlement.status === "released" ? "success" : "attention"}>
                    {statusLabel(settlement.status)}
                  </Pill>
                </div>
                <DetailRow
                  label="Errand fee"
                  value={moneyLabel(settlement.deliveryFee, settlement.currency)}
                  strong
                />
                <DetailRow
                  label="Buyer payment"
                  value={moneyLabel(settlement.buyerPayment, settlement.currency)}
                />
                <DetailRow label="Held" value={moneyLabel(settlement.held, settlement.currency)} />
                <DetailRow
                  label="Released"
                  value={moneyLabel(settlement.released, settlement.currency)}
                />
                <DetailRow
                  label="Refunded"
                  value={moneyLabel(settlement.refunded, settlement.currency)}
                />
                <DetailRow
                  label="Rider payout"
                  value={moneyLabel(settlement.riderPayout, settlement.currency)}
                />
                <DetailRow
                  label="Platform fee"
                  value={moneyLabel(settlement.platformFee, settlement.currency)}
                />
                <DetailRow
                  label="Rider share rate"
                  value={
                    settlement.riderShareBps === null
                      ? "Not recorded"
                      : `${settlement.riderShareBps} bps`
                  }
                />
                <DetailRow label="Funded at" value={formatDateTime(settlement.fundedAt)} />
                <DetailRow label="Released at" value={formatDateTime(settlement.releasedAt)} />
                <DetailRow
                  label="Release trigger"
                  value={
                    settlement.releaseTrigger === null
                      ? "Not released"
                      : statusLabel(settlement.releaseTrigger)
                  }
                />
              </div>
            ) : (
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  lineHeight: 1.55,
                  marginTop: 10,
                }}
              >
                {lifecycle.status === "DRAFT"
                  ? "Submit the errand to create a server quote before funding."
                  : "No errand settlement exists yet. Funding the errand holds the quoted fee in server escrow."}
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
              {lifecycle.status === "DRAFT" ? (
                <LinkButton to={`/explore/errands/${lifecycle.errandId}/review`} size="sm">
                  Review draft
                </LinkButton>
              ) : null}
              {canFund ? (
                <Button
                  type="button"
                  onClick={() => onOpenDialog("fund")}
                  icon={<Wallet size={15} color={colorTokens.surface} />}
                >
                  Fund errand
                </Button>
              ) : null}
              {canConfirm ? (
                <Button type="button" variant="secondary" onClick={() => onOpenDialog("confirm")}>
                  Confirm completion
                </Button>
              ) : null}
              {canCancel ? (
                <Button type="button" variant="danger" onClick={() => onOpenDialog("cancel")}>
                  Cancel errand
                </Button>
              ) : null}
              {cancellationClosed ? (
                <InfoNote tone="attention" title="Cancellation is closed">
                  Cancellation is only permitted before a provider accepts the errand. An assigned
                  or completed errand can only be cancelled through the dispute route.
                </InfoNote>
              ) : null}
              {lifecycle.status === "COMPLETED" ||
              lifecycle.status === "CANCELLED" ||
              lifecycle.status === "REFUNDED" ? (
                <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                  No requester action is needed for this errand status.
                </p>
              ) : null}
            </div>
          </Card>

          <div
            style={{
              background: colorTokens.attentionTint,
              borderRadius: 16,
              padding: 16,
              display: "flex",
              gap: 10,
            }}
          >
            <Navigation size={18} color={colorTokens.attention} />
            <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.55 }}>
              Status, fee, distance, tracking and settlement values come from the server. This
              screen does not calculate fees, distance, weight, ETA or status transitions.
            </p>
          </div>
        </div>
      </div>

      {workspace ? <div style={{ marginTop: 18 }}>{workspace}</div> : null}

      {dialog === "fund" ? (
        <FinancialActionDialog
          eyebrow="Fund Errand"
          title="Fund this errand with your Hivorr wallet?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server will hold the quoted errand fee in escrow for request{" "}
                <strong style={{ color: colorTokens.ink }}>{lifecycle.title}</strong>.
              </p>
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 13,
                  marginTop: 12,
                }}
              >
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Quoted errand fee</p>
                <p
                  style={{
                    fontSize: 17,
                    fontWeight: 800,
                    color: colorTokens.attention,
                    marginTop: 2,
                  }}
                >
                  {lifecycle.quotedFeeAmount
                    ? moneyLabel(lifecycle.quotedFeeAmount, lifecycle.currency)
                    : "Quote unavailable"}
                </p>
              </div>
            </div>
          }
          confirmLabel="Fund errand"
          busyLabel="Funding errand…"
          busy={funding}
          denial={fundDenial}
          onConfirm={onFund}
          onClose={onCloseDialog}
        />
      ) : null}

      {dialog === "confirm" ? (
        <FinancialActionDialog
          eyebrow="Confirm Errand Completion"
          title="Confirm this errand is complete?"
          summary={
            <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
              Confirming marks this errand complete. If a funded settlement exists, the server
              releases it to the provider and platform according to the recorded split. This cannot
              be undone.
            </p>
          }
          confirmLabel="Confirm completion"
          busyLabel="Confirming…"
          busy={confirming}
          denial={confirmDenial}
          onConfirm={onConfirm}
          onClose={onCloseDialog}
        />
      ) : null}

      {dialog === "cancel" ? (
        <FinancialActionDialog
          eyebrow="Cancel Errand"
          title="Cancel this errand?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server only permits cancellation before a provider accepts the request. Enter a
                reason so the cancellation event is clear.
              </p>
              <div style={{ marginTop: 12 }}>
                <TextAreaField
                  label="Reason for cancellation *"
                  value={cancelReason}
                  onChange={onCancelReasonChange}
                  rows={3}
                  placeholder="Explain why you need to cancel this errand"
                />
              </div>
            </div>
          }
          confirmLabel="Cancel errand"
          busyLabel="Cancelling…"
          busy={cancelling}
          denial={cancelDenial}
          onConfirm={onCancel}
          onClose={onCloseDialog}
        />
      ) : null}
    </main>
  )
}

function ErrandTrackingContainer({ accountId }: { readonly accountId: string }) {
  const params = useParams<{ errandId: string }>()
  const errandId = params.errandId ?? ""
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<ErrandTrackingDialog>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [funding, setFunding] = useState(false)
  const [fundDenial, setFundDenial] = useState<DenialCopy | undefined>()
  const [confirming, setConfirming] = useState(false)
  const [confirmDenial, setConfirmDenial] = useState<DenialCopy | undefined>()
  const [cancelling, setCancelling] = useState(false)
  const [cancelDenial, setCancelDenial] = useState<DenialCopy | undefined>()
  const fundKey = useRef<string | null>(null)

  const lifecycleQuery = useQuery({
    queryKey: ["errands", "lifecycle", errandId],
    enabled: Boolean(errandId),
    queryFn: async () =>
      expectResult(
        await apiClient.getErrandLifecycle({ id: errandId }),
      ) as unknown as ErrandLifecycle,
  })
  const requesterQuery = useQuery({
    queryKey: ["errands", "detail", errandId],
    enabled: Boolean(errandId),
    retry: false,
    queryFn: async () =>
      expectResult(await apiClient.getMyErrand({ id: errandId })) as unknown as ErrandRequest,
  })
  const lifecycle = lifecycleQuery.data ?? null
  const workspaceViewer: "recipient" | "rider" =
    requesterQuery.data?.requesterAccountId === accountId ? "recipient" : "rider"
  const settlementQuery = useQuery({
    queryKey: ["errands", "settlement", errandId],
    enabled: Boolean(errandId) && Boolean(lifecycle) && lifecycle?.status !== "DRAFT",
    queryFn: async () => {
      try {
        return expectResult(
          await apiClient.getErrandSettlement({ id: errandId }),
        ) as unknown as SplitSettlement | null
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "NOT_FOUND") return null
        throw error
      }
    },
  })

  useEffect(() => {
    setDialog(null)
    setCancelReason("")
    setFundDenial(undefined)
    setConfirmDenial(undefined)
    setCancelDenial(undefined)
    fundKey.current = null
  }, [errandId])

  const lifecycleStatus = lifecycle?.status
  const shouldStream = Boolean(
    errandId && lifecycleStatus && canOpenErrandTrackingStream(lifecycleStatus),
  )
  const trackingStream = useTrackingStream({
    contextType: "errand",
    contextId: errandId,
    enabled: shouldStream,
    onEvent: () => {
      void queryClient.invalidateQueries({ queryKey: ["errands", "lifecycle", errandId] })
    },
    onTerminal: () => {
      void queryClient.invalidateQueries({ queryKey: ["errands", "settlement", errandId] })
    },
  })

  function openDialog(next: Exclude<ErrandTrackingDialog, null>) {
    setCancelReason("")
    setFundDenial(undefined)
    setConfirmDenial(undefined)
    setCancelDenial(undefined)
    setDialog(next)
  }

  function closeDialog() {
    if (funding || confirming || cancelling) return
    setDialog(null)
  }

  async function refreshErrand() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["errands", "lifecycle", errandId] }),
      queryClient.invalidateQueries({ queryKey: ["errands", "settlement", errandId] }),
      queryClient.invalidateQueries({ queryKey: ["errands", "home"] }),
      queryClient.invalidateQueries({ queryKey: ["errands", "history"] }),
      queryClient.invalidateQueries({ queryKey: ["errands", "tracking"] }),
      queryClient.invalidateQueries({ queryKey: ["errands", "detail", errandId] }),
      queryClient.invalidateQueries({ queryKey: ["market", "wallet-balance"] }),
    ])
  }

  async function fund() {
    setFunding(true)
    setFundDenial(undefined)
    try {
      const key = fundKey.current ?? crypto.randomUUID()
      fundKey.current = key
      const view = expectResult(
        await apiClient.fundErrand({ id: errandId }, {}, { "Idempotency-Key": key }),
      ) as unknown as SplitSettlement
      fundKey.current = null
      queryClient.setQueryData(["errands", "settlement", errandId], view)
      setDialog(null)
      await refreshErrand()
    } catch (error) {
      setFundDenial(denialFrom(error))
    } finally {
      setFunding(false)
    }
  }

  async function confirmCompletion() {
    setConfirming(true)
    setConfirmDenial(undefined)
    try {
      expectResult(await apiClient.confirmErrandCompletion({ id: errandId }, {}))
      setDialog(null)
      await refreshErrand()
    } catch (error) {
      setConfirmDenial(denialFrom(error))
    } finally {
      setConfirming(false)
    }
  }

  async function cancelErrandAction() {
    const reason = cancelReason.trim()
    if (reason.length < 3) {
      setCancelDenial(CANCEL_REASON_DENIAL)
      return
    }
    setCancelling(true)
    setCancelDenial(undefined)
    try {
      expectResult(await apiClient.cancelErrand({ id: errandId }, { reason }))
      setDialog(null)
      await refreshErrand()
    } catch (error) {
      setCancelDenial(denialFrom(error))
    } finally {
      setCancelling(false)
    }
  }

  const streamPhase: ErrandStreamPhase = shouldStream ? trackingStream.phase : "idle"

  return (
    <ErrandTrackingView
      lifecycle={lifecycle}
      settlement={settlementQuery.data ?? null}
      loading={lifecycleQuery.isPending}
      denial={lifecycleQuery.error ? denialFrom(lifecycleQuery.error) : undefined}
      settlementLoading={settlementQuery.isPending && Boolean(lifecycle)}
      settlementDenial={settlementQuery.error ? denialFrom(settlementQuery.error) : undefined}
      trackingEvents={trackingStream.events}
      streamPhase={streamPhase}
      streamDenial={trackingStream.denial}
      onReconnect={trackingStream.reconnect}
      dialog={dialog}
      funding={funding}
      fundDenial={fundDenial}
      confirming={confirming}
      confirmDenial={confirmDenial}
      cancelling={cancelling}
      cancelDenial={cancelDenial}
      cancelReason={cancelReason}
      onCancelReasonChange={(value) => {
        setCancelReason(value)
        setCancelDenial(undefined)
      }}
      onOpenDialog={openDialog}
      onCloseDialog={closeDialog}
      onFund={() => void fund()}
      onConfirm={() => void confirmCompletion()}
      onCancel={() => void cancelErrandAction()}
      workspace={
        lifecycle ? (
          <CommerceWorkspaceSection
            contextType="errand"
            contextId={lifecycle.errandId}
            viewer={workspaceViewer}
            accountId={accountId}
            tone="attention"
            defaultTab="ratings"
            trackingStream={trackingStream}
            trackingAvailable={shouldStream}
            canOpenDispute={canOpenCommerceDispute({
              contextType: "errand",
              status: lifecycle.status,
              settlement: settlementQuery.data ?? null,
            })}
          />
        ) : undefined
      }
    />
  )
}

export function ErrandTrackingDetailScreen() {
  return (
    <ErrandScreen active="errand-tracking-detail">
      {(session) => <ErrandTrackingContainer accountId={session.accountId} />}
    </ErrandScreen>
  )
}
