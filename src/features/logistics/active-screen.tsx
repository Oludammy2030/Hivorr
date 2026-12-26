import { useRef, useState } from "react"

import { Camera, Check, MapPin, Navigation, RefreshCw, ShieldCheck, Truck } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  StatusFor,
  TextAreaField,
  TextField,
  colorTokens,
  formatDateTime,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS,
  denialFor,
  type Assignment,
  type Delivery,
  type DenialCopy,
  type ProofOfDeliveryView,
  type TrackingEvent,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { listActiveAssignments, logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  PROOF_OF_DELIVERY_MAX_FILES,
  cleanProofEvidence,
  isConfirmationCodeFormat,
  nextDeliveryAction,
  nextIdempotencyKey,
  openSignedProof,
  uploadProofOfDeliveryFile,
  validateProofFiles,
  type LogisticsAccess,
  type NextDeliveryAction,
} from "./shared"
import {
  LogisticsAccessNotice,
  LogisticsButton,
  LogisticsDialog,
  LogisticsFieldNote,
  LogisticsPageHeader,
} from "./ui"

export interface LogisticsActiveViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly assignments: readonly Assignment[]
  readonly selectedAssignmentId?: string
  readonly onSelectAssignment: (assignmentId: string) => void
  readonly delivery?: Delivery
  readonly events: readonly TrackingEvent[]
  readonly proofView?: ProofOfDeliveryView
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly assignmentsLoading?: boolean
  readonly assignmentsDenial?: DenialCopy
  readonly deliveryLoading?: boolean
  readonly deliveryDenial?: DenialCopy
  readonly proofLoading?: boolean
  readonly proofDenial?: DenialCopy
  readonly eventsDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly actionDenial?: DenialCopy
  readonly uploadBusy?: boolean
  readonly uploadDenial?: DenialCopy
  readonly uploadNotice?: string
  readonly signedReadBusyId?: string
  readonly signedReadNotice?: string
  readonly signedReadDenial?: DenialCopy
  readonly completionOpen: boolean
  readonly completing?: boolean
  readonly completionDenial?: DenialCopy
  readonly confirmationCode: string
  readonly proofNote: string
  readonly onDismissActionDenial: () => void
  readonly onDismissUploadDenial: () => void
  readonly onNextAction: () => void
  readonly onRefreshProof: () => void
  readonly onUploadFiles: (files: readonly File[]) => void
  readonly onOpenSignedProof: (evidenceId: string) => void
  readonly onOpenCompletion: () => void
  readonly onCloseCompletion: () => void
  readonly onConfirmationCodeChange: (value: string) => void
  readonly onProofNoteChange: (value: string) => void
  readonly onConfirmComplete: () => void
}

const STAGES: readonly { readonly key: string; readonly label: string }[] = [
  { key: "ACCEPTED", label: "Accepted" },
  { key: "HEADING_TO_PICKUP", label: "Heading to pickup" },
  { key: "ARRIVED_AT_PICKUP", label: "Arrived at pickup" },
  { key: "ITEM_COLLECTED", label: "Item collected" },
  { key: "IN_TRANSIT", label: "In transit" },
  { key: "DELIVERED", label: "Delivered" },
]

function stageIndexFor(delivery: Delivery): number {
  const pickup = delivery.stops.find((stop) => stop.sequence === 1)
  if (delivery.status === "DELIVERED") return 5
  if (delivery.status === "IN_TRANSIT") return 4
  if (delivery.status === "ARRIVED") return pickup?.status === "COMPLETED" ? 4 : 3
  if (delivery.status === "PICKED_UP") return pickup?.status === "COMPLETED" ? 3 : 2
  if (delivery.status === "ASSIGNED") return 0
  return 0
}

function actionLabel(action: NextDeliveryAction): string {
  return action.label
}

function contextLabel(assignment: Assignment): string {
  return `${assignment.contextType === "errand" ? "Errand" : "Order"} · ${assignment.contextId}`
}

