import { useEffect, useRef, useState, type ReactNode } from "react"

import { CheckCircle, MessageCircle, Package, Truck, Wallet } from "lucide-react"
import { useParams } from "react-router"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiClientError } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  LinkButton,
  Pill,
  SectionHeader,
  SelectField,
  StatusFor,
  TextAreaField,
  colorTokens,
  fontTokens,
  formatDateTime,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  ORDER_STATUSES,
  type DenialCopy,
  type Order,
  type OrderDetail,
  type OrderEvent,
  type OrderStatus,
  type SplitSettlement,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { canOpenCommerceDispute, CommerceWorkspaceSection } from "@/components/commerce"
import { MarketScreen } from "@/app/shells/market-shell"

import { MarketBackLink, MarketMediaSurface } from "./ui"

interface OrderListPage {
  readonly data: readonly Order[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

const BUYER_CANCELLABLE_STATUSES: readonly OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
]

const CANCEL_REASON_DENIAL: DenialCopy = {
  title: "Add a cancellation reason",
  explanation: "Enter at least 3 characters explaining why you are cancelling this order.",
}

function orderReference(order: Pick<Order, "id" | "invoiceReference">): string {
  return order.invoiceReference ?? order.id
}

function confirmationTitle(status: OrderStatus): string {
  if (status === "PENDING_PAYMENT") return "Your order is awaiting payment."
  if (status === "DISPATCHED") return "Your order is on its way."
  if (status === "DELIVERED") return "Your order was delivered."
  if (status === "COMPLETED") return "Your order is complete."
  if (status === "CANCELLED") return "This order was cancelled."
  if (status === "DISPUTED") return "This order is under dispute."
  if (status === "REFUNDED") return "This order was refunded."
  return "Your order is confirmed."
}

export interface MarketOrderConfirmationViewProps {
  readonly order: OrderDetail | null
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function MarketOrderConfirmationView({
  order,
  loading = false,
  denial,
}: MarketOrderConfirmationViewProps) {
  const { isMobile } = useBreakpoint()

  return (
    <main
      style={{
        minHeight: "calc(100vh - 68px)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        padding: isMobile ? "16px 16px 90px" : 20,
      }}
    >
      {loading && !order ? (
        <Card padding={isMobile ? 22 : 34}>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading order confirmation…
          </p>
        </Card>
      ) : !order ? (
        <Card padding={isMobile ? 22 : 34}>
          <div style={{ maxWidth: 460 }}>
            {denial ? <DenialNotice denial={denial} /> : null}
            <EmptyState
              icon={<Package size={22} color={colorTokens.brand} />}
              title="Order confirmation unavailable"
              description="This order could not be loaded. Open My Orders to review the orders on your account."
              action={
                <LinkButton to="/explore/market/orders" size="sm">
                  My orders
                </LinkButton>
              }
            />
          </div>
        </Card>
      ) : (
        <Card padding={isMobile ? 22 : 34}>
          <div style={{ textAlign: "center", maxWidth: 440 }}>
            <div
              style={{
                width: 76,
                height: 76,
                borderRadius: 24,
                background: colorTokens.successTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 20px",
              }}
            >
              <CheckCircle size={38} color={colorTokens.success} />
            </div>
            <Pill tone="success">ORDER PLACED</Pill>
            <h1
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                color: colorTokens.ink,
                fontSize: isMobile ? 23 : 27,
                marginTop: 12,
              }}
            >
              {confirmationTitle(order.status)}
            </h1>
            <p style={{ fontSize: 14, lineHeight: 1.65, color: colorTokens.gray, marginTop: 10 }}>
              Order <strong style={{ color: colorTokens.ink }}>#{orderReference(order)}</strong> was
              received by the server. We’ll show seller and delivery updates on the order screen as
              they are recorded.
            </p>
            <div
              style={{
                background: colorTokens.surfaceMuted,
                borderRadius: 14,
                padding: 15,
                marginTop: 20,
                textAlign: "left",
                display: "flex",
                gap: 10,
              }}
            >
              <Truck size={19} color={colorTokens.brand} />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    Order status
                  </p>
                  <StatusFor value={order.status} />
                </div>
                <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 5 }}>
                  Placed {formatDateTime(order.placedAt)}
                </p>
                <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
                  Buyer payment {moneyLabel(order.buyerPayment, order.currency)}
                </p>
                <p
                  style={{
                    fontSize: 11,
                    color: colorTokens.mutedText,
                    marginTop: 5,
                    lineHeight: 1.5,
                  }}
                >
                  Delivering to {order.deliveryAddress.recipientName}, {order.deliveryAddress.city},{" "}
                  {order.deliveryAddress.state}. Delivery timing is confirmed by the seller after
                  payment and dispatch.
                </p>
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                gap: 9,
                marginTop: 20,
              }}
            >
              <LinkButton to="/explore/market" variant="secondary">
                Back to market
              </LinkButton>
              <LinkButton to={`/explore/market/orders/${order.id}`}>
                {order.status === "PENDING_PAYMENT" ? "View order & pay" : "View order"}
              </LinkButton>
            </div>
          </div>
        </Card>
      )}
    </main>
  )
}

