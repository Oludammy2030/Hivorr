import { useState } from "react"

import { ArrowDownToLine, BarChart2, Package, Star, Wallet } from "lucide-react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  ORDER_STATUSES,
  type DenialCopy,
  type MarketRatingSummary,
  type MerchantBestSeller,
  type MerchantSalesSummary,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import { ANALYTICS_PERIODS, analyticsPeriodBounds, type AnalyticsPeriod } from "./shared"
import { SellerButton, SellerFieldNote, SellerPageHeader, SellerStatTile } from "./ui"

export interface SellerAnalyticsViewProps {
  readonly period: AnalyticsPeriod
  readonly onPeriodChange: (period: AnalyticsPeriod) => void
  readonly summary?: MerchantSalesSummary
  readonly bestSellers: readonly MerchantBestSeller[]
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly denial?: DenialCopy
  readonly ratingSummary?: MarketRatingSummary
  readonly ratingLoading?: boolean
  readonly ratingDenial?: DenialCopy
}

export function SellerAnalyticsView({
  period,
  onPeriodChange,
  summary,
  bestSellers,
  loading = false,
  loadingMore = false,
  hasMore,
  onLoadMore,
  denial,
  ratingSummary,
  ratingLoading = false,
  ratingDenial,
}: SellerAnalyticsViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()

  return (
    <main style={{ maxWidth: 1120, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller business performance"
        title="Sales Analysis"
        description="Sales revenue and product performance, separate from wallet funds. Figures are server-derived from orders and ledger-reconciled reportable settlements."
        action={
          <div
            role="group"
            aria-label="Analytics period"
            style={{
              display: "flex",
              gap: 4,
              padding: 4,
              borderRadius: 13,
              background: colorTokens.surface,
              border: `1px solid ${colorTokens.border}`,
              flexWrap: "wrap",
            }}
          >
            {ANALYTICS_PERIODS.map((option) => {
              const active = option.value === period
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPeriodChange(option.value)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: 0,
                    background: active ? colorTokens.seller : "transparent",
                    color: active ? colorTokens.surface : colorTokens.gray,
                    fontSize: 11,
                    fontWeight: 700,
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

      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <Pill tone="seller">SERVER ANALYTICS</Pill>
        <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
          {summary
            ? `${formatDate(summary.from)} – ${formatDate(summary.to)} · ${summary.currency}`
            : loading
              ? "Loading server period…"
              : "Period not loaded"}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <SellerStatTile
          label="Gross sales"
          value={
            summary
              ? moneyLabel(summary.grossSales, summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server-returned ledger-reconciled realized total"
          icon={<BarChart2 size={18} />}
          tone="seller"
        />
        <SellerStatTile
          label="Seller fees"
          value={
            summary
              ? moneyLabel(summary.sellerFees, summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server-returned commission total"
          icon={<ArrowDownToLine size={18} />}
          tone="attention"
        />
        <SellerStatTile
          label="Net payout"
          value={
            summary
              ? moneyLabel(summary.netPayout, summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server-returned ledger-reconciled payout"
          icon={<Wallet size={18} />}
          tone="success"
        />
        <SellerStatTile
          label="Orders"
          value={summary ? String(summary.orderCount) : loading ? "Loading…" : "Not loaded"}
          sub="Placed in the selected period"
          icon={<Package size={18} />}
          tone="brand"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Order status counts"
            description="Orders placed in the selected period grouped by server status"
          />
          {loading && !summary ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading order status counts…
            </p>
          ) : summary ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              {ORDER_STATUSES.map((status) => (
                <div
                  key={status}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: colorTokens.surfaceMuted,
                  }}
                >
                  <StatusFor value={status} />
                  <strong style={{ fontSize: 13, color: colorTokens.ink }}>
                    {summary.orderStatusCounts[status]}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: colorTokens.gray }}>
              Order status counts are not loaded for this period.
            </p>
          )}
          <div style={{ marginTop: 12 }}>
            <SellerFieldNote>
              Counts are returned verbatim by the server for orders placed inside the selected
              period. No time-series chart is drawn because the analytics contract does not expose a
              server time series; illustrative bars are never fabricated.
            </SellerFieldNote>
          </div>
        </Card>

        <Card>
          <SectionHeader
            title="Revenue & profitability"
            description="Server-returned values for the selected period"
          />
          {summary ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {[
                ["Gross sales", moneyLabel(summary.grossSales, summary.currency)],
                ["Seller fees", moneyLabel(summary.sellerFees, summary.currency)],
                ["Net payout", moneyLabel(summary.netPayout, summary.currency)],
                ["Orders", String(summary.orderCount)],
                ["Currency", summary.currency],
              ].map(([label, value], index) => (
                <div
                  key={label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "11px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                  }}
                >
                  <span style={{ fontSize: 11, color: colorTokens.gray }}>{label}</span>
                  <strong style={{ fontSize: 11, color: colorTokens.ink, textAlign: "right" }}>
                    {value}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: colorTokens.gray }}>
              {loading ? "Loading revenue summary…" : "Revenue summary not loaded."}
            </p>
          )}
          <div style={{ marginTop: 12 }}>
            <SellerFieldNote>
              Acquisition cost, estimated gross profit and net profit are not exposed by the
              analytics contract, so they are not shown or estimated in the browser.
            </SellerFieldNote>
          </div>
        </Card>
      </div>

      {ratingSummary || ratingLoading || ratingDenial ? (
        <Card style={{ marginTop: 18 }}>
          <SectionHeader
            title="Seller rating summary"
            description="Server-computed from revealed, non-moderated ratings only. Ratings never alter dispatch, matching, search ranking or retention."
          />
          {ratingDenial ? (
            <DenialNotice denial={ratingDenial} />
          ) : ratingLoading && !ratingSummary ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading seller rating summary…
            </p>
          ) : ratingSummary ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: 12,
              }}
            >
              <SellerStatTile
                label="Seller rating average"
                value={
                  ratingSummary.asSeller.ratingAverage === null
                    ? "No revealed ratings yet"
                    : String(ratingSummary.asSeller.ratingAverage)
                }
                sub="Revealed, non-moderated ratings only"
                icon={<Star size={18} />}
                tone="seller"
              />
              <SellerStatTile
                label="Revealed ratings"
                value={String(ratingSummary.asSeller.ratingCount)}
                sub="Server rating aggregate for this seller account"
                icon={<Star size={18} />}
                tone="seller"
              />
            </div>
          ) : null}
          <div style={{ marginTop: 12 }}>
            <SellerFieldNote>
              Rating averages and counts are returned verbatim by the server aggregate endpoint. The
              browser performs no average, count or ranking calculation.
            </SellerFieldNote>
          </div>
        </Card>
      ) : null}

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Best-selling products"
          description="Server-ranked by units sold, gross sales and product id; the client preserves server order"
          action={
            summary ? (
              <Pill tone="seller">
                {bestSellers.length} loaded{hasMore ? " · more available" : ""}
              </Pill>
            ) : undefined
          }
        />
        {loading && bestSellers.length === 0 ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
            Loading best-selling products…
          </p>
        ) : bestSellers.length === 0 ? (
          <EmptyState
            icon={<BarChart2 size={22} color={colorTokens.seller} />}
            title="No reportable sales in this period"
            description="Best-selling products appear when orders in the selected period are released or partially refunded to the seller ledger. Try a wider period or check again after settlement."
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {bestSellers.map((product, index) => (
              <div
                key={`${product.productId}-${index}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  padding: "12px 0",
                  borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                  flexWrap: isMobile ? "wrap" : "nowrap",
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9,
                    background: colorTokens.sellerTint,
                    color: colorTokens.seller,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {index + 1}
                </div>
                <div style={{ flex: 1, minWidth: isMobile ? 180 : 0 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    {product.title}
                  </p>
                  <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                    {product.unitsSold} units sold · Product {product.productId}
                  </p>
                </div>
                <strong style={{ fontSize: 12, color: colorTokens.success, flexShrink: 0 }}>
                  {moneyLabel(product.grossSales, summary?.currency ?? "NGN")}
                </strong>
              </div>
            ))}
            {hasMore ? (
              <div style={{ marginTop: 12 }}>
                <SellerButton
                  size="sm"
                  variant="secondary"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Loading more…" : "Show more best sellers"}
                </SellerButton>
              </div>
            ) : null}
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <SellerFieldNote>
            Only ledger-reconciled reportable settlements (released and partially refunded)
            contribute to gross sales, seller fees and net payout. The browser performs no revenue,
            fee, profit, payout or ranking calculation.
          </SellerFieldNote>
        </div>
      </Card>
    </main>
  )
}

function SellerAnalyticsContainer({ accountId }: { readonly accountId: string }) {
  const [period, setPeriod] = useState<AnalyticsPeriod>("30d")
  const [anchor] = useState(() => new Date())
  const bounds = analyticsPeriodBounds(period, anchor)
  const analyticsQuery = useInfiniteQuery({
    queryKey: ["seller", "analytics", accountId, period],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.getMerchantSalesAnalytics({
          from: bounds.from,
          to: bounds.to,
          limit: "20",
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as MerchantSalesSummary,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  })
  const ratingQuery = useQuery({
    queryKey: ["seller", "rating-summary", accountId],
    enabled: Boolean(accountId),
    queryFn: async () =>
      expectResult(
        await apiClient.getMarketRatingSummary({ accountId }),
      ) as unknown as MarketRatingSummary,
  })
  const pages = analyticsQuery.data?.pages ?? []
  const summary = pages[0]
  const bestSellers = pages.flatMap((page) => page.bestSellers)

  return (
    <SellerAnalyticsView
      period={period}
      onPeriodChange={setPeriod}
      summary={summary}
      bestSellers={bestSellers}
      loading={analyticsQuery.isPending}
      loadingMore={analyticsQuery.isFetchingNextPage}
      hasMore={Boolean(analyticsQuery.hasNextPage)}
      onLoadMore={() => void analyticsQuery.fetchNextPage()}
      denial={analyticsQuery.error ? denialFrom(analyticsQuery.error) : undefined}
      ratingSummary={ratingQuery.data}
      ratingLoading={ratingQuery.isPending}
      ratingDenial={ratingQuery.error ? denialFrom(ratingQuery.error) : undefined}
    />
  )
}

export function SellerAnalyticsScreen() {
  return (
    <SellerScreen active="seller-analytics">
      {(session) => <SellerAnalyticsContainer accountId={session.accountId} />}
    </SellerScreen>
  )
}
