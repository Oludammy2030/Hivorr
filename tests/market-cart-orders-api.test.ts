import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { MarketCartController } from "../server/src/api/market-cart.controller"
import { MarketOrdersController } from "../server/src/api/market-orders.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  MarketCartService,
  MarketCheckoutService,
  MarketOrdersService,
} from "../server/src/modules/market"
import { ACCOUNT_ID, PRODUCT_ID, STORE_ID, USER_ID } from "./helpers/market-catalogue-harness"
import { deliveryAddress } from "./helpers/market-cart-orders-harness"

const NOW = "2026-12-21T00:00:00.000Z"
const LATER = "2026-12-21T01:00:00.000Z"
const ITEM_ID = "01900000-0000-7000-8000-000000000601"
const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const MEDIA_KEY = "public-media/products/01900000-0000-7000-8000-00000000a001.jpg"

const cartView = {
  id: "01900000-0000-7000-8000-000000000501",
  buyerAccountId: ACCOUNT_ID,
  storeId: STORE_ID,
  status: "ACTIVE" as const,
  items: [
    {
      id: ITEM_ID,
      cartId: "01900000-0000-7000-8000-000000000501",
      productId: PRODUCT_ID,
      storeId: STORE_ID,
      productTitle: "Indigo Basket",
      mediaKey: MEDIA_KEY,
      unitPriceAmount: "25000.0000",
      quantity: 2,
      lineSubtotalAmount: "50000.0000",
      currency: "NGN" as const,
    },
  ],
  itemSubtotal: "50000.0000",
  currency: "NGN" as const,
  createdAt: NOW,
  updatedAt: LATER,
}

const checkoutView = {
  cartId: cartView.id,
  storeId: STORE_ID,
  items: cartView.items,
  itemSubtotal: "50000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "50700.0000",
  currency: "NGN" as const,
}

const orderItem = {
  id: ITEM_ID,
  orderId: ORDER_ID,
  productId: PRODUCT_ID,
  storeId: STORE_ID,
  productTitle: "Indigo Basket",
  sku: "ZURI-001",
  unitPriceAmount: "25000.0000",
  quantity: 2,
  lineSubtotalAmount: "50000.0000",
  currency: "NGN" as const,
}

const orderDetail = {
  id: ORDER_ID,
  buyerAccountId: ACCOUNT_ID,
  sellerAccountId: "33333333-3333-4333-8333-333333333333",
  storeId: STORE_ID,
  riderAccountId: null,
  status: "PENDING_PAYMENT" as const,
  itemSubtotal: "50000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "50700.0000",
  currency: "NGN" as const,
  invoiceReference: null,
  deliveryAddress,
  items: [orderItem],
  placedAt: NOW,
  paidAt: null,
  acceptedAt: null,
  dispatchedAt: null,
  deliveredAt: null,
  completedAt: null,
  cancelledAt: null,
  createdAt: NOW,
  updatedAt: LATER,
}

const orderEvent = {
  id: "01900000-0000-7000-8000-000000000801",
  orderId: ORDER_ID,
  status: "PENDING_PAYMENT" as const,
  summary: "Order placed",
  occurredAt: NOW,
}

function request(
  overrides: {
    headers?: Record<string, string>
    query?: Record<string, unknown>
    url?: string
    method?: string
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: overrides.headers ?? {},
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/market",
    method: overrides.method ?? "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function reply(): FastifyReply & { readonly headers: Record<string, string> } {
  const headers: Record<string, string> = {}
  return {
    headers,
    header(name: string, value: string) {
      headers[name.toLowerCase()] = value
      return this
    },
  } as unknown as FastifyReply & { readonly headers: Record<string, string> }
}

function makeIdentity() {
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_1",
    email: "buyer@example.test",
    account: { displayName: "Buyer" },
  }
  return {
    session,
    identity: { getSession: async () => session } as unknown as IdentityService,
  }
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

function cartHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const { identity, session } = makeIdentity()
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const cart = {
    getCart: record("getCart", cartView),
    addItem: record("addItem", cartView),
    updateItem: record("updateItem", cartView),
    removeItem: record("removeItem", {
      ...cartView,
      items: [],
      itemSubtotal: "0.0000",
      storeId: null,
    }),
  } as unknown as MarketCartService
  const checkout = {
    getSummary: record("getSummary", checkoutView),
  } as unknown as MarketCheckoutService
  return {
    controller: new MarketCartController(identity, cart, checkout, config),
    calls,
    session,
  }
}

function ordersHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const { identity, session } = makeIdentity()
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const orders = {
    placeOrder: record("placeOrder", orderDetail),
    listMine: record("listMine", {
      data: [{ ...orderDetail, deliveryAddress: undefined, items: undefined }],
      page: { hasMore: false, nextCursor: null },
    }),
    getDetail: record("getDetail", orderDetail),
    listEvents: record("listEvents", [orderEvent]),
    cancel: record("cancel", { ...orderDetail, status: "CANCELLED", cancelledAt: LATER }),
  } as unknown as MarketOrdersService
  return {
    controller: new MarketOrdersController(identity, orders, config),
    calls,
    session,
  }
}