function MarketOrderConfirmationContainer() {
  const params = useParams<{ orderId: string }>()
  const orderId = params.orderId ?? ""
  const orderQuery = useQuery({
    queryKey: ["market", "order", orderId],
    enabled: Boolean(orderId),
    queryFn: async () =>
      expectResult(await apiClient.getMyOrder({ id: orderId })) as unknown as OrderDetail,
  })

  return (
    <MarketOrderConfirmationView
      order={orderQuery.data ?? null}
      loading={orderQuery.isPending}
      denial={orderQuery.error ? denialFrom(orderQuery.error) : undefined}
    />
  )
}

export function MarketOrderConfirmationScreen() {
  return (
    <MarketScreen active="market-order-confirmation">
      {() => <MarketOrderConfirmationContainer />}
    </MarketScreen>
  )
}

export interface MarketOrdersViewProps {
  readonly orders: readonly Order[]
  readonly events: readonly OrderEvent[]
  readonly eventsLoading?: boolean
  readonly eventsDenial?: DenialCopy
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly statusFilter: string
  readonly onStatusFilterChange: (value: string) => void
}

function OrderEventTimeline({
  events,
  loading,
  denial,
}: {
  readonly events: readonly OrderEvent[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}) {
  if (loading && events.length === 0) {
    return (
      <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
        Loading order updates…
      </p>
    )
  }
  if (denial) return <DenialNotice denial={denial} />
  if (events.length === 0) {
    return (
      <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55 }}>
        No order updates have been recorded yet. Seller and delivery events will appear here as the
        server receives them.
      </p>
    )
  }
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {events.map((event, index) => (
        <div
          key={event.id}
          style={{
            display: "flex",
            gap: 12,
            paddingTop: index === 0 ? 0 : 12,
            marginTop: index === 0 ? 0 : 12,
            borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: colorTokens.brandTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <CheckCircle size={13} color={colorTokens.brand} />
            </span>
            {index < events.length - 1 ? (
              <span
                style={{
                  width: 2,
                  flex: 1,
                  background: colorTokens.border,
                  marginTop: 4,
                }}
              />
            ) : null}
          </div>
          <div style={{ minWidth: 0, paddingBottom: 4 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <StatusFor value={event.status} />
              <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                {formatDateTime(event.occurredAt)}
              </span>
            </div>
            <p style={{ fontSize: 13, color: colorTokens.ink, marginTop: 5, lineHeight: 1.45 }}>
              {event.summary}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

export function MarketOrdersView({
  orders,
  events,
  eventsLoading = false,
  eventsDenial,
  loading = false,
  denial,
  loadingMore = false,
  hasMore,
  onLoadMore,
  statusFilter,
  onStatusFilterChange,
}: MarketOrdersViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const latest = orders[0]
  const statusOptions = [
    { value: "", label: "All orders" },
    ...ORDER_STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
  ]

  return (
    <main
      style={{
        maxWidth: 1050,
        margin: "0 auto",
        padding: isMobile ? "24px 16px 90px" : "34px 32px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Pill tone="brand">LOCAL MARKET</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 10,
            }}
          >
            Orders
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Purchases and delivery updates in one place
          </p>
        </div>
        <div style={{ minWidth: 190 }}>
          <SelectField
            label="Order status"
            value={statusFilter}
            onChange={onStatusFilterChange}
            options={statusOptions}
            emptyLabel="All orders"
          />
        </div>
      </div>

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      {loading && orders.length === 0 ? (
        <Card style={{ marginTop: 22 }}>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading your orders…
          </p>
        </Card>
      ) : orders.length === 0 ? (
        <Card style={{ marginTop: 22 }}>
          <EmptyState
            icon={<Package size={22} color={colorTokens.brand} />}
            title="No orders yet"
            description="Local Market orders appear here after you check out. Each order keeps its server status, totals and event history."
            action={
              <LinkButton to="/explore/market/browse" size="sm">
                Browse products
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "0.7fr 1.3fr" : "1fr",
              gap: 18,
              marginTop: 22,
              alignItems: "start",
            }}
          >
            <Card>
              <Pill tone="brand">LATEST ORDER</Pill>
              <div style={{ display: "flex", gap: 12, marginTop: 14, alignItems: "center" }}>
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 12,
                    flexShrink: 0,
                    overflow: "hidden",
                  }}
                >
                  <MarketMediaSurface
                    title={`Order ${orderReference(latest)}`}
                    hasMedia={false}
                    height={72}
                    compact
                    radius={12}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <p
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: colorTokens.ink,
                      overflowWrap: "anywhere",
                    }}
                  >
                    Order #{orderReference(latest)}
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                    {formatDateTime(latest.placedAt)}
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 4 }}>
                    {moneyLabel(latest.buyerPayment, latest.currency)}
                  </p>
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <StatusFor value={latest.status} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                <LinkButton
                  to={`/explore/market/orders/${latest.id}`}
                  size="sm"
                  variant="secondary"
                >
                  View order
                </LinkButton>
                <LinkButton
                  to={`/messages?contextType=order&contextId=${latest.id}`}
                  size="sm"
                  variant="ghost"
                  icon={<MessageCircle size={12} color={colorTokens.gray} />}
                >
                  Contact seller
                </LinkButton>
              </div>
            </Card>
            <Card>
              <SectionHeader
                title="Delivery updates"
                description="Server-recorded order events for your latest order"
              />
              <OrderEventTimeline events={events} loading={eventsLoading} denial={eventsDenial} />
            </Card>
          </div>

          <section style={{ marginTop: 22 }}>
            <SectionHeader
              title="Your orders"
              description={`${orders.length} orders loaded from the server`}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {orders.map((order) => (
                <Card key={order.id} padding={16}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                      <div
                        style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
                      >
                        <StatusFor value={order.status} />
                        <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                          {formatDateTime(order.placedAt)}
                        </span>
                      </div>
                      <p
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          color: colorTokens.ink,
                          marginTop: 8,
                          overflowWrap: "anywhere",
                        }}
                      >
                        Order #{orderReference(order)}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                        Store {order.storeId}
                      </p>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <p
                        style={{
                          fontFamily: fontTokens.display,
                          fontSize: 16,
                          fontWeight: 800,
                          color: colorTokens.brand,
                        }}
                      >
                        {moneyLabel(order.buyerPayment, order.currency)}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                        {formatDateTime(order.placedAt)}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <LinkButton
                      to={`/explore/market/orders/${order.id}`}
                      size="sm"
                      variant="secondary"
                    >
                      Order details
                    </LinkButton>
                    <LinkButton
                      to={`/messages?contextType=order&contextId=${order.id}`}
                      size="sm"
                      variant="ghost"
                      icon={<MessageCircle size={12} color={colorTokens.gray} />}
                    >
                      Contact seller
                    </LinkButton>
                  </div>
                </Card>
              ))}
            </div>
            {hasMore ? (
              <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
                <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
                  {loadingMore ? "Loading more…" : "Show more orders"}
                </Button>
              </div>
            ) : null}
          </section>
        </>
      )}
    </main>
  )
}

