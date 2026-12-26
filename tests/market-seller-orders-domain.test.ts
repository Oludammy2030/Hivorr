import { describe, expect, it } from "vitest"
import {
  MARKET_OUTBOX_EVENT_TYPES,
  cancelOrderRequest,
  fulfilmentSchema,
  marketOutboxEventTypeSchema,
  orderInvoiceSchema,
  sellerOrderActionRequest,
  sellerOrderDetailSchema,
} from "@hivorr/shared"

import {
  FULFILMENT_TRANSITIONS,
  INVOICE_ISSUABLE_ORDER_STATUSES,
  SELLER_CANCELLABLE_ORDER_STATUSES,
  canIssueOrderInvoice,
  canSellerAcceptOrder,
  canSellerCancelOrder,
  canTransitionFulfilment,
  orderInvoiceReference,
} from "../server/src/modules/market"

const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const STORE_ID = "01900000-0000-7000-8000-000000000101"
const SELLER_ID = "11111111-1111-4111-8111-111111111111"
const ITEM_ID = "01900000-0000-7000-8000-000000000801"
const FULFILMENT_ID = "01900000-0000-7000-8000-000000000901"
const INVOICE_ID = "01900000-0000-7000-8000-000000000a01"
const AT = "2026-12-23T00:00:00.000Z"

const address = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

const invoice = {
  id: INVOICE_ID,
  orderId: ORDER_ID,
  storeId: STORE_ID,
  sellerAccountId: SELLER_ID,
  reference: "INV-01900000000070008000000000000701",
  currency: "NGN" as const,
  itemSubtotal: "50000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "50700.0000",
  issuedAt: AT,
}

