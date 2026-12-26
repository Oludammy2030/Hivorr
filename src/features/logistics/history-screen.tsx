import { Clock, Truck } from "lucide-react"
import { useInfiniteQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  colorTokens,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { Assignment, DenialCopy, RiderEarningsEntry, RiderEarningsView } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import { riderEarningsNextCursor, type LogisticsAccess } from "./shared"
import {
  LogisticsAccessNotice,
  LogisticsButton,
  LogisticsLinkButton,
  LogisticsPageHeader,
} from "./ui"

export interface LogisticsHistoryViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly assignments: readonly Assignment[]
  readonly earningsEntries: readonly RiderEarningsEntry[]
  readonly loading?: boolean
  readonly earningsLoading?: boolean
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly assignmentsDenial?: DenialCopy
  readonly earningsDenial?: DenialCopy
  readonly assignmentsHasMore?: boolean
  readonly assignmentsLoadingMore?: boolean
  readonly onLoadMoreAssignments?: () => void
  readonly earningsHasMore?: boolean
  readonly earningsLoadingMore?: boolean
  readonly onLoadMoreEarnings?: () => void
}

function contextLabel(assignment: Assignment): string {
  return `${assignment.contextType === "errand" ? "Errand" : "Order"} · ${assignment.contextId}`
}

function historyAssignments(assignments: readonly Assignment[]): readonly Assignment[] {
  return assignments.filter(
    (assignment) =>
      assignment.status === "COMPLETED" ||
      assignment.status === "CANCELLED" ||
      assignment.status === "EXPIRED",
  )
}

function releasedEntryFor(
  assignment: Assignment,
  entries: readonly RiderEarningsEntry[],
): RiderEarningsEntry | undefined {
  return entries.find((entry) => entry.activityRef === assignment.contextId)
}