function MarketOrdersContainer() {
  const [statusFilter, setStatusFilter] = useState("")
  const ordersQuery = useInfiniteQuery({
    queryKey: ["market", "orders", statusFilter],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listMyOrders({
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: "20",
        }),
      ) as unknown as OrderListPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore && lastPage.page.nextCursor ? lastPage.page.nextCursor : undefined,
  })
  const orders = (ordersQuery.data?.pages ?? []).flatMap((page) => page.data)
  const latestOrderId = orders[0]?.id ?? ""
  const eventsQuery = useQuery({
    queryKey: ["market", "order-events", latestOrderId],
    enabled: Boolean(latestOrderId),
    queryFn: async () =>
      expectResult(
        await apiClient.listMyOrderEvents({ id: latestOrderId }),
      ) as unknown as readonly OrderEvent[],
  })

  return (
    <MarketOrdersView
      orders={orders}
      events={eventsQuery.data ?? []}
      eventsLoading={eventsQuery.isPending}
      eventsDenial={eventsQuery.error ? denialFrom(eventsQuery.error) : undefined}
      loading={ordersQuery.isPending}
      denial={ordersQuery.error ? denialFrom(ordersQuery.error) : undefined}
      loadingMore={ordersQuery.isFetchingNextPage}
      hasMore={Boolean(ordersQuery.hasNextPage)}
      onLoadMore={() => void ordersQuery.fetchNextPage()}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
    />
  )
}

