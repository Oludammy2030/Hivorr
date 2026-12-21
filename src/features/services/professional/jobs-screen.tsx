import { useState } from "react"

import { Briefcase, FileText, MessageCircle, Search } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens } from "@hivorr/design"
import type { Application, Engagement } from "@hivorr/shared"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  PageHeader,
  StatusFor,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProButton, ProTabs } from "./ui"

type JobsTab = "active" | "applied" | "completed" | "cancelled"
type ApplicationAction = "submit" | "withdraw"

const TABS: readonly { readonly value: JobsTab; readonly label: string }[] = [
  { value: "active", label: "Active" },
  { value: "applied", label: "Applied" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
]

const ACTIVE_STATUSES: readonly Engagement["status"][] = ["ACTIVE", "PENDING_FUNDING", "DISPUTED"]

export interface PendingApplicationAction {
  readonly application: Application
  readonly action: ApplicationAction
}

export interface ProJobsViewProps {
  readonly session: SessionResponse
  readonly engagements: readonly Engagement[]
  readonly applications: readonly Application[]
  readonly tab: JobsTab
  readonly onTabChange: (tab: JobsTab) => void
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onActionRequest: (application: Application, action: ApplicationAction) => void
  readonly pendingAction?: PendingApplicationAction
  readonly actionDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly onConfirmAction: () => void
  readonly onCloseAction: () => void
}

function EngagementCard({
  engagement,
  showCompleted,
}: {
  readonly engagement: Engagement
  readonly showCompleted?: boolean
}) {
  return (
    <Card padding={18}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0, flex: "1 1 220px" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            <StatusFor value={engagement.status} />
            <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
              {engagement.releaseArrangement}
            </span>
          </div>
          <h2
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 700,
              fontSize: 15,
              color: colorTokens.ink,
              lineHeight: 1.3,
            }}
          >
            {engagement.title}
          </h2>
          <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 4 }}>
            {engagement.termsReference} ·{" "}
            {showCompleted && engagement.completedAt
              ? `Completed ${formatDate(engagement.completedAt)}`
              : `Started ${formatDate(engagement.createdAt)}`}
          </p>
        </div>
        <p
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 15,
            color: colorTokens.success,
            flexShrink: 0,
          }}
        >
          {moneyLabel(engagement.totalAmount, engagement.currency)}
        </p>
      </div>
      <p
        style={{
          fontSize: 12,
          color: colorTokens.gray,
          lineHeight: 1.55,
          marginTop: 10,
        }}
      >
        {engagement.termsSnapshot.description}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <LinkButton
          to={`/earn/services/messages?contextType=engagement&contextId=${engagement.id}`}
          size="sm"
          tone="success"
          icon={<MessageCircle size={12} />}
        >
          Messages
        </LinkButton>
        <LinkButton
          to={`/earn/services/contracts?engagementId=${engagement.id}`}
          size="sm"
          tone="success"
        >
          Open contract
        </LinkButton>
        <LinkButton to="/earn/services/earnings" size="sm" variant="ghost" tone="success">
          Earnings
        </LinkButton>
      </div>
    </Card>
  )
}

