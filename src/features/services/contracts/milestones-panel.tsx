import { useState } from "react"

import { CheckCircle, FileText, Upload, XCircle } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens } from "@hivorr/design"
import type { Engagement, MilestoneWorkflow } from "@hivorr/shared"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import { denialFor, type DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  StatusFor,
  TextAreaField,
  formatDate,
  formatDateTime,
  moneyLabel,
} from "@hivorr/design"
import { AccentButton, releaseReasonLabel, sha256Hex, type ContractRole } from "./ui"

type DecisionForm = {
  readonly milestone: MilestoneWorkflow
  readonly decision: "reject" | "request_revision"
}

type UploadedEvidence = {
  readonly evidenceId: string
  readonly fileName: string
  readonly contentType: string
  readonly scanState: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

export function MilestonesPanel({
  role,
  session,
  engagement,
  milestones,
  loading = false,
  denial,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly session: SessionResponse
  readonly engagement: Engagement
  readonly milestones: readonly MilestoneWorkflow[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRefresh: () => void
}) {
  const queryClient = useQueryClient()
  const [deliverMilestoneId, setDeliverMilestoneId] = useState<string | undefined>()
  const [deliveryDescription, setDeliveryDescription] = useState("")
  const [evidenceItems, setEvidenceItems] = useState<readonly UploadedEvidence[]>([])
  const [evidenceBusy, setEvidenceBusy] = useState(false)
  const [evidenceDenial, setEvidenceDenial] = useState<DenialCopy | undefined>()
  const [evidenceNotice, setEvidenceNotice] = useState<string | undefined>()
  const [deliveryBusy, setDeliveryBusy] = useState(false)
  const [deliveryDenial, setDeliveryDenial] = useState<DenialCopy | undefined>()
  const [deliveryNotice, setDeliveryNotice] = useState<string | undefined>()
  const [approveTarget, setApproveTarget] = useState<MilestoneWorkflow | undefined>()
  const [approveBusy, setApproveBusy] = useState(false)
  const [approveDenial, setApproveDenial] = useState<DenialCopy | undefined>()
  const [decisionForm, setDecisionForm] = useState<DecisionForm | undefined>()
  const [decisionReason, setDecisionReason] = useState("")
  const [decisionBusy, setDecisionBusy] = useState(false)
  const [decisionDenial, setDecisionDenial] = useState<DenialCopy | undefined>()
  const [decisionNotice, setDecisionNotice] = useState<string | undefined>()

  const canDeliver =
    role === "professional" &&
    engagement.status === "ACTIVE" &&
    session.capabilities.includes("services.engagement.deliver")
  const canDecide = role === "client" && engagement.status === "ACTIVE"
  const canUploadEvidence = role === "professional"

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["contracts"] })
    onRefresh()
  }

  function startDeliverable(milestone: MilestoneWorkflow) {
    setDeliverMilestoneId(milestone.id)
    setDeliveryDescription("")
    setEvidenceItems([])
    setEvidenceDenial(undefined)
    setEvidenceNotice(undefined)
    setDeliveryDenial(undefined)
    setDeliveryNotice(undefined)
  }

  async function uploadEvidence(file: File) {
    setEvidenceBusy(true)
    setEvidenceDenial(undefined)
    setEvidenceNotice(undefined)
    try {
      if (file.size <= 0 || file.size > 25 * 1024 * 1024) {
        setEvidenceDenial(
          denialFor("VALIDATION_FAILED", "Choose a non-empty file no larger than 25 MiB."),
        )
        return
      }
      const sha256 = await sha256Hex(file)
      const declared = expectResult(
        await apiClient.uploadServiceEvidence(
          { id: engagement.id },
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
        setEvidenceDenial(
          denialFor(
            "VALIDATION_FAILED",
            `Private evidence storage refused the upload (${response.status}).`,
          ),
        )
        return
      }
      setEvidenceItems((items) => [
        ...items,
        {
          evidenceId: declared.evidenceId,
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
          scanState: declared.scanState,
        },
      ])
      setEvidenceNotice(
        declared.scanState === "CLEAN"
          ? "Evidence uploaded and scanned clean."
          : "Evidence uploaded. It must be scanned clean before it can be attached to a submission.",
      )
    } catch (error) {
      setEvidenceDenial(denialFrom(error))
    } finally {
      setEvidenceBusy(false)
    }
  }

  async function checkEvidence(evidenceId: string) {
    setEvidenceBusy(true)
    setEvidenceDenial(undefined)
    try {
      expectResult(await apiClient.readServiceEvidence({ id: engagement.id, evidenceId }))
      setEvidenceItems((items) =>
        items.map((item) =>
          item.evidenceId === evidenceId ? { ...item, scanState: "CLEAN" } : item,
        ),
      )
      setEvidenceNotice("Evidence is clean and can be attached to the submission.")
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "CONFLICT") {
        setEvidenceNotice("Evidence is still awaiting its scan. Check again shortly.")
      } else {
        setEvidenceDenial(denialFrom(error))
      }
    } finally {
      setEvidenceBusy(false)
    }
  }

  async function submitDeliverable(milestone: MilestoneWorkflow) {
    const description = deliveryDescription.trim()
    if (!description) {
      setDeliveryDenial(
        denialFor("VALIDATION_FAILED", "Describe the deliverable before submitting."),
      )
      return
    }
    setDeliveryBusy(true)
    setDeliveryDenial(undefined)
    setDeliveryNotice(undefined)
    try {
      const cleanEvidenceIds = evidenceItems
        .filter((item) => item.scanState === "CLEAN")
        .map((item) => item.evidenceId)
      expectResult(
        await apiClient.submitDeliverable(
          { id: engagement.id, milestoneId: milestone.id },
          { description, evidenceIds: cleanEvidenceIds },
        ),
      )
      await refreshAll()
      setDeliverMilestoneId(undefined)
      setDeliveryDescription("")
      setEvidenceItems([])
      setEvidenceNotice(undefined)
      setDeliveryNotice("Deliverable submitted for client review.")
    } catch (error) {
      setDeliveryDenial(denialFrom(error))
    } finally {
      setDeliveryBusy(false)
    }
  }

  async function confirmApprove() {
    if (!approveTarget) return
    setApproveBusy(true)
    setApproveDenial(undefined)
    try {
      expectResult(
        await apiClient.decideMilestone(
          { id: engagement.id, milestoneId: approveTarget.id },
          { decision: "approve" },
        ),
      )
      await refreshAll()
      setApproveTarget(undefined)
      setDecisionNotice("Milestone approved. Release eligibility is evaluated by the server.")
    } catch (error) {
      setApproveDenial(denialFrom(error))
    } finally {
      setApproveBusy(false)
    }
  }

  async function confirmDecision() {
    if (!decisionForm) return
    const reason = decisionReason.trim()
    setDecisionBusy(true)
    setDecisionDenial(undefined)
    try {
      expectResult(
        await apiClient.decideMilestone(
          { id: engagement.id, milestoneId: decisionForm.milestone.id },
          {
            decision: decisionForm.decision,
            ...(reason.length > 0 ? { reason } : {}),
          },
        ),
      )
      await refreshAll()
      setDecisionForm(undefined)
      setDecisionReason("")
      setDecisionNotice(
        decisionForm.decision === "reject"
          ? "Deliverable rejected."
          : "Revision requested from the professional.",
      )
    } catch (error) {
      setDecisionDenial(denialFrom(error))
    } finally {
      setDecisionBusy(false)
    }
  }

  return (
    <div>
      {denial ? <DenialNotice denial={denial} /> : null}
      {deliveryNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {deliveryNotice}
        </p>
      ) : null}
      {decisionNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {decisionNotice}
        </p>
      ) : null}

      {role === "professional" &&
      engagement.status === "ACTIVE" &&
      !canDeliver &&
      milestones.some((m) => m.status === "FUNDED" || m.status === "REVISION_REQUESTED") ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Verification needed to submit deliverables"
            icon={<FileText size={17} />}
          >
            Submitting a deliverable requires active Offer services and approved identity and trade
            verification.{" "}
            <LinkButton to="/verification" size="sm" variant="secondary" tone="success">
              Open verification
            </LinkButton>
          </InfoNote>
        </div>
      ) : null}

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
          Loading milestones…
        </p>
      ) : milestones.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} color={colorTokens.gray} />}
            title="No milestones on this contract"
            description="Milestones are created from the contract terms and appear here with their server state."
          />
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {milestones.map((milestone) => {
            const deliverableOpen = deliverMilestoneId === milestone.id
            const canSubmit =
              canDeliver &&
              (milestone.status === "FUNDED" || milestone.status === "REVISION_REQUESTED")
            const canReview = canDecide && milestone.status === "SUBMITTED"
            return (
              <Card key={milestone.id} padding={18}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                      <StatusFor value={milestone.status} />
                      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        Milestone {milestone.sequence}
                      </span>
                    </div>
                    <h3
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 700,
                        fontSize: 15,
                        color: colorTokens.ink,
                        lineHeight: 1.3,
                      }}
                    >
                      {milestone.title}
                    </h3>
                    {milestone.description ? (
                      <p
                        style={{
                          fontSize: 12,
                          color: colorTokens.gray,
                          lineHeight: 1.55,
                          marginTop: 5,
                        }}
                      >
                        {milestone.description}
                      </p>
                    ) : null}
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 6 }}>
                      Due {milestone.dueAt ? formatDate(milestone.dueAt) : "not specified"}
                      {milestone.submittedAt
                        ? ` · Submitted ${formatDateTime(milestone.submittedAt)}`
                        : ""}
                      {milestone.releasedAt
                        ? ` · Released ${formatDateTime(milestone.releasedAt)}`
                        : ""}
                    </p>
                  </div>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: 15,
                      color: colorTokens.ink,
                      flexShrink: 0,
                    }}
                  >
                    {moneyLabel(milestone.amount, milestone.currency)}
                  </p>
                </div>

                <div
                  style={{
                    marginTop: 12,
                    background: colorTokens.surfaceSubtle,
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: 12,
                    color: colorTokens.bodySoft,
                  }}
                >
                  Release eligibility:{" "}
                  <strong style={{ color: colorTokens.ink }}>
                    {milestone.releaseEligibility.eligible
                      ? "Eligible"
                      : releaseReasonLabel(milestone.releaseEligibility.reasonCode)}
                  </strong>
                  {milestone.releaseEligibility.autoReleaseAt
                    ? ` · Auto-release ${formatDateTime(milestone.releaseEligibility.autoReleaseAt)}`
                    : ""}
                </div>

                {milestone.deliverables.length > 0 ? (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.mutedText }}>
                      DELIVERABLES
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
                      {milestone.deliverables.map((deliverable) => (
                        <div
                          key={deliverable.id}
                          style={{
                            border: `1px solid ${colorTokens.border}`,
                            borderRadius: 12,
                            padding: 10,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <StatusFor value={deliverable.status} />
                            <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
                              {formatDateTime(deliverable.submittedAt)}
                            </span>
                          </div>
                          <p
                            style={{
                              fontSize: 12,
                              color: colorTokens.bodySoft,
                              lineHeight: 1.55,
                              marginTop: 6,
                              whiteSpace: "pre-wrap",
                            }}
                          >
                            {deliverable.description}
                          </p>
                          {deliverable.evidence.length > 0 ? (
                            <div
                              style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}
                            >
                              {deliverable.evidence.map((evidence) => (
                                <span
                                  key={evidence.evidenceId}
                                  style={{
                                    fontSize: 10,
                                    color: colorTokens.gray,
                                    background: colorTokens.surfaceSubtle,
                                    borderRadius: 8,
                                    padding: "4px 8px",
                                  }}
                                >
                                  {evidence.contentType} · {evidence.scanState}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {canSubmit && !deliverableOpen ? (
                  <div style={{ marginTop: 12 }}>
                    <AccentButton
                      role={role}
                      size="sm"
                      onClick={() => startDeliverable(milestone)}
                      icon={<Upload size={13} />}
                    >
                      Submit deliverable
                    </AccentButton>
                  </div>
                ) : null}

                {canReview && !decisionForm && !approveTarget ? (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <AccentButton
                      role={role}
                      size="sm"
                      onClick={() => {
                        setApproveDenial(undefined)
                        setApproveTarget(milestone)
                      }}
                      icon={<CheckCircle size={13} />}
                    >
                      Approve
                    </AccentButton>
                    <AccentButton
                      role={role}
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDecisionDenial(undefined)
                        setDecisionReason("")
                        setDecisionForm({ milestone, decision: "request_revision" })
                      }}
                    >
                      Request revision
                    </AccentButton>
                    <AccentButton
                      role={role}
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setDecisionDenial(undefined)
                        setDecisionReason("")
                        setDecisionForm({ milestone, decision: "reject" })
                      }}
                      icon={<XCircle size={13} />}
                    >
                      Reject
                    </AccentButton>
                  </div>
                ) : null}

                {deliverableOpen ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: `1px solid ${colorTokens.border}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      Submit deliverable
                    </p>
                    {deliveryDenial ? <DenialNotice denial={deliveryDenial} /> : null}
                    <TextAreaField
                      label="Deliverable description *"
                      value={deliveryDescription}
                      onChange={setDeliveryDescription}
                      placeholder="Describe what was delivered and how it meets the milestone."
                      rows={4}
                      required
                      disabled={deliveryBusy}
                    />
                    {canUploadEvidence ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <label style={{ fontSize: 13, fontWeight: 600, color: colorTokens.body }}>
                          Private delivery evidence (optional)
                        </label>
                        <input
                          type="file"
                          disabled={evidenceBusy || deliveryBusy}
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            if (file) void uploadEvidence(file)
                            event.currentTarget.value = ""
                          }}
                          style={{
                            fontSize: 12,
                            color: colorTokens.body,
                            background: colorTokens.surfaceSubtle,
                            borderRadius: 12,
                            padding: "10px 12px",
                            border: "1.5px solid transparent",
                            width: "100%",
                            boxSizing: "border-box",
                          }}
                        />
                        <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                          Files upload privately through a signed URL and are scanned before they
                          can be attached. Evidence is visible only to the contract parties.
                        </p>
                        {evidenceDenial ? <DenialNotice denial={evidenceDenial} /> : null}
                        {evidenceNotice ? (
                          <p role="status" style={{ fontSize: 11, color: colorTokens.gray }}>
                            {evidenceNotice}
                          </p>
                        ) : null}
                        {evidenceItems.length > 0 ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {evidenceItems.map((item) => (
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
                                <span style={{ fontSize: 11, color: colorTokens.ink }}>
                                  {item.fileName} · {item.scanState}
                                </span>
                                {item.scanState === "PENDING" ? (
                                  <AccentButton
                                    role={role}
                                    size="sm"
                                    variant="secondary"
                                    disabled={evidenceBusy}
                                    onClick={() => void checkEvidence(item.evidenceId)}
                                  >
                                    Check scan
                                  </AccentButton>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <AccentButton
                        role={role}
                        onClick={() => void submitDeliverable(milestone)}
                        disabled={deliveryBusy}
                        icon={<Upload size={14} />}
                      >
                        {deliveryBusy ? "Submitting…" : "Submit deliverable"}
                      </AccentButton>
                      <AccentButton
                        role={role}
                        variant="ghost"
                        onClick={() => setDeliverMilestoneId(undefined)}
                        disabled={deliveryBusy}
                      >
                        Cancel
                      </AccentButton>
                    </div>
                  </div>
                ) : null}

                {decisionForm?.milestone.id === milestone.id ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: `1px solid ${colorTokens.border}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {decisionForm.decision === "reject"
                        ? "Reject deliverable"
                        : "Request a revision"}
                    </p>
                    {decisionDenial ? <DenialNotice denial={decisionDenial} /> : null}
                    <TextAreaField
                      label="Reason (optional)"
                      value={decisionReason}
                      onChange={setDecisionReason}
                      placeholder="Tell the professional what needs attention."
                      rows={3}
                      disabled={decisionBusy}
                    />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <AccentButton
                        role={role}
                        variant={decisionForm.decision === "reject" ? "danger" : "primary"}
                        onClick={() => void confirmDecision()}
                        disabled={decisionBusy}
                      >
                        {decisionBusy
                          ? "Working…"
                          : decisionForm.decision === "reject"
                            ? "Reject deliverable"
                            : "Request revision"}
                      </AccentButton>
                      <AccentButton
                        role={role}
                        variant="ghost"
                        onClick={() => {
                          setDecisionForm(undefined)
                          setDecisionReason("")
                          setDecisionDenial(undefined)
                        }}
                        disabled={decisionBusy}
                      >
                        Cancel
                      </AccentButton>
                    </div>
                  </div>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}

      {approveTarget ? (
        <FinancialActionDialog
          eyebrow="Milestones"
          title={`Approve "${approveTarget.title}"?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                Approving accepts the submitted deliverable. Release eligibility is evaluated by the
                server under BD-D03; release execution remains a separate server action.
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                {moneyLabel(approveTarget.amount, approveTarget.currency)}
              </p>
            </div>
          }
          confirmLabel="Approve milestone"
          busyLabel="Approving…"
          busy={approveBusy}
          denial={approveDenial}
          onConfirm={() => void confirmApprove()}
          onClose={() => {
            if (approveBusy) return
            setApproveTarget(undefined)
            setApproveDenial(undefined)
          }}
        />
      ) : null}
    </div>
  )
}
