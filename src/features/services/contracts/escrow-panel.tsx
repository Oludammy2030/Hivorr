import { useState } from "react"

import { ArrowUpFromLine, Lock, Wallet } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens } from "@hivorr/design"
import type { Engagement, EscrowStatement, MilestoneWorkflow } from "@hivorr/shared"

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
  SectionHeader,
  StatusFor,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { AccentButton, releaseReasonLabel, type ContractRole } from "./ui"

type EscrowAction = {
  readonly kind: "fund" | "release"
  readonly milestone: MilestoneWorkflow
}

export function EscrowPanel({
  role,
  session,
  engagement,
  milestones,
  escrow,
  loading = false,
  denial,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly session: SessionResponse
  readonly engagement: Engagement
  readonly milestones: readonly MilestoneWorkflow[]
  readonly escrow?: EscrowStatement
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRefresh: () => void
}) {
  const { isDesktop } = useBreakpoint()
  const queryClient = useQueryClient()
  const [pendingAction, setPendingAction] = useState<EscrowAction | undefined>()
  const [actionBusy, setActionBusy] = useState(false)
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const fundCapability = session.capabilities.includes("services.engagement.fund")
  const hireState = session.activities.find((activity) => activity.id === "services.hire")?.state
  const canFundState = engagement.status === "PENDING_FUNDING" || engagement.status === "ACTIVE"
  const fundableMilestones = milestones.filter(
    (milestone) => milestone.status === "PENDING_FUNDING",
  )
  const fundingBlockedReason = !canFundState
    ? "The engagement cannot be funded in its current state."
    : !fundCapability
      ? hireState !== "ACTIVE"
        ? denialFor("ACTIVITY_INACTIVE").explanation
        : session.kycTier === "tier_0"
          ? denialFor("KYC_REQUIRED").explanation
          : denialFor("FORBIDDEN").explanation
      : undefined

  async function confirmAction() {
    if (!pendingAction) return
    setActionBusy(true)
    setActionDenial(undefined)
    setNotice(undefined)
    try {
      const headers = { "Idempotency-Key": crypto.randomUUID() }
      if (pendingAction.kind === "fund") {
        expectResult(
          await apiClient.fundEngagement(
            { id: engagement.id },
            { milestoneId: pendingAction.milestone.id },
            headers,
          ),
        )
        setNotice("Milestone funded. The server updated escrow and the contract state.")
      } else {
        expectResult(
          await apiClient.releaseMilestone(
            { id: engagement.id, milestoneId: pendingAction.milestone.id },
            {},
            headers,
          ),
        )
        setNotice("Milestone released. The server posted the ledger entries and fee split.")
      }
      await queryClient.invalidateQueries({ queryKey: ["contracts"] })
      setPendingAction(undefined)
      onRefresh()
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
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

      {role === "client" && fundableMilestones.length > 0 && fundingBlockedReason ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Funding is not available on this account"
            icon={<Lock size={17} />}
          >
            {fundingBlockedReason}{" "}
            <LinkButton
              to={hireState !== "ACTIVE" ? "/activities" : "/verification"}
              size="sm"
              variant="secondary"
              tone="brand"
            >
              {hireState !== "ACTIVE" ? "Manage activities" : "Open verification"}
            </LinkButton>
          </InfoNote>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 340px" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Escrow statement"
            description="Server-derived statement from ledger postings; amounts are rendered verbatim"
            action={<Wallet size={18} color={colorTokens.gray} />}
          />
          {loading ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
              Loading escrow statement…
            </p>
          ) : !escrow ? (
            <EmptyState
              icon={<Wallet size={22} color={colorTokens.gray} />}
              title="Escrow statement not loaded"
              description="The server returns the escrow position for this engagement once it is available."
            />
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                {[
                  ["Escrow in", escrow.escrowIn],
                  ["Held", escrow.held],
                  ["Released", escrow.released],
                  ["Refunded", escrow.refunded],
                  ["Platform fee", escrow.platformFee],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    style={{
                      background: colorTokens.surfaceSubtle,
                      borderRadius: 12,
                      padding: 10,
                      minWidth: 0,
                    }}
                  >
                    <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{label}</p>
                    <p
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 800,
                        fontSize: 12,
                        color: colorTokens.ink,
                        marginTop: 4,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={moneyLabel(value, escrow.currency)}
                    >
                      {moneyLabel(value, escrow.currency)}
                    </p>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                {escrow.milestones.map((row, index) => (
                  <div
                    key={row.milestoneId}
                    style={{
                      padding: "11px 0",
                      borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "flex-start",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          {row.sequence}. {row.title}
                        </p>
                        <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                          {row.milestoneStatus}
                          {row.escrowState ? ` · escrow ${row.escrowState}` : ""}
                          {row.releasedAt ? ` · released ${formatDateTime(row.releasedAt)}` : ""}
                        </p>
                      </div>
                      <StatusFor value={row.milestoneStatus} />
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                        gap: 6,
                        marginTop: 8,
                      }}
                    >
                      {[
                        ["Amount", row.amount],
                        ["Held", row.held],
                        ["Released", row.released],
                        ["Refunded", row.refunded],
                      ].map(([label, value]) => (
                        <div key={label} style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 9, color: colorTokens.mutedText }}>{label}</p>
                          <p
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: colorTokens.ink,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={moneyLabel(value ?? "", row.currency)}
                          >
                            {moneyLabel(value ?? "", row.currency)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Funding and release" />
            {milestones.length === 0 ? (
              <p style={{ fontSize: 12, color: colorTokens.gray }}>
                No milestones on this contract.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {milestones.map((milestone) => {
                  const isClient = role === "client"
                  const canFund =
                    isClient &&
                    canFundState &&
                    fundCapability &&
                    milestone.status === "PENDING_FUNDING"
                  const canRelease = isClient && milestone.releaseEligibility.eligible
                  return (
                    <div
                      key={milestone.id}
                      style={{
                        border: `1px solid ${colorTokens.border}`,
                        borderRadius: 12,
                        padding: 12,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                          alignItems: "flex-start",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {milestone.sequence}. {milestone.title}
                          </p>
                          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                            {moneyLabel(milestone.amount, milestone.currency)}
                          </p>
                        </div>
                        <StatusFor value={milestone.status} />
                      </div>
                      {!milestone.releaseEligibility.eligible ? (
                        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                          Release: {releaseReasonLabel(milestone.releaseEligibility.reasonCode)}
                        </p>
                      ) : (
                        <p
                          style={{
                            fontSize: 11,
                            color: colorTokens.success,
                            marginTop: 8,
                            fontWeight: 700,
                          }}
                        >
                          Release eligible:{" "}
                          {releaseReasonLabel(milestone.releaseEligibility.reasonCode)}
                        </p>
                      )}
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                        {canFund ? (
                          <AccentButton
                            role={role}
                            size="sm"
                            onClick={() => {
                              setActionDenial(undefined)
                              setPendingAction({ kind: "fund", milestone })
                            }}
                            icon={<ArrowUpFromLine size={12} />}
                          >
                            Fund milestone
                          </AccentButton>
                        ) : null}
                        {canRelease ? (
                          <AccentButton
                            role={role}
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setActionDenial(undefined)
                              setPendingAction({ kind: "release", milestone })
                            }}
                          >
                            Release milestone
                          </AccentButton>
                        ) : null}
                      </div>
                      {!isClient ? (
                        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                          Only the engagement client can fund or release milestones.
                        </p>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <InfoNote
            tone="success"
            icon={<Lock size={16} />}
            title="Server-controlled money movement"
          >
            Funding and release use the approved financial-action dialog. Amounts, fee splits,
            balances and release eligibility come from the server; no figure is calculated here.
          </InfoNote>
        </div>
      </div>

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="Escrow"
          title={
            pendingAction.kind === "fund"
              ? `Fund "${pendingAction.milestone.title}"?`
              : `Release "${pendingAction.milestone.title}"?`
          }
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {pendingAction.kind === "fund"
                  ? "The server will move the milestone amount from your available shared wallet into escrow. The amount and fee rules are server-owned."
                  : "Releasing settles this milestone under BD-D03. The server computes the fee split and posts the ledger entries."}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                {moneyLabel(pendingAction.milestone.amount, pendingAction.milestone.currency)}
              </p>
            </div>
          }
          confirmLabel={pendingAction.kind === "fund" ? "Fund milestone" : "Release milestone"}
          busyLabel="Working…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={() => void confirmAction()}
          onClose={() => {
            if (actionBusy) return
            setPendingAction(undefined)
            setActionDenial(undefined)
          }}
        />
      ) : null}
    </div>
  )
}