export function LogisticsHistoryView({
  access,
  assignments,
  earningsEntries,
  loading = false,
  earningsLoading = false,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  assignmentsDenial,
  earningsDenial,
  assignmentsHasMore = false,
  assignmentsLoadingMore = false,
  onLoadMoreAssignments,
  earningsHasMore = false,
  earningsLoadingMore = false,
  onLoadMoreEarnings,
}: LogisticsHistoryViewProps) {
  const { isMobile } = useBreakpoint()
  const history = historyAssignments(assignments)
  const visible = access.canContinueObligations

  return (
    <main style={{ maxWidth: 1020, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Delivery history"
        title="Delivery history"
        description="Completed, cancelled and expired assignments. Payouts come from released server earnings; no client calculation is performed."
        action={
          <LogisticsLinkButton to="/earn/logistics/earnings" variant="secondary" size="sm">
            Open earnings
          </LogisticsLinkButton>
        }
      />

      <LogisticsAccessNotice
        access={access}
        purpose="requests"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {earningsDenial ? <DenialNotice denial={earningsDenial} /> : null}

      {!visible ? (
        <Card>
          <EmptyState
            icon={<Clock size={22} color={colorTokens.success} />}
            title="History is hidden"
            description="Resolve the provider access requirements above to view assignment history. No dispatch details are shown while any gate is unmet."
          />
        </Card>
      ) : loading ? (
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading delivery history…
        </p>
      ) : assignmentsDenial ? (
        <DenialNotice denial={assignmentsDenial} />
      ) : history.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Clock size={22} color={colorTokens.success} />}
            title="No completed or cancelled assignments yet"
            description="Completed, cancelled and expired assignments appear here with released rider payouts when the server records them."
          />
        </Card>
      ) : (
        <Card>
          {history.map((assignment, index) => {
            const entry = releasedEntryFor(assignment, earningsEntries)
            const completed = assignment.status === "COMPLETED"
            return (
              <div
                key={assignment.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "14px 0",
                  borderTop: index ? `1px solid ${colorTokens.border}` : "none",
                  flexWrap: isMobile ? "wrap" : "nowrap",
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 11,
                    background: completed ? colorTokens.successTint : colorTokens.dangerTint,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Truck size={17} color={completed ? colorTokens.success : colorTokens.danger} />
                </div>
                <div style={{ flex: 1, minWidth: isMobile ? 150 : 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                    {contextLabel(assignment)}
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                    {assignment.completedAt
                      ? `Completed ${formatDateTime(assignment.completedAt)}`
                      : assignment.cancelledAt
                        ? `Cancelled ${formatDateTime(assignment.cancelledAt)}`
                        : `Offered ${formatDateTime(assignment.offeredAt)}`}
                  </p>
                </div>
                <Pill tone={completed ? "success" : "danger"}>{assignment.status}</Pill>
                {assignment.acceptedAt !== null ? (
                  <LogisticsLinkButton
                    to={`/earn/logistics/history/${assignment.id}`}
                    variant="secondary"
                    size="sm"
                  >
                    View details
                  </LogisticsLinkButton>
                ) : null}
                <div style={{ textAlign: "right", minWidth: 110 }}>
                  {entry ? (
                    <>
                      <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.success }}>
                        {moneyLabel(entry.riderPayout, entry.currency)}
                      </p>
                      <p style={{ fontSize: 9, color: colorTokens.mutedText }}>
                        Released {formatDateTime(entry.releasedAt)}
                      </p>
                    </>
                  ) : (
                    <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                      {completed
                        ? earningsLoading
                          ? "Loading payout…"
                          : earningsHasMore
                            ? "Payout not loaded yet — load more payouts"
                            : "No released payout yet"
                        : "No payout"}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
          {assignmentsHasMore && onLoadMoreAssignments ? (
            <div style={{ marginTop: 14 }}>
              <LogisticsButton
                variant="secondary"
                size="sm"
                onClick={onLoadMoreAssignments}
                disabled={assignmentsLoadingMore}
              >
                {assignmentsLoadingMore ? "Loading more…" : "Load more history"}
              </LogisticsButton>
            </div>
          ) : null}
        </Card>
      )}
      {visible && earningsHasMore && onLoadMoreEarnings ? (
        <div style={{ marginTop: 14 }}>
          <LogisticsButton
            variant="secondary"
            size="sm"
            onClick={onLoadMoreEarnings}
            disabled={earningsLoadingMore}
          >
            {earningsLoadingMore ? "Loading more…" : "Load more released payouts"}
          </LogisticsButton>
        </div>
      ) : null}
    </main>
  )
}

function LogisticsHistoryContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const assignmentsQuery = useInfiniteQuery({
    queryKey: logisticsQueryKey(session.accountId, "assignments", "history"),
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listMyAssignments({
          limit: "50",
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as readonly Assignment[],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.length === 50 ? lastPage[lastPage.length - 1]?.id : undefined,
    enabled: gate.access.canContinueObligations,
  })
  const earningsQuery = useInfiniteQuery({
    queryKey: logisticsQueryKey(session.accountId, "earnings", "history"),
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listRiderEarnings({
          limit: "50",
          ...(pageParam ? { before: pageParam.before, beforeId: pageParam.beforeId } : {}),
        }),
      ) as unknown as RiderEarningsView,
    initialPageParam: undefined as
      | { readonly before: string; readonly beforeId: string }
      | undefined,
    getNextPageParam: (lastPage) => riderEarningsNextCursor(lastPage.entries, 50),
    enabled: gate.access.canEarnings || gate.access.canContinueObligations,
  })
  const assignments = (assignmentsQuery.data?.pages ?? []).flatMap((page) => page)
  const earningsEntries = (earningsQuery.data?.pages ?? []).flatMap((page) => page.entries)
  return (
    <LogisticsHistoryView
      session={session}
      access={gate.access}
      assignments={assignments}
      earningsEntries={earningsEntries}
      loading={assignmentsQuery.isPending}
      earningsLoading={earningsQuery.isPending}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      assignmentsDenial={assignmentsQuery.error ? denialFrom(assignmentsQuery.error) : undefined}
      earningsDenial={earningsQuery.error ? denialFrom(earningsQuery.error) : undefined}
      assignmentsHasMore={Boolean(assignmentsQuery.hasNextPage)}
      assignmentsLoadingMore={assignmentsQuery.isFetchingNextPage}
      onLoadMoreAssignments={() => void assignmentsQuery.fetchNextPage()}
      earningsHasMore={Boolean(earningsQuery.hasNextPage)}
      earningsLoadingMore={earningsQuery.isFetchingNextPage}
      onLoadMoreEarnings={() => void earningsQuery.fetchNextPage()}
    />
  )
}

export function LogisticsHistoryScreen() {
  return (
    <LogisticsScreen active="logistics-history">
      {(session) => <LogisticsHistoryContainer session={session} />}
    </LogisticsScreen>
  )
}
