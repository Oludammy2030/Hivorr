import { useEffect, useState } from "react"

import { FileText, ShieldAlert, Upload } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import { colorTokens, fontTokens } from "@hivorr/design"
import type { Engagement, MilestoneWorkflow, ServiceDispute } from "@hivorr/shared"

import { denialFrom } from "../finance/action-dialog"
import { denialFor, type DenialCopy } from "../finance/denials"
import { apiClient } from "../identity/client"
import { expectResult } from "../hire/result"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  SectionHeader,
  SelectField,
  StatusFor,
  TextAreaField,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "../hire/ui"
import { AccentButton, sha256Hex, type ContractRole } from "./ui"

const DISPUTABLE_STATUSES: readonly MilestoneWorkflow["status"][] = [
  "FUNDED",
  "SUBMITTED",
  "REVISION_REQUESTED",
  "APPROVED",
  "REJECTED",
]

interface DisputeEvidenceItem {
  readonly evidenceId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly scanState: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

function DisputeEvidenceCard({
  role,
  dispute,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly dispute: ServiceDispute
  readonly onRefresh: () => void
}) {
  const [evidence, setEvidence] = useState<readonly DisputeEvidenceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [reloadToken, setReloadToken] = useState(0)
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [uploadBusy, setUploadBusy] = useState(false)
  const [readBusy, setReadBusy] = useState<string | undefined>()
  const resolved = dispute.resolvedAt !== null || dispute.outcome !== null

  useEffect(() => {
    let active = true
    setLoading(true)
    void (async () => {
      try {
        const result = expectResult(
          await apiClient.listServiceDisputeEvidence({ id: dispute.id }),
        ) as unknown as readonly DisputeEvidenceItem[]
        if (active) {
          setEvidence(result)
          setDenial(undefined)
        }
      } catch (error) {
        if (active) setDenial(denialFrom(error))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [dispute.id, reloadToken])

  async function uploadEvidence(file: File) {
    setUploadBusy(true)
    setDenial(undefined)
    setNotice(undefined)
    try {
      if (file.size <= 0 || file.size > 25 * 1024 * 1024) {
        setDenial(denialFor("VALIDATION_FAILED", "Choose a non-empty file no larger than 25 MiB."))
        return
      }
      const sha256 = await sha256Hex(file)
      const declared = expectResult(
        await apiClient.uploadServiceDisputeEvidence(
          { id: dispute.id },
          {
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            sha256,
          },
        ),
      ) as unknown as {
        readonly evidenceId: string
        readonly uploadUrl: string
        readonly headers: Record<string, string>
        readonly scanState: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
      }
      const response = await fetch(declared.uploadUrl, {
        method: "PUT",
        headers: declared.headers,
        body: file,
      })
      if (!response.ok) {
        setDenial(
          denialFor(
            "VALIDATION_FAILED",
            `Private dispute evidence storage refused the upload (${response.status}).`,
          ),
        )
        return
      }
      setNotice(
        "Dispute evidence uploaded. It is private to the dispute parties and scanned before reading.",
      )
      setReloadToken((token) => token + 1)
      onRefresh()
    } catch (error) {
      setDenial(denialFrom(error))
    } finally {
      setUploadBusy(false)
    }
  }

  async function openEvidence(evidenceId: string) {
    setReadBusy(evidenceId)
    setDenial(undefined)
    try {
      const read = expectResult(
        await apiClient.readServiceDisputeEvidence({ id: dispute.id, evidenceId }),
      ) as unknown as { readonly url: string }
      if (typeof window !== "undefined") {
        window.open(read.url, "_blank", "noopener,noreferrer")
      }
      setNotice("Signed read link issued by the server for this evidence.")
    } catch (error) {
      setDenial(denialFrom(error))
    } finally {
      setReadBusy(undefined)
    }
  }

  return (
    <div
      style={{
        marginTop: 12,
        paddingTop: 12,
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
        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>Dispute evidence</p>
        {!resolved ? (
          <label
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: colorTokens.body,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              cursor: uploadBusy ? "default" : "pointer",
            }}
          >
            <Upload size={13} />
            {uploadBusy ? "Uploading…" : "Upload private evidence"}
            <input
              type="file"
              disabled={uploadBusy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void uploadEvidence(file)
                event.currentTarget.value = ""
              }}
              style={{ display: "none" }}
            />
          </label>
        ) : null}
      </div>
      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 11, color: colorTokens.gray, marginTop: 8 }}>
          {notice}
        </p>
      ) : null}
      {loading ? (
        <p role="status" style={{ fontSize: 11, color: colorTokens.gray, marginTop: 8 }}>
          Loading evidence…
        </p>
      ) : evidence.length === 0 ? (
        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
          No evidence attached to this dispute yet.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
          {evidence.map((item) => (
            <div
              key={item.evidenceId}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
                background: colorTokens.surfaceSubtle,
                borderRadius: 10,
                padding: "8px 10px",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                  {item.contentType}
                </p>
                <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                  {String(item.sizeBytes)} bytes · scan {item.scanState}
                </p>
              </div>
              {item.scanState === "CLEAN" ? (
                <AccentButton
                  role={role}
                  size="sm"
                  variant="secondary"
                  disabled={readBusy === item.evidenceId}
                  onClick={() => void openEvidence(item.evidenceId)}
                >
                  {readBusy === item.evidenceId ? "Opening…" : "Open evidence"}
                </AccentButton>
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

export function DisputesPanel({
  role,
  engagement,
  milestones,
  disputes,
  loading = false,
  denial,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly engagement: Engagement
  readonly milestones: readonly MilestoneWorkflow[]
  readonly disputes?: readonly ServiceDispute[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRefresh: () => void
}) {
  const { isDesktop } = useBreakpoint()
  const queryClient = useQueryClient()
  const [openForm, setOpenForm] = useState(false)
  const [selectedMilestoneId, setSelectedMilestoneId] = useState("")
  const [reason, setReason] = useState("")
  const [openBusy, setOpenBusy] = useState(false)
  const [openDenial, setOpenDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const disputableMilestones = milestones.filter((milestone) =>
    DISPUTABLE_STATUSES.includes(milestone.status),
  )
  const canOpen = engagement.status === "ACTIVE" && disputableMilestones.length > 0

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["contracts"] })
    onRefresh()
  }

  async function openDispute() {
    setOpenBusy(true)
    setOpenDenial(undefined)
    setNotice(undefined)
    try {
      expectResult(
        await apiClient.openServiceDispute(
          { id: engagement.id },
          {
            ...(selectedMilestoneId ? { milestoneId: selectedMilestoneId } : {}),
            reason: reason.trim(),
          },
        ),
      )
      await refreshAll()
      setOpenForm(false)
      setReason("")
      setSelectedMilestoneId("")
      setNotice("Dispute opened. The dispute status and evidence are managed by the server.")
    } catch (error) {
      setOpenDenial(denialFrom(error))
    } finally {
      setOpenBusy(false)
    }
  }

  return (
    <div>
      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <SectionHeader
        title="Disputes"
        description="Party-only dispute status, private evidence and server-recorded outcomes. Control operators resolve outcomes through the existing approval spine."
        action={
          canOpen && !openForm ? (
            <AccentButton
              role={role}
              size="sm"
              variant="danger"
              onClick={() => {
                setSelectedMilestoneId(disputableMilestones[0]?.id ?? "")
                setReason("")
                setOpenDenial(undefined)
                setOpenForm(true)
              }}
              icon={<ShieldAlert size={14} />}
            >
              Open dispute
            </AccentButton>
          ) : null
        }
      />

      {!canOpen ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            icon={<ShieldAlert size={16} />}
            title="Disputes are unavailable"
          >
            {engagement.status !== "ACTIVE"
              ? "A dispute can only be opened on an active engagement."
              : "No milestone is currently in a disputable state. Funded, submitted, revision-requested, approved or rejected milestones can be disputed."}
          </InfoNote>
        </div>
      ) : null}

      {openForm ? (
        <Card style={{ marginBottom: 16 }}>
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
            <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink }}>Open a dispute</p>
            <AccentButton
              role={role}
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpenForm(false)
                setOpenDenial(undefined)
              }}
              disabled={openBusy}
            >
              Cancel
            </AccentButton>
          </div>
          {openDenial ? <DenialNotice denial={openDenial} /> : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SelectField
              label="Milestone"
              value={selectedMilestoneId}
              onChange={setSelectedMilestoneId}
              options={disputableMilestones.map((milestone) => ({
                value: milestone.id,
                label: `${milestone.sequence}. ${milestone.title}`,
              }))}
              emptyLabel="Select a milestone"
              disabled={openBusy}
            />
            <TextAreaField
              label="Reason *"
              value={reason}
              onChange={setReason}
              placeholder="Explain the issue with at least five characters."
              rows={3}
              required
              disabled={openBusy}
            />
            <div>
              <AccentButton
                role={role}
                variant="danger"
                onClick={() => void openDispute()}
                disabled={openBusy}
                icon={<ShieldAlert size={14} />}
              >
                {openBusy ? "Opening…" : "Submit dispute"}
              </AccentButton>
            </div>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
          Loading disputes…
        </p>
      ) : !disputes || disputes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} color={colorTokens.gray} />}
            title="No disputes on this contract"
            description="If a milestone issue cannot be resolved directly, a party can open a dispute while the engagement is active."
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "1fr" : "1fr",
            gap: 14,
          }}
        >
          {disputes.map((dispute) => (
            <Card key={dispute.id} padding={18}>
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
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    <StatusFor value={dispute.status} />
                    <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                      Opened {formatDateTime(dispute.createdAt)}
                    </span>
                  </div>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 700,
                      fontSize: 14,
                      color: colorTokens.ink,
                      overflowWrap: "anywhere",
                    }}
                  >
                    Dispute {dispute.id}
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                    Opened by{" "}
                    {dispute.openedByAccountId === engagement.clientAccountId
                      ? "client"
                      : "professional"}{" "}
                    · Respondent{" "}
                    {dispute.respondentAccountId === engagement.clientAccountId
                      ? "client"
                      : "professional"}
                    {dispute.milestoneId ? ` · Milestone ${dispute.milestoneId}` : ""}
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: 15,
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
                  display: "grid",
                  gridTemplateColumns: isDesktop
                    ? "repeat(4, minmax(0, 1fr))"
                    : "repeat(2, minmax(0, 1fr))",
                  gap: 8,
                  marginTop: 12,
                }}
              >
                {[
                  ["Status", dispute.status],
                  ["Outcome", dispute.outcome ?? "Not decided"],
                  [
                    "Release amount",
                    dispute.releaseAmount
                      ? moneyLabel(dispute.releaseAmount, dispute.currency)
                      : "Not recorded",
                  ],
                  [
                    "Refund amount",
                    dispute.refundAmount
                      ? moneyLabel(dispute.refundAmount, dispute.currency)
                      : "Not recorded",
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    style={{
                      background: colorTokens.surfaceSubtle,
                      borderRadius: 10,
                      padding: "8px 10px",
                      minWidth: 0,
                    }}
                  >
                    <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{label}</p>
                    <p
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: colorTokens.ink,
                        marginTop: 3,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <DisputeEvidenceCard role={role} dispute={dispute} onRefresh={onRefresh} />
            </Card>
          ))}
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <InfoNote tone="success" icon={<ShieldAlert size={16} />} title="Server-governed disputes">
          Dispute status changes and BD-D03 outcomes are decided through the control approval spine.
          Parties can read their disputes, upload private evidence and track the server-recorded
          outcome here.
        </InfoNote>
      </div>
    </div>
  )
}
