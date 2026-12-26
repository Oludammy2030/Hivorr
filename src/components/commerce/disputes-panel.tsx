import { useRef, useState, type ReactNode } from "react"

import { FileText, RefreshCw, ShieldAlert, Upload } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  StatusFor,
  TextAreaField,
  colorTokens,
  formatDateTime,
  moneyLabel,
  statusLabel,
} from "@hivorr/design"
import {
  denialFor,
  type CommerceDispute,
  type CommerceDisputeEvidenceMetadata,
  type DenialCopy,
  type SplitSettlement,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

import { openDisputeEvidenceRead, uploadDisputeEvidenceFile } from "./evidence"
import { CommerceBodyText, CommerceDetailRow, commercePalette, type CommerceTone } from "./ui"

const DISPUTE_REASON_MAX_LENGTH = 2000
const ORDER_DISPUTABLE_STATUSES: readonly string[] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
]
const ERRAND_DISPUTABLE_STATUSES: readonly string[] = [
  "ASSIGNED",
  "IN_PROGRESS",
  "DELIVERED",
  "COMPLETED",
]

/**
 * Conservative UI gate approximating the server's open-dispute
 * preconditions (party is proven by the party-only list call): only the
 * server-permitted activity statuses, funded settlement and held escrow whose
 * held amount equals the server-returned buyer payment. No client authority is
 * created: account linkage, party role, payer/seller constraints and final
 * eligibility remain server-side (the list endpoint is party-only and refuses
 * with generic not-found), and the server still decides and refuses if its
 * state changed.
 */
export function canOpenCommerceDispute(input: {
  readonly contextType: "order" | "errand"
  readonly status: string
  readonly settlement?: SplitSettlement | null
}): boolean {
  const allowed =
    input.contextType === "order" ? ORDER_DISPUTABLE_STATUSES : ERRAND_DISPUTABLE_STATUSES
  if (!allowed.includes(input.status)) return false
  const settlement = input.settlement
  if (!settlement) return false
  return (
    settlement.status === "funded" &&
    settlement.escrowState === "held" &&
    settlement.currency === "NGN" &&
    settlement.held === settlement.buyerPayment
  )
}