export function ProJobsView({
  session,
  engagements,
  applications,
  tab,
  onTabChange,
  loading = false,
  denial,
  onActionRequest,
  pendingAction,
  actionDenial,
  actionBusy = false,
  onConfirmAction,
  onCloseAction,
}: ProJobsViewProps) {
  const { isDesktop } = useBreakpoint()
  const ownEngagements = engagements.filter(
    (engagement) => engagement.professionalAccountId === session.accountId,
  )
  const activeEngagements = ownEngagements.filter((engagement) =>
    ACTIVE_STATUSES.includes(engagement.status),
  )
  const completedEngagements = ownEngagements.filter(
    (engagement) => engagement.status === "COMPLETED",
  )
  const cancelledEngagements = ownEngagements.filter(
    (engagement) => engagement.status === "CANCELLED",
  )

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        eyebrow="My jobs"
        title="My Jobs"
        description="Track your active engagements and applications. Status values and permitted actions come from the server."
        tone="success"
        action={
          <LinkButton to="/earn/services/find-work" tone="success" icon={<Search size={15} />}>
            Find Work
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      <ProTabs tabs={TABS} value={tab} onChange={onTabChange} label="My jobs sections" />

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading your jobs…
        </p>
      ) : tab === "active" ? (
        activeEngagements.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={22} color={colorTokens.success} />}
              title="No active jobs"
              description="Accepted applications become engagements and appear here while work is in progress."
              action={
                <LinkButton to="/earn/services/find-work" tone="success" size="sm">
                  Find Work
                </LinkButton>
              }
            />
          </Card>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
              gap: 14,
            }}
          >
            {activeEngagements.map((engagement) => (
              <EngagementCard key={engagement.id} engagement={engagement} />
            ))}
          </div>
        )
      ) : tab === "applied" ? (
        applications.length === 0 ? (
          <Card>
            <EmptyState
              icon={<FileText size={22} color={colorTokens.success} />}
              title="No applications yet"
              description="Apply to open jobs in Find Work. Drafts appear here and can be submitted once verification is approved."
              action={
                <LinkButton to="/earn/services/find-work" tone="success" size="sm">
                  Browse open jobs
                </LinkButton>
              }
            />
          </Card>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {applications.map((application) => {
              const canSubmit = application.status === "DRAFT"
              const canWithdraw =
                application.status === "SUBMITTED" || application.status === "SHORTLISTED"
              return (
                <Card key={application.id} padding={16}>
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
                      <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Job</p>
                      <p
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: colorTokens.ink,
                          wordBreak: "break-all",
                          marginTop: 2,
                        }}
                      >
                        {application.jobId}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                        Applied {formatDate(application.submittedAt ?? application.createdAt)}
                      </p>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        alignItems: "flex-end",
                      }}
                    >
                      <StatusFor value={application.status} />
                      {application.proposedAmount && application.currency ? (
                        <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          {moneyLabel(application.proposedAmount, application.currency)}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                          No proposed amount
                        </span>
                      )}
                    </div>
                  </div>
                  <p
                    style={{
                      fontSize: 12,
                      color: colorTokens.gray,
                      lineHeight: 1.55,
                      marginTop: 10,
                      maxHeight: 60,
                      overflow: "hidden",
                    }}
                  >
                    {application.coverNote}
                  </p>
                  {canSubmit || canWithdraw ? (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                      {canSubmit ? (
                        <ProButton
                          size="sm"
                          onClick={() => onActionRequest(application, "submit")}
                          icon={<FileText size={12} />}
                        >
                          Submit application
                        </ProButton>
                      ) : null}
                      {canWithdraw ? (
                        <ProButton
                          size="sm"
                          variant="danger"
                          onClick={() => onActionRequest(application, "withdraw")}
                        >
                          Withdraw
                        </ProButton>
                      ) : null}
                    </div>
                  ) : null}
                </Card>
              )
            })}
          </div>
        )
      ) : tab === "completed" ? (
        completedEngagements.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Briefcase size={22} color={colorTokens.success} />}
              title="No completed jobs yet"
              description="Completed engagements appear here with their server-recorded totals."
            />
          </Card>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
              gap: 14,
            }}
          >
            {completedEngagements.map((engagement) => (
              <EngagementCard key={engagement.id} engagement={engagement} showCompleted />
            ))}
          </div>
        )
      ) : cancelledEngagements.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase size={22} color={colorTokens.success} />}
            title="No cancelled jobs"
            description="Cancelled engagements appear here if a contract is cancelled."
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
            gap: 14,
          }}
        >
          {cancelledEngagements.map((engagement) => (
            <EngagementCard key={engagement.id} engagement={engagement} />
          ))}
        </div>
      )}

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="My jobs"
          title={
            pendingAction.action === "submit"
              ? "Submit this application?"
              : "Withdraw this application?"
          }
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {pendingAction.action === "submit"
                  ? "The server checks your Offer activity, identity and trade verification before submitting. If refused, the draft stays saved."
                  : "The server will move this application to Withdrawn. This cannot be undone from the client."}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText, wordBreak: "break-all" }}>
                Job {pendingAction.application.jobId}
              </p>
            </div>
          }
          confirmLabel={
            pendingAction.action === "submit" ? "Submit application" : "Withdraw application"
          }
          busyLabel="Working…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={onConfirmAction}
          onClose={onCloseAction}
        />
      ) : null}
    </div>
  )
}

function ProJobsContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<JobsTab>("active")
  const [pendingAction, setPendingAction] = useState<PendingApplicationAction | undefined>()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [actionBusy, setActionBusy] = useState(false)

  const engagementsQuery = useQuery({
    queryKey: ["pro", "engagements"],
    queryFn: async () =>
      expectResult(await apiClient.listMyEngagements()) as unknown as readonly Engagement[],
  })
  const applicationsQuery = useQuery({
    queryKey: ["pro", "applications"],
    queryFn: async () =>
      expectResult(await apiClient.listMyApplications()) as unknown as readonly Application[],
  })

  async function confirmAction() {
    if (!pendingAction) return
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      if (pendingAction.action === "submit") {
        await expectResult(await apiClient.submitApplication({ id: pendingAction.application.id }))
      } else {
        await expectResult(
          await apiClient.withdrawApplication({ id: pendingAction.application.id }),
        )
      }
      setPendingAction(undefined)
      await queryClient.invalidateQueries({ queryKey: ["pro", "applications"] })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
    }
  }

  const error = engagementsQuery.error ?? applicationsQuery.error

  return (
    <ProJobsView
      session={session}
      engagements={engagementsQuery.data ?? []}
      applications={applicationsQuery.data ?? []}
      tab={tab}
      onTabChange={setTab}
      loading={engagementsQuery.isPending || applicationsQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
      onActionRequest={(application, action) => {
        setActionDenial(undefined)
        setPendingAction({ application, action })
      }}
      pendingAction={pendingAction}
      actionDenial={actionDenial}
      actionBusy={actionBusy}
      onConfirmAction={() => void confirmAction()}
      onCloseAction={() => {
        if (actionBusy) return
        setPendingAction(undefined)
        setActionDenial(undefined)
      }}
    />
  )
}

export function ProJobsScreen() {
  return (
    <ProfessionalScreen active="pro-jobs">
      {(session) => <ProJobsContainer session={session} />}
    </ProfessionalScreen>
  )
}
