import { useState } from "react"

import { CalendarDays, FileText, MessageCircle, XCircle } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens } from "@hivorr/design"
import type { Engagement } from "@hivorr/shared"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import {
  Card,
  InfoNote,
  LinkButton,
  SectionHeader,
  StatusFor,
  formatDate,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { AccentButton, RolePill, messagesPath, type ContractRole } from "./ui"

export function ContractOverviewPanel({
  role,
  session,
  engagement,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly session: SessionResponse
  readonly engagement: Engagement
  readonly onRefresh: () => void
}) {
  const { isDesktop } = useBreakpoint()
  const queryClient = useQueryClient()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelDenial, setCancelDenial] = useState<DenialCopy | undefined>()
  const canCancel = engagement.status === "PENDING_FUNDING"
  const isParticipant =
    session.accountId === engagement.clientAccountId ||
    session.accountId === engagement.professionalAccountId

  async function confirmCancel() {
    setCancelBusy(true)
    setCancelDenial(undefined)
    try {
      expectResult(await apiClient.cancelEngagement({ id: engagement.id }))
      await queryClient.invalidateQueries({ queryKey: ["contracts"] })
      setCancelOpen(false)
      onRefresh()
    } catch (error) {
      setCancelDenial(denialFrom(error))
    } finally {
      setCancelBusy(false)
    }
  }

  return (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 320px" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card>
            <SectionHeader
              title="Contract terms"
              description="The immutable terms snapshot recorded when the engagement was created"
              action={<StatusFor value={engagement.status} />}
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
                gap: 12,
                marginBottom: 14,
              }}
            >
              {[
                ["Total amount", moneyLabel(engagement.totalAmount, engagement.currency)],
                ["Release arrangement", engagement.releaseArrangement],
                ["Terms reference", `${engagement.termsReference} · v${engagement.termsVersion}`],
                ["Created", formatDate(engagement.createdAt)],
                [
                  "Completed",
                  engagement.completedAt ? formatDateTime(engagement.completedAt) : "Not completed",
                ],
                ["Your role", role === "client" ? "Client" : "Professional"],
              ].map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    background: colorTokens.surfaceSubtle,
                    borderRadius: 12,
                    padding: 12,
                    minWidth: 0,
                  }}
                >
                  <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: colorTokens.ink,
                      marginTop: 4,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </div>
            <p
              style={{
                fontSize: 13,
                color: colorTokens.bodySoft,
                lineHeight: 1.6,
              }}
            >
              {engagement.termsSnapshot.description}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
              <LinkButton
                to={messagesPath(role, engagement.id)}
                tone={role === "professional" ? "success" : "brand"}
                icon={<MessageCircle size={14} />}
              >
                Open Messages
              </LinkButton>
              <RolePill role={role} />
            </div>
          </Card>

          <Card>
            <SectionHeader
              title="Milestone schedule"
              description="Contract schedule from the immutable terms snapshot; live milestone state is in the Milestones tab"
              action={<CalendarDays size={18} color={colorTokens.gray} />}
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              {engagement.termsSnapshot.milestones.map((milestone, index) => (
                <div
                  key={milestone.sequence}
                  style={{
                    padding: "12px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                    <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                      {milestone.sequence}. {milestone.title}
                    </p>
                    {milestone.description ? (
                      <p
                        style={{
                          fontSize: 12,
                          color: colorTokens.gray,
                          lineHeight: 1.55,
                          marginTop: 4,
                        }}
                      >
                        {milestone.description}
                      </p>
                    ) : null}
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                      Due {milestone.dueAt ? formatDate(milestone.dueAt) : "not specified"}
                    </p>
                  </div>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: 13,
                      color: colorTokens.ink,
                      flexShrink: 0,
                    }}
                  >
                    {moneyLabel(milestone.amount, milestone.currency)}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Contract actions" />
            {canCancel && isParticipant ? (
              <>
                <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6 }}>
                  This engagement has not been funded. Either participant may cancel it before
                  funding; the server records the transition.
                </p>
                <div style={{ marginTop: 12 }}>
                  <AccentButton
                    role={role}
                    variant="danger"
                    onClick={() => {
                      setCancelDenial(undefined)
                      setCancelOpen(true)
                    }}
                    icon={<XCircle size={14} />}
                  >
                    Cancel engagement
                  </AccentButton>
                </div>
              </>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6 }}>
                {engagement.status === "CANCELLED"
                  ? "This engagement is cancelled. Its records remain available for review."
                  : "Cancellation is only available before a milestone is funded. Funded work continues through milestones and the dispute process."}
              </p>
            )}
          </Card>

          <Card>
            <SectionHeader title="Parties" />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Client account</p>
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: colorTokens.ink,
                    marginTop: 2,
                    overflowWrap: "anywhere",
                  }}
                >
                  {engagement.clientAccountId}
                </p>
              </div>
              <div>
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Professional account</p>
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: colorTokens.ink,
                    marginTop: 2,
                    overflowWrap: "anywhere",
                  }}
                >
                  {engagement.professionalAccountId}
                </p>
              </div>
            </div>
          </Card>

          <InfoNote tone="success" icon={<FileText size={16} />} title="Server authority">
            Funding, release, milestone decisions, appointments, reviews and disputes are checked by
            the server against the contract state and your capabilities. This screen renders
            server-returned values and never computes fees, release eligibility or balances.
          </InfoNote>
        </div>
      </div>

      {cancelOpen ? (
        <FinancialActionDialog
          eyebrow="Contract"
          title={`Cancel "${engagement.title}"?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                Cancelling is only available before any milestone is funded. The server will move
                this engagement to Cancelled.
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                {engagement.termsReference} ·{" "}
                {moneyLabel(engagement.totalAmount, engagement.currency)}
              </p>
            </div>
          }
          confirmLabel="Cancel engagement"
          busyLabel="Cancelling…"
          busy={cancelBusy}
          denial={cancelDenial}
          onConfirm={() => void confirmCancel()}
          onClose={() => {
            if (cancelBusy) return
            setCancelOpen(false)
            setCancelDenial(undefined)
          }}
        />
      ) : null}
    </div>
  )
}
