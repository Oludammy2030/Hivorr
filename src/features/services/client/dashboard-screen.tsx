import { useEffect, useState } from "react"

import { ArrowDownToLine, Briefcase, FileText, MessageCircle, Plus, Users } from "lucide-react"
import { Link } from "react-router"
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { Button, colorTokens, fontTokens, gradientTokens, radiusTokens } from "@hivorr/design"

import type { Application, Engagement, Job, Notification, WalletBalanceView } from "@hivorr/shared"

import { denialFrom } from "@/app/client"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@/app/client"
import { expectResult } from "@/app/client"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  SectionHeader,
  StatusFor,
  formatDate,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"

export interface DashboardApplication {
  readonly job: Job
  readonly application: Application
}

export interface ClientDashboardViewProps {
  readonly session: SessionResponse
  readonly jobs: readonly Job[]
  readonly engagements: readonly Engagement[]
  readonly balances: readonly WalletBalanceView[]
  readonly notifications: readonly Notification[]
  readonly applications: readonly DashboardApplication[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly actionDenial?: DenialCopy
  readonly markingId?: string
  readonly onMarkRead?: (notificationId: string) => void
  readonly onDismissActionDenial?: () => void
}

export function ClientDashboardView({
  session,
  jobs,
  engagements,
  balances,
  notifications,
  applications,
  loading = false,
  denial,
  actionDenial,
  markingId,
  onMarkRead,
  onDismissActionDenial,
}: ClientDashboardViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.email.split("@")[0] || "there"
  const hireState = session.activities.find((activity) => activity.id === "services.hire")?.state
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const highlights = [
    { value: String(jobs.length), label: "Jobs" },
    { value: String(engagements.length), label: "Engagements" },
    {
      value: balance ? moneyLabel(balance.available, balance.currency) : "Not loaded",
      label: "Wallet available",
    },
    { value: String(notifications.length), label: "Notifications" },
  ]

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <section
        style={{
          background: gradientTokens.hire,
          borderRadius: 24,
          padding: isMobile ? 18 : 28,
          color: colorTokens.surface,
          marginBottom: 22,
        }}
      >
        <span
          style={{
            display: "inline-block",
            padding: "5px 10px",
            borderRadius: radiusTokens.pill,
            background: colorTokens.onBrandSurface,
            border: `1px solid ${colorTokens.onBrandBorder}`,
            color: colorTokens.onBrandStrong,
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 0.8,
          }}
        >
          I WANT TO HIRE
        </span>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: isMobile ? 25 : 31,
            lineHeight: 1.18,
            letterSpacing: -0.5,
            marginTop: 11,
          }}
        >
          Welcome back, {displayName}.
        </h1>
        <p
          style={{
            color: colorTokens.onBrand,
            fontSize: 13,
            lineHeight: 1.6,
            marginTop: 8,
            maxWidth: 620,
          }}
        >
          Find trusted professionals, post a job and keep every hire moving. Ranking and eligibility
          come from the server.
        </p>
        {!isMobile ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
            {highlights.map((item) => (
              <div
                key={item.label}
                style={{
                  minWidth: 124,
                  background: colorTokens.onBrandSurface,
                  borderRadius: 13,
                  padding: "11px 14px",
                  border: `1px solid ${colorTokens.onBrandBorder}`,
                }}
              >
                <p
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 18,
                    color: colorTokens.surface,
                  }}
                >
                  {item.value}
                </p>
                <p style={{ fontSize: 10, color: colorTokens.onBrandSoft, marginTop: 2 }}>
                  {item.label}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {denial ? <DenialNotice denial={denial} /> : null}
      {actionDenial && onDismissActionDenial ? (
        <DenialNotice denial={actionDenial} onDismiss={onDismissActionDenial} />
      ) : null}

      {hireState !== "ACTIVE" ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Hire activity is not active"
            icon={<Briefcase size={17} />}
          >
            Your Hire activity state is {hireState ?? "not active"}. Activate it in{" "}
            <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Activities
            </Link>{" "}
            before posting or publishing jobs. The server checks the capability on every write.
          </InfoNote>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 320px" : "1fr",
          gap: 22,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
          <section>
            <SectionHeader title="Quick Actions" />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(4, minmax(0, 1fr))",
                gap: 10,
              }}
            >
              {[
                {
                  to: "/explore/hire/post-job",
                  label: "Post a Job",
                  icon: <Plus size={20} color={colorTokens.brand} />,
                  background: colorTokens.brandTint,
                },
                {
                  to: "/explore/hire/applications",
                  label: "View Applications",
                  icon: <Users size={20} color={colorTokens.success} />,
                  background: colorTokens.successTint,
                },
                {
                  to: "/messages",
                  label: "Message Hires",
                  icon: <MessageCircle size={20} color={colorTokens.attention} />,
                  background: colorTokens.attentionTint,
                },
                {
                  to: "/explore/hire/contracts",
                  label: "Contracts",
                  icon: <FileText size={20} color={colorTokens.success} />,
                  background: colorTokens.successTint,
                },
              ].map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  style={{
                    background: colorTokens.surface,
                    borderRadius: 14,
                    padding: "16px 12px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 9,
                    border: `1px solid ${colorTokens.border}`,
                    textDecoration: "none",
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      background: action.background,
                      borderRadius: 13,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {action.icon}
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: colorTokens.body,
                      textAlign: "center",
                    }}
                  >
                    {action.label}
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section>
            <SectionHeader
              title="Active Jobs"
              action={
                <Link
                  to="/explore/hire/jobs"
                  style={{
                    color: colorTokens.brand,
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Manage all
                </Link>
              }
            />
            {loading ? (
              <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
                Loading jobs…
              </p>
            ) : jobs.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Briefcase size={22} color={colorTokens.brand} />}
                  title="No jobs yet"
                  description="Post your first job to start receiving applications from professionals."
                  action={<LinkButton to="/explore/hire/post-job">Post a Job</LinkButton>}
                />
              </Card>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {jobs.slice(0, 3).map((job) => (
                  <Card key={job.id} padding={16}>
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
                          <StatusFor value={job.status} />
                          {job.locationText ? (
                            <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                              {job.locationText}
                            </span>
                          ) : null}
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
                          {job.title}
                        </h3>
                        <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 4 }}>
                          Posted {formatDate(job.createdAt)}
                        </p>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <p
                          style={{
                            fontFamily: fontTokens.display,
                            fontWeight: 800,
                            fontSize: 15,
                            color: colorTokens.success,
                          }}
                        >
                          {moneyLabel(job.budgetAmount, job.currency)}
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                      <LinkButton
                        to={`/explore/hire/applications?jobId=${job.id}`}
                        size="sm"
                        icon={<Users size={13} />}
                      >
                        Applications
                      </LinkButton>
                      <LinkButton
                        to={`/messages?contextType=job&contextId=${job.id}`}
                        size="sm"
                        variant="ghost"
                        icon={<MessageCircle size={13} />}
                      >
                        Message
                      </LinkButton>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="Recent Applications"
              action={
                <Link
                  to="/explore/hire/applications"
                  style={{
                    color: colorTokens.brand,
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  View all
                </Link>
              }
            />
            {applications.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<FileText size={22} color={colorTokens.brand} />}
                  title="No applications yet"
                  description="Applications from professionals appear here once they apply to your published jobs."
                />
              </Card>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {applications.slice(0, 3).map(({ job, application }) => (
                  <Card key={application.id} padding={14}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        alignItems: "flex-start",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                          {job.title}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                          Applied {formatDate(application.submittedAt ?? application.createdAt)}
                        </p>
                        <p
                          style={{
                            fontSize: 12,
                            color: colorTokens.bodySoft,
                            lineHeight: 1.5,
                            marginTop: 6,
                            maxHeight: 36,
                            overflow: "hidden",
                          }}
                        >
                          {application.coverNote}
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
                        ) : null}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>

        {isDesktop ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Card>
              <SectionHeader
                title="Wallet"
                action={
                  <Link
                    to="/explore/hire/payments"
                    style={{
                      color: colorTokens.brand,
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Payments
                  </Link>
                }
              />
              {balance ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  {[
                    ["Available", balance.available],
                    ["Pending", balance.pending],
                    ["Withdrawable", balance.withdrawable],
                    ["Total", balance.total],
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
                        }}
                        title={moneyLabel(value ?? "", balance.currency)}
                      >
                        {moneyLabel(value ?? "", balance.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: colorTokens.gray, fontSize: 12 }}>No wallet balance loaded.</p>
              )}
            </Card>

            <Card>
              <SectionHeader title="Engagements" />
              {engagements.length === 0 ? (
                <p style={{ color: colorTokens.gray, fontSize: 12 }}>
                  No engagements yet. Hire from an accepted application to create one.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {engagements.slice(0, 4).map((engagement) => (
                    <div
                      key={engagement.id}
                      style={{
                        paddingBottom: 10,
                        borderBottom: `1px solid ${colorTokens.border}`,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          {engagement.title}
                        </p>
                        <StatusFor value={engagement.status} />
                      </div>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                        {moneyLabel(engagement.totalAmount, engagement.currency)} ·{" "}
                        {engagement.termsReference}
                      </p>
                      <Link
                        to={`/explore/hire/contracts?engagementId=${engagement.id}`}
                        style={{
                          display: "inline-block",
                          marginTop: 5,
                          color: colorTokens.brand,
                          fontSize: 11,
                          fontWeight: 700,
                          textDecoration: "none",
                        }}
                      >
                        Open contract
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div id="notifications">
              <Card>
                <SectionHeader title="Notifications" />
                {notifications.length === 0 ? (
                  <p style={{ color: colorTokens.gray, fontSize: 12 }}>No notifications yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {notifications.slice(0, 5).map((notification) => (
                      <div
                        key={notification.id}
                        style={{
                          paddingBottom: 10,
                          borderBottom: `1px solid ${colorTokens.border}`,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {notification.title}
                          </p>
                          <span
                            style={{ fontSize: 10, color: colorTokens.mutedText, flexShrink: 0 }}
                          >
                            {notification.readAt ? "Read" : "Unread"}
                          </span>
                        </div>
                        <p
                          style={{
                            fontSize: 11,
                            color: colorTokens.gray,
                            lineHeight: 1.5,
                            marginTop: 3,
                          }}
                        >
                          {notification.body}
                        </p>
                        <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                          {formatDateTime(notification.createdAt)}
                        </p>
                        {!notification.readAt && onMarkRead ? (
                          <div style={{ marginTop: 6 }}>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={markingId === notification.id}
                              onClick={() => onMarkRead(notification.id)}
                            >
                              {markingId === notification.id ? "Marking…" : "Mark read"}
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <InfoNote tone="brand" icon={<ArrowDownToLine size={16} />} title="One shared wallet">
              Hire payments use your single Hivorr NGN wallet. Wallet balances are shown exactly as
              the server returns them.
            </InfoNote>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function DashboardContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const jobsQuery = useQuery({
    queryKey: ["client", "jobs"],
    queryFn: async () => expectResult(await apiClient.listMyJobs()) as unknown as readonly Job[],
  })
  const engagementsQuery = useQuery({
    queryKey: ["client", "engagements"],
    queryFn: async () =>
      expectResult(await apiClient.listMyEngagements()) as unknown as readonly Engagement[],
  })
  const balancesQuery = useQuery({
    queryKey: ["client", "wallet-balance"],
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })
  const notificationsQuery = useQuery({
    queryKey: ["client", "notifications"],
    queryFn: async () =>
      expectResult(await apiClient.listNotifications({ limit: "5" })) as unknown as {
        readonly data: readonly Notification[]
        readonly page: { readonly hasMore: boolean; readonly nextCursor: string | null }
      },
  })
  const topJobs = (jobsQuery.data ?? []).slice(0, 3)
  const applicationQueries = useQueries({
    queries: topJobs.map((job) => ({
      queryKey: ["client", "applications", job.id],
      queryFn: async () =>
        expectResult(
          await apiClient.listJobApplications({ id: job.id }),
        ) as unknown as readonly Application[],
      retry: false,
    })),
  })
  const applications: DashboardApplication[] = topJobs.flatMap((job, index) =>
    (applicationQueries[index]?.data ?? []).map((application) => ({ job, application })),
  )
  const firstError =
    jobsQuery.error ??
    engagementsQuery.error ??
    balancesQuery.error ??
    notificationsQuery.error ??
    applicationQueries.find((query) => query.error)?.error

  const [markingId, setMarkingId] = useState<string | undefined>()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()

  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#notifications") return
    const frame = requestAnimationFrame(() => {
      document.getElementById("notifications")?.scrollIntoView({ block: "start" })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  async function markRead(notificationId: string) {
    setMarkingId(notificationId)
    setActionDenial(undefined)
    try {
      await expectResult(await apiClient.markNotificationRead({ notificationId }))
      await queryClient.invalidateQueries({ queryKey: ["client", "notifications"] })
      await queryClient.invalidateQueries({ queryKey: ["notifications", "header"] })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setMarkingId(undefined)
    }
  }

  return (
    <ClientDashboardView
      session={session}
      jobs={jobsQuery.data ?? []}
      engagements={engagementsQuery.data ?? []}
      balances={balancesQuery.data ?? []}
      notifications={notificationsQuery.data?.data ?? []}
      applications={applications}
      loading={jobsQuery.isPending}
      denial={firstError ? denialFrom(firstError) : undefined}
      actionDenial={actionDenial}
      markingId={markingId}
      onMarkRead={(id) => void markRead(id)}
      onDismissActionDenial={() => setActionDenial(undefined)}
    />
  )
}

export function ClientDashboardScreen() {
  return (
    <ClientScreen active="client-dashboard">
      {(session) => <DashboardContainer session={session} />}
    </ClientScreen>
  )
}
