import { describe, expect, it } from "vitest"

import {
  BUYER_CANCELLABLE_ORDER_STATUSES,
  MarketValidationError,
  ORDER_TRANSITIONS,
  canBuyerCancelOrder,
  canTransitionOrder,
  encodeOrderListCursor,
  lineSubtotalAmount,
  normaliseDeliveryAddress,
  normaliseOrderCancelReason,
  parseOrderListCursor,
  sumLineSubtotals,
  totalOrderWeightKg,
} from "../server/src/modules/market"

const ORDER_ID = "01900000-0000-7000-8000-000000000601"

describe("market cart/order domain", () => {
  it("mirrors the database order transition machine and buyer cancellation boundary", () => {
    expect(ORDER_TRANSITIONS).toEqual({
      PENDING_PAYMENT: ["PAID", "CANCELLED"],
      PAID: ["ACCEPTED", "CANCELLED", "DISPUTED"],
      ACCEPTED: ["READY_FOR_DISPATCH", "CANCELLED", "DISPUTED"],
      READY_FOR_DISPATCH: ["DISPATCHED", "CANCELLED", "DISPUTED"],
      DISPATCHED: ["DELIVERED", "DISPUTED"],
      DELIVERED: ["COMPLETED", "DISPUTED"],
      COMPLETED: [],
      CANCELLED: ["REFUNDED"],
      DISPUTED: ["COMPLETED", "REFUNDED", "CANCELLED"],
      REFUNDED: [],
    })
    expect(canTransitionOrder("PENDING_PAYMENT", "PAID")).toBe(true)
    expect(canTransitionOrder("PENDING_PAYMENT", "ACCEPTED")).toBe(false)
    expect(canTransitionOrder("DISPATCHED", "CANCELLED")).toBe(false)
    expect(canTransitionOrder("COMPLETED", "REFUNDED")).toBe(false)
    expect(BUYER_CANCELLABLE_ORDER_STATUSES).toEqual([
      "PENDING_PAYMENT",
      "PAID",
      "ACCEPTED",
      "READY_FOR_DISPATCH",
    ])
    expect(canBuyerCancelOrder("READY_FOR_DISPATCH")).toBe(true)
    expect(canBuyerCancelOrder("DISPATCHED")).toBe(false)
    expect(canBuyerCancelOrder("DELIVERED")).toBe(false)
    expect(canBuyerCancelOrder("DISPUTED")).toBe(false)
  })

  it("computes line subtotals, cart subtotal and total weight with integer units", () => {
    expect(lineSubtotalAmount("25000.0000", 2)).toBe("50000.0000")
    expect(lineSubtotalAmount("0.5000", 3)).toBe("1.5000")
    expect(
      sumLineSubtotals([
        { unitPriceAmount: "25000.0000", quantity: 2 },
        { unitPriceAmount: "1250.5000", quantity: 3 },
      ]),
    ).toBe("53751.5000")
    expect(sumLineSubtotals([])).toBe("0.0000")
    expect(
      totalOrderWeightKg([
        { weightKg: "1.500", quantity: 2 },
        { weightKg: "0.250", quantity: 1 },
      ]),
    ).toBe("3.250")

    for (const bad of [
      () => lineSubtotalAmount("0.0000", 1),
      () => lineSubtotalAmount("1.0000", 0),
      () => lineSubtotalAmount("1.0000", 1.5),
      () => lineSubtotalAmount("1.0000", 100),
      () => lineSubtotalAmount("bad", 1),
      () => totalOrderWeightKg([{ weightKg: "100000.000", quantity: 1 }]),
      () => totalOrderWeightKg([{ weightKg: "1.000", quantity: 0 }]),
    ]) {
      expect(bad).toThrow(MarketValidationError)
    }
  })

  it("strictly normalises delivery addresses and cancellation reasons", () => {
    expect(
      normaliseDeliveryAddress({
        recipientName: "  Amara Diallo ",
        phone: " +2348000000000 ",
        addressLine1: " 12 Marina Road ",
        addressLine2: "  ",
        city: " Lagos ",
        state: " Lagos ",
        country: "NG",
        postalCode: " 101001 ",
      }),
    ).toEqual({
      recipientName: "Amara Diallo",
      phone: "+2348000000000",
      addressLine1: "12 Marina Road",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
      postalCode: "101001",
    })
    for (const bad of [
      {},
      { recipientName: "A", phone: "123", addressLine1: "x", city: "L", state: "L", country: "NG" },
      {
        recipientName: "A",
        phone: "+2348000000000",
        addressLine1: "12 Marina",
        city: "Lagos",
        state: "Lagos",
        country: "Nigeria",
      },
      {
        recipientName: "A",
        phone: "+2348000000000",
        addressLine1: "12 Marina",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
        unexpected: true,
      },
      {
        recipientName: "A\u0000",
        phone: "+2348000000000",
        addressLine1: "12 Marina",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
      },
      {
        recipientName: "A",
        phone: "+2348000000000",
        addressLine1: "private-documents/kyc/1.pdf",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
      },
    ]) {
      expect(() => normaliseDeliveryAddress(bad)).toThrow(MarketValidationError)
    }
    expect(normaliseOrderCancelReason("  Changed mind  ")).toBe("Changed mind")
    for (const bad of ["", "no", "x".repeat(1001), "bad\u0000reason"]) {
      expect(() => normaliseOrderCancelReason(bad)).toThrow(MarketValidationError)
    }
  })

  it("round-trips opaque order cursors and rejects tampered values", () => {
    const cursor = encodeOrderListCursor({
      placedAtKey: "2026-12-21T10:11:12.123456Z",
      id: ORDER_ID,
    })
    expect(parseOrderListCursor(cursor)).toEqual({
      placedAtKey: "2026-12-21T10:11:12.123456Z",
      id: ORDER_ID,
    })
    for (const bad of [
      "not-a-cursor",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ p: "yesterday", id: ORDER_ID })).toString("base64url"),
      Buffer.from(JSON.stringify({ p: "2026-12-21T10:11:12Z", id: "bad" })).toString("base64url"),
      Buffer.from(
        JSON.stringify({ p: "2026-12-21T10:11:12Z", id: ORDER_ID, extra: true }),
      ).toString("base64url"),
    ]) {
      expect(() => parseOrderListCursor(bad), bad).toThrow(MarketValidationError)
    }
  })
})
