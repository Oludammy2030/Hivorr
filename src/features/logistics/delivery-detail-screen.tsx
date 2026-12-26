import { useParams } from "react-router"
import { Truck } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import { ApiClientError, type SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDateTime,
  useBreakpoint,
} from "@hivorr/design"
import type { Delivery, DenialCopy, SplitSettlement } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import {
  canOpenCommerceDispute,
  CommerceDeliverySummary,
  CommerceWorkspaceSection,
} from "@/components/commerce"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey } from "./hooks"
import { LogisticsBackLink, LogisticsPageHeader, LogisticsLinkButton } from "./ui"

export interface LogisticsDeliveryDetailViewProps {
  readonly session: SessionResponse
  readonly delivery?: Delivery
  readonly canOpenDispute?: boolean
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

function contextLabel(delivery: Delivery): string {
  return delivery.contextType === "errand" ? "Errand delivery" : "Order delivery"
}

export function LogisticsDeliveryDetailView({
  session,
  delivery,
  canOpenDispute = false,
  loading = false,
  denial,
}: LogisticsDeliveryDetailViewProps) {
  const { isMobile } = useBreakpoint()
  return (
    <main style={{ maxWidth: 1080, margin: "0 auto", padding: isMobile ? "0 0 24px" : undefined }}>
      <LogisticsBackLink to="/earn/logistics/history">Delivery history</LogisticsBackLink>
      <LogisticsPageHeader
        eyebrow="Delivery details"
        title={delivery ? contextLabel(delivery) : "Delivery details"}
        description="Participant delivery record, status-event tracking, ratings and party-only disputes. No GPS, coordinates, addresses or contacts are shown."
        action={<HistoryLink />}
      />

      {loading && !delivery ? (
        <Card>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading delivery details…
          </p>
        </Card>
      ) : denial ? (
        <div>
          <DenialNotice denial={denial} />
          <LogisticsLinkButton to="/earn/logistics/history" variant="secondary" size="sm">
            Back to history
          </LogisticsLinkButton>
        </div>
      ) : !delivery ? (
        <Card>
          <EmptyState
            icon={<Truck size={22} color={colorTokens.success} />}
            title="Delivery not available"
            description="Only the buyer/requester and assigned rider can read delivery details. Another account receives not-found."
          />
        </Card>
      ) : (
        <>
          <Card style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <StatusFor value={delivery.status} />
              <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                {contextLabel(delivery)} · Updated {formatDateTime(delivery.updatedAt)}
              </span>
            </div>
            <p
              style={{
                fontFamily: fontTokens.display,
                fontSize: 18,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 10,
              }}
            >
              {contextLabel(delivery)}
            </p>
            <CommerceDeliverySummary delivery={delivery} tone="success" />
          </Card>

          <CommerceWorkspaceSection
            contextType={delivery.contextType}
            contextId={delivery.contextId}
            viewer="rider"
            accountId={session.accountId}
            tone="success"
            initialDeliveryId={delivery.id}
            initialDelivery={delivery}
            showDeliverySummary={false}
            canOpenDispute={canOpenDispute}
            defaultTab="tracking"
          />
        </>
      )}
    </main>
  )
}

function HistoryLink() {
  return (
    <LogisticsLinkButton to="/earn/logistics/history" variant="secondary" size="sm">
      All history
    </LogisticsLinkButton>
  )
}

function LogisticsDeliveryDetailContainer({ session }: { readonly session: SessionResponse }) {
  const params = useParams<{ assignmentId: string }>()
  const assignmentId = params.assignmentId ?? ""
  const deliveryQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "delivery-by-assignment", assignmentId),
    enabled: Boolean(assignmentId),
    queryFn: async () =>
      expectResult(
        await apiClient.getDeliveryByAssignment({ assignmentId }),
      ) as unknown as Delivery,
  })
  const delivery = deliveryQuery.data
  const contextStatusQuery = useQuery({
    queryKey: logisticsQueryKey(
      session.accountId,
      "context-status",
      delivery?.contextType ?? "none",
      delivery?.contextId ?? "none",
    ),
    enabled: Boolean(delivery),
    queryFn: async () =>
      expectResult(
        delivery?.contextType === "errand"
          ? await apiClient.listErrandRatings({ id: delivery.contextId })
          : await apiClient.listOrderRatings({ id: delivery?.contextId ?? "" }),
      ) as unknown as { readonly contextStatus: string },
  })
  const settlementQuery = useQuery({
    queryKey: logisticsQueryKey(
      session.accountId,
      "context-settlement",
      delivery?.contextType ?? "none",
      delivery?.contextId ?? "none",
    ),
    enabled: Boolean(delivery),
    queryFn: async () => {
      try {
        return expectResult(
          delivery?.contextType === "errand"
            ? await apiClient.getErrandSettlement({ id: delivery.contextId })
            : await apiClient.getOrderSettlement({ id: delivery?.contextId ?? "" }),
        ) as unknown as SplitSettlement
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "NOT_FOUND") return null
        throw error
      }
    },
  })
  const canOpenDispute =
    delivery && contextStatusQuery.data
      ? canOpenCommerceDispute({
          contextType: delivery.contextType,
          status: contextStatusQuery.data.contextStatus,
          settlement: settlementQuery.data ?? null,
        })
      : false

  return (
    <LogisticsDeliveryDetailView
      session={session}
      delivery={delivery}
      canOpenDispute={canOpenDispute}
      loading={deliveryQuery.isPending}
      denial={deliveryQuery.error ? denialFrom(deliveryQuery.error) : undefined}
    />
  )
}

export function LogisticsDeliveryDetailScreen() {
  return (
    <LogisticsScreen active="logistics-delivery-detail">
      {(session) => <LogisticsDeliveryDetailContainer session={session} />}
    </LogisticsScreen>
  )
}
