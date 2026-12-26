import { useRef, useState } from "react"

import { Filter, MapPin, Navigation } from "lucide-react"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  colorTokens,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type {
  Assignment,
  DenialCopy,
  RequestPoolPage,
  SharedRequestPoolItem,
  SharedRequestPoolKind,
} from "@hivorr/shared"
import { denialFor } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { listAllOfferedAssignments, logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import { nextIdempotencyKey, type LogisticsAccess } from "./shared"
import { LogisticsAccessNotice, LogisticsButton, LogisticsPageHeader } from "./ui"

type PoolKindFilter = "" | SharedRequestPoolKind

export interface LogisticsRequestsViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly poolItems: readonly SharedRequestPoolItem[]
  readonly offeredAssignments: readonly Assignment[]
  readonly kind: PoolKindFilter
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly acceptingId?: string
  readonly acceptDenial?: DenialCopy
  readonly notice?: string
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly poolDenial?: DenialCopy
  readonly assignmentsDenial?: DenialCopy
  readonly onKindChange: (kind: PoolKindFilter) => void
  readonly onLoadMore: () => void
  readonly onAccept: (assignmentId: string) => void
  readonly onDismissDenial: () => void
}

function kindLabel(kind: SharedRequestPoolItem["kind"]): string {
  return kind === "errand" ? "Errand" : "Product delivery"
}

function matchingOffer(
  item: SharedRequestPoolItem,
  offers: readonly Assignment[],
): Assignment | undefined {
  const contextType = item.kind === "errand" ? "errand" : "order"
  return offers.find(
    (offer) =>
      offer.status === "OFFERED" &&
      offer.contextType === contextType &&
      offer.contextId === item.id,
  )
}

