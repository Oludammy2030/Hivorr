import { useEffect, useState, type ReactNode } from "react"

import { CheckCircle, Clock, FileText, Package, Truck } from "lucide-react"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiClientError, type SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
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
  denialFor,
  type DenialCopy,
  type LaneStatus,
  type Order,
  type OrderEvent,
  type OrderInvoice,
  type SellerOrderDetail,
  type SplitSettlement,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { canOpenCommerceDispute, CommerceWorkspaceSection } from "@/components/commerce"
import { SellerScreen } from "@/app/shells/seller-shell"

import {
  canIssueOrderInvoiceStatus,
  canSellerCancelOrderStatus,
  orderReference,
  sellerAccessFrom,
  sellerOrderIfMatchHeaders,
} from "./shared"
import {
  SellerAccessNotice,
  SellerButton,
  SellerFieldNote,
  SellerLinkButton,
  SellerPageHeader,
  SellerStatTile,
} from "./ui"

export type SellerOrderDialog = "accept" | "ready" | "cancel" | "issue-invoice"

interface SellerOrderPage {
  readonly data: readonly Order[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

export interface SellerOrdersViewProps {
  readonly session: SessionResponse
  readonly sellerLane?: LaneStatus
  readonly orders: readonly Order[]
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly statusFilter: string
  readonly onStatusFilterChange: (value: string) => void
  readonly denial?: DenialCopy
  readonly notice?: string
  readonly selectedOrderId?: string
  readonly selectedOrder?: SellerOrderDetail | null
  readonly selectedLoading?: boolean
  readonly selectedDenial?: DenialCopy
  readonly events?: readonly OrderEvent[]
  readonly eventsLoading?: boolean
  readonly eventsDenial?: DenialCopy
  readonly onSelectOrder: (orderId: string | undefined) => void
  readonly dialog?: SellerOrderDialog
  readonly actionBusy?: boolean
  readonly actionDenial?: DenialCopy
  readonly cancelReason: string
  readonly onCancelReasonChange: (value: string) => void
  readonly onOpenDialog: (dialog: SellerOrderDialog, order: SellerOrderDetail) => void
  readonly onCloseDialog: () => void
  readonly onConfirmAccept: () => void
  readonly onConfirmReady: () => void
  readonly onConfirmCancel: () => void
  readonly onConfirmIssueInvoice: () => void
  readonly workspace?: ReactNode
}

function DetailValue({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div
      style={{
        background: colorTokens.surfaceMuted,
        borderRadius: 12,
        padding: 11,
        minWidth: 0,
      }}
    >
      <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{label}</p>
      <p
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: colorTokens.ink,
          marginTop: 4,
          overflowWrap: "anywhere",
        }}
      >
        {value}
      </p>
    </div>
  )
}

