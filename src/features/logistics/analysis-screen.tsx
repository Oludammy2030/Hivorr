import { useState } from "react"

import { BarChart2, Star, Truck, Wallet } from "lucide-react"
import { useInfiniteQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  SectionHeader,
  colorTokens,
  fontTokens,
  formatDate,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, RiderPerformanceSummary } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  LOGISTICS_PERIODS,
  logisticsPeriodBounds,
  type LogisticsAccess,
  type LogisticsPeriod,
} from "./shared"
import {
  LogisticsAccessNotice,
  LogisticsButton,
  LogisticsPageHeader,
  LogisticsStatTile,
} from "./ui"

export interface LogisticsAnalysisViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly performance?: RiderPerformanceSummary
  readonly deliveries: readonly RiderPerformanceSummary["deliveries"][number][]
  readonly period: LogisticsPeriod
  readonly onPeriodChange: (period: LogisticsPeriod) => void
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly denial?: DenialCopy
  readonly onLoadMore: () => void
}

function rateLabel(value: number | null): string {
  return value === null ? "No revealed ratings yet" : String(value)
}

function ratioLabel(value: number | null): string {
  return value === null ? "Not available" : String(value)
}

export function LogisticsAnalysisView({
  access,
  performance,
  deliveries,
  period,
  onPeriodChange,
  loading = false,
  loadingMore = false,
  hasMore,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  denial,
  onLoadMore,
}: LogisticsAnalysisViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const summary = performance

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Logistics performance"
        title="Analysis"
        description="Completed-delivery earnings and operational performance from server-recorded timestamps, released ledger postings and revealed ratings. No client calculation, ETA or trend projection is shown."
        action={
          <div
            role="group"
            aria-label="Analysis period"
            style={{
              display: "flex",
              gap: 4,
              padding: 4,
              borderRadius: 13,
              background: colorTokens.surface,
              border: `1px solid ${colorTokens.border}`,
            }}
          >
            {LOGISTICS_PERIODS.map((option) => {
              const active = period === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPeriodChange(option.value)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: active ? colorTokens.success : "transparent",
                    color: active ? colorTokens.surface : colorTokens.gray,
                    fontSize: 11,
                    fontWeight: 700,
                    border: 0,
                    cursor: "pointer",
                  }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        }
      />

      <LogisticsAccessNotice
        access={access}
        purpose="earnings"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {denial ? <DenialNotice denial={denial} /> : null}

      {loading ? (
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading rider performance…
        </p>
      ) : !summary ? (
        <Card>
          <EmptyState
            icon={<BarChart2 size={22} color={colorTokens.success} />}
            title="Performance is not available yet"
            description="Completed-delivery performance appears after a provider profile exists and the server has recorded delivered assignments."
          />
        </Card>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "repeat(2, minmax(0, 1fr))"
                : "repeat(4, minmax(0, 1fr))",
              gap: 12,
              marginTop: 18,
            }}
          >
            <LogisticsStatTile
              label="Period delivery earnings"
              value={moneyLabel(summary.totalEarnings, summary.currency)}
              sub={`${formatDate(summary.from)} – ${formatDate(summary.to)}`}
              icon={<Wallet size={18} />}
              tone="success"
            />
            <LogisticsStatTile
              label="Completed deliveries"
              value={String(summary.completedDeliveries)}
              sub={`${summary.onTimeDeliveries} on time`}
              icon={<Truck size={18} />}
              tone="brand"
            />
            <LogisticsStatTile
              label="On-time rate"
              value={ratioLabel(summary.onTimeRate)}
              sub="Server ratio (0–1); 24-hour rule"
              icon={<BarChart2 size={18} />}
              tone="attention"
            />
            <LogisticsStatTile
              label="Rating average"
              value={rateLabel(summary.ratingAverage)}
              sub={`${summary.ratingCount} revealed rating${summary.ratingCount === 1 ? "" : "s"}`}
              icon={<Star size={18} />}
              tone="seller"
            />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "1.15fr 0.85fr" : "1fr",
              gap: 18,
              marginTop: 18,
            }}
          >
            <Card>
              <SectionHeader
                title="Completed delivery breakdown"
                description="Financially recognised completed deliveries for the selected period; no addresses, contacts or proof metadata."
                action={<Pill tone="success">{deliveries.length} LOADED</Pill>}
              />
              {deliveries.length === 0 ? (
                <EmptyState
                  icon={<Truck size={22} color={colorTokens.success} />}
                  title="No completed deliveries in this period"
                  description="Choose another period or complete a delivery to see server-returned performance entries."
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {deliveries.map((entry) => (
                    <div
                      key={entry.deliveryId}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        alignItems: "center",
                        paddingBottom: 9,
                        borderBottom: `1px solid ${colorTokens.border}`,
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          {entry.contextType === "errand" ? "Errand" : "Order"} · {entry.contextId}
                        </p>
                        <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                          Accepted {formatDateTime(entry.acceptedAt)} · completed{" "}
                          {formatDateTime(entry.completedAt)}
                        </p>
                      </div>
                      <Pill tone={entry.onTime ? "success" : "attention"}>
                        {entry.onTime ? "On time" : "Late"}
                      </Pill>
                    </div>
                  ))}
                </div>
              )}
              {hasMore ? (
                <div style={{ marginTop: 14 }}>
                  <LogisticsButton
                    variant="secondary"
                    size="sm"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore ? "Loading more…" : "Load more deliveries"}
                  </LogisticsButton>
                </div>
              ) : null}
            </Card>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Card>
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 15,
                    fontWeight: 800,
                    color: colorTokens.ink,
                  }}
                >
                  Assignment performance
                </h2>
                {(
                  [
                    ["Completed deliveries", String(summary.completedDeliveries)],
                    ["On-time deliveries", String(summary.onTimeDeliveries)],
                    ["On-time rate (0–1)", ratioLabel(summary.onTimeRate)],
                    ["Rating count", String(summary.ratingCount)],
                    ["Rating average", rateLabel(summary.ratingAverage)],
                  ] as const
                ).map(([label, value], index) => (
                  <div
                    key={label}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "12px 0",
                      borderTop: index ? `1px solid ${colorTokens.border}` : "none",
                    }}
                  >
                    <span style={{ fontSize: 11, color: colorTokens.gray }}>{label}</span>
                    <strong style={{ fontSize: 12, color: colorTokens.ink }}>{value}</strong>
                  </div>
                ))}
                <p
                  style={{
                    fontSize: 10,
                    color: colorTokens.mutedText,
                    lineHeight: 1.5,
                    marginTop: 8,
                  }}
                >
                  Available requests and active assignments are not counted as earnings until
                  delivery completion is financially recognised.
                </p>
              </Card>
              <Card>
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 15,
                    fontWeight: 800,
                    color: colorTokens.ink,
                  }}
                >
                  Period
                </h2>
                <p
                  style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.55, marginTop: 8 }}
                >
                  {formatDate(summary.from)} – {formatDate(summary.to)} (UTC). Period changes are
                  server query bounds; the server returns every metric.
                </p>
                <p
                  style={{
                    fontSize: 10,
                    color: colorTokens.mutedText,
                    lineHeight: 1.5,
                    marginTop: 8,
                  }}
                >
                  No client trend chart, average calculation, ETA prediction or ranking is shown.
                </p>
              </Card>
            </div>
          </div>
        </>
      )}
    </main>
  )
}

function LogisticsAnalysisContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const [period, setPeriod] = useState<LogisticsPeriod>("30d")
  const bounds = logisticsPeriodBounds(period, new Date())
  const performanceQuery = useInfiniteQuery({
    queryKey: logisticsQueryKey(session.accountId, "performance", period),
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.getRiderPerformance({
          from: bounds.from,
          to: bounds.to,
          limit: "50",
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as RiderPerformanceSummary,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: gate.access.canEarnings,
  })
  const pages = performanceQuery.data?.pages ?? []
  const summary = pages[0]
  const deliveries = pages.flatMap((page) => page.deliveries)

  return (
    <LogisticsAnalysisView
      session={session}
      access={gate.access}
      performance={summary}
      deliveries={deliveries}
      period={period}
      onPeriodChange={setPeriod}
      loading={gate.access.canEarnings && performanceQuery.isPending}
      loadingMore={performanceQuery.isFetchingNextPage}
      hasMore={Boolean(performanceQuery.hasNextPage)}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      denial={performanceQuery.error ? denialFrom(performanceQuery.error) : undefined}
      onLoadMore={() => void performanceQuery.fetchNextPage()}
    />
  )
}

export function LogisticsAnalysisScreen() {
  return (
    <LogisticsScreen active="logistics-analysis">
      {(session) => <LogisticsAnalysisContainer session={session} />}
    </LogisticsScreen>
  )
}