export function MarketOrdersScreen() {
  return <MarketScreen active="market-orders">{() => <MarketOrdersContainer />}</MarketScreen>
}

function DetailRow({
  label,
  value,
  strong = false,
}: {
  readonly label: string
  readonly value: string
  readonly strong?: boolean
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 8,
        fontSize: 12,
        fontWeight: strong ? 800 : 500,
        color: strong ? colorTokens.ink : colorTokens.gray,
      }}
    >
      <span>{label}</span>
      <span style={{ textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  )
}

export type MarketOrderDialog = "fund" | "confirm" | "cancel" | null

export interface MarketOrderDetailViewProps {
  readonly order: OrderDetail | null
  readonly events: readonly OrderEvent[]
  readonly settlement: SplitSettlement | null
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly eventsLoading?: boolean
  readonly eventsDenial?: DenialCopy
  readonly settlementLoading?: boolean
  readonly settlementDenial?: DenialCopy
  readonly dialog: MarketOrderDialog
  readonly funding?: boolean
  readonly fundDenial?: DenialCopy
  readonly confirming?: boolean
  readonly confirmDenial?: DenialCopy
  readonly cancelling?: boolean
  readonly cancelDenial?: DenialCopy
  readonly cancelReason: string
  readonly onCancelReasonChange: (value: string) => void
  readonly onOpenDialog: (dialog: Exclude<MarketOrderDialog, null>) => void
  readonly onCloseDialog: () => void
  readonly onFund: () => void
  readonly onConfirm: () => void
  readonly onCancel: () => void
  readonly workspace?: ReactNode
}