export function LogisticsRequestsView({
  access,
  poolItems,
  offeredAssignments,
  kind,
  loading = false,
  loadingMore = false,
  hasMore,
  acceptingId,
  acceptDenial,
  notice,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  poolDenial,
  assignmentsDenial,
  onKindChange,
  onLoadMore,
  onAccept,
  onDismissDenial,
}: LogisticsRequestsViewProps) {
  const { isDesktop } = useBreakpoint()
  const dispatchVisible = access.canAccept
  const filters: readonly { readonly value: PoolKindFilter; readonly label: string }[] = [
    { value: "", label: "All requests" },
    { value: "errand", label: "Errands" },
    { value: "delivery", label: "Deliveries" },
  ]

  return (
    <main style={{ maxWidth: 1140, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Shared request pool"
        title="Available requests"
        description="Only requests matching your verified area and capabilities are shown. Acceptance requires a server dispatch offer addressed to your provider account."
        action={
          <Pill tone="success">
            <Filter size={12} color={colorTokens.success} /> Kind filters
          </Pill>
        }
      />

      <LogisticsAccessNotice
        access={access}
        purpose="requests"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}
      {acceptDenial ? <DenialNotice denial={acceptDenial} onDismiss={onDismissDenial} /> : null}

      {dispatchVisible ? (
        <>
          <div
            style={{
              display: "flex",
              gap: 8,
              overflowX: "auto",
              marginTop: 16,
              paddingBottom: 4,
            }}
          >
            {filters.map((filter) => {
              const active = kind === filter.value
              return (
                <button
                  key={filter.value || "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onKindChange(filter.value)}
                  style={{
                    padding: "8px 11px",
                    borderRadius: 18,
                    background: active ? colorTokens.success : colorTokens.surface,
                    color: active ? colorTokens.surface : colorTokens.gray,
                    border: `1px solid ${active ? colorTokens.success : colorTokens.border}`,
                    fontSize: 11,
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                  }}
                >
                  {filter.label}
                </button>
              )
            })}
          </div>

          {loading ? (
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray, marginTop: 18 }}>
              Loading the shared request pool…
            </p>
          ) : poolDenial ? (
            <div style={{ marginTop: 18 }}>
              <DenialNotice denial={poolDenial} />
            </div>
          ) : assignmentsDenial ? (
            <div style={{ marginTop: 18 }}>
              <DenialNotice denial={assignmentsDenial} />
            </div>
          ) : poolItems.length === 0 ? (
            <Card style={{ marginTop: 18 }}>
              <EmptyState
                icon={<MapPin size={22} color={colorTokens.success} />}
                title="No matching requests right now"
                description="Only requests matching your verified area and capabilities are shown. New requests appear when buyers, sellers or requesters enter the shared pool."
              />
            </Card>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
                  gap: 14,
                  marginTop: 16,
                }}
              >
                {poolItems.map((item) => {
                  const offer = matchingOffer(item, offeredAssignments)
                  const busy = acceptingId === offer?.id
                  return (
                    <Card key={item.id}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <div style={{ minWidth: 0 }}>
                          <Pill tone={item.kind === "errand" ? "attention" : "brand"}>
                            {kindLabel(item.kind).toUpperCase()}
                          </Pill>
                          <p
                            style={{
                              fontSize: 14,
                              fontWeight: 800,
                              color: colorTokens.ink,
                              marginTop: 9,
                              overflowWrap: "anywhere",
                            }}
                          >
                            {item.itemSummary}
                          </p>
                        </div>
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <p style={{ fontSize: 17, fontWeight: 800, color: colorTokens.success }}>
                            {moneyLabel(item.quotedRiderPayout, item.currency)}
                          </p>
                          <p style={{ fontSize: 10, color: colorTokens.mutedText }}>
                            provider payout
                          </p>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 10, marginTop: 15 }}>
                        <div
                          style={{ display: "flex", flexDirection: "column", alignItems: "center" }}
                        >
                          <MapPin size={13} color={colorTokens.success} />
                          <div
                            style={{
                              height: 25,
                              width: 2,
                              background: colorTokens.border,
                              margin: "2px auto",
                            }}
                          />
                          <MapPin size={13} color={colorTokens.danger} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {item.pickupArea}
                          </p>
                          <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 23 }}>
                            {item.dropoffArea}
                          </p>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 12,
                          marginTop: 13,
                          fontSize: 10,
                          color: colorTokens.mutedText,
                          flexWrap: "wrap",
                        }}
                      >
                        <span>{item.distanceKm} km</span>
                        <span>{item.weightKg} kg</span>
                        <span>Fee {moneyLabel(item.quotedDeliveryFee, item.currency)}</span>
                        {item.expiresAt ? (
                          <span>Offer expires {formatDate(item.expiresAt)}</span>
                        ) : null}
                      </div>

                      <p
                        style={{
                          fontSize: 11,
                          color: colorTokens.gray,
                          background: colorTokens.surfaceMuted,
                          padding: 9,
                          borderRadius: 9,
                          marginTop: 11,
                          lineHeight: 1.5,
                        }}
                      >
                        {item.kind === "errand" ? "Errand request" : "Delivery request"} · posted{" "}
                        {formatDate(item.createdAt)}. Exact addresses and contact details stay
                        private.
                      </p>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          alignItems: "center",
                          gap: 8,
                          marginTop: 13,
                          flexWrap: "wrap",
                        }}
                      >
                        {offer ? (
                          <>
                            <span style={{ fontSize: 10, color: colorTokens.mutedText }}>
                              Dispatch offer addressed to you
                            </span>
                            <LogisticsButton
                              size="sm"
                              onClick={() => onAccept(offer.id)}
                              disabled={busy}
                            >
                              <Navigation size={13} color={colorTokens.surface} />
                              {busy ? "Accepting…" : "Accept request"}
                            </LogisticsButton>
                          </>
                        ) : (
                          <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                            Awaiting a dispatch offer for this request
                          </span>
                        )}
                      </div>
                    </Card>
                  )
                })}
              </div>
              {hasMore ? (
                <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
                  <LogisticsButton
                    variant="secondary"
                    size="sm"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore ? "Loading more…" : "Load more requests"}
                  </LogisticsButton>
                </div>
              ) : null}
              <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 10 }}>
                Server order is preserved; no client distance, ranking, fee or payout calculation is
                performed. Acceptance uses the server dispatch offer and an Idempotency-Key.
              </p>
            </>
          )}
        </>
      ) : (
        <Card style={{ marginTop: 18 }}>
          <EmptyState
            icon={<Navigation size={22} color={colorTokens.success} />}
            title="Dispatch details are hidden"
            description="Resolve the provider access requirements above to browse the shared request pool. No dispatch details or accept controls are shown while any gate is unmet."
          />
        </Card>
      )}
    </main>
  )
}

function LogisticsRequestsContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [kind, setKind] = useState<PoolKindFilter>("")
  const [acceptingId, setAcceptingId] = useState<string | undefined>()
  const [acceptDenial, setAcceptDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const acceptKeyRef = useRef<{ readonly id: string; readonly key: string } | null>(null)

  const poolQuery = useInfiniteQuery({
    queryKey: logisticsQueryKey(session.accountId, "pool", kind || "all"),
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.browseRequestPool({
          ...(kind ? { kind } : {}),
          limit: "20",
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as RequestPoolPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore && lastPage.page.nextCursor ? lastPage.page.nextCursor : undefined,
    enabled: gate.access.canAccept,
  })
  const offersQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "assignments", "offered"),
    queryFn: async () => listAllOfferedAssignments(),
    enabled: gate.access.canAccept,
  })

  const poolItems = (poolQuery.data?.pages ?? []).flatMap((page) => page.data)
  const offeredAssignments = offersQuery.data ?? []

  async function accept(assignmentId: string) {
    if (!gate.access.canAccept) {
      setAcceptDenial(
        denialFor("FORBIDDEN", "Provider access requirements are not met for accepting requests."),
      )
      return
    }
    setAcceptingId(assignmentId)
    setAcceptDenial(undefined)
    setNotice(undefined)
    try {
      const key = nextIdempotencyKey(
        acceptKeyRef.current?.id === assignmentId ? acceptKeyRef.current.key : null,
        () => crypto.randomUUID(),
      )
      acceptKeyRef.current = { id: assignmentId, key }
      expectResult(
        await apiClient.acceptAssignment({ id: assignmentId }, {}, { "Idempotency-Key": key }),
      )
      acceptKeyRef.current = null
      setNotice("Request accepted. Opening active assignments…")
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "pool"),
        }),
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "assignments"),
        }),
      ])
      navigate("/earn/logistics/active")
    } catch (error) {
      setAcceptDenial(denialFrom(error))
    } finally {
      setAcceptingId(undefined)
    }
  }

  return (
    <LogisticsRequestsView
      session={session}
      access={gate.access}
      poolItems={poolItems}
      offeredAssignments={offeredAssignments}
      kind={kind}
      loading={poolQuery.isPending || offersQuery.isPending}
      loadingMore={poolQuery.isFetchingNextPage}
      hasMore={Boolean(poolQuery.hasNextPage)}
      acceptingId={acceptingId}
      acceptDenial={acceptDenial}
      notice={notice}
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      poolDenial={poolQuery.error ? denialFrom(poolQuery.error) : undefined}
      assignmentsDenial={offersQuery.error ? denialFrom(offersQuery.error) : undefined}
      onKindChange={(value) => {
        setKind(value)
        setAcceptDenial(undefined)
        setNotice(undefined)
      }}
      onLoadMore={() => void poolQuery.fetchNextPage()}
      onAccept={(assignmentId) => void accept(assignmentId)}
      onDismissDenial={() => setAcceptDenial(undefined)}
    />
  )
}

export function LogisticsRequestsScreen() {
  return (
    <LogisticsScreen active="logistics-requests">
      {(session) => <LogisticsRequestsContainer session={session} />}
    </LogisticsScreen>
  )
}