describe("seller order fulfilment domain and contracts", () => {
  it("owns the market outbox vocabulary and deterministic server invoice reference", () => {
    expect(MARKET_OUTBOX_EVENT_TYPES).toEqual([
      "market.order_placed",
      "market.order_paid",
      "market.order_accepted",
      "market.order_ready_for_dispatch",
      "market.order_dispatched",
      "market.order_delivered",
      "market.order_completed",
      "market.order_cancelled",
      "market.invoice_issued",
    ])
    for (const eventType of MARKET_OUTBOX_EVENT_TYPES) {
      expect(marketOutboxEventTypeSchema.safeParse(eventType).success).toBe(true)
    }
    expect(marketOutboxEventTypeSchema.safeParse("market.order_paid").success).toBe(true)
    expect(marketOutboxEventTypeSchema.safeParse("market.order_unknown").success).toBe(false)

    const reference = orderInvoiceReference(ORDER_ID)
    expect(reference).toBe("INV-01900000000070008000000000000701")
    expect(orderInvoiceReference(ORDER_ID.toUpperCase())).toBe(reference)
    expect(reference.length).toBeGreaterThanOrEqual(3)
    expect(reference.length).toBeLessThanOrEqual(64)
    expect(orderInvoiceReference("01900000-0000-7000-8000-000000000702")).not.toBe(reference)
    expect(() => orderInvoiceReference("not-a-uuid")).toThrow()
  })

  it("mirrors the database fulfilment transition table and seller order guards", () => {
    expect(FULFILMENT_TRANSITIONS).toEqual({
      PENDING: ["ACCEPTED", "CANCELLED"],
      ACCEPTED: ["READY_FOR_DISPATCH", "CANCELLED"],
      READY_FOR_DISPATCH: ["DISPATCHED", "CANCELLED"],
      DISPATCHED: ["DELIVERED"],
      DELIVERED: [],
      CANCELLED: [],
    })
    expect(canTransitionFulfilment("PENDING", "ACCEPTED")).toBe(true)
    expect(canTransitionFulfilment("PENDING", "READY_FOR_DISPATCH")).toBe(false)
    expect(canTransitionFulfilment("ACCEPTED", "READY_FOR_DISPATCH")).toBe(true)
    expect(canTransitionFulfilment("READY_FOR_DISPATCH", "DISPATCHED")).toBe(true)
    expect(canTransitionFulfilment("READY_FOR_DISPATCH", "CANCELLED")).toBe(true)
    expect(canTransitionFulfilment("DISPATCHED", "CANCELLED")).toBe(false)
    expect(canTransitionFulfilment("DISPATCHED", "DELIVERED")).toBe(true)
    expect(canTransitionFulfilment("DELIVERED", "COMPLETED")).toBe(false)
    expect(canTransitionFulfilment("CANCELLED", "ACCEPTED")).toBe(false)
    for (const status of [
      "PENDING",
      "ACCEPTED",
      "READY_FOR_DISPATCH",
      "DISPATCHED",
      "DELIVERED",
      "CANCELLED",
    ] as const) {
      expect(canTransitionFulfilment(status, status)).toBe(true)
    }

    expect(canSellerAcceptOrder("PAID")).toBe(true)
    for (const status of [
      "PENDING_PAYMENT",
      "ACCEPTED",
      "READY_FOR_DISPATCH",
      "DISPATCHED",
      "CANCELLED",
    ] as const) {
      expect(canSellerAcceptOrder(status)).toBe(false)
    }
    expect(SELLER_CANCELLABLE_ORDER_STATUSES).toEqual(["PAID", "ACCEPTED", "READY_FOR_DISPATCH"])
    for (const status of ["PAID", "ACCEPTED", "READY_FOR_DISPATCH"] as const) {
      expect(canSellerCancelOrder(status)).toBe(true)
    }
    for (const status of [
      "PENDING_PAYMENT",
      "DISPATCHED",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
    ] as const) {
      expect(canSellerCancelOrder(status)).toBe(false)
    }
    expect(INVOICE_ISSUABLE_ORDER_STATUSES).toEqual([
      "PAID",
      "ACCEPTED",
      "READY_FOR_DISPATCH",
      "DISPATCHED",
      "DELIVERED",
      "COMPLETED",
      "DISPUTED",
    ])
    for (const status of ["PENDING_PAYMENT", "CANCELLED", "REFUNDED"] as const) {
      expect(canIssueOrderInvoice(status)).toBe(false)
    }
    expect(canIssueOrderInvoice("DELIVERED")).toBe(true)
  })

  it("validates strict fulfilment, seller detail and action contracts without client authority", () => {
    const fulfilment = {
      id: FULFILMENT_ID,
      orderId: ORDER_ID,
      storeId: STORE_ID,
      status: "READY_FOR_DISPATCH",
      acceptedAt: AT,
      readyForDispatchAt: AT,
      dispatchedAt: null,
      deliveredAt: null,
      cancelledAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    expect(fulfilmentSchema.safeParse(fulfilment).success).toBe(true)
    expect(fulfilmentSchema.safeParse({ ...fulfilment, extra: true }).success).toBe(false)
    expect(fulfilmentSchema.safeParse({ ...fulfilment, status: "RELEASED" }).success).toBe(false)

    expect(orderInvoiceSchema.safeParse(invoice).success).toBe(true)
    expect(orderInvoiceSchema.safeParse({ ...invoice, currency: "USD" }).success).toBe(false)
    expect(orderInvoiceSchema.safeParse({ ...invoice, refundAmount: "1.0000" }).success).toBe(false)

    const detail = {
      id: ORDER_ID,
      buyerAccountId: "33333333-3333-4333-8333-333333333333",
      sellerAccountId: SELLER_ID,
      storeId: STORE_ID,
      riderAccountId: null,
      status: "ACCEPTED",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
      invoiceReference: null,
      deliveryAddress: address,
      items: [
        {
          id: ITEM_ID,
          orderId: ORDER_ID,
          productId: "01900000-0000-7000-8000-000000000201",
          storeId: STORE_ID,
          productTitle: "Indigo Basket",
          sku: "ZURI-001",
          unitPriceAmount: "25000.0000",
          quantity: 2,
          lineSubtotalAmount: "50000.0000",
          currency: "NGN",
        },
      ],
      fulfilment: { ...fulfilment, status: "ACCEPTED", readyForDispatchAt: null },
      invoice: null,
      placedAt: AT,
      paidAt: AT,
      acceptedAt: AT,
      dispatchedAt: null,
      deliveredAt: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    expect(sellerOrderDetailSchema.safeParse(detail).success).toBe(true)
    expect(sellerOrderDetailSchema.safeParse({ ...detail, invoice }).success).toBe(true)
    expect(
      sellerOrderDetailSchema.safeParse({ ...detail, fulfilment: { ...detail.fulfilment, x: 1 } })
        .success,
    ).toBe(false)
    expect(sellerOrderDetailSchema.safeParse({ ...detail, sellerDiscount: "1.0000" }).success).toBe(
      false,
    )

    expect(sellerOrderActionRequest.safeParse({}).success).toBe(true)
    for (const bad of [
      { status: "ACCEPTED" },
      { reservedUnits: 2 },
      { stockDecrement: true },
      { sellerAccountId: SELLER_ID },
    ]) {
      expect(sellerOrderActionRequest.safeParse(bad).success, JSON.stringify(bad)).toBe(false)
    }
    expect(cancelOrderRequest.safeParse({ reason: "Out of stock" }).success).toBe(true)
    expect(
      cancelOrderRequest.safeParse({ reason: "Out of stock", refundRoute: "FULL_REFUND" }).success,
    ).toBe(false)
  })
})
