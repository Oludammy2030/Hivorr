import { BarChart2, Briefcase, CheckCircle, DollarSign, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { Pill, colorTokens } from "@hivorr/design"
import type {
  Engagement,
  ServicesEarningsView,
  ServicesWithdrawalEligibility,
} from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  PageHeader,
  SectionHeader,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProStatCard } from "./ui"

const ACTIVE_STATUSES: readonly Engagement["status"][] = ["ACTIVE", "PENDING_FUNDING", "DISPUTED"]

export interface ProAnalysisViewProps {
  readonly session: SessionResponse
  readonly earnings?: ServicesEarningsView
  readonly engagements: readonly Engagement[]
  readonly eligibility?: ServicesWithdrawalEligibility
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function ProAnalysisView({
  session,
  earnings,
  engagements,
  eligibility,
  loading = false,
  denial,
}: ProAnalysisViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const ownEngagements = engagements.filter(
    (engagement) => engagement.professionalAccountId === session.accountId,
  )
  const activeCount = ownEngagements.filter((engagement) =>
    ACTIVE_STATUSES.includes(engagement.status),
  ).length
  const completedCount = ownEngagements.filter(
    (engagement) => engagement.status === "COMPLETED",
  ).length
  const entryCount = earnings ? earnings.entries.length : undefined

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Professional services"
        title="Earnings Analysis"
        description="Recognised earnings from completed, paid professional work only. Figures are returned by the server per released milestone."
        tone="success"
        action={
          <LinkButton to="/earn/services/earnings" tone="success" variant="secondary">
            Back to Earnings
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <ProStatCard
          label="Gross earnings"
          value={
            earnings ? moneyLabel(earnings.summary.gross, earnings.summary.currency) : "Not loaded"
          }
          icon={<DollarSign size={18} />}
          tone="success"
        />
        <ProStatCard
          label="Platform fee"
          value={
            earnings ? moneyLabel(earnings.summary.fee, earnings.summary.currency) : "Not loaded"
          }
          icon={<BarChart2 size={18} />}
          tone="brand"
        />
        <ProStatCard
          label="Net earnings"
          value={
            earnings ? moneyLabel(earnings.summary.net, earnings.summary.currency) : "Not loaded"
          }
          icon={<Wallet size={18} />}
          tone="success"
        />
        <ProStatCard
          label="Recognised entries"
          value={entryCount === undefined ? "Not loaded" : String(entryCount)}
          sub={earnings ? `Currency: ${earnings.summary.currency}` : undefined}
          icon={<CheckCircle size={18} />}
          tone="attention"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.25fr 0.75fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Recognised job breakdown"
            description="Each row is a server-recorded milestone earnings entry"
          />
          {loading ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
              Loading earnings…
            </p>
          ) : !earnings || earnings.entries.length === 0 ? (
            <EmptyState
              icon={<BarChart2 size={22} color={colorTokens.success} />}
              title="No recognised earnings yet"
              description="Released milestones appear here with the server's gross, fee and net amounts."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {earnings.entries.map((entry, index) => (
                <div
                  key={entry.id}
                  style={{
                    padding: "12px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      flexWrap: "wrap",
                      alignItems: "flex-start",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        Engagement {entry.engagementId}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                        {entry.milestoneId ? `Milestone ${entry.milestoneId} · ` : ""}
                        {formatDateTime(entry.occurredAt)}
                      </p>
                    </div>
                    <Pill tone="success">Recorded</Pill>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: 8,
                      marginTop: 10,
                    }}
                  >
                    {[
                      ["Gross", entry.gross],
                      ["Fee", entry.fee],
                      ["Net", entry.net],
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
                            fontSize: 12,
                            fontWeight: 700,
                            color: label === "Net" ? colorTokens.success : colorTokens.ink,
                            marginTop: 3,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={moneyLabel(value ?? "", entry.currency)}
                        >
                          {moneyLabel(value ?? "", entry.currency)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Work status" />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Active jobs</span>
                <strong style={{ fontSize: 12, color: colorTokens.ink }}>{activeCount}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Completed jobs</span>
                <strong style={{ fontSize: 12, color: colorTokens.ink }}>{completedCount}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Currency</span>
                <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                  {earnings?.summary.currency ?? "Not loaded"}
                </strong>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: 12, color: colorTokens.gray }}>
                  Withdrawal eligibility
                </span>
                {eligibility ? (
                  <Pill tone={eligibility.eligible ? "success" : "attention"}>
                    {eligibility.eligible ? "Eligible" : "Not eligible"}
                  </Pill>
                ) : (
                  <span style={{ fontSize: 12, color: colorTokens.mutedText }}>Not loaded</span>
                )}
              </div>
              {eligibility?.reasonCode ? (
                <p style={{ fontSize: 11, color: colorTokens.attention, fontWeight: 700 }}>
                  Reason: {eligibility.reasonCode}
                </p>
              ) : null}
            </div>
            <div style={{ marginTop: 12 }}>
              <Link
                to="/earn/services/jobs"
                style={{
                  color: colorTokens.success,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                View My Jobs
              </Link>
            </div>
          </Card>

          <Card>
            <SectionHeader title="About this analysis" />
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6 }}>
              This view renders the server's per-entry gross, fee and net values and the server's
              withdrawal eligibility projection. Period trends and averages are not computed in the
              browser; quotations, applications and uncompleted jobs are excluded from recognised
              earnings by the server.
            </p>
          </Card>

          <InfoNote tone="success" icon={<Briefcase size={16} />} title="No client calculation">
            Every amount shown here is copied from a server response. No totals, averages or
            percentages are calculated in the client.
          </InfoNote>
        </div>
      </div>
    </div>
  )
}

function ProAnalysisContainer({ session }: { readonly session: SessionResponse }) {
  const earningsQuery = useQuery({
    queryKey: ["pro", "earnings"],
    queryFn: async () =>
      expectResult(await apiClient.getServicesEarnings()) as unknown as ServicesEarningsView,
  })
  const engagementsQuery = useQuery({
    queryKey: ["pro", "engagements"],
    queryFn: async () =>
      expectResult(await apiClient.listMyEngagements()) as unknown as readonly Engagement[],
  })
  const eligibilityQuery = useQuery({
    queryKey: ["pro", "withdrawal-eligibility"],
    queryFn: async () =>
      expectResult(
        await apiClient.getServicesWithdrawalEligibility(),
      ) as unknown as ServicesWithdrawalEligibility,
  })

  const error = earningsQuery.error ?? engagementsQuery.error ?? eligibilityQuery.error

  return (
    <ProAnalysisView
      session={session}
      earnings={earningsQuery.data}
      engagements={engagementsQuery.data ?? []}
      eligibility={eligibilityQuery.data}
      loading={earningsQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
    />
  )
}

export function ProAnalysisScreen() {
  return (
    <ProfessionalScreen active="pro-analysis">
      {(session) => <ProAnalysisContainer session={session} />}
    </ProfessionalScreen>
  )
}