export function MarketOrderDetailView({
  order,
  events,
  settlement,
  loading = false,
  denial,
  eventsLoading = false,
  eventsDenial,
  settlementLoading = false,
  settlementDenial,
  dialog,
  funding = false,
  fundDenial,
  confirming = false,
  confirmDenial,
  cancelling = false,
  cancelDenial,
  cancelReason,
  onCancelReasonChange,
  onOpenDialog,
  onCloseDialog,
  onFund,
  onConfirm,
  onCancel,
  workspace,
}: MarketOrderDetailViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()

  if (loading && !order) {
    return (
      <main
        style={{
          maxWidth: 960,
          margin: "0 auto",
          padding: isMobile ? "22px 16px 90px" : "32px",
        }}
      >
        <MarketBackLink to="/explore/market/orders">My orders</MarketBackLink>
        <Card>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading order details…
          </p>
        </Card>
      </main>
    )
  }

  if (!order) {
    return (
      <main
        style={{
          maxWidth: 960,
          margin: "0 auto",
          padding: isMobile ? "22px 16px 90px" : "32px",
        }}
      >
        <MarketBackLink to="/explore/market/orders">My orders</MarketBackLink>
        {denial ? <DenialNotice denial={denial} /> : null}
        <Card>
          <EmptyState
            icon={<Package size={22} color={colorTokens.brand} />}
            title="Order not available"
            description="This order is not available on your account, or it could not be loaded. Only the buyer can read their own order."
            action={
              <LinkButton to="/explore/market/orders" size="sm">
                My orders
              </LinkButton>
            }
          />
        </Card>
      </main>
    )
  }

  const canCancel = BUYER_CANCELLABLE_STATUSES.includes(order.status)
  const canFund = order.status === "PENDING_PAYMENT"
  const canConfirm = order.status === "DELIVERED"
  const reference = orderReference(order)

  return (
    <main
      style={{
        maxWidth: 960,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "32px",
      }}
    >
      <MarketBackLink to="/explore/market/orders">My orders</MarketBackLink>
      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
          marginTop: 16,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <StatusFor value={order.status} />
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: isMobile ? 22 : 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 9,
              overflowWrap: "anywhere",
            }}
          >
            Order #{reference}
          </h1>
          <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 4 }}>
            Placed {formatDateTime(order.placedAt)}
            {order.invoiceReference ? ` · Invoice ${order.invoiceReference}` : ""}
          </p>
        </div>
        <LinkButton
          to={`/messages?contextType=order&contextId=${order.id}`}
          size="sm"
          variant="secondary"
          icon={<MessageCircle size={12} color={colorTokens.brand} />}
        >
          Contact seller
        </LinkButton>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
          gap: 18,
          marginTop: 20,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Items
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 14 }}>
              {order.items.map((item) => (
                <div key={item.id} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 12,
                      flexShrink: 0,
                      overflow: "hidden",
                    }}
                  >
                    <MarketMediaSurface
                      title={item.productTitle}
                      hasMedia={false}
                      height={64}
                      compact
                      radius={12}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {item.productTitle}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      Qty {item.quantity} · {moneyLabel(item.unitPriceAmount, item.currency)} each
                      {item.sku ? ` · SKU ${item.sku}` : ""}
                    </p>
                  </div>
                  <strong style={{ fontSize: 12, color: colorTokens.ink, flexShrink: 0 }}>
                    {moneyLabel(item.lineSubtotalAmount, item.currency)}
                  </strong>
                </div>
              ))}
            </div>
            <div
              style={{
                borderTop: `1px solid ${colorTokens.border}`,
                marginTop: 16,
                paddingTop: 14,
              }}
            >
              <DetailRow
                label="Item subtotal"
                value={moneyLabel(order.itemSubtotal, order.currency)}
              />
              <DetailRow
                label="Delivery fee"
                value={moneyLabel(order.deliveryFee, order.currency)}
              />
              <DetailRow
                label="Buyer payment"
                value={moneyLabel(order.buyerPayment, order.currency)}
                strong
              />
            </div>
          </Card>

          <Card>
            <SectionHeader
              title="Order timeline"
              description="Append-only order events returned by the server"
            />
            <OrderEventTimeline events={events} loading={eventsLoading} denial={eventsDenial} />
          </Card>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Delivery details
            </h2>
            <div
              style={{
                fontSize: 12,
                color: colorTokens.gray,
                lineHeight: 1.55,
                marginTop: 10,
              }}
            >
              <p style={{ fontWeight: 700, color: colorTokens.ink }}>
                {order.deliveryAddress.recipientName}
              </p>
              <p style={{ marginTop: 4 }}>{order.deliveryAddress.phone}</p>
              <p style={{ marginTop: 4 }}>{order.deliveryAddress.addressLine1}</p>
              {order.deliveryAddress.addressLine2 ? (
                <p>{order.deliveryAddress.addressLine2}</p>
              ) : null}
              <p>
                {order.deliveryAddress.city}, {order.deliveryAddress.state}{" "}
                {order.deliveryAddress.postalCode ?? ""}
              </p>
              <p>{order.deliveryAddress.country}</p>
            </div>
            <p
              style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 10, lineHeight: 1.5 }}
            >
              Delivery details are visible only to participants of this order.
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
              Payment & settlement
            </h2>
            <div style={{ marginTop: 10 }}>
              <DetailRow label="Order status" value={statusLabel(order.status)} />
              <DetailRow label="Paid at" value={formatDateTime(order.paidAt)} />
              <DetailRow label="Invoice" value={order.invoiceReference ?? "Not issued"} />
              <DetailRow
                label="Buyer payment"
                value={moneyLabel(order.buyerPayment, order.currency)}
                strong
              />
            </div>

            {settlementLoading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginTop: 12 }}>
                Loading settlement…
              </p>
            ) : settlementDenial ? (
              <div style={{ marginTop: 12 }}>
                <DenialNotice denial={settlementDenial} />
              </div>
            ) : settlement ? (
              <div
                style={{
                  borderTop: `1px solid ${colorTokens.border}`,
                  marginTop: 14,
                  paddingTop: 12,
                }}
              >
                <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink }}>
                  Escrow and split
                </p>
                <DetailRow label="Escrow state" value={statusLabel(settlement.escrowState)} />
                <DetailRow label="Settlement status" value={statusLabel(settlement.status)} />
                <DetailRow
                  label="Escrow in"
                  value={moneyLabel(settlement.escrowIn, settlement.currency)}
                />
                <DetailRow label="Held" value={moneyLabel(settlement.held, settlement.currency)} />
                <DetailRow
                  label="Released"
                  value={moneyLabel(settlement.released, settlement.currency)}
                />
                <DetailRow
                  label="Refunded"
                  value={moneyLabel(settlement.refunded, settlement.currency)}
                />
                <DetailRow
                  label="Seller commission"
                  value={moneyLabel(settlement.sellerCommission, settlement.currency)}
                />
                <DetailRow
                  label="Seller payout"
                  value={moneyLabel(settlement.sellerPayout, settlement.currency)}
                />
                <DetailRow
                  label="Rider payout"
                  value={moneyLabel(settlement.riderPayout, settlement.currency)}
                />
                <DetailRow
                  label="Platform fee"
                  value={moneyLabel(settlement.platformFee, settlement.currency)}
                />
                <DetailRow
                  label="Seller commission rate"
                  value={
                    settlement.sellerCommissionBps === null
                      ? "Not recorded"
                      : `${settlement.sellerCommissionBps} bps`
                  }
                />
                <DetailRow
                  label="Rider share rate"
                  value={
                    settlement.riderShareBps === null
                      ? "Not recorded"
                      : `${settlement.riderShareBps} bps`
                  }
                />
                <DetailRow label="Funded at" value={formatDateTime(settlement.fundedAt)} />
                <DetailRow label="Released at" value={formatDateTime(settlement.releasedAt)} />
                <DetailRow
                  label="Release trigger"
                  value={
                    settlement.releaseTrigger === null
                      ? "Not released"
                      : statusLabel(settlement.releaseTrigger)
                  }
                />
              </div>
            ) : (
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  marginTop: 12,
                  lineHeight: 1.55,
                }}
              >
                {order.status === "PENDING_PAYMENT"
                  ? "No settlement exists yet. Funding the order creates the server-held escrow settlement and split."
                  : "No escrow settlement record is available for this order."}
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
              {canFund ? (
                <Button
                  type="button"
                  onClick={() => onOpenDialog("fund")}
                  icon={<Wallet size={15} color={colorTokens.surface} />}
                >
                  Fund order
                </Button>
              ) : null}
              {canConfirm ? (
                <Button type="button" variant="secondary" onClick={() => onOpenDialog("confirm")}>
                  Confirm receipt
                </Button>
              ) : null}
              {canCancel ? (
                <Button type="button" variant="danger" onClick={() => onOpenDialog("cancel")}>
                  Cancel order
                </Button>
              ) : null}
              {!canFund && !canConfirm && !canCancel ? (
                <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.55 }}>
                  No buyer action is needed for this order status. Contact the seller through
                  Messages if you need help.
                </p>
              ) : null}
            </div>
          </Card>

          <InfoNote tone="brand" icon={<Wallet size={16} />} title="Server-owned totals">
            Totals, fees, payout splits and escrow state come from the server. Funding an order
            moves no money in the browser; the wallet and settlement services remain the authority.
          </InfoNote>
        </div>
      </div>

      {workspace ? <div style={{ marginTop: 18 }}>{workspace}</div> : null}

      {dialog === "fund" ? (
        <FinancialActionDialog
          eyebrow="Fund Local Market order"
          title="Fund this order with your Hivorr wallet?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server will charge your shared Hivorr wallet and hold the split in escrow for
                order <strong style={{ color: colorTokens.ink }}>#{reference}</strong>.
              </p>
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 13,
                  marginTop: 12,
                }}
              >
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Buyer payment</p>
                <p
                  style={{ fontSize: 17, fontWeight: 800, color: colorTokens.brand, marginTop: 2 }}
                >
                  {moneyLabel(order.buyerPayment, order.currency)}
                </p>
              </div>
            </div>
          }
          confirmLabel="Fund order"
          busyLabel="Funding order…"
          busy={funding}
          denial={fundDenial}
          onConfirm={onFund}
          onClose={onCloseDialog}
        />
      ) : null}

      {dialog === "confirm" ? (
        <FinancialActionDialog
          eyebrow="Confirm order receipt"
          title="Confirm you received this order?"
          summary={
            <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
              Confirming tells the server to release the escrow split for order{" "}
              <strong style={{ color: colorTokens.ink }}>#{reference}</strong> to the seller and
              rider according to the recorded settlement. This cannot be undone.
            </p>
          }
          confirmLabel="Confirm receipt"
          busyLabel="Confirming…"
          busy={confirming}
          denial={confirmDenial}
          onConfirm={onConfirm}
          onClose={onCloseDialog}
        />
      ) : null}

      {dialog === "cancel" ? (
        <FinancialActionDialog
          eyebrow="Cancel Local Market order"
          title="Cancel this order?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server checks whether this order is still inside the buyer cancellation boundary
                and decides the refund route. Enter a reason so the cancellation event is clear.
              </p>
              <div style={{ marginTop: 12 }}>
                <TextAreaField
                  label="Reason for cancellation *"
                  value={cancelReason}
                  onChange={onCancelReasonChange}
                  rows={3}
                  placeholder="Explain why you need to cancel this order"
                />
              </div>
            </div>
          }
          confirmLabel="Cancel order"
          busyLabel="Cancelling…"
          busy={cancelling}
          denial={cancelDenial}
          onConfirm={onCancel}
          onClose={onCloseDialog}
        />
      ) : null}
    </main>
  )
}