export interface CommerceDisputeEvidencePanelProps {
  readonly dispute: CommerceDispute
  readonly evidence?: readonly CommerceDisputeEvidenceMetadata[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRetry?: () => void
  readonly uploadBusy?: boolean
  readonly uploadNotice?: string
  readonly uploadDenial?: DenialCopy
  readonly readBusyId?: string
  readonly readNotice?: string
  readonly readDenial?: DenialCopy
  readonly onUpload: (file: File) => void
  readonly onOpenEvidence: (evidenceId: string) => void
}

/**
 * Party-only private evidence panel. Metadata only is listed; CLEAN evidence
 * alone offers a server-issued signed read; signed URLs never enter the DOM or
 * component state. No control-operator resolution controls are rendered.
 */
export function CommerceDisputeEvidencePanel({
  dispute,
  evidence = [],
  loading = false,
  denial,
  onRetry,
  uploadBusy = false,
  uploadNotice,
  uploadDenial,
  readBusyId,
  readNotice,
  readDenial,
  onUpload,
  onOpenEvidence,
}: CommerceDisputeEvidencePanelProps) {
  const resolved = dispute.resolvedAt !== null || dispute.outcome !== null
  const fileInput = useRef<HTMLInputElement | null>(null)
  return (
    <div
      style={{
        marginTop: 14,
        paddingTop: 14,
        borderTop: `1px solid ${colorTokens.border}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink }}>
            Private dispute evidence
          </p>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3, lineHeight: 1.5 }}>
            Visible only to parties to this dispute. Files are scanned before any signed read is
            issued.
          </p>
        </div>
        {!resolved ? (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={uploadBusy}
              onClick={() => fileInput.current?.click()}
              icon={<Upload size={13} />}
            >
              {uploadBusy ? "Uploading…" : "Upload private evidence"}
            </Button>
            <input
              ref={fileInput}
              type="file"
              tabIndex={-1}
              disabled={uploadBusy}
              aria-label="Choose private dispute evidence file"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) onUpload(file)
                event.currentTarget.value = ""
              }}
              style={{ display: "none" }}
            />
          </div>
        ) : (
          <Pill tone="neutral">DISPUTE RESOLVED</Pill>
        )}
      </div>

      {uploadDenial ? (
        <div style={{ marginTop: 10 }}>
          <DenialNotice denial={uploadDenial} />
        </div>
      ) : null}
      {uploadNotice ? (
        <p role="status" style={{ fontSize: 11, color: colorTokens.success, marginTop: 8 }}>
          {uploadNotice}
        </p>
      ) : null}
      {readDenial ? (
        <div style={{ marginTop: 10 }}>
          <DenialNotice denial={readDenial} />
        </div>
      ) : null}
      {readNotice ? (
        <p role="status" style={{ fontSize: 11, color: colorTokens.success, marginTop: 8 }}>
          {readNotice}
        </p>
      ) : null}

      {loading ? (
        <p role="status" style={{ fontSize: 11, color: colorTokens.gray, marginTop: 10 }}>
          Loading dispute evidence…
        </p>
      ) : denial ? (
        <div style={{ marginTop: 10 }}>
          <DenialNotice denial={denial} />
          {onRetry ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRetry}
              icon={<RefreshCw size={12} />}
            >
              Retry evidence
            </Button>
          ) : null}
        </div>
      ) : evidence.length === 0 ? (
        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 10, lineHeight: 1.5 }}>
          No evidence attached to this dispute yet. Evidence can be uploaded by the dispute parties
          while the dispute is unresolved.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
          {evidence.map((item) => (
            <div
              key={item.evidenceId}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                alignItems: "center",
                flexWrap: "wrap",
                background: colorTokens.surfaceMuted,
                borderRadius: 10,
                padding: "9px 11px",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                  {item.contentType}
                </p>
                <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                  {String(item.sizeBytes)} bytes · uploaded {formatDateTime(item.uploadedAt)}
                </p>
              </div>
              {item.scanState === "CLEAN" ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={readBusyId === item.evidenceId}
                  onClick={() => onOpenEvidence(item.evidenceId)}
                >
                  {readBusyId === item.evidenceId ? "Opening…" : "Open evidence"}
                </Button>
              ) : (
                <StatusFor value={item.scanState} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function partyLabel(accountId: string | null, viewerAccountId: string): string {
  if (!accountId) return "Not assigned"
  return accountId === viewerAccountId ? "You" : "Another party"
}

export function CommerceDisputeCard({
  dispute,
  viewerAccountId,
  evidenceSlot,
}: {
  readonly dispute: CommerceDispute
  readonly viewerAccountId: string
  readonly evidenceSlot?: ReactNode
}) {
  return (
    <Card padding={18}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <StatusFor value={dispute.status} />
            <Pill tone="neutral">{dispute.reference}</Pill>
          </div>
          <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink, marginTop: 8 }}>
            Dispute {dispute.reference}
          </p>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4, lineHeight: 1.55 }}>
            Case {dispute.caseReference} · {statusLabel(dispute.caseStatus)} · Opened by{" "}
            {partyLabel(dispute.openedByAccountId, viewerAccountId)} · Respondent{" "}
            {partyLabel(dispute.respondentAccountId, viewerAccountId)}
          </p>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
            Opened {formatDateTime(dispute.createdAt)} · Updated {formatDateTime(dispute.updatedAt)}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p
            style={{
              fontSize: 15,
              fontWeight: 800,
              color: colorTokens.ink,
            }}
          >
            {moneyLabel(dispute.disputedAmount, dispute.currency)}
          </p>
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
            Disputed amount
          </p>
        </div>
      </div>

      <div
        style={{
          background: colorTokens.surfaceMuted,
          borderRadius: 12,
          padding: 12,
          marginTop: 12,
        }}
      >
        <CommerceDetailRow label="Status" value={statusLabel(dispute.status)} />
        <CommerceDetailRow
          label="Outcome"
          value={dispute.outcome ? statusLabel(dispute.outcome) : "Not decided"}
          strong={dispute.outcome !== null}
        />
        <CommerceDetailRow
          label="Release amount"
          value={
            dispute.releaseAmount
              ? moneyLabel(dispute.releaseAmount, dispute.currency)
              : "Not recorded"
          }
        />
        <CommerceDetailRow
          label="Refund amount"
          value={
            dispute.refundAmount
              ? moneyLabel(dispute.refundAmount, dispute.currency)
              : "Not recorded"
          }
        />
        <CommerceDetailRow
          label="Resolved"
          value={dispute.resolvedAt ? formatDateTime(dispute.resolvedAt) : "Not resolved"}
        />
      </div>

      {evidenceSlot}
    </Card>
  )
}

export interface CommerceDisputesPanelProps {
  readonly disputes?: readonly CommerceDispute[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly viewerAccountId: string
  readonly tone?: CommerceTone
  readonly canOpenDispute?: boolean
  readonly onRetry?: () => void
  readonly onOpenDispute: (reason: string) => Promise<DenialCopy | undefined>
  readonly renderEvidence?: (dispute: CommerceDispute) => ReactNode
}

export function CommerceDisputesPanel({
  disputes,
  loading = false,
  denial,
  viewerAccountId,
  tone = "brand",
  canOpenDispute = false,
  onRetry,
  onOpenDispute,
  renderEvidence,
}: CommerceDisputesPanelProps) {
  const palette = commercePalette(tone)
  const [openForm, setOpenForm] = useState(false)
  const [reason, setReason] = useState("")
  const [openBusy, setOpenBusy] = useState(false)
  const [openDenial, setOpenDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  if (loading) {
    return (
      <Card>
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading disputes…
        </p>
      </Card>
    )
  }

  if (denial || !disputes) {
    return (
      <Card>
        {denial ? <DenialNotice denial={denial} /> : null}
        <EmptyState
          icon={<FileText size={22} color={palette.accent} />}
          title="Dispute details are not available"
          description="Disputes are visible only to parties to the order or errand. Non-party or unavailable dispute requests return the same not-found response."
          action={
            onRetry ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onRetry}
                icon={<RefreshCw size={12} />}
              >
                Retry
              </Button>
            ) : undefined
          }
        />
      </Card>
    )
  }

  const openExists = disputes.some(
    (dispute) => dispute.resolvedAt === null && dispute.outcome === null,
  )
  const canOpen = canOpenDispute && !openExists

  async function submitDispute() {
    if (openBusy) return
    const trimmed = reason.trim()
    if (trimmed.length < 5) {
      setOpenDenial(denialFor("VALIDATION_FAILED", "Explain the issue with at least 5 characters."))
      return
    }
    if (trimmed.length > DISPUTE_REASON_MAX_LENGTH) {
      setOpenDenial(
        denialFor(
          "VALIDATION_FAILED",
          `Keep the reason within ${DISPUTE_REASON_MAX_LENGTH} characters.`,
        ),
      )
      return
    }
    setOpenBusy(true)
    setOpenDenial(undefined)
    setNotice(undefined)
    try {
      const result = await onOpenDispute(trimmed)
      if (result) {
        setOpenDenial(result)
      } else {
        setReason("")
        setOpenForm(false)
        setNotice("Dispute opened. Its status, evidence and outcome are managed by the server.")
      }
    } finally {
      setOpenBusy(false)
    }
  }

  return (
    <div>
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}>
          {notice}
        </p>
      ) : null}

      <SectionHeader
        title="Disputes"
        description="Party-only dispute status, private evidence and server-recorded outcomes."
        action={
          canOpen && !openForm ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                setReason("")
                setOpenDenial(undefined)
                setOpenForm(true)
              }}
              icon={<ShieldAlert size={14} />}
            >
              Open dispute
            </Button>
          ) : undefined
        }
      />

      {openExists ? (
        <div style={{ marginBottom: 12 }}>
          <InfoNote
            tone="attention"
            icon={<ShieldAlert size={16} />}
            title="A dispute is already open"
          >
            Only one unresolved dispute can be open for an order or errand at a time. Its status,
            outcome and evidence remain governed by the server.
          </InfoNote>
        </div>
      ) : !canOpenDispute ? (
        <div style={{ marginBottom: 12 }}>
          <InfoNote
            tone="attention"
            icon={<ShieldAlert size={16} />}
            title="Dispute opening is unavailable"
          >
            The server permits opening a dispute only when the order or errand is in a disputable
            state with the funded escrow still held. Existing disputes and evidence remain visible
            to parties here.
          </InfoNote>
        </div>
      ) : null}

      {openForm && canOpen ? (
        <Card style={{ marginBottom: 14 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              marginBottom: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink }}>
                Open a dispute
              </p>
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  marginTop: 4,
                  lineHeight: 1.5,
                }}
              >
                The server checks whether this order or errand is in a disputable state and whether
                a funded escrow is held. Include no private evidence links, addresses, contacts or
                personal data in the reason.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={openBusy}
              onClick={() => {
                setOpenForm(false)
                setOpenDenial(undefined)
              }}
            >
              Cancel
            </Button>
          </div>
          {openDenial ? <DenialNotice denial={openDenial} /> : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <TextAreaField
              label="Reason *"
              value={reason}
              onChange={(value) => {
                setReason(value)
                setOpenDenial(undefined)
              }}
              placeholder="Explain the issue with at least 5 characters."
              rows={3}
              required
              disabled={openBusy}
            />
            <div>
              <Button
                type="button"
                variant="danger"
                onClick={() => void submitDispute()}
                disabled={openBusy}
                icon={<ShieldAlert size={14} />}
              >
                {openBusy ? "Opening…" : "Submit dispute"}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {disputes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} color={palette.accent} />}
            title="No disputes recorded"
            description="If an issue cannot be resolved directly, a party can open a dispute while the order or errand is eligible. Server-recorded outcomes appear here."
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr",
            gap: 12,
          }}
        >
          {disputes.map((dispute) => (
            <CommerceDisputeCard
              key={dispute.id}
              dispute={dispute}
              viewerAccountId={viewerAccountId}
              evidenceSlot={renderEvidence ? renderEvidence(dispute) : undefined}
            />
          ))}
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <InfoNote tone="success" icon={<ShieldAlert size={16} />} title="Server-governed disputes">
          Dispute status changes and outcomes are decided by control operators through the server
          approval spine. Parties can read their disputes, upload private scanned evidence and track
          the server-recorded outcome here. No operator or resolution controls are exposed in the
          app.
        </InfoNote>
      </div>
      <div style={{ marginTop: 4 }}>
        <CommerceBodyText>
          Dispute records shown here contain only server-returned case and amount fields. Private
          evidence stays private to parties and is read only through short-lived signed reads for
          CLEAN files.
        </CommerceBodyText>
      </div>
    </div>
  )
}

function CommerceDisputeEvidenceContainer({
  dispute,
  accountId,
}: {
  readonly dispute: CommerceDispute
  readonly accountId: string
}) {
  const queryClient = useQueryClient()
  const queryKey = ["commerce", accountId, "dispute-evidence", dispute.id] as const
  const evidenceQuery = useQuery({
    queryKey,
    queryFn: async () =>
      expectResult(
        await apiClient.listCommerceDisputeEvidence({ id: dispute.id }),
      ) as unknown as readonly CommerceDisputeEvidenceMetadata[],
  })
  const [uploadBusy, setUploadBusy] = useState(false)
  const [uploadNotice, setUploadNotice] = useState<string | undefined>()
  const [uploadDenial, setUploadDenial] = useState<DenialCopy | undefined>()
  const [readBusyId, setReadBusyId] = useState<string | undefined>()
  const [readNotice, setReadNotice] = useState<string | undefined>()
  const [readDenial, setReadDenial] = useState<DenialCopy | undefined>()

  async function uploadEvidence(file: File) {
    setUploadBusy(true)
    setUploadDenial(undefined)
    setUploadNotice(undefined)
    try {
      const outcome = await uploadDisputeEvidenceFile(dispute.id, file)
      if (outcome.denial) setUploadDenial(outcome.denial)
      if (outcome.notice) {
        setUploadNotice(outcome.notice)
        await queryClient.invalidateQueries({ queryKey })
      }
    } finally {
      setUploadBusy(false)
    }
  }

  async function openEvidence(evidenceId: string) {
    setReadBusyId(evidenceId)
    setReadDenial(undefined)
    setReadNotice(undefined)
    try {
      const outcome = await openDisputeEvidenceRead(dispute.id, evidenceId)
      if (outcome.denial) setReadDenial(outcome.denial)
      if (outcome.notice) setReadNotice(outcome.notice)
    } finally {
      setReadBusyId(undefined)
    }
  }

  return (
    <CommerceDisputeEvidencePanel
      dispute={dispute}
      evidence={evidenceQuery.data ?? []}
      loading={evidenceQuery.isPending}
      denial={evidenceQuery.error ? denialFrom(evidenceQuery.error) : undefined}
      onRetry={() => void evidenceQuery.refetch()}
      uploadBusy={uploadBusy}
      uploadNotice={uploadNotice}
      uploadDenial={uploadDenial}
      readBusyId={readBusyId}
      readNotice={readNotice}
      readDenial={readDenial}
      onUpload={(file) => void uploadEvidence(file)}
      onOpenEvidence={(evidenceId) => void openEvidence(evidenceId)}
    />
  )
}

export interface CommerceDisputesSectionProps {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly accountId: string
  readonly tone?: CommerceTone
  readonly canOpenDispute?: boolean
}

export function CommerceDisputesSection({
  contextType,
  contextId,
  accountId,
  tone = "brand",
  canOpenDispute = false,
}: CommerceDisputesSectionProps) {
  const queryClient = useQueryClient()
  const queryKey = ["commerce", accountId, "disputes", contextType, contextId] as const
  const query = useQuery({
    queryKey,
    enabled: Boolean(contextId),
    queryFn: async () =>
      expectResult(
        contextType === "order"
          ? await apiClient.listOrderDisputes({ id: contextId })
          : await apiClient.listErrandDisputes({ id: contextId }),
      ) as unknown as readonly CommerceDispute[],
  })

  async function openDispute(reason: string): Promise<DenialCopy | undefined> {
    try {
      expectResult(
        contextType === "order"
          ? await apiClient.openOrderDispute({ id: contextId }, { reason })
          : await apiClient.openErrandDispute({ id: contextId }, { reason }),
      )
      await queryClient.invalidateQueries({ queryKey })
      return undefined
    } catch (error) {
      return denialFrom(error)
    }
  }

  return (
    <CommerceDisputesPanel
      disputes={query.data}
      loading={query.isPending}
      denial={query.error ? denialFrom(query.error) : undefined}
      viewerAccountId={accountId}
      tone={tone}
      canOpenDispute={canOpenDispute}
      onRetry={() => void query.refetch()}
      onOpenDispute={openDispute}
      renderEvidence={(dispute) => (
        <CommerceDisputeEvidenceContainer dispute={dispute} accountId={accountId} />
      )}
    />
  )
}