export function SellerOrdersView({
  session,
  sellerLane,
  orders,
  loading = false,
  loadingMore = false,
  hasMore,
  onLoadMore,
  statusFilter,
  onStatusFilterChange,
  denial,
  notice,
  selectedOrderId,
  selectedOrder,
  selectedLoading = false,
  selectedDenial,
  events = [],
  eventsLoading = false,
  eventsDenial,
  onSelectOrder,
  dialog,
  actionBusy = false,
  actionDenial,
  cancelReason,
  onCancelReasonChange,
  onOpenDialog,
  onCloseDialog,
  onConfirmAccept,
  onConfirmReady,
  onConfirmCancel,
  onConfirmIssueInvoice,
  workspace,
}: SellerOrdersViewProps) {
  const { isMobile } = useBreakpoint()
  const access = sellerAccessFrom(session, sellerLane)
  const canAcceptOrder = access.canFulfil
  const canContinueOrder = access.canFulfil || access.canContinueObligations
  const canIssueInvoice = access.canInvoice || access.canContinueObligations
  const paidCount = orders.filter((order) => order.status === "PAID").length
  const readyCount = orders.filter((order) => order.status === "READY_FOR_DISPATCH").length
  const completedCount = orders.filter((order) => order.status === "COMPLETED").length
  const statusOptions = [
    { value: "", label: "All orders" },
    ...ORDER_STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
  ]

  const selectedDetail =
    selectedOrder && selectedOrder.id === selectedOrderId ? selectedOrder : undefined

  const dialogTitle =
    dialog === "accept"
      ? "Accept this order?"
      : dialog === "ready"
        ? "Mark ready for dispatch?"
        : dialog === "cancel"
          ? "Cancel this order?"
          : "Issue this invoice?"

  const dialogConfirmLabel =
    dialog === "accept"
      ? "Accept order"
      : dialog === "ready"
        ? "Mark ready"
        : dialog === "cancel"
          ? "Cancel order"
          : "Issue invoice"

  const dialogConfirm =
    dialog === "accept"
      ? onConfirmAccept
      : dialog === "ready"
        ? onConfirmReady
        : dialog === "cancel"
          ? onConfirmCancel
          : onConfirmIssueInvoice

  return (
    <main style={{ maxWidth: 1120, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller orders"
        title="Seller orders"
        description="Process paid orders without entering logistics-provider controls. Every action is checked by the server against Sell activity and seller verification."
        action={
          <SellerLinkButton
            to="/earn/sell/invoices"
            variant="secondary"
            icon={<FileText size={14} />}
          >
            Invoices
          </SellerLinkButton>
        }
      />

      <SellerAccessNotice access={access} purpose="orders" laneLoading={sellerLane === undefined} />

      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <SellerStatTile
          label="Loaded orders"
          value={String(orders.length)}
          sub="Current server page"
          icon={<Package size={18} />}
          tone="brand"
        />
        <SellerStatTile
          label="Awaiting acceptance"
          value={String(paidCount)}
          sub="Paid orders loaded"
          icon={<Clock size={18} />}
          tone="attention"
        />
        <SellerStatTile
          label="Ready for dispatch"
          value={String(readyCount)}
          sub="Loaded orders"
          icon={<Truck size={18} />}
          tone="seller"
        />
        <SellerStatTile
          label="Completed"
          value={String(completedCount)}
          sub="Loaded orders"
          icon={<CheckCircle size={18} />}
          tone="success"
        />
      </div>

      <Card style={{ marginTop: 18 }}>
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-end",
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <div style={{ flex: "1 1 200px", minWidth: 180, maxWidth: 260 }}>
            <SelectField
              label="Order status"
              value={statusFilter}
              onChange={onStatusFilterChange}
              options={statusOptions}
              emptyLabel="All orders"
            />
          </div>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, paddingBottom: 12 }}>
            {orders.length} loaded · counts reflect loaded server rows
          </p>
        </div>

        {loading && orders.length === 0 ? (
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading seller orders…
          </p>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<Package size={22} color={colorTokens.seller} />}
            title="No seller orders found"
            description="Paid orders for your store appear here. Change the status filter or check again once a buyer places an order."
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {orders.map((order, index) => {
              const selected = order.id === selectedOrderId
              return (
                <div
                  key={order.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "13px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    flexWrap: isMobile ? "wrap" : "nowrap",
                    background: selected ? colorTokens.surfaceMuted : "transparent",
                  }}
                >
                  <span
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 11,
                      background: colorTokens.sellerTint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Package size={16} color={colorTokens.seller} />
                  </span>
                  <div style={{ flex: 1, minWidth: isMobile ? 160 : 0 }}>
                    <p
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: colorTokens.ink,
                        overflowWrap: "anywhere",
                      }}
                    >
                      #{orderReference(order)}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      Placed {formatDateTime(order.placedAt)}
                    </p>
                  </div>
                  <strong style={{ fontSize: 13, color: colorTokens.ink }}>
                    {moneyLabel(order.buyerPayment, order.currency)}
                  </strong>
                  <StatusFor value={order.status} />
                  <SellerButton
                    size="sm"
                    variant="secondary"
                    onClick={() => onSelectOrder(selected ? undefined : order.id)}
                  >
                    {selected ? "Close" : "View"}
                  </SellerButton>
                </div>
              )
            })}
            {hasMore ? (
              <div style={{ marginTop: 12 }}>
                <SellerButton
                  size="sm"
                  variant="secondary"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Loading more…" : "Show more orders"}
                </SellerButton>
              </div>
            ) : null}
          </div>
        )}
      </Card>

      {selectedOrderId ? (
        <Card style={{ marginTop: 18 }}>
          {selectedLoading && !selectedDetail ? (
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading order details…
            </p>
          ) : selectedDenial && !selectedDetail ? (
            <div>
              <DenialNotice denial={selectedDenial} />
              <SellerButton size="sm" variant="secondary" onClick={() => onSelectOrder(undefined)}>
                Close details
              </SellerButton>
            </div>
          ) : selectedDetail ? (
            <div>
              <SectionHeader
                title={`Order #${orderReference(selectedDetail)}`}
                description={`Placed ${formatDateTime(selectedDetail.placedAt)}`}
                action={
                  <SellerButton size="sm" variant="ghost" onClick={() => onSelectOrder(undefined)}>
                    Close
                  </SellerButton>
                }
              />

              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                  marginBottom: 14,
                }}
              >
                <StatusFor value={selectedDetail.status} />
                <Pill tone="seller">
                  Buyer payment {moneyLabel(selectedDetail.buyerPayment, selectedDetail.currency)}
                </Pill>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))",
                  gap: 10,
                }}
              >
                <DetailValue
                  label="Item subtotal"
                  value={moneyLabel(selectedDetail.itemSubtotal, selectedDetail.currency)}
                />
                <DetailValue
                  label="Delivery fee"
                  value={moneyLabel(selectedDetail.deliveryFee, selectedDetail.currency)}
                />
                <DetailValue label="Paid at" value={formatDateTime(selectedDetail.paidAt)} />
                <DetailValue
                  label="Accepted at"
                  value={formatDateTime(selectedDetail.acceptedAt)}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: 16,
                  marginTop: 18,
                  alignItems: "start",
                }}
              >
                <div>
                  <h3
                    style={{
                      fontFamily: fontTokens.display,
                      fontSize: 14,
                      fontWeight: 800,
                      color: colorTokens.ink,
                      marginBottom: 8,
                    }}
                  >
                    Items
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {selectedDetail.items.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "10px 12px",
                          borderRadius: 12,
                          background: colorTokens.surfaceMuted,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {item.productTitle}
                          </p>
                          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                            {item.sku ? `SKU ${item.sku} · ` : ""}Qty {item.quantity} · Unit{" "}
                            {moneyLabel(item.unitPriceAmount, item.currency)}
                          </p>
                        </div>
                        <strong style={{ fontSize: 12, color: colorTokens.ink, flexShrink: 0 }}>
                          {moneyLabel(item.lineSubtotalAmount, item.currency)}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <h3
                    style={{
                      fontFamily: fontTokens.display,
                      fontSize: 14,
                      fontWeight: 800,
                      color: colorTokens.ink,
                      marginTop: 16,
                      marginBottom: 8,
                    }}
                  >
                    Delivery address
                  </h3>
                  <div
                    style={{
                      background: colorTokens.surfaceMuted,
                      borderRadius: 12,
                      padding: 12,
                      fontSize: 12,
                      color: colorTokens.body,
                      lineHeight: 1.6,
                    }}
                  >
                    <p style={{ fontWeight: 700, color: colorTokens.ink }}>
                      {selectedDetail.deliveryAddress.recipientName}
                    </p>
                    <p>{selectedDetail.deliveryAddress.phone}</p>
                    <p>
                      {selectedDetail.deliveryAddress.addressLine1}
                      {selectedDetail.deliveryAddress.addressLine2
                        ? `, ${selectedDetail.deliveryAddress.addressLine2}`
                        : ""}
                    </p>
                    <p>
                      {selectedDetail.deliveryAddress.city}, {selectedDetail.deliveryAddress.state},{" "}
                      {selectedDetail.deliveryAddress.country}
                      {selectedDetail.deliveryAddress.postalCode
                        ? ` ${selectedDetail.deliveryAddress.postalCode}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div>
                    <h3
                      style={{
                        fontFamily: fontTokens.display,
                        fontSize: 14,
                        fontWeight: 800,
                        color: colorTokens.ink,
                        marginBottom: 8,
                      }}
                    >
                      Fulfilment
                    </h3>
                    {selectedDetail.fulfilment ? (
                      <div
                        style={{
                          background: colorTokens.surfaceMuted,
                          borderRadius: 12,
                          padding: 12,
                          display: "flex",
                          flexDirection: "column",
                          gap: 7,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <span style={{ fontSize: 12, color: colorTokens.gray }}>Status</span>
                          <StatusFor value={selectedDetail.fulfilment.status} />
                        </div>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Accepted {formatDateTime(selectedDetail.fulfilment.acceptedAt)}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Ready {formatDateTime(selectedDetail.fulfilment.readyForDispatchAt)}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Dispatched {formatDateTime(selectedDetail.fulfilment.dispatchedAt)}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Delivered {formatDateTime(selectedDetail.fulfilment.deliveredAt)}
                        </p>
                      </div>
                    ) : (
                      <p style={{ fontSize: 12, color: colorTokens.gray }}>
                        No fulfilment record has been recorded for this order yet.
                      </p>
                    )}
                  </div>

                  <div>
                    <h3
                      style={{
                        fontFamily: fontTokens.display,
                        fontSize: 14,
                        fontWeight: 800,
                        color: colorTokens.ink,
                        marginBottom: 8,
                      }}
                    >
                      Invoice
                    </h3>
                    {selectedDetail.invoice ? (
                      <div
                        style={{
                          background: colorTokens.surfaceMuted,
                          borderRadius: 12,
                          padding: 12,
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          {selectedDetail.invoice.reference}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                          Issued {formatDateTime(selectedDetail.invoice.issuedAt)}
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Subtotal{" "}
                          {moneyLabel(
                            selectedDetail.invoice.itemSubtotal,
                            selectedDetail.invoice.currency,
                          )}{" "}
                          · Delivery{" "}
                          {moneyLabel(
                            selectedDetail.invoice.deliveryFee,
                            selectedDetail.invoice.currency,
                          )}
                        </p>
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                          Buyer payment{" "}
                          {moneyLabel(
                            selectedDetail.invoice.buyerPayment,
                            selectedDetail.invoice.currency,
                          )}
                        </p>
                      </div>
                    ) : canIssueOrderInvoiceStatus(selectedDetail.status) ? (
                      <div
                        style={{
                          background: colorTokens.surfaceMuted,
                          borderRadius: 12,
                          padding: 12,
                        }}
                      >
                        <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.5 }}>
                          No invoice has been issued for this paid order yet.
                        </p>
                        <div style={{ marginTop: 10 }}>
                          <SellerButton
                            size="sm"
                            variant="secondary"
                            onClick={() => onOpenDialog("issue-invoice", selectedDetail)}
                            disabled={!canIssueInvoice}
                            title={
                              canIssueInvoice
                                ? undefined
                                : "Activate Sell and approve seller verification before issuing invoices."
                            }
                          >
                            Issue invoice
                          </SellerButton>
                        </div>
                      </div>
                    ) : (
                      <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.5 }}>
                        Invoices can be issued only after the order is paid. Payment status and
                        invoice issuance are shown independently.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 18 }}>
                <h3
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 14,
                    fontWeight: 800,
                    color: colorTokens.ink,
                    marginBottom: 8,
                  }}
                >
                  Order events
                </h3>
                {eventsLoading ? (
                  <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                    Loading order events…
                  </p>
                ) : eventsDenial ? (
                  <DenialNotice denial={eventsDenial} />
                ) : events.length === 0 ? (
                  <p style={{ fontSize: 12, color: colorTokens.gray }}>
                    No order events have been recorded yet.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {events.map((event) => (
                      <div
                        key={event.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          alignItems: "center",
                          flexWrap: "wrap",
                          padding: "9px 12px",
                          borderRadius: 12,
                          background: colorTokens.surfaceMuted,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {event.summary}
                          </p>
                          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                            {formatDateTime(event.occurredAt)}
                          </p>
                        </div>
                        <StatusFor value={event.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  marginTop: 18,
                  paddingTop: 16,
                  borderTop: `1px solid ${colorTokens.border}`,
                }}
              >
                {selectedDetail.status === "PENDING_PAYMENT" ? (
                  <InfoNote tone="attention" title="Waiting for buyer payment">
                    Seller fulfilment actions open after the order is paid. No invoice can be issued
                    for an unpaid order.
                  </InfoNote>
                ) : selectedDetail.status === "PAID" ? (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <SellerButton
                      onClick={() => onOpenDialog("accept", selectedDetail)}
                      disabled={!canAcceptOrder}
                      title={
                        canAcceptOrder
                          ? undefined
                          : "Activate Sell and approve seller verification before accepting orders."
                      }
                    >
                      Accept order
                    </SellerButton>
                    <SellerButton
                      variant="danger"
                      onClick={() => onOpenDialog("cancel", selectedDetail)}
                      disabled={!canContinueOrder}
                      title={
                        canContinueOrder
                          ? undefined
                          : "Approve seller verification before cancelling orders."
                      }
                    >
                      Cancel order
                    </SellerButton>
                  </div>
                ) : selectedDetail.status === "ACCEPTED" ? (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <SellerButton
                      onClick={() => onOpenDialog("ready", selectedDetail)}
                      disabled={!canContinueOrder}
                      title={
                        canContinueOrder
                          ? undefined
                          : "Approve seller verification before marking orders ready."
                      }
                    >
                      Mark ready for dispatch
                    </SellerButton>
                    <SellerButton
                      variant="danger"
                      onClick={() => onOpenDialog("cancel", selectedDetail)}
                      disabled={!canContinueOrder}
                      title={
                        canContinueOrder
                          ? undefined
                          : "Approve seller verification before cancelling orders."
                      }
                    >
                      Cancel order
                    </SellerButton>
                  </div>
                ) : selectedDetail.status === "READY_FOR_DISPATCH" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {canSellerCancelOrderStatus(selectedDetail.status) ? (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <SellerButton
                          variant="danger"
                          onClick={() => onOpenDialog("cancel", selectedDetail)}
                          disabled={!canContinueOrder}
                          title={
                            canContinueOrder
                              ? undefined
                              : "Approve seller verification before cancelling orders."
                          }
                        >
                          Cancel order
                        </SellerButton>
                      </div>
                    ) : null}
                    <InfoNote tone="brand" title="Dispatch stays in the logistics pool">
                      Rider assignment happens through eligible logistics providers. This workspace
                      does not assign riders or alter delivery controls.
                    </InfoNote>
                  </div>
                ) : selectedDetail.status === "DISPATCHED" ||
                  selectedDetail.status === "DELIVERED" ||
                  selectedDetail.status === "DISPUTED" ? (
                  <InfoNote tone="attention" title="Post-dispatch handling">
                    Delivery progress and post-dispatch dispute handling stay outside seller
                    fulfilment controls. The server records the order events and any invoice you
                    issue.
                  </InfoNote>
                ) : (
                  <SellerFieldNote>
                    No seller fulfilment action is available for order status{" "}
                    {statusLabel(selectedDetail.status)}.
                  </SellerFieldNote>
                )}
              </div>

              {workspace ? <div style={{ marginTop: 18 }}>{workspace}</div> : null}
            </div>
          ) : (
            <div>
              <DenialNotice
                denial={selectedDenial ?? denialFrom(new Error("Order unavailable."))}
              />
              <SellerButton size="sm" variant="secondary" onClick={() => onSelectOrder(undefined)}>
                Close details
              </SellerButton>
            </div>
          )}
        </Card>
      ) : null}

      {dialog && selectedDetail ? (
        <FinancialActionDialog
          eyebrow="Seller order"
          title={dialogTitle}
          summary={
            dialog === "cancel" ? (
              <div>
                <Pill tone="seller">#{orderReference(selectedDetail)}</Pill>
                <p
                  style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}
                >
                  Cancelling before dispatch releases reserved stock and records a full-refund route
                  on the server. Enter a reason of at least 3 characters.
                </p>
                <div style={{ marginTop: 12 }}>
                  <TextAreaField
                    label="Cancellation reason *"
                    value={cancelReason}
                    onChange={onCancelReasonChange}
                    rows={3}
                    placeholder="Explain why this order is being cancelled"
                    disabled={actionBusy}
                  />
                </div>
              </div>
            ) : (
              <div>
                <Pill tone="seller">#{orderReference(selectedDetail)}</Pill>
                <p
                  style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}
                >
                  {dialog === "accept"
                    ? "Accepting reserves stock for the items and opens fulfilment. The server checks active Sell activity and approved seller verification."
                    : dialog === "ready"
                      ? "Marking ready commits reserved stock and records dispatch readiness. Rider assignment stays with eligible logistics providers."
                      : "The server generates an immutable invoice from the order totals. Repeated requests return the existing invoice."}
                </p>
                <p
                  style={{
                    fontSize: 11,
                    color: colorTokens.mutedText,
                    lineHeight: 1.5,
                    marginTop: 8,
                  }}
                >
                  Buyer payment {moneyLabel(selectedDetail.buyerPayment, selectedDetail.currency)} ·
                  order status {statusLabel(selectedDetail.status)}. The server remains
                  authoritative.
                </p>
              </div>
            )
          }
          confirmLabel={dialogConfirmLabel}
          busyLabel="Working…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={dialogConfirm}
          onClose={onCloseDialog}
        />
      ) : null}
    </main>
  )
}

function SellerOrdersContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState("")
  const [selectedOrderId, setSelectedOrderId] = useState<string | undefined>()
  const [dialog, setDialog] = useState<SellerOrderDialog | undefined>()
  const [actionBusy, setActionBusy] = useState(false)
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [cancelReason, setCancelReason] = useState("")
  const [notice, setNotice] = useState<string | undefined>()

  useEffect(() => {
    setDialog(undefined)
    setActionDenial(undefined)
    setCancelReason("")
    setNotice(undefined)
  }, [selectedOrderId])

  const sellerLaneQuery = useQuery({
    queryKey: ["seller", "lane", "seller"],
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "seller" }),
      ) as unknown as LaneStatus,
  })

  const ordersQuery = useInfiniteQuery({
    queryKey: ["seller", "orders", statusFilter],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listSellerOrders({
          limit: "20",
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as SellerOrderPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.page.nextCursor ?? undefined,
  })

  const orders = (ordersQuery.data?.pages ?? []).flatMap((page) => page.data)

  const detailQuery = useQuery({
    queryKey: ["seller", "order", selectedOrderId],
    enabled: Boolean(selectedOrderId),
    queryFn: async () =>
      expectResult(
        await apiClient.getSellerOrder({ id: selectedOrderId ?? "" }),
      ) as unknown as SellerOrderDetail,
  })
  const eventsQuery = useQuery({
    queryKey: ["seller", "order-events", selectedOrderId],
    enabled: Boolean(selectedOrderId) && Boolean(detailQuery.data),
    queryFn: async () =>
      expectResult(
        await apiClient.listSellerOrderEvents({ id: selectedOrderId ?? "" }),
      ) as unknown as readonly OrderEvent[],
  })
  const settlementQuery = useQuery({
    queryKey: ["seller", "order-settlement", selectedOrderId],
    enabled: Boolean(selectedOrderId) && Boolean(detailQuery.data),
    queryFn: async () => {
      try {
        return expectResult(
          await apiClient.getOrderSettlement({ id: selectedOrderId ?? "" }),
        ) as unknown as SplitSettlement
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "NOT_FOUND") return null
        throw error
      }
    },
  })

  async function refreshOrder(orderId: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["seller", "orders"] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "order", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "order-events", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "order-settlement", orderId] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "inventory"] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "analytics"] }),
    ])
  }

  async function confirmAction() {
    const order = detailQuery.data
    if (!order || !dialog) return
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      const headers = sellerOrderIfMatchHeaders(order.updatedAt)
      if (dialog === "accept") {
        expectResult(await apiClient.acceptSellerOrder({ id: order.id }, {}, headers))
        setNotice("Order accepted. The server reserved stock and opened fulfilment.")
      } else if (dialog === "ready") {
        expectResult(await apiClient.markSellerOrderReady({ id: order.id }, {}, headers))
        setNotice("Order marked ready for dispatch. The server committed reserved stock.")
      } else if (dialog === "cancel") {
        const reason = cancelReason.trim()
        if (reason.length < 3) {
          setActionDenial(
            denialFor(
              "VALIDATION_FAILED",
              "Enter at least 3 characters explaining why you are cancelling this order.",
            ),
          )
          return
        }
        expectResult(await apiClient.cancelSellerOrder({ id: order.id }, { reason }, headers))
        setNotice(
          "Order cancelled. The server recorded the pre-dispatch cancellation and refund route.",
        )
      } else {
        const invoice = expectResult(
          await apiClient.issueSellerOrderInvoice({ id: order.id }, {}, headers),
        ) as unknown as OrderInvoice
        setNotice(`Invoice ${invoice.reference} issued from the order totals.`)
      }
      await refreshOrder(order.id)
      setDialog(undefined)
      setActionDenial(undefined)
      setCancelReason("")
    } catch (error) {
      setActionDenial(denialFrom(error))
      if (error instanceof ApiClientError && error.code === "CONFLICT") {
        void queryClient.invalidateQueries({ queryKey: ["seller", "order", order.id] })
      }
    } finally {
      setActionBusy(false)
    }
  }

  function openDialog(next: SellerOrderDialog, order: SellerOrderDetail) {
    setNotice(undefined)
    setActionDenial(undefined)
    setCancelReason("")
    setSelectedOrderId(order.id)
    setDialog(next)
  }

  const mainError = ordersQuery.error ?? sellerLaneQuery.error
  return (
    <SellerOrdersView
      session={session}
      sellerLane={sellerLaneQuery.data}
      orders={orders}
      loading={ordersQuery.isPending}
      loadingMore={ordersQuery.isFetchingNextPage}
      hasMore={Boolean(ordersQuery.hasNextPage)}
      onLoadMore={() => void ordersQuery.fetchNextPage()}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      denial={mainError ? denialFrom(mainError) : undefined}
      notice={notice}
      selectedOrderId={selectedOrderId}
      selectedOrder={detailQuery.data}
      selectedLoading={detailQuery.isPending && Boolean(selectedOrderId)}
      selectedDenial={detailQuery.error ? denialFrom(detailQuery.error) : undefined}
      events={eventsQuery.data ?? []}
      eventsLoading={eventsQuery.isPending && Boolean(selectedOrderId)}
      eventsDenial={eventsQuery.error ? denialFrom(eventsQuery.error) : undefined}
      onSelectOrder={setSelectedOrderId}
      dialog={dialog}
      actionBusy={actionBusy}
      actionDenial={actionDenial}
      cancelReason={cancelReason}
      onCancelReasonChange={(value) => {
        setCancelReason(value)
        setActionDenial(undefined)
      }}
      onOpenDialog={openDialog}
      onCloseDialog={() => {
        if (actionBusy) return
        setDialog(undefined)
        setActionDenial(undefined)
        setCancelReason("")
      }}
      onConfirmAccept={() => void confirmAction()}
      onConfirmReady={() => void confirmAction()}
      onConfirmCancel={() => void confirmAction()}
      onConfirmIssueInvoice={() => void confirmAction()}
      workspace={
        detailQuery.data && selectedOrderId ? (
          <CommerceWorkspaceSection
            contextType="order"
            contextId={detailQuery.data.id}
            viewer="seller"
            accountId={session.accountId}
            tone="seller"
            defaultTab="ratings"
            canOpenDispute={canOpenCommerceDispute({
              contextType: "order",
              status: detailQuery.data.status,
              settlement: settlementQuery.data ?? null,
            })}
          />
        ) : undefined
      }
    />
  )
}

export function SellerOrdersScreen() {
  return (
    <SellerScreen active="seller-orders">
      {(session) => <SellerOrdersContainer session={session} />}
    </SellerScreen>
  )
}
