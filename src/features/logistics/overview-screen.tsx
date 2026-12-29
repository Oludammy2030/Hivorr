import { ArrowRight, MapPin, Navigation, Star, Truck, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDate,
  gradientTokens,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type {
  Assignment,
  Delivery,
  DenialCopy,
  ProviderProfile,
  RequestPoolPage,
  RiderEarningsView,
  RiderPerformanceSummary,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { listActiveAssignments, logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  PROVIDER_AVAILABILITY_LABELS,
  PROVIDER_TRANSPORT_LABELS,
  logisticsAccessDenials,
  logisticsPeriodBounds,
  type LogisticsAccess,
} from "./shared"
import { LogisticsAccessNotice, LogisticsLinkButton, LogisticsStatTile } from "./ui"

export interface LogisticsOverviewViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly providerProfile: ProviderProfile | null
  readonly pool?: RequestPoolPage
  readonly assignments: readonly Assignment[]
  readonly earnings?: RiderEarningsView
  readonly performance?: RiderPerformanceSummary
  readonly activeDelivery?: Delivery
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly profileLoading?: boolean
  readonly poolLoading?: boolean
  readonly assignmentsLoading?: boolean
  readonly earningsLoading?: boolean
  readonly performanceLoading?: boolean
  readonly activeDeliveryLoading?: boolean
  readonly poolDenial?: DenialCopy
  readonly assignmentsDenial?: DenialCopy
  readonly earningsDenial?: DenialCopy
  readonly performanceDenial?: DenialCopy
}

function activeAssignmentsFrom(assignments: readonly Assignment[]): readonly Assignment[] {
  return assignments.filter(
    (assignment) => assignment.status === "ACCEPTED" || assignment.status === "IN_PROGRESS",
  )
}

export function LogisticsOverviewView({
  session,
  access,
  providerProfile,
  pool,
  assignments,
  earnings,
  performance,
  activeDelivery,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  profileLoading = false,
  poolLoading = false,
  assignmentsLoading = false,
  earningsLoading = false,
  performanceLoading = false,
  activeDeliveryLoading = false,
  poolDenial,
  assignmentsDenial,
  earningsDenial,
  performanceDenial,
}: LogisticsOverviewViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const activeAssignments = activeAssignmentsFrom(assignments)
  const activeAssignment = activeAssignments[0]
  const displayName =
    providerProfile?.displayName?.trim() ||
    session.account.displayName?.trim() ||
    session.account.email
  const description = providerProfile
    ? `You are ${PROVIDER_AVAILABILITY_LABELS[providerProfile.availability].toLowerCase()} with ${PROVIDER_TRANSPORT_LABELS[providerProfile.transportType].toLowerCase()} coverage in ${providerProfile.serviceAreaText}. Find nearby requests and keep every delivery moving.`
    : "Create your provider profile to set your service area, transport and availability. Dispatch details stay gated on active Provide logistics, approved identity and logistics lanes, KYC tier 1+ and a verified payout destination."
  const requestsPreview = pool?.data.slice(0, 3) ?? []
  const poolVisible = access.canAccept
  const activeVisible = access.canContinueObligations

  return (
    <main style={{ maxWidth: 1140, margin: "0 auto" }}>
      <section
        style={{
          background: gradientTokens.logistics,
          borderRadius: 24,
          padding: isMobile ? 20 : 28,
          color: colorTokens.surface,
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1.3fr) minmax(240px, 0.7fr)" : "1fr",
          gap: 22,
          alignItems: "center",
          overflow: "hidden",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              padding: "5px 10px",
              borderRadius: 20,
              background: colorTokens.onBrandSurface,
              border: `1px solid ${colorTokens.onBrandBorder}`,
              color: colorTokens.onBrandStrong,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 0.8,
            }}
          >
            I WANT TO PROVIDE LOGISTICS
          </span>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 25 : 31,
              lineHeight: 1.18,
              letterSpacing: -0.5,
              marginTop: 11,
              overflowWrap: "anywhere",
            }}
          >
            {displayName}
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
            {description}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
            <LogisticsLinkButton
              to="/earn/logistics/requests"
              icon={<Navigation size={14} color={colorTokens.surface} />}
            >
              Browse requests
            </LogisticsLinkButton>
            <LogisticsLinkButton to="/earn/logistics/provider" variant="secondary">
              Provider details
            </LogisticsLinkButton>
          </div>
        </div>

        <div
          aria-hidden="true"
          style={{
            minWidth: 0,
            borderRadius: 20,
            border: `1px solid ${colorTokens.onBrandBorder}`,
            background: colorTokens.onBrandSurface,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            alignItems: "flex-start",
          }}
        >
          <Truck size={34} color={colorTokens.surface} />
          <span style={{ fontFamily: fontTokens.display, fontWeight: 800, fontSize: 15 }}>
            Logistics Provider
          </span>
          <span style={{ fontSize: 11, color: colorTokens.onBrand }}>
            Dispatch · deliver · earn
          </span>
          <span style={{ fontSize: 11, color: colorTokens.onBrandSoft }}>
            {profileLoading
              ? "Loading provider profile…"
              : providerProfile
                ? `${statusLabel(providerProfile.availability)} · ${PROVIDER_TRANSPORT_LABELS[providerProfile.transportType]}`
                : "Provider profile not created"}
          </span>
        </div>
      </section>

      <div style={{ marginTop: 16 }}>
        <LogisticsAccessNotice
          access={access}
          purpose="overview"
          laneLoading={laneLoading}
          payoutLoading={payoutLoading}
        />
      </div>

      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {earningsDenial ? <DenialNotice denial={earningsDenial} /> : null}
      {performanceDenial ? <DenialNotice denial={performanceDenial} /> : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
          marginTop: 18,
        }}
      >
        <LogisticsStatTile
          label="Available requests"
          value={
            !poolVisible
              ? "Hidden"
              : poolLoading
                ? "Loading…"
                : pool
                  ? String(pool.data.length)
                  : "Not loaded"
          }
          sub={poolVisible ? "Loaded on the first server page" : "Provider access required"}
          icon={<Navigation size={18} />}
          tone="brand"
        />
        <LogisticsStatTile
          label="Active delivery"
          value={
            !activeVisible
              ? "Hidden"
              : assignmentsLoading
                ? "Loading…"
                : assignmentsDenial
                  ? "Unavailable"
                  : String(activeAssignments.length)
          }
          sub={
            activeVisible
              ? access.activityActive
                ? "From loaded server assignments"
                : "Approved lanes · existing obligations"
              : "Provider access required"
          }
          icon={<Truck size={18} />}
          tone="attention"
        />
        <LogisticsStatTile
          label="Today’s earnings"
          value={
            !access.canEarnings
              ? "Unavailable"
              : earningsLoading
                ? "Loading…"
                : earnings
                  ? moneyLabel(earnings.summary.net, earnings.summary.currency)
                  : "Not loaded"
          }
          sub="Server-returned ledger-reconciled rider earnings"
          icon={<Wallet size={18} />}
          tone="success"
        />
        <LogisticsStatTile
          label="Rating"
          value={
            !access.canEarnings
              ? "Unavailable"
              : performanceLoading
                ? "Loading…"
                : performance
                  ? performance.ratingAverage === null
                    ? "No ratings yet"
                    : String(performance.ratingAverage)
                  : "Not loaded"
          }
          sub={
            performance && performance.ratingCount > 0
              ? `${performance.ratingCount} revealed ratings`
              : "Server rating aggregate"
          }
          icon={<Star size={18} />}
          tone="seller"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "0.85fr 1.15fr" : "1fr",
          gap: 18,
          marginTop: 20,
        }}
      >
        <Card
          style={{
            border: `1px solid ${colorTokens.successTint}`,
            background: colorTokens.surface,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div>
              <Pill tone="attention">PRIORITY ASSIGNMENT</Pill>
              <h2
                style={{
                  fontFamily: fontTokens.display,
                  fontSize: 17,
                  fontWeight: 800,
                  color: colorTokens.ink,
                  marginTop: 8,
                }}
              >
                Active delivery
              </h2>
            </div>
            {activeAssignment ? <StatusFor value={activeAssignment.status} /> : null}
          </div>

          {!activeVisible ? (
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55, marginTop: 12 }}>
              Active delivery details stay hidden until approved identity and logistics lanes are in
              place. New dispatch details also require active Provide logistics, KYC tier 1+, a
              verified payout destination and the server pool capability.
            </p>
          ) : activeAssignment ? (
            <div style={{ marginTop: 12 }}>
              <div
                style={{
                  background: colorTokens.successTint,
                  borderRadius: 13,
                  padding: 13,
                }}
              >
                <Pill tone="success">{statusLabel(activeAssignment.status).toUpperCase()}</Pill>
                <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink, marginTop: 9 }}>
                  {activeAssignment.contextType === "errand" ? "Errand" : "Order"} ·{" "}
                  {activeAssignment.contextId}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 4 }}>
                  {activeDelivery
                    ? `Delivery ${statusLabel(activeDelivery.status)} · ${activeDelivery.stops.length} ordered stops`
                    : activeDeliveryLoading
                      ? "Loading delivery…"
                      : "Delivery detail not loaded"}
                </p>
              </div>
              <div style={{ marginTop: 14 }}>
                <LogisticsLinkButton to="/earn/logistics/active" size="sm">
                  Open active assignments
                </LogisticsLinkButton>
              </div>
            </div>
          ) : assignmentsLoading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
              Loading active assignments…
            </p>
          ) : assignmentsDenial ? (
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55, marginTop: 12 }}>
              Active assignments could not be loaded. {assignmentsDenial.explanation}
            </p>
          ) : (
            <EmptyState
              icon={<Truck size={22} color={colorTokens.success} />}
              title="No active delivery"
              description="Accepted assignments appear here once the server records your acceptance."
              action={
                <LogisticsLinkButton to="/earn/logistics/requests" size="sm" variant="secondary">
                  Browse requests
                </LogisticsLinkButton>
              }
            />
          )}
        </Card>

        <Card>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Nearby delivery requests
            </h2>
            {poolVisible && pool ? <Pill tone="success">{pool.data.length} LOADED</Pill> : null}
          </div>

          {!poolVisible ? (
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55, marginTop: 12 }}>
              Request details are hidden while provider access requirements are unmet.
            </p>
          ) : poolLoading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
              Loading the shared request pool…
            </p>
          ) : poolDenial ? (
            <DenialNotice denial={poolDenial} />
          ) : requestsPreview.length === 0 ? (
            <EmptyState
              icon={<MapPin size={22} color={colorTokens.success} />}
              title="No matching requests right now"
              description="Only requests matching your verified area and capabilities are shown."
            />
          ) : (
            <>
              {requestsPreview.map((job, index) => (
                <div
                  key={job.id}
                  style={{
                    paddingTop: 16,
                    marginTop: 16,
                    borderTop: index ? `1px solid ${colorTokens.border}` : "none",
                  }}
                >
                  <div style={{ display: "flex", gap: 12 }}>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                      }}
                    >
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: "50%",
                          background: colorTokens.success,
                        }}
                      />
                      <div
                        style={{
                          width: 2,
                          height: 28,
                          background: colorTokens.border,
                        }}
                      />
                      <MapPin size={13} color={colorTokens.danger} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        {job.pickupArea}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 22 }}>
                        {job.dropoffArea}
                      </p>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <p style={{ fontSize: 15, fontWeight: 800, color: colorTokens.success }}>
                        {moneyLabel(job.quotedRiderPayout, job.currency)}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText }}>
                        {job.distanceKm} km · {job.weightKg} kg
                      </p>
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: 12,
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: 11, color: colorTokens.gray }}>
                      {job.kind === "errand" ? "Errand" : "Product delivery"} · {job.itemSummary}
                    </span>
                    <Link
                      to="/earn/logistics/requests"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        color: colorTokens.success,
                        textDecoration: "none",
                      }}
                    >
                      View requests <ArrowRight size={12} color={colorTokens.success} />
                    </Link>
                  </div>
                </div>
              ))}
              <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 12 }}>
                Server order is preserved; no client ranking, distance, fee or payout calculation is
                performed.
              </p>
            </>
          )}
        </Card>
      </div>

      {earnings ? (
        <Card style={{ marginTop: 18 }}>
          <SectionHeader
            title="Latest ledger-reconciled rider earnings"
            description={`Server summary from ${formatDate(earnings.entries[0]?.releasedAt ?? new Date().toISOString())} period bounds`}
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "repeat(2, minmax(0, 1fr))"
                : "repeat(3, minmax(0, 1fr))",
              gap: 10,
            }}
          >
            <div>
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Gross</p>
              <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink }}>
                {moneyLabel(earnings.summary.gross, earnings.summary.currency)}
              </p>
            </div>
            <div>
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Fee</p>
              <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink }}>
                {moneyLabel(earnings.summary.fee, earnings.summary.currency)}
              </p>
            </div>
            <div>
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Net</p>
              <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.success }}>
                {moneyLabel(earnings.summary.net, earnings.summary.currency)}
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      {!poolVisible && logisticsAccessDenials(access).length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <InfoNote tone="attention" title="No client eligibility inference">
            Provider access is checked by the server on every pool, assignment, delivery and
            earnings call. The notices above mirror the server gates; they never grant access.
          </InfoNote>
        </div>
      ) : null}
    </main>
  )
}

function LogisticsOverviewContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const todayStart = new Date()
  todayStart.setUTCHours(0, 0, 0, 0)
  const now = new Date()
  const ratingBounds = logisticsPeriodBounds("30d", now)

  const profileQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "provider-profile"),
    queryFn: async () =>
      expectResult(await apiClient.getMyProviderProfile()) as unknown as ProviderProfile | null,
    enabled: gate.access.activityActive,
  })
  const poolQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "pool", "overview"),
    queryFn: async () =>
      expectResult(
        await apiClient.browseRequestPool({ limit: "20" }),
      ) as unknown as RequestPoolPage,
    enabled: gate.access.canAccept,
  })
  const assignmentsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "assignments", "active"),
    queryFn: async () => listActiveAssignments(),
    enabled: gate.access.canContinueObligations,
  })
  const earningsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "earnings", "today"),
    queryFn: async () =>
      expectResult(
        await apiClient.listRiderEarnings({
          from: todayStart.toISOString(),
          to: now.toISOString(),
          limit: "100",
        }),
      ) as unknown as RiderEarningsView,
    enabled: gate.access.canEarnings,
  })
  const performanceQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "performance", "overview"),
    queryFn: async () =>
      expectResult(
        await apiClient.getRiderPerformance({
          from: ratingBounds.from,
          to: ratingBounds.to,
          limit: "1",
        }),
      ) as unknown as RiderPerformanceSummary,
    enabled: gate.access.canEarnings,
  })
  const activeAssignment = (assignmentsQuery.data ?? []).find(
    (assignment) => assignment.status === "ACCEPTED" || assignment.status === "IN_PROGRESS",
  )
  const deliveryQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "delivery", "assignment", activeAssignment?.id),
    queryFn: async () =>
      expectResult(
        await apiClient.getDeliveryByAssignment({ assignmentId: activeAssignment!.id }),
      ) as unknown as Delivery,
    enabled: gate.access.canContinueObligations && Boolean(activeAssignment),
  })

  return (
    <LogisticsOverviewView
      session={session}
      access={gate.access}
      providerProfile={profileQuery.data ?? null}
      pool={poolQuery.data}
      assignments={assignmentsQuery.data ?? []}
      earnings={earningsQuery.data}
      performance={performanceQuery.data}
      activeDelivery={deliveryQuery.data}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      profileLoading={profileQuery.isFetching}
      poolLoading={poolQuery.isFetching}
      assignmentsLoading={assignmentsQuery.isFetching}
      earningsLoading={earningsQuery.isFetching}
      performanceLoading={performanceQuery.isFetching}
      activeDeliveryLoading={deliveryQuery.isFetching}
      poolDenial={poolQuery.error ? denialFrom(poolQuery.error) : undefined}
      assignmentsDenial={assignmentsQuery.error ? denialFrom(assignmentsQuery.error) : undefined}
      earningsDenial={earningsQuery.error ? denialFrom(earningsQuery.error) : undefined}
      performanceDenial={performanceQuery.error ? denialFrom(performanceQuery.error) : undefined}
    />
  )
}

export function LogisticsOverviewScreen() {
  return (
    <LogisticsScreen active="logistics-home">
      {(session) => <LogisticsOverviewContainer session={session} />}
    </LogisticsScreen>
  )
}
