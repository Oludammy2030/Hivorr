import {
  ArrowDownToLine,
  Briefcase,
  FileText,
  MessageCircle,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { colorTokens, fontTokens, gradientTokens, radiusTokens } from "@hivorr/design"
import type {
  Engagement,
  LaneStatus,
  PortfolioItem,
  PublicJob,
  ServiceListing,
  ServicesEarningsView,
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
  SectionHeader,
  StatusFor,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProStatCard } from "./ui"

const ACTIVE_ENGAGEMENT_STATUSES: readonly Engagement["status"][] = [
  "ACTIVE",
  "PENDING_FUNDING",
  "DISPUTED",
]

export interface ProDashboardViewProps {
  readonly session: SessionResponse
  readonly earnings?: ServicesEarningsView
  readonly engagements: readonly Engagement[]
  readonly listings: readonly ServiceListing[]
  readonly portfolio: readonly PortfolioItem[]
  readonly jobs: readonly PublicJob[]
  readonly lanes: readonly LaneStatus[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function ProDashboardView({
  session,
  earnings,
  engagements,
  listings,
  portfolio,
  jobs,
  lanes,
  loading = false,
  denial,
}: ProDashboardViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.email.split("@")[0] || "there"
  const offerState = session.activities.find((activity) => activity.id === "services.offer")?.state
  const activeEngagements = engagements.filter(
    (engagement) =>
      engagement.professionalAccountId === session.accountId &&
      ACTIVE_ENGAGEMENT_STATUSES.includes(engagement.status),
  )
  const publishedListings = listings.filter((listing) => listing.status === "PUBLISHED")
  const draftListings = listings.filter((listing) => listing.status === "DRAFT")
  const identityLane = lanes.find((lane) => lane.lane === "identity")
  const tradeLane = lanes.find((lane) => lane.lane === "trade")
  const kycLane = lanes.find((lane) => lane.lane === "kyc")
  const verificationReady = identityLane?.state === "APPROVED" && tradeLane?.state === "APPROVED"

  const netEarnings = earnings
    ? moneyLabel(earnings.summary.net, earnings.summary.currency)
    : "Not loaded"
  const highlights = [
    { value: netEarnings, label: "Net earned" },
    { value: String(activeEngagements.length), label: "Active jobs" },
    { value: String(publishedListings.length), label: "Published services" },
    { value: String(portfolio.length), label: "Portfolio items" },
  ]

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <section
        style={{
          background: gradientTokens.offer,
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
          I WANT TO OFFER MY SERVICES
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
            maxWidth: 640,
          }}
        >
          You have {activeEngagements.length} active job{activeEngagements.length === 1 ? "" : "s"}{" "}
          and {netEarnings} in recognised net earnings. Keep your listings and portfolio current to
          win more work.
        </p>
        {!isMobile ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
            {highlights.map((item) => (
              <div
                key={item.label}
                style={{
                  background: colorTokens.onBrandSurface,
                  borderRadius: 13,
                  padding: "11px 14px",
                  border: `1px solid ${colorTokens.onBrandBorder}`,
                  minWidth: 128,
                }}
              >
                <p
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 17,
                    color: colorTokens.surface,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  title={item.value}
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

      {offerState !== "ACTIVE" ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Offer services is not active"
            icon={<Briefcase size={17} />}
          >
            Your Offer services activity state is {offerState ?? "not active"}. Activate it in{" "}
            <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Activities
            </Link>{" "}
            before publishing services or applying for work. The server checks the capability on
            every write.
          </InfoNote>
        </div>
      ) : null}

      {!verificationReady && lanes.length > 0 ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Verification needed before publishing or applying"
            icon={<ShieldCheck size={17} />}
          >
            Identity: {identityLane?.state ?? "not loaded"} · Trade:{" "}
            {tradeLane?.state ?? "not loaded"}. You can still create drafts. Publishing a listing,
            portfolio item or submitting an application requires approved identity and trade lanes.{" "}
            <Link to="/verification" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Open verification
            </Link>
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
          {isMobile ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {highlights.map((item, index) => (
                <ProStatCard
                  key={item.label}
                  label={item.label}
                  value={item.value}
                  icon={
                    [
                      <Wallet key="wallet" size={18} />,
                      <Briefcase key="briefcase" size={18} />,
                      <FileText key="file" size={18} />,
                      <Users key="users" size={18} />,
                    ][index] ?? <Wallet size={18} />
                  }
                  tone={(["success", "brand", "attention", "seller"] as const)[index] ?? "success"}
                />
              ))}
            </div>
          ) : null}

          <section>
            <SectionHeader title="Quick Actions" />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
                gap: 10,
              }}
            >
              {[
                {
                  to: "/earn/services/find-work",
                  label: "Find New Work",
                  icon: <Search size={20} color={colorTokens.success} />,
                  background: colorTokens.successTint,
                },
                {
                  to: "/earn/services/messages",
                  label: "Check Messages",
                  icon: <MessageCircle size={20} color={colorTokens.brand} />,
                  background: colorTokens.brandTint,
                },
                {
                  to: "/earn/services/earnings",
                  label: "View Earnings",
                  icon: <ArrowDownToLine size={20} color={colorTokens.attention} />,
                  background: colorTokens.attentionTint,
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
                  to="/earn/services/jobs"
                  style={{
                    color: colorTokens.success,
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
                Loading engagements…
              </p>
            ) : activeEngagements.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Briefcase size={22} color={colorTokens.success} />}
                  title="No active jobs yet"
                  description="Find open work and submit an application. Accepted applications become engagements."
                  action={
                    <LinkButton to="/earn/services/find-work" tone="success">
                      Find Work
                    </LinkButton>
                  }
                />
              </Card>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {activeEngagements.slice(0, 4).map((engagement) => (
                  <Card key={engagement.id} padding={16}>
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
                        <h3
                          style={{
                            fontFamily: fontTokens.display,
                            fontWeight: 700,
                            fontSize: 15,
                            color: colorTokens.ink,
                            lineHeight: 1.3,
                          }}
                        >
                          {engagement.title}
                        </h3>
                        <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 4 }}>
                          {engagement.termsReference} · Started {formatDate(engagement.createdAt)}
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
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                      <LinkButton
                        to={`/earn/services/messages?contextType=engagement&contextId=${engagement.id}`}
                        size="sm"
                        tone="success"
                        icon={<MessageCircle size={13} />}
                      >
                        Message Client
                      </LinkButton>
                      <LinkButton
                        to={`/earn/services/contracts?engagementId=${engagement.id}`}
                        size="sm"
                        variant="ghost"
                        tone="success"
                      >
                        Open contract
                      </LinkButton>
                      <LinkButton
                        to="/earn/services/earnings"
                        size="sm"
                        variant="ghost"
                        tone="success"
                      >
                        Earnings
                      </LinkButton>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="Recommended For You"
              action={
                <Link
                  to="/earn/services/find-work"
                  style={{
                    color: colorTokens.success,
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  See all
                </Link>
              }
            />
            {jobs.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Search size={22} color={colorTokens.success} />}
                  title="No recommended jobs yet"
                  description="Open jobs ranked by the server appear here when clients publish work."
                  action={
                    <LinkButton to="/earn/services/find-work" tone="success" size="sm">
                      Browse Find Work
                    </LinkButton>
                  }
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
                        <p
                          style={{
                            fontSize: 12,
                            color: colorTokens.gray,
                            lineHeight: 1.55,
                            marginTop: 5,
                            maxHeight: 38,
                            overflow: "hidden",
                          }}
                        >
                          {job.description}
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
                        {moneyLabel(job.budgetAmount, job.currency)}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                      <LinkButton
                        to={`/earn/services/find-work?jobId=${job.id}`}
                        size="sm"
                        tone="success"
                        icon={<FileText size={13} />}
                      >
                        View in Find Work
                      </LinkButton>
                      <span
                        style={{ fontSize: 11, color: colorTokens.mutedText, alignSelf: "center" }}
                      >
                        Published {formatDate(job.publishedAt)}
                      </span>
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
                title="Earnings"
                action={
                  <Link
                    to="/earn/services/earnings"
                    style={{
                      color: colorTokens.success,
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Details
                  </Link>
                }
              />
              {earnings ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {[
                    ["Gross", earnings.summary.gross],
                    ["Platform fee", earnings.summary.fee],
                    ["Net", earnings.summary.net],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingBottom: 8,
                        borderBottom: `1px solid ${colorTokens.border}`,
                      }}
                    >
                      <span style={{ fontSize: 12, color: colorTokens.gray }}>{label}</span>
                      <span
                        style={{
                          fontFamily: fontTokens.display,
                          fontWeight: 800,
                          fontSize: 12,
                          color: colorTokens.ink,
                        }}
                      >
                        {moneyLabel(value, earnings.summary.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: colorTokens.gray, fontSize: 12 }}>Earnings not loaded.</p>
              )}
            </Card>

            <Card>
              <SectionHeader
                title="Service listings"
                action={
                  <Link
                    to="/earn/services/profile"
                    style={{
                      color: colorTokens.success,
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Manage
                  </Link>
                }
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {[
                  ["Published", publishedListings.length],
                  ["Drafts", draftListings.length],
                  ["Total", listings.length],
                  ["Portfolio", portfolio.length],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    style={{
                      background: colorTokens.surfaceSubtle,
                      borderRadius: 12,
                      padding: 10,
                    }}
                  >
                    <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{label}</p>
                    <p
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 800,
                        fontSize: 15,
                        color: colorTokens.ink,
                        marginTop: 3,
                      }}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <SectionHeader
                title="Verification"
                action={
                  <Link
                    to="/verification"
                    style={{
                      color: colorTokens.success,
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Open
                  </Link>
                }
              />
              {lanes.length === 0 ? (
                <p style={{ color: colorTokens.gray, fontSize: 12 }}>
                  Verification state not loaded.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {[identityLane, tradeLane, kycLane]
                    .filter((lane): lane is LaneStatus => Boolean(lane))
                    .map((lane) => (
                      <div
                        key={lane.lane}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            color: colorTokens.body,
                            textTransform: "capitalize",
                          }}
                        >
                          {lane.lane}
                        </span>
                        <StatusFor value={lane.state} />
                      </div>
                    ))}
                </div>
              )}
            </Card>

            <InfoNote
              tone="success"
              icon={<ShieldCheck size={16} />}
              title="Server-computed figures"
            >
              Earnings, gross, fee and net values come from the server's earnings projection. This
              dashboard performs no client calculation.
            </InfoNote>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ProDashboardContainer({ session }: { readonly session: SessionResponse }) {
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
  const listingsQuery = useQuery({
    queryKey: ["pro", "listings"],
    queryFn: async () =>
      expectResult(await apiClient.listMyServiceListings()) as unknown as readonly ServiceListing[],
  })
  const portfolioQuery = useQuery({
    queryKey: ["pro", "portfolio"],
    queryFn: async () =>
      expectResult(await apiClient.listMyPortfolioItems()) as unknown as readonly PortfolioItem[],
  })
  const jobsQuery = useQuery({
    queryKey: ["pro", "jobs", "recommended"],
    queryFn: async () =>
      expectResult(await apiClient.searchJobs({ limit: "3" })) as unknown as {
        readonly data: readonly PublicJob[]
        readonly page: { readonly hasMore: boolean; readonly nextCursor: string | null }
      },
  })
  const lanesQuery = useQuery({
    queryKey: ["pro", "lanes"],
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "trade" })),
        expectResult(await apiClient.getVerificationLane({ lane: "kyc" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
  })

  const firstError =
    earningsQuery.error ??
    engagementsQuery.error ??
    listingsQuery.error ??
    portfolioQuery.error ??
    jobsQuery.error ??
    lanesQuery.error

  return (
    <ProDashboardView
      session={session}
      earnings={earningsQuery.data}
      engagements={engagementsQuery.data ?? []}
      listings={listingsQuery.data ?? []}
      portfolio={portfolioQuery.data ?? []}
      jobs={jobsQuery.data?.data ?? []}
      lanes={lanesQuery.data ?? []}
      loading={engagementsQuery.isPending || earningsQuery.isPending}
      denial={firstError ? denialFrom(firstError) : undefined}
    />
  )
}

export function ProDashboardScreen() {
  return (
    <ProfessionalScreen active="pro-dashboard">
      {(session) => <ProDashboardContainer session={session} />}
    </ProfessionalScreen>
  )
}