export function LogisticsActiveView({
  access,
  assignments,
  selectedAssignmentId,
  onSelectAssignment,
  delivery,
  events,
  proofView,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  assignmentsLoading = false,
  assignmentsDenial,
  deliveryLoading = false,
  deliveryDenial,
  proofLoading = false,
  proofDenial,
  eventsDenial,
  actionBusy = false,
  actionDenial,
  uploadBusy = false,
  uploadDenial,
  uploadNotice,
  signedReadBusyId,
  signedReadNotice,
  signedReadDenial,
  completionOpen,
  completing = false,
  completionDenial,
  confirmationCode,
  proofNote,
  onDismissActionDenial,
  onDismissUploadDenial,
  onNextAction,
  onRefreshProof,
  onUploadFiles,
  onOpenSignedProof,
  onOpenCompletion,
  onCloseCompletion,
  onConfirmationCodeChange,
  onProofNoteChange,
  onConfirmComplete,
}: LogisticsActiveViewProps) {
  const { isDesktop } = useBreakpoint()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const activeAssignments = assignments.filter(
    (assignment) => assignment.status === "ACCEPTED" || assignment.status === "IN_PROGRESS",
  )
  const selectedAssignment =
    activeAssignments.find((assignment) => assignment.id === selectedAssignmentId) ??
    activeAssignments[0]
  const canShowAssignments = access.canContinueObligations
  const evidence = proofView?.evidence ?? []
  const usableEvidence = evidence.filter(
    (entry) => entry.scanState === "PENDING" || entry.scanState === "CLEAN",
  )
  const cleanEvidence = cleanProofEvidence(evidence)
  const nextAction = delivery ? nextDeliveryAction(delivery) : undefined
  const currentStage = delivery ? stageIndexFor(delivery) : -1
  const completionReadinessReason = !delivery
    ? "Delivery detail is not loaded."
    : delivery.status !== "ARRIVED"
      ? "The delivery must be ARRIVED before completion."
      : delivery.stops.some((stop) => stop.status !== "COMPLETED")
        ? "Every ordered stop must be COMPLETED before completion."
        : cleanEvidence.length === 0
          ? "At least one CLEAN JPEG or PNG proof photo is required before completion."
          : undefined
  const completionBlockedReason = completionReadinessReason
    ? completionReadinessReason
    : !isConfirmationCodeFormat(confirmationCode)
      ? "Enter the recipient's 6-digit confirmation code."
      : undefined

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Active assignments"
        title={selectedAssignment ? contextLabel(selectedAssignment) : "Active delivery"}
        description="Staged delivery progression, ordered stops, private proof upload and scan state, and recipient confirmation code verification. No GPS or coordinates are collected."
        action={
          selectedAssignment ? (
            <Pill tone="success">{statusLabel(selectedAssignment.status).toUpperCase()}</Pill>
          ) : undefined
        }
      />

      <LogisticsAccessNotice
        access={access}
        purpose="active"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}

      {!canShowAssignments ? (
        <Card>
          <EmptyState
            icon={<ShieldCheck size={22} color={colorTokens.success} />}
            title="Active assignments are hidden"
            description="Approved identity and logistics verification lanes are required before active assignment details are shown."
          />
        </Card>
      ) : assignmentsLoading ? (
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading active assignments…
        </p>
      ) : assignmentsDenial ? (
        <DenialNotice denial={assignmentsDenial} />
      ) : activeAssignments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Truck size={22} color={colorTokens.success} />}
            title="No active assignments"
            description="Accepted assignments appear here once the server records your acceptance from an addressed dispatch offer."
          />
        </Card>
      ) : (
        <>
          {activeAssignments.length > 1 ? (
            <Card style={{ marginBottom: 16 }}>
              <SectionHeader
                title="Your active assignments"
                description="Select an assignment to view its delivery."
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {activeAssignments.map((assignment) => (
                  <button
                    key={assignment.id}
                    type="button"
                    onClick={() => onSelectAssignment(assignment.id)}
                    aria-pressed={assignment.id === selectedAssignment?.id}
                    style={{
                      padding: "8px 11px",
                      borderRadius: 12,
                      border: `1px solid ${assignment.id === selectedAssignment?.id ? colorTokens.success : colorTokens.border}`,
                      background:
                        assignment.id === selectedAssignment?.id
                          ? colorTokens.successTint
                          : colorTokens.surface,
                      color:
                        assignment.id === selectedAssignment?.id
                          ? colorTokens.success
                          : colorTokens.gray,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {contextLabel(assignment)}
                  </button>
                ))}
              </div>
            </Card>
          ) : null}

          {deliveryLoading ? (
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading delivery…
            </p>
          ) : deliveryDenial ? (
            <DenialNotice denial={deliveryDenial} />
          ) : delivery ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
                gap: 18,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <Card>
                  <SectionHeader
                    title="Delivery progression"
                    description="Server-authoritative staged status; the rider action below is the next legal step."
                  />
                  <div style={{ marginTop: 8 }}>
                    {STAGES.map((stage, index) => {
                      const done = index < currentStage
                      const current = index === currentStage
                      return (
                        <div key={stage.key} style={{ display: "flex", gap: 11, minHeight: 52 }}>
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                            }}
                          >
                            <div
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: "50%",
                                background:
                                  index <= currentStage
                                    ? colorTokens.success
                                    : colorTokens.disabled,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              {done ? (
                                <Check size={12} color={colorTokens.surface} />
                              ) : (
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: "50%",
                                    background: current
                                      ? colorTokens.surface
                                      : colorTokens.mutedText,
                                  }}
                                />
                              )}
                            </div>
                            {index < STAGES.length - 1 ? (
                              <div
                                style={{
                                  width: 2,
                                  flex: 1,
                                  background: done ? colorTokens.success : colorTokens.disabled,
                                }}
                              />
                            ) : null}
                          </div>
                          <div>
                            <p
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color:
                                  index <= currentStage ? colorTokens.ink : colorTokens.mutedText,
                              }}
                            >
                              {stage.label}
                            </p>
                            <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                              {done ? "Completed" : current ? "Current status" : "Pending"}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                      alignItems: "center",
                      paddingTop: 14,
                      borderTop: `1px solid ${colorTokens.border}`,
                    }}
                  >
                    {nextAction &&
                    nextAction.kind !== "none" &&
                    nextAction.kind !== "complete_delivery" ? (
                      <LogisticsButton size="sm" onClick={onNextAction} disabled={actionBusy}>
                        <Navigation size={14} color={colorTokens.surface} />
                        {actionBusy ? "Updating…" : actionLabel(nextAction)}
                      </LogisticsButton>
                    ) : null}
                    {nextAction?.kind === "complete_delivery" ? (
                      <LogisticsButton size="sm" onClick={onOpenCompletion}>
                        <Check size={14} color={colorTokens.surface} />
                        Complete delivery
                      </LogisticsButton>
                    ) : null}
                    {!nextAction || nextAction.kind === "none" ? (
                      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        {delivery.status === "DELIVERED"
                          ? "Completion recorded."
                          : "No rider action is available in the current state."}
                      </span>
                    ) : null}
                    {delivery.status === "DELIVERED" ? <StatusFor value="DELIVERED" /> : null}
                  </div>
                  {actionDenial ? (
                    <div style={{ marginTop: 12 }}>
                      <DenialNotice denial={actionDenial} onDismiss={onDismissActionDenial} />
                    </div>
                  ) : null}
                </Card>

                <Card>
                  <SectionHeader
                    title="Ordered stops and legs"
                    description="Safe area labels only; exact addresses and contact details are never copied here."
                  />
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {delivery.stops.map((stop) => (
                      <div
                        key={stop.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "9px 10px",
                          borderRadius: 10,
                          background: colorTokens.surfaceMuted,
                        }}
                      >
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 8,
                            background: colorTokens.successTint,
                            color: colorTokens.success,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 11,
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {stop.sequence}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {stop.label}
                          </p>
                          <p style={{ fontSize: 10, color: colorTokens.mutedText }}>
                            {stop.completedAt
                              ? `Completed ${formatDateTime(stop.completedAt)}`
                              : "Not completed"}
                          </p>
                        </div>
                        <StatusFor value={stop.status} />
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    {delivery.legs.map((leg) => (
                      <div
                        key={leg.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          alignItems: "center",
                          padding: "8px 0",
                          borderTop: `1px solid ${colorTokens.border}`,
                        }}
                      >
                        <span style={{ fontSize: 11, color: colorTokens.gray }}>
                          Leg {leg.sequence}
                          {leg.startedAt ? ` · started ${formatDateTime(leg.startedAt)}` : ""}
                          {leg.completedAt ? ` · completed ${formatDateTime(leg.completedAt)}` : ""}
                        </span>
                        <StatusFor value={leg.status} />
                      </div>
                    ))}
                  </div>
                </Card>

                <Card>
                  <SectionHeader
                    title="Status-event tracking"
                    description="G0-05 status events only: no GPS, coordinates, exact addresses or contacts."
                    action={<Pill tone="success">{events.length} EVENTS</Pill>}
                  />
                  {eventsDenial ? (
                    <DenialNotice denial={eventsDenial} />
                  ) : events.length === 0 ? (
                    <EmptyState
                      icon={<MapPin size={22} color={colorTokens.success} />}
                      title="No tracking events yet"
                      description="Minimal status events appear as the server records delivery progress."
                    />
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {events.map((event) => (
                        <div
                          key={event.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 10,
                            alignItems: "center",
                            padding: "8px 0",
                            borderTop: `1px solid ${colorTokens.border}`,
                            flexWrap: "wrap",
                          }}
                        >
                          <span style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                            #{event.sequence} · {statusLabel(event.eventType)}
                            {event.stopSequence ? ` · stop ${event.stopSequence}` : ""}
                          </span>
                          <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
                            {statusLabel(event.deliveryStatus)} · {formatDateTime(event.occurredAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <Card>
                  <SectionHeader
                    title="Proof of delivery"
                    description="D-04-11: 1–5 JPEG/PNG photos, private-documents upload, asynchronous malware scan, CLEAN-only signed reads."
                    action={
                      <LogisticsButton
                        variant="ghost"
                        size="sm"
                        onClick={onRefreshProof}
                        disabled={proofLoading}
                      >
                        <RefreshCw size={12} color={colorTokens.gray} />
                        {proofLoading ? "Refreshing…" : "Refresh scan status"}
                      </LogisticsButton>
                    }
                  />
                  {proofDenial ? <DenialNotice denial={proofDenial} /> : null}
                  {uploadDenial ? (
                    <DenialNotice denial={uploadDenial} onDismiss={onDismissUploadDenial} />
                  ) : null}
                  {uploadNotice ? (
                    <p
                      role="status"
                      style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}
                    >
                      {uploadNotice}
                    </p>
                  ) : null}
                  {signedReadNotice ? (
                    <p
                      role="status"
                      style={{ fontSize: 11, color: colorTokens.gray, marginBottom: 10 }}
                    >
                      {signedReadNotice}
                    </p>
                  ) : null}
                  {signedReadDenial ? <DenialNotice denial={signedReadDenial} /> : null}

                  {proofLoading && !proofView ? (
                    <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                      Loading proof metadata…
                    </p>
                  ) : evidence.length === 0 ? (
                    <EmptyState
                      icon={<Camera size={22} color={colorTokens.success} />}
                      title="No proof photos uploaded yet"
                      description="Upload 1–5 JPEG or PNG photos. Each photo stays PENDING until the malware scanner records a verdict; only CLEAN photos can complete the delivery."
                    />
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {evidence.map((entry) => (
                        <div
                          key={entry.evidenceId}
                          style={{
                            padding: 11,
                            borderRadius: 11,
                            background: colorTokens.surfaceMuted,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 8,
                              alignItems: "center",
                              flexWrap: "wrap",
                            }}
                          >
                            <span style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                              {entry.contentType} · {entry.sizeBytes} bytes
                            </span>
                            <StatusFor value={entry.scanState} />
                          </div>
                          <p
                            style={{
                              fontSize: 9,
                              color: colorTokens.mutedText,
                              marginTop: 5,
                              overflowWrap: "anywhere",
                            }}
                          >
                            sha256 {entry.sha256}
                          </p>
                          <div style={{ marginTop: 8 }}>
                            {entry.scanState === "CLEAN" ? (
                              <LogisticsButton
                                variant="secondary"
                                size="sm"
                                onClick={() => onOpenSignedProof(entry.evidenceId)}
                                disabled={signedReadBusyId === entry.evidenceId}
                              >
                                <ShieldCheck size={12} color={colorTokens.success} />
                                {signedReadBusyId === entry.evidenceId
                                  ? "Issuing signed read…"
                                  : "Open signed proof"}
                              </LogisticsButton>
                            ) : (
                              <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
                                {entry.scanState === "PENDING"
                                  ? "Awaiting malware scan — not readable yet."
                                  : "This photo is not available for completion or signed read."}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ marginTop: 14 }}>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/jpeg,image/png"
                      multiple
                      aria-label="Upload proof-of-delivery photos"
                      disabled={
                        uploadBusy ||
                        usableEvidence.length >= PROOF_OF_DELIVERY_MAX_FILES ||
                        evidence.length >= PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS ||
                        delivery.status === "DELIVERED" ||
                        delivery.status === "FAILED" ||
                        delivery.status === "CANCELLED"
                      }
                      onChange={(event) => {
                        const files = Array.from(event.target.files ?? [])
                        event.target.value = ""
                        if (files.length > 0) onUploadFiles(files)
                      }}
                      style={{ fontSize: 11, color: colorTokens.gray }}
                    />
                    <LogisticsFieldNote style={{ marginTop: 6 }}>
                      {usableEvidence.length >= PROOF_OF_DELIVERY_MAX_FILES
                        ? "Five active or clean proof photos are already attached; the server refuses more."
                        : evidence.length >= PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS
                          ? `The lifetime limit of ${PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS} upload attempts for this delivery has been reached.`
                          : `Choose 1–5 JPEG or PNG photos (up to 25 MiB each), up to ${PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS} upload attempts per delivery. Failed or infected uploads stay recorded but do not consume a photo slot. The browser only requests a private-documents pre-signed PUT and computes the declared SHA-256; the server owns the object key, scan state and signed reads.`}
                    </LogisticsFieldNote>
                  </div>
                </Card>

                <Card>
                  <SectionHeader
                    title="Recipient handoff"
                    description="The recipient supplies the 6-digit confirmation code at handoff; it is never returned by the rider API or stored in plaintext."
                  />
                  <InfoNote
                    tone="brand"
                    icon={<ShieldCheck size={17} />}
                    title="Confirmation code required"
                  >
                    Completion requires at least one CLEAN proof photo and the recipient-supplied
                    6-digit confirmation code. Wrong or locked codes return a generic refusal; five
                    failed attempts lock verification for 15 minutes.
                  </InfoNote>
                  <div style={{ marginTop: 12 }}>
                    <LogisticsButton
                      size="sm"
                      onClick={onOpenCompletion}
                      disabled={Boolean(completionReadinessReason)}
                    >
                      <Check size={14} color={colorTokens.surface} />
                      Review completion
                    </LogisticsButton>
                    {completionReadinessReason ? (
                      <LogisticsFieldNote style={{ marginTop: 6 }}>
                        {completionReadinessReason}
                      </LogisticsFieldNote>
                    ) : null}
                  </div>
                </Card>
              </div>
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={<Truck size={22} color={colorTokens.success} />}
                title="Delivery detail unavailable"
                description="The selected assignment has no readable delivery yet."
              />
            </Card>
          )}
        </>
      )}

      {completionOpen && delivery ? (
        <LogisticsDialog
          eyebrow="Proof-of-delivery completion"
          title="Complete this delivery?"
          onClose={onCloseCompletion}
          busy={completing}
          footer={
            <>
              <LogisticsButton
                variant="ghost"
                size="sm"
                onClick={onCloseCompletion}
                disabled={completing}
              >
                Cancel
              </LogisticsButton>
              <LogisticsButton
                size="sm"
                onClick={onConfirmComplete}
                disabled={completing || Boolean(completionBlockedReason)}
              >
                {completing ? "Completing…" : "Complete delivery"}
              </LogisticsButton>
            </>
          }
        >
          {completionDenial ? <DenialNotice denial={completionDenial} /> : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                background: colorTokens.successTint,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                {contextLabel(selectedAssignment!)}
              </p>
              <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 4 }}>
                {cleanEvidence.length} CLEAN proof photo{cleanEvidence.length === 1 ? "" : "s"}{" "}
                selected · {delivery.stops.length} completed stops
              </p>
            </div>
            <TextField
              label="Recipient confirmation code *"
              value={confirmationCode}
              onChange={(event) => onConfirmationCodeChange(event.target.value)}
              inputMode="numeric"
              maxLength={6}
              placeholder="6 digits"
              disabled={completing}
            />
            <TextAreaField
              label="Proof note (optional)"
              value={proofNote}
              onChange={onProofNoteChange}
              rows={3}
              placeholder="Optional handoff note (max 1000 characters). Never include private links or contact details."
              disabled={completing}
            />
            {completionBlockedReason ? (
              <InfoNote tone="attention" title="Completion is not ready">
                {completionBlockedReason}
              </InfoNote>
            ) : (
              <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                The server verifies the code against the stored keyed hash, consumes it once, marks
                the delivery DELIVERED and writes audit/outbox in the same transaction. The code is
                never logged, audited, returned to the rider or stored in plaintext.
              </p>
            )}
          </div>
        </LogisticsDialog>
      ) : null}
    </main>
  )
}

function LogisticsActiveContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const queryClient = useQueryClient()
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | undefined>()
  const [actionBusy, setActionBusy] = useState(false)
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [uploadBusy, setUploadBusy] = useState(false)
  const [uploadDenial, setUploadDenial] = useState<DenialCopy | undefined>()
  const [uploadNotice, setUploadNotice] = useState<string | undefined>()
  const [signedReadBusyId, setSignedReadBusyId] = useState<string | undefined>()
  const [signedReadNotice, setSignedReadNotice] = useState<string | undefined>()
  const [signedReadDenial, setSignedReadDenial] = useState<DenialCopy | undefined>()
  const [completionOpen, setCompletionOpen] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [completionDenial, setCompletionDenial] = useState<DenialCopy | undefined>()
  const [confirmationCode, setConfirmationCode] = useState("")
  const [proofNote, setProofNote] = useState("")
  const actionKeyRef = useRef<{ readonly token: string; readonly key: string } | null>(null)
  const completeKeyRef = useRef<string | null>(null)

  const assignmentsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "assignments", "active"),
    queryFn: async () => listActiveAssignments(),
    enabled: gate.access.canContinueObligations,
  })
  const activeAssignments = (assignmentsQuery.data ?? []).filter(
    (assignment) => assignment.status === "ACCEPTED" || assignment.status === "IN_PROGRESS",
  )
  const selectedAssignment =
    activeAssignments.find((assignment) => assignment.id === selectedAssignmentId) ??
    activeAssignments[0]

  const deliveryQuery = useQuery({
    queryKey: logisticsQueryKey(
      session.accountId,
      "delivery",
      "assignment",
      selectedAssignment?.id,
    ),
    queryFn: async () =>
      expectResult(
        await apiClient.getDeliveryByAssignment({ assignmentId: selectedAssignment!.id }),
      ) as unknown as Delivery,
    enabled: gate.access.canContinueObligations && Boolean(selectedAssignment),
  })
  const delivery = deliveryQuery.data

  const eventsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "delivery", "events", delivery?.id),
    queryFn: async () =>
      expectResult(
        await apiClient.listDeliveryEvents({ id: delivery!.id }, { limit: "100" }),
      ) as unknown as readonly TrackingEvent[],
    enabled: Boolean(delivery),
  })
  const proofQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "proof", delivery?.id),
    queryFn: async () =>
      expectResult(
        await apiClient.getProofOfDelivery({ id: delivery!.id }),
      ) as unknown as ProofOfDeliveryView,
    enabled: Boolean(delivery),
  })

  async function refreshDelivery() {
    if (!delivery) return
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: logisticsQueryKey(session.accountId, "delivery", "assignment"),
      }),
      queryClient.invalidateQueries({
        queryKey: logisticsQueryKey(session.accountId, "delivery", "events", delivery.id),
      }),
      queryClient.invalidateQueries({
        queryKey: logisticsQueryKey(session.accountId, "proof", delivery.id),
      }),
      queryClient.invalidateQueries({
        queryKey: logisticsQueryKey(session.accountId, "assignments"),
      }),
    ])
  }

  async function runNextAction() {
    if (!delivery) return
    const action = nextDeliveryAction(delivery)
    if (action.kind !== "progress" && action.kind !== "complete_stop") return
    const token = `${delivery.id}:${action.kind}:${action.kind === "progress" ? action.action : "STOP"}:${action.kind === "complete_stop" ? action.stopId : action.action === "ARRIVE" ? (action.stopId ?? "") : ""}`
    const key = nextIdempotencyKey(
      actionKeyRef.current?.token === token ? actionKeyRef.current.key : null,
      () => crypto.randomUUID(),
    )
    actionKeyRef.current = { token, key }
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      if (action.kind === "progress") {
        expectResult(
          await apiClient.progressDelivery(
            { id: delivery.id },
            {
              action: action.action,
              ...(action.action === "ARRIVE" && action.stopId ? { stopId: action.stopId } : {}),
            },
            { "Idempotency-Key": key },
          ),
        )
      } else {
        expectResult(
          await apiClient.completeDeliveryStop(
            { id: delivery.id },
            { stopId: action.stopId },
            { "Idempotency-Key": key },
          ),
        )
      }
      actionKeyRef.current = null
      await refreshDelivery()
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
    }
  }

  async function uploadFiles(files: readonly File[]) {
    if (!delivery) return
    const existing = (proofQuery.data?.evidence ?? []).filter(
      (entry) => entry.scanState === "PENDING" || entry.scanState === "CLEAN",
    ).length
    const validation = validateProofFiles(files, existing)
    if (validation) {
      setUploadDenial(denialFor("VALIDATION_FAILED", validation))
      return
    }
    setUploadBusy(true)
    setUploadDenial(undefined)
    setUploadNotice(undefined)
    let uploaded = 0
    try {
      for (const file of files) {
        const outcome = await uploadProofOfDeliveryFile(delivery.id, file)
        if (outcome.denial) {
          setUploadDenial(outcome.denial)
          break
        }
        uploaded += 1
      }
      if (uploaded > 0) {
        setUploadNotice(
          `Uploaded ${uploaded} proof photo${uploaded === 1 ? "" : "s"}. Scan status updates when the malware worker records a verdict.`,
        )
        await queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "proof", delivery.id),
        })
      }
    } finally {
      setUploadBusy(false)
    }
  }

  async function openProof(evidenceId: string) {
    if (!delivery) return
    setSignedReadBusyId(evidenceId)
    setSignedReadDenial(undefined)
    setSignedReadNotice(undefined)
    const outcome = await openSignedProof(delivery.id, evidenceId)
    if (outcome.denial) {
      setSignedReadDenial(outcome.denial)
    } else if (outcome.expiresAt) {
      setSignedReadNotice(
        `Short-lived signed read issued for CLEAN proof; expires ${formatDateTime(outcome.expiresAt)}. The URL is not stored in the page.`,
      )
    }
    setSignedReadBusyId(undefined)
  }

  async function confirmComplete() {
    if (!delivery) return
    const clean = cleanProofEvidence(proofQuery.data?.evidence ?? [])
    if (!isConfirmationCodeFormat(confirmationCode)) {
      setCompletionDenial(
        denialFor("VALIDATION_FAILED", "Enter the recipient's 6-digit confirmation code."),
      )
      return
    }
    if (clean.length === 0) {
      setCompletionDenial(
        denialFor("VALIDATION_FAILED", "At least one CLEAN proof photo is required."),
      )
      return
    }
    setCompleting(true)
    setCompletionDenial(undefined)
    try {
      const key = nextIdempotencyKey(completeKeyRef.current, () => crypto.randomUUID())
      completeKeyRef.current = key
      expectResult(
        await apiClient.completeDelivery(
          { id: delivery.id },
          {
            confirmationCode: confirmationCode.trim(),
            ...(proofNote.trim() ? { note: proofNote.trim() } : {}),
            evidenceIds: clean.map((entry) => entry.evidenceId),
          },
          { "Idempotency-Key": key },
        ),
      )
      completeKeyRef.current = null
      setCompletionOpen(false)
      setConfirmationCode("")
      setProofNote("")
      setUploadNotice("Delivery completed and recorded by the server.")
      await refreshDelivery()
    } catch (error) {
      setCompletionDenial(denialFrom(error))
    } finally {
      setCompleting(false)
    }
  }

  return (
    <LogisticsActiveView
      session={session}
      access={gate.access}
      assignments={assignmentsQuery.data ?? []}
      selectedAssignmentId={selectedAssignment?.id}
      onSelectAssignment={(id) => {
        setSelectedAssignmentId(id)
        setActionDenial(undefined)
        setCompletionDenial(undefined)
        setCompletionOpen(false)
        setConfirmationCode("")
        setProofNote("")
        actionKeyRef.current = null
        completeKeyRef.current = null
      }}
      delivery={delivery}
      events={eventsQuery.data ?? []}
      proofView={proofQuery.data}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      assignmentsLoading={assignmentsQuery.isPending}
      assignmentsDenial={assignmentsQuery.error ? denialFrom(assignmentsQuery.error) : undefined}
      deliveryLoading={deliveryQuery.isFetching}
      deliveryDenial={deliveryQuery.error ? denialFrom(deliveryQuery.error) : undefined}
      proofLoading={proofQuery.isFetching}
      proofDenial={proofQuery.error ? denialFrom(proofQuery.error) : undefined}
      eventsDenial={eventsQuery.error ? denialFrom(eventsQuery.error) : undefined}
      actionBusy={actionBusy}
      actionDenial={actionDenial}
      uploadBusy={uploadBusy}
      uploadDenial={uploadDenial}
      uploadNotice={uploadNotice}
      signedReadBusyId={signedReadBusyId}
      signedReadNotice={signedReadNotice}
      signedReadDenial={signedReadDenial}
      completionOpen={completionOpen}
      completing={completing}
      completionDenial={completionDenial}
      confirmationCode={confirmationCode}
      proofNote={proofNote}
      onDismissActionDenial={() => setActionDenial(undefined)}
      onDismissUploadDenial={() => setUploadDenial(undefined)}
      onNextAction={() => void runNextAction()}
      onRefreshProof={() => void proofQuery.refetch()}
      onUploadFiles={(files) => void uploadFiles(files)}
      onOpenSignedProof={(evidenceId) => void openProof(evidenceId)}
      onOpenCompletion={() => {
        setCompletionDenial(undefined)
        completeKeyRef.current = null
        setCompletionOpen(true)
      }}
      onCloseCompletion={() => {
        if (completing) return
        setCompletionOpen(false)
        setCompletionDenial(undefined)
        completeKeyRef.current = null
      }}
      onConfirmationCodeChange={(value) => {
        setConfirmationCode(value)
        setCompletionDenial(undefined)
        completeKeyRef.current = null
      }}
      onProofNoteChange={(value) => {
        setProofNote(value)
        setCompletionDenial(undefined)
        completeKeyRef.current = null
      }}
      onConfirmComplete={() => void confirmComplete()}
    />
  )
}

export function LogisticsActiveScreen() {
  return (
    <LogisticsScreen active="logistics-active">
      {(session) => <LogisticsActiveContainer session={session} />}
    </LogisticsScreen>
  )
}