describe("market cart controller", () => {
  it("uses session identity and parses cart/checkout requests", async () => {
    const h = cartHarness()
    await expect(h.controller.getCart(request({ method: "GET" }))).resolves.toEqual(cartView)

    await h.controller.addItem(
      { productId: PRODUCT_ID, quantity: 2 },
      request({ url: "/v1/market/cart/items" }),
    )
    await h.controller.updateItem(
      ITEM_ID,
      { quantity: 3 },
      request({ method: "PATCH", url: `/v1/market/cart/items/${ITEM_ID}` }),
    )
    await h.controller.removeItem(
      ITEM_ID,
      request({ method: "DELETE", url: `/v1/market/cart/items/${ITEM_ID}` }),
    )
    await h.controller.checkoutSummary(
      { deliveryAddress },
      request({ url: "/v1/market/cart/checkout" }),
    )

    expect(h.calls.map((call) => call.method)).toEqual([
      "getCart",
      "addItem",
      "updateItem",
      "removeItem",
      "getSummary",
    ])
    expect(h.calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      productId: PRODUCT_ID,
      quantity: 2,
      context: { audience: "app", environment: "staging", correlationId: "request-1" },
    })
    expect(h.calls[2]?.input).toMatchObject({ itemId: ITEM_ID, quantity: 3 })
    expect(h.calls[3]?.input).toMatchObject({ itemId: ITEM_ID })
    expect(h.calls[4]?.input).toMatchObject({ deliveryAddress })
  })

  it("rejects unknown/client-authority fields and rate limits writes", async () => {
    const h = cartHarness()
    for (const bad of [
      { productId: PRODUCT_ID, quantity: 1, priceAmount: "1.0000" },
      { productId: PRODUCT_ID, quantity: 1, unitPriceAmount: "1.0000" },
      { productId: PRODUCT_ID, quantity: 1, storeId: STORE_ID },
      { productId: PRODUCT_ID, quantity: 0 },
      { productId: PRODUCT_ID, quantity: 100 },
      { productId: "not-a-uuid", quantity: 1 },
    ]) {
      await expect(h.controller.addItem(bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      { itemSubtotal: "1.0000" },
      { deliveryFee: "1.0000" },
      { distanceKm: "1.000" },
    ]) {
      await expect(
        h.controller.checkoutSummary(
          { deliveryAddress, ...bad },
          request({ url: "/v1/market/cart/checkout" }),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.checkoutSummary(
        { deliveryAddress: { ...deliveryAddress, currency: "NGN" } },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await h.controller.addItem({ productId: PRODUCT_ID, quantity: 1 }, request())
    }
    await expect(
      h.controller.addItem({ productId: PRODUCT_ID, quantity: 1 }, request()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })
})

describe("market orders controller", () => {
  const idempotencyHeaders = { "idempotency-key": "order-key-00000001" }

  it("requires Idempotency-Key, fingerprints the body and sets ETags", async () => {
    const h = ordersHarness()
    await expect(
      h.controller.placeOrder({ deliveryAddress }, request(), reply()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)

    const response = reply()
    const placed = await h.controller.placeOrder(
      { deliveryAddress },
      request({ headers: idempotencyHeaders }),
      response,
    )
    expect(placed.id).toBe(ORDER_ID)
    expect(response.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      deliveryAddress,
      idempotencyKey: "order-key-00000001",
      requestHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    })

    await h.controller.placeOrder(
      { deliveryAddress },
      request({ headers: idempotencyHeaders }),
      reply(),
    )
    expect(h.calls[1]?.input.requestHash).toBe(h.calls[0]?.input.requestHash)

    const detailReply = reply()
    await h.controller.getMyOrder(
      ORDER_ID,
      request({ method: "GET", url: `/v1/market/orders/${ORDER_ID}` }),
      detailReply,
    )
    expect(detailReply.headers.etag).toBe(`"${LATER}"`)
    await h.controller.listEvents(ORDER_ID, request({ method: "GET" }))
    expect(h.calls.map((call) => call.method)).toEqual([
      "placeOrder",
      "placeOrder",
      "getDetail",
      "listEvents",
    ])
  })

  it("parses order list queries strictly and rejects client totals/authority", async () => {
    const h = ordersHarness()
    await h.controller.listMine(
      request({
        method: "GET",
        query: { status: "PAID", cursor: "opaque", limit: "25" },
        url: "/v1/market/orders?status=PAID",
      }),
    )
    expect(h.calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      status: "PAID",
      cursor: "opaque",
      limit: 25,
    })
    for (const query of [
      { status: "UNKNOWN" },
      { score: "1" },
      { sort: "total" },
      { limit: "0" },
      { limit: "101" },
    ]) {
      await expect(h.controller.listMine(request({ method: "GET", query }))).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      { deliveryAddress, itemSubtotal: "1.0000" },
      { deliveryAddress, deliveryFee: "1.0000" },
      { deliveryAddress, buyerPayment: "1.0000" },
      { deliveryAddress, storeId: STORE_ID },
      { deliveryAddress, buyerAccountId: ACCOUNT_ID },
      { deliveryAddress, status: "PAID" },
      { deliveryAddress, distanceKm: "1.000" },
    ]) {
      await expect(
        h.controller.placeOrder(bad, request({ headers: idempotencyHeaders }), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(h.calls).toHaveLength(1)
  })

  it("cancels with reason and If-Match and returns the new ETag", async () => {
    const h = ordersHarness()
    const response = reply()
    const cancelled = await h.controller.cancelOrder(
      ORDER_ID,
      { reason: "Changed my mind" },
      request({ headers: { "if-match": `"${NOW}"` } }),
      response,
    )
    expect(cancelled.status).toBe("CANCELLED")
    expect(response.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls[0]?.input).toMatchObject({
      orderId: ORDER_ID,
      reason: "Changed my mind",
      ifMatch: `"${NOW}"`,
    })
    for (const bad of [
      { reason: "no" },
      { reason: "x".repeat(1001) },
      { reason: "Valid reason", refundAmount: "1.0000" },
      { reason: "Valid reason", status: "REFUNDED" },
    ]) {
      await expect(
        h.controller.cancelOrder(ORDER_ID, bad, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.getMyOrder("not-a-uuid", request({ method: "GET" }), reply()),
    ).resolves.toMatchObject({ id: ORDER_ID })
  })
})
