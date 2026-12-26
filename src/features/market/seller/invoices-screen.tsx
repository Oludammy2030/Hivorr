import { useState } from "react"

import { Eye, FileText } from "lucide-react"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiClientError, type SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  Pill,
  StatusFor,
  colorTokens,
  formatDateTime,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, LaneStatus, Order, OrderInvoice } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import {
  canIssueOrderInvoiceStatus,
  orderReference,
  sellerAccessFrom,
  sellerOrderIfMatchHeaders,
} from "./shared"
import {
  SellerAccessNotice,
  SellerButton,
  SellerDialog,
  SellerFieldNote,
  SellerLinkButton,
  SellerPageHeader,
} from "./ui"

interface SellerInvoiceOrderPage {
  readonly data: readonly Order[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

type InvoiceFilter = "all" | "issued" | "not-issued"

export interface SellerInvoicesViewProps {
  readonly session: SessionResponse
  readonly sellerLane?: LaneStatus
  readonly orders: readonly Order[]
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly denial?: DenialCopy
  readonly notice?: string
  readonly onPreview: (order: Order) => void
  readonly onIssueRequest: (order: Order) => void
}

export function SellerInvoicesView({
  session,
  sellerLane,
  orders,
  loading = false,
  loadingMore = false,
  hasMore,
  onLoadMore,
  denial,
  notice,
  onPreview,
  onIssueRequest,
}: SellerInvoicesViewProps) {
  const { isMobile } = useBreakpoint()
  const [filter, setFilter] = useState<InvoiceFilter>("all")
  const access = sellerAccessFrom(session, sellerLane)
  const canUseInvoices = access.canInvoice || access.canContinueObligations
  const relevantOrders = orders.filter(
    (order) => order.invoiceReference !== null || canIssueOrderInvoiceStatus(order.status),
  )
  const visibleOrders = relevantOrders.filter((order) => {
    if (filter === "issued") return order.invoiceReference !== null
    if (filter === "not-issued") return order.invoiceReference === null
    return true
  })

  return (
    <main style={{ maxWidth: 1040, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller documents"
        title="Invoices & documents"
        description="Order documents do not indicate payment unless the payment status is confirmed. Invoice records and totals come from the server."
        action={
          <SellerLinkButton to="/earn/sell/orders" variant="secondary">
            Seller orders
          </SellerLinkButton>
        }
      />

      <SellerAccessNotice
        access={access}
        purpose="invoices"
        laneLoading={sellerLane === undefined}
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <Card padding={0} style={{ overflow: "hidden" }}>
        <div
          style={{
            padding: 16,
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            alignItems: "center",
            borderBottom: `1px solid ${colorTokens.border}`,
          }}
        >
          {(
            [
              ["all", "All"],
              ["issued", "Issued"],
              ["not-issued", "Not issued"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              style={{
                padding: "7px 12px",
                borderRadius: 20,
                fontSize: 11,
                fontWeight: 700,
                background: filter === value ? colorTokens.seller : colorTokens.surface,
                color: filter === value ? colorTokens.surface : colorTokens.gray,
                border: `1px solid ${filter === value ? colorTokens.seller : colorTokens.border}`,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
          <span style={{ fontSize: 11, color: colorTokens.mutedText, marginLeft: "auto" }}>
            {visibleOrders.length} of {relevantOrders.length} invoice-relevant orders
          </span>
        </div>

        {loading && orders.length === 0 ? (
          <div style={{ padding: 20 }}>
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading invoices…
            </p>
          </div>
        ) : relevantOrders.length === 0 ? (
          <EmptyState
            icon={<FileText size={22} color={colorTokens.seller} />}
            title="No invoices yet"
            description="Paid orders and issued invoices appear here. Once a buyer pays, the seller can issue an immutable server-generated invoice from the order totals."
          />
        ) : visibleOrders.length === 0 ? (
          <EmptyState
            icon={<FileText size={22} color={colorTokens.seller} />}
            title="No invoices match this filter"
            description="Switch the filter to review all invoice-relevant orders."
            action={
              <SellerButton size="sm" variant="secondary" onClick={() => setFilter("all")}>
                Show all
              </SellerButton>
            }
          />
        ) : isMobile ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {visibleOrders.map((order, index) => (
              <div
                key={order.id}
                style={{
                  padding: 14,
                  borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <p
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: colorTokens.ink,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {order.invoiceReference ?? "Invoice not issued"}
                    </p>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                      Order #{orderReference(order)} · Placed {formatDateTime(order.placedAt)}
                    </p>
                  </div>
                  <StatusFor value={order.status} />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {moneyLabel(order.buyerPayment, order.currency)}
                  </strong>
                  {order.invoiceReference ? (
                    <SellerButton
                      size="sm"
                      variant="secondary"
                      onClick={() => onPreview(order)}
                      disabled={!canUseInvoices}
                      title={
                        canUseInvoices
                          ? undefined
                          : "Activate Sell and approve seller verification before viewing invoices."
                      }
                      icon={<Eye size={13} />}
                    >
                      Preview invoice
                    </SellerButton>
                  ) : (
                    <SellerButton
                      size="sm"
                      onClick={() => onIssueRequest(order)}
                      disabled={!canUseInvoices}
                      title={
                        canUseInvoices
                          ? undefined
                          : "Activate Sell and approve seller verification before issuing invoices."
                      }
                    >
                      Issue invoice
                    </SellerButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
              <thead>
                <tr style={{ background: colorTokens.surfaceSubtle }}>
                  {["Invoice", "Order", "Placed", "Order status", "Buyer payment", "Action"].map(
                    (heading) => (
                      <th
                        key={heading}
                        style={{
                          textAlign: "left",
                          padding: "11px 14px",
                          fontSize: 11,
                          fontWeight: 600,
                          color: colorTokens.mutedText,
                        }}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => (
                  <tr key={order.id} style={{ borderTop: `1px solid ${colorTokens.border}` }}>
                    <td
                      style={{ padding: 14, fontSize: 12, fontWeight: 700, color: colorTokens.ink }}
                    >
                      {order.invoiceReference ?? "Not issued"}
                    </td>
                    <td
                      style={{
                        padding: 14,
                        fontSize: 12,
                        color: colorTokens.ink,
                        overflowWrap: "anywhere",
                      }}
                    >
                      #{orderReference(order)}
                    </td>
                    <td style={{ padding: 14, fontSize: 12, color: colorTokens.gray }}>
                      {formatDateTime(order.placedAt)}
                    </td>
                    <td style={{ padding: 14 }}>
                      <StatusFor value={order.status} />
                    </td>
                    <td
                      style={{ padding: 14, fontSize: 12, fontWeight: 700, color: colorTokens.ink }}
                    >
                      {moneyLabel(order.buyerPayment, order.currency)}
                    </td>
                    <td style={{ padding: 14 }}>
                      {order.invoiceReference ? (
                        <SellerButton
                          size="sm"
                          variant="secondary"
                          onClick={() => onPreview(order)}
                          disabled={!canUseInvoices}
                          title={
                            canUseInvoices
                              ? undefined
                              : "Activate Sell and approve seller verification before viewing invoices."
                          }
                          icon={<Eye size={13} />}
                        >
                          Preview
                        </SellerButton>
                      ) : (
                        <SellerButton
                          size="sm"
                          onClick={() => onIssueRequest(order)}
                          disabled={!canUseInvoices}
                          title={
                            canUseInvoices
                              ? undefined
                              : "Activate Sell and approve seller verification before issuing invoices."
                          }
                        >
                          Issue invoice
                        </SellerButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hasMore ? (
          <div style={{ padding: 16, borderTop: `1px solid ${colorTokens.border}` }}>
            <SellerButton size="sm" variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? "Loading more…" : "Show more orders"}
            </SellerButton>
          </div>
        ) : null}
      </Card>

      <div style={{ marginTop: 10 }}>
        <SellerFieldNote>
          Invoices are server-generated, immutable records derived from order totals. Payment status
          is shown separately from invoice issuance. Downloading or sending invoice documents is not
          available in this release, so those prototype controls are omitted rather than rendered as
          dead controls.
        </SellerFieldNote>
      </div>
    </main>
  )
}

export function SellerInvoicePreviewDialog({
  order,
  invoice,
  loading = false,
  denial,
  onClose,
}: {
  readonly order: Order
  readonly invoice?: OrderInvoice
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onClose: () => void
}) {
  return (
    <SellerDialog
      eyebrow="Document preview"
      title={`Invoice ${invoice?.reference ?? order.invoiceReference ?? order.id}`}
      onClose={onClose}
      maxWidth={620}
      footer={
        <SellerButton variant="ghost" size="sm" onClick={onClose}>
          Close
        </SellerButton>
      }
    >
      {loading && !invoice ? (
        <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
          Loading invoice record…
        </p>
      ) : denial && !invoice ? (
        <DenialNotice denial={denial} />
      ) : invoice ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <p style={{ fontSize: 18, fontWeight: 900, color: colorTokens.ink }}>
                Hivorr Seller invoice
              </p>
              <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 4 }}>
                Server-issued immutable invoice record
              </p>
            </div>
            <Pill tone="seller">{statusLabel(order.status).toUpperCase()}</Pill>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 10,
              background: colorTokens.surfaceMuted,
              borderRadius: 13,
              padding: 13,
            }}
          >
            <div>
              <p style={{ fontSize: 9, color: colorTokens.mutedText }}>REFERENCE</p>
              <p
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: colorTokens.ink,
                  marginTop: 3,
                  overflowWrap: "anywhere",
                }}
              >
                {invoice.reference}
              </p>
            </div>
            <div>
              <p style={{ fontSize: 9, color: colorTokens.mutedText }}>ORDER</p>
              <p
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: colorTokens.ink,
                  marginTop: 3,
                  overflowWrap: "anywhere",
                }}
              >
                #{orderReference(order)}
              </p>
            </div>
            <div>
              <p style={{ fontSize: 9, color: colorTokens.mutedText }}>ISSUED</p>
              <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 3 }}>
                {formatDateTime(invoice.issuedAt)}
              </p>
            </div>
            <div>
              <p style={{ fontSize: 9, color: colorTokens.mutedText }}>CURRENCY</p>
              <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginTop: 3 }}>
                {invoice.currency}
              </p>
            </div>
          </div>

          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                padding: "11px 0",
                borderBottom: `1px solid ${colorTokens.border}`,
              }}
            >
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Item subtotal</span>
              <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                {moneyLabel(invoice.itemSubtotal, invoice.currency)}
              </strong>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                padding: "11px 0",
                borderBottom: `1px solid ${colorTokens.border}`,
              }}
            >
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Delivery fee</span>
              <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                {moneyLabel(invoice.deliveryFee, invoice.currency)}
              </strong>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 13,
              }}
            >
              <strong style={{ fontSize: 14, color: colorTokens.ink }}>Buyer payment</strong>
              <strong style={{ fontSize: 16, color: colorTokens.seller }}>
                {moneyLabel(invoice.buyerPayment, invoice.currency)}
              </strong>
            </div>
          </div>

          <InfoNote tone="brand" title="Payment status is separate">
            This invoice record does not indicate payment unless the order status confirms it.
            Invoice issuance is idempotent on the server and returns the existing record if
            repeated.
          </InfoNote>
        </div>
      ) : (
        <p style={{ fontSize: 12, color: colorTokens.gray }}>
          No invoice record could be loaded for this order.
        </p>
      )}
    </SellerDialog>
  )
}

function SellerInvoicesContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null)
  const [issueTarget, setIssueTarget] = useState<Order | null>(null)
  const [issueBusy, setIssueBusy] = useState(false)
  const [issueDenial, setIssueDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const sellerLaneQuery = useQuery({
    queryKey: ["seller", "lane", "seller"],
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "seller" }),
      ) as unknown as LaneStatus,
  })
  const ordersQuery = useInfiniteQuery({
    queryKey: ["seller", "invoices", "orders"],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listSellerOrders({
          limit: "20",
          ...(pageParam ? { cursor: pageParam } : {}),
        }),
      ) as unknown as SellerInvoiceOrderPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.page.nextCursor ?? undefined,
  })
  const orders = (ordersQuery.data?.pages ?? []).flatMap((page) => page.data)

  const invoiceQuery = useQuery({
    queryKey: ["seller", "invoice", previewOrder?.id],
    enabled: Boolean(previewOrder?.id && previewOrder.invoiceReference),
    queryFn: async () =>
      expectResult(
        await apiClient.getSellerOrderInvoice({ id: previewOrder?.id ?? "" }),
      ) as unknown as OrderInvoice,
  })

  async function confirmIssue() {
    if (!issueTarget) return
    setIssueBusy(true)
    setIssueDenial(undefined)
    try {
      const invoice = expectResult(
        await apiClient.issueSellerOrderInvoice(
          { id: issueTarget.id },
          {},
          sellerOrderIfMatchHeaders(issueTarget.updatedAt),
        ),
      ) as unknown as OrderInvoice
      queryClient.setQueryData(["seller", "invoice", issueTarget.id], invoice)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["seller", "invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "orders"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "order", issueTarget.id] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "order-events", issueTarget.id] }),
      ])
      setNotice(`Invoice ${invoice.reference} issued from the order totals.`)
      const issuedOrder: Order = {
        ...issueTarget,
        invoiceReference: invoice.reference,
      }
      setIssueTarget(null)
      setIssueDenial(undefined)
      setPreviewOrder(issuedOrder)
    } catch (error) {
      setIssueDenial(denialFrom(error))
      if (error instanceof ApiClientError && error.code === "CONFLICT") {
        void queryClient.invalidateQueries({ queryKey: ["seller", "invoices", "orders"] })
      }
    } finally {
      setIssueBusy(false)
    }
  }

  const mainError = ordersQuery.error ?? sellerLaneQuery.error
  return (
    <>
      <SellerInvoicesView
        session={session}
        sellerLane={sellerLaneQuery.data}
        orders={orders}
        loading={ordersQuery.isPending}
        loadingMore={ordersQuery.isFetchingNextPage}
        hasMore={Boolean(ordersQuery.hasNextPage)}
        onLoadMore={() => void ordersQuery.fetchNextPage()}
        denial={mainError ? denialFrom(mainError) : undefined}
        notice={notice}
        onPreview={(order) => {
          setNotice(undefined)
          setPreviewOrder(order)
        }}
        onIssueRequest={(order) => {
          setNotice(undefined)
          setIssueDenial(undefined)
          setIssueTarget(order)
        }}
      />

      {previewOrder ? (
        <SellerInvoicePreviewDialog
          order={previewOrder}
          invoice={invoiceQuery.data}
          loading={invoiceQuery.isPending}
          denial={invoiceQuery.error ? denialFrom(invoiceQuery.error) : undefined}
          onClose={() => setPreviewOrder(null)}
        />
      ) : null}

      {issueTarget ? (
        <FinancialActionDialog
          eyebrow="Seller invoice"
          title="Issue this invoice?"
          summary={
            <div>
              <Pill tone="seller">Order #{orderReference(issueTarget)}</Pill>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}>
                The server generates an immutable invoice from the order totals. Repeated requests
                return the existing invoice without creating a duplicate.
              </p>
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  lineHeight: 1.5,
                  marginTop: 8,
                }}
              >
                Buyer payment {moneyLabel(issueTarget.buyerPayment, issueTarget.currency)} · order
                status {statusLabel(issueTarget.status)}. Invoice issuance requires active Sell
                activity and approved seller verification, or the server's open-obligation
                continuation after deactivation.
              </p>
            </div>
          }
          confirmLabel="Issue invoice"
          busyLabel="Issuing invoice…"
          busy={issueBusy}
          denial={issueDenial}
          onConfirm={() => void confirmIssue()}
          onClose={() => {
            if (issueBusy) return
            setIssueTarget(null)
            setIssueDenial(undefined)
          }}
        />
      ) : null}
    </>
  )
}

export function SellerInvoicesScreen() {
  return (
    <SellerScreen active="seller-invoices">
      {(session) => <SellerInvoicesContainer session={session} />}
    </SellerScreen>
  )
}
