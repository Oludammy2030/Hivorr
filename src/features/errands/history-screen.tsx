import { useState } from "react"

import { ClipboardList, Plus } from "lucide-react"
import { useInfiniteQuery } from "@tanstack/react-query"

import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  Pill,
  SelectField,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDate,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  ERRAND_STATUSES,
  type DenialCopy,
  type ErrandPage,
  type ErrandSummary,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { ErrandScreen } from "@/app/shells/errand-shell"

export interface ErrandHistoryViewProps {
  readonly errands: readonly ErrandSummary[]
  readonly statusFilter: string
  readonly onStatusFilterChange: (value: string) => void
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly denial?: DenialCopy
  readonly hasMore: boolean
  readonly onLoadMore: () => void
}

export function ErrandHistoryView({
  errands,
  statusFilter,
  onStatusFilterChange,
  loading = false,
  loadingMore = false,
  denial,
  hasMore,
  onLoadMore,
}: ErrandHistoryViewProps) {
  const { isMobile } = useBreakpoint()
  const statusOptions = [
    { value: "", label: "All errands" },
    ...ERRAND_STATUSES.map((status) => ({
      value: status,
      label: statusLabel(status),
    })),
  ]

  return (
    <main
      style={{
        maxWidth: 1000,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "30px 32px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Pill tone="attention">ERRAND REQUESTS</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 10,
            }}
          >
            My errands
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Active, completed, and cancelled requests.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ minWidth: 170 }}>
            <SelectField
              label="Errand status"
              value={statusFilter}
              onChange={onStatusFilterChange}
              options={statusOptions}
              emptyLabel="All errands"
            />
          </div>
          <LinkButton
            to="/explore/errands/new"
            icon={<Plus size={13} color={colorTokens.surface} />}
          >
            New Errand
          </LinkButton>
        </div>
      </div>

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      <Card style={{ marginTop: 20 }}>
        {loading && errands.length === 0 ? (
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading your errands…
          </p>
        ) : errands.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={22} color={colorTokens.attention} />}
            title="No errands found"
            description="Errands you create appear here with their server status, areas, weight and quoted fee. Create an errand to get started."
            action={
              <LinkButton to="/explore/errands/new" size="sm">
                Create New Errand
              </LinkButton>
            }
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {errands.map((errand, index) => {
              const destination =
                errand.status === "DRAFT"
                  ? `/explore/errands/${errand.id}/review`
                  : `/explore/errands/${errand.id}/tracking`
              return (
                <div
                  key={errand.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "14px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    flexWrap: isMobile ? "wrap" : "nowrap",
                  }}
                >
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      background: colorTokens.attentionTint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <ClipboardList size={17} color={colorTokens.attention} />
                  </span>
                  <div style={{ flex: 1, minWidth: isMobile ? 170 : 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {errand.title}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      {errand.pickupArea} → {errand.dropoffArea}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                      {formatDate(errand.createdAt)} · {errand.weightKg} kg ·{" "}
                      {errand.quotedFeeAmount
                        ? moneyLabel(errand.quotedFeeAmount, errand.currency)
                        : "Quote pending"}
                    </p>
                  </div>
                  <StatusFor value={errand.status} />
                  <LinkButton to={destination} size="sm" variant="secondary">
                    {errand.status === "DRAFT" ? "Review draft" : "Open tracking"}
                  </LinkButton>
                </div>
              )
            })}
            {hasMore ? (
              <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}>
                <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
                  {loadingMore ? "Loading more…" : "Show more errands"}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Card>
    </main>
  )
}

function ErrandHistoryContainer() {
  const [statusFilter, setStatusFilter] = useState("")
  const errandsQuery = useInfiniteQuery({
    queryKey: ["errands", "history", statusFilter],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listMyErrands({
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: "20",
        }),
      ) as unknown as ErrandPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore && lastPage.page.nextCursor ? lastPage.page.nextCursor : undefined,
  })
  const errands = (errandsQuery.data?.pages ?? []).flatMap((page) => page.data)

  return (
    <ErrandHistoryView
      errands={errands}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      loading={errandsQuery.isPending}
      loadingMore={errandsQuery.isFetchingNextPage}
      denial={errandsQuery.error ? denialFrom(errandsQuery.error) : undefined}
      hasMore={Boolean(errandsQuery.hasNextPage)}
      onLoadMore={() => void errandsQuery.fetchNextPage()}
    />
  )
}

export function ErrandHistoryScreen() {
  return <ErrandScreen active="errand-history">{() => <ErrandHistoryContainer />}</ErrandScreen>
}