function MarketOrderDetailContainer({ accountId }: { readonly accountId: string }) {
  const params = useParams<{ orderId: string }>()
  const orderId = params.orderId ?? ""
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<MarketOrderDialog>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [funding, setFunding] = useState(false)
  const [fundDenial, setFundDenial] = useState<DenialCopy | undefined>()
  const [confirming, setConfirming] = useState(false)
  const [confirmDenial, setConfirmDenial] = useState<DenialCopy | undefined>()
  const [cancelling, setCancelling] = useState(false)
  const [cancelDenial, setCancelDenial] = useState<DenialCopy | undefined>()
  const fundKey = useRef<string | null>(null)

  const orderQuery = useQuery({
    queryKey: ["market", "order", orderId],
    enabled: Boolean(orderId),
    queryFn: async () =>
      expectResult(await apiClient.getMyOrder({ id: orderId })) as unknown as OrderDetail,
  })

  useEffect(() => {
    setDialog(null)
    setCancelReason("")
    setFundDenial(undefined)
    setConfirmDenial(undefined)
    setCancelDenial(undefined)
    fundKey.current = null
  }, [orderId])

  const order = orderQuery.data ?? null
  const eventsQuery = useQuery({
    queryKey: ["market", "order-events", orderId],
    enabled: Boolean(orderId) && Boolean(order),
    queryFn: async () =>
      expectResult(
        await apiClient.listMyOrderEvents({ id: orderId }),
      ) as unknown as readonly OrderEvent[],
  })
  const settlementQuery = useQuery({
    queryKey: ["market", "order-settlement", orderId],
    enabled: Boolean(orderId) && Boolean(order) && order?.status !== "PENDING_PAYMENT",
    queryFn: async () => {
      try {
        return expectResult(
          await apiClient.getOrderSettlement({ id: orderId }),
        ) as unknown as SplitSettlement | null
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "NOT_FOUND") return null
        throw error
      }
    },
  })

  function openDialog(next: Exclude<MarketOrderDialog, null>) {
    setCancelReason("")
    setFundDenial(undefined)
    setConfirmDenial(undefined)
    setCancelDenial(undefined)
    setDialog(next)
  }

  function closeDialog() {
    if (funding || confirming || cancelling) return
    setDialog(null)
  }

  async function refreshOrder() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["market", "order", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["market", "order-events", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["market", "order-settlement", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["market", "orders"] }),
      queryClient.invalidateQueries({ queryKey: ["market", "wallet-balance"] }),
    ])
  }

  async function fund() {
    setFunding(true)
    setFundDenial(undefined)
    try {
      const key = fundKey.current ?? crypto.randomUUID()
      fundKey.current = key
      const settlement = expectResult(
        await apiClient.fundOrder({ id: orderId }, {}, { "Idempotency-Key": key }),
      ) as unknown as SplitSettlement
      fundKey.current = null
      queryClient.setQueryData(["market", "order-settlement", orderId], settlement)
      setDialog(null)
      await refreshOrder()
    } catch (error) {
      setFundDenial(denialFrom(error))
    } finally {
      setFunding(false)
    }
  }

  async function confirmReceipt() {
    setConfirming(true)
    setConfirmDenial(undefined)
    try {
      expectResult(await apiClient.confirmOrder({ id: orderId }, {}))
      setDialog(null)
      await refreshOrder()
    } catch (error) {
      setConfirmDenial(denialFrom(error))
    } finally {
      setConfirming(false)
    }
  }

  async function cancelOrder() {
    const reason = cancelReason.trim()
    if (reason.length < 3) {
      setCancelDenial(CANCEL_REASON_DENIAL)
      return
    }
    setCancelling(true)
    setCancelDenial(undefined)
    try {
      expectResult(await apiClient.cancelMyOrder({ id: orderId }, { reason }))
      setDialog(null)
      await refreshOrder()
    } catch (error) {
      setCancelDenial(denialFrom(error))
    } finally {
      setCancelling(false)
    }
  }

  return (
    <MarketOrderDetailView
      order={order}
      events={eventsQuery.data ?? []}
      settlement={settlementQuery.data ?? null}
      loading={orderQuery.isPending}
      denial={orderQuery.error ? denialFrom(orderQuery.error) : undefined}
      eventsLoading={eventsQuery.isPending}
      eventsDenial={eventsQuery.error ? denialFrom(eventsQuery.error) : undefined}
      settlementLoading={settlementQuery.isPending && Boolean(order)}
      settlementDenial={settlementQuery.error ? denialFrom(settlementQuery.error) : undefined}
      dialog={dialog}
      funding={funding}
      fundDenial={fundDenial}
      confirming={confirming}
      confirmDenial={confirmDenial}
      cancelling={cancelling}
      cancelDenial={cancelDenial}
      cancelReason={cancelReason}
      onCancelReasonChange={(value) => {
        setCancelReason(value)
        setCancelDenial(undefined)
      }}
      onOpenDialog={openDialog}
      onCloseDialog={closeDialog}
      onFund={() => void fund()}
      onConfirm={() => void confirmReceipt()}
      onCancel={() => void cancelOrder()}
      workspace={
        order ? (
          <CommerceWorkspaceSection
            contextType="order"
            contextId={order.id}
            viewer="recipient"
            accountId={accountId}
            tone="brand"
            canOpenDispute={canOpenCommerceDispute({
              contextType: "order",
              status: order.status,
              settlement: settlementQuery.data ?? null,
            })}
          />
        ) : undefined
      }
    />
  )
}

export function MarketOrderDetailScreen() {
  return (
    <MarketScreen active="market-order-detail">
      {(session) => <MarketOrderDetailContainer accountId={session.accountId} />}
    </MarketScreen>
  )
}
