import type { FastifyReply, FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { MarketInvoicesController } from "../server/src/api/market-invoices.controller"
import { MarketSellerOrdersController } from "../server/src/api/market-seller-orders.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { MarketInvoicesService, MarketSellerOrdersService } from "../server/src/modules/market"

const SELLER_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const SELLER_USER_ID = "22222222-2222-4222-8222-222222222222"
const BUYER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const STORE_ID = "01900000-0000-7000-8000-000000000101"
const PRODUCT_ID = "01900000-0000-7000-8000-000000000201"
const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const ITEM_ID = "01900000-0000-7000-8000-000000000801"
const FULFILMENT_ID = "01900000-0000-7000-8000-000000000901"
const INVOICE_ID = "01900000-0000-7000-8000-000000000a01"
const EVENT_ID = "01900000-0000-7000-8000-000000000b01"
const NOW = "2026-12-23T00:00:00.000Z"
const LATER = "2026-12-23T01:00:00.000Z"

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
  sellerAccountId: SELLER_ACCOUNT_ID,
  reference: "INV-01900000000070008000000000000701",
  currency: "NGN" as const,
  itemSubtotal: "50000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "50700.0000",
  issuedAt: NOW,
}

const detail = {
  id: ORDER_ID,
  buyerAccountId: BUYER_ACCOUNT_ID,
  sellerAccountId: SELLER_ACCOUNT_ID,
  storeId: STORE_ID,
  riderAccountId: null,
  status: "ACCEPTED" as const,
  itemSubtotal: "50000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "50700.0000",
  currency: "NGN" as const,
  invoiceReference: null,
  deliveryAddress: address,
  items: [
    {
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
    },
  ],
  fulfilment: {
    id: FULFILMENT_ID,
    orderId: ORDER_ID,
    storeId: STORE_ID,
    status: "ACCEPTED" as const,
    acceptedAt: NOW,
    readyForDispatchAt: null,
    dispatchedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    createdAt: NOW,
    updatedAt: LATER,
  },
  invoice: null,
  placedAt: NOW,
  paidAt: NOW,
  acceptedAt: NOW,
  dispatchedAt: null,
  deliveredAt: null,
  completedAt: null,
  cancelledAt: null,
  createdAt: NOW,
  updatedAt: LATER,
}

const event = {
  id: EVENT_ID,
  orderId: ORDER_ID,
  status: "ACCEPTED" as const,
  summary: "Order accepted by seller",
  occurredAt: LATER,
}

function request(
  overrides: {
    readonly headers?: Record<string, string>
    readonly cookies?: Record<string, string>
    readonly query?: Record<string, unknown>
    readonly method?: string
    readonly url?: string
  } = {},
): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest", ...(overrides.headers ?? {}) },
    cookies: overrides.cookies ?? { "__Host-hivorr_app_sid": "session-token" },
    query: overrides.query ?? {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: overrides.url ?? "/v1/market/seller/orders",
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

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: SELLER_ACCOUNT_ID,
  userId: SELLER_USER_ID,
  kycTier: "tier_1",
  email: "seller@example.test",
  account: { displayName: "Seller" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function sellerHarness() {
  const calls: { method: string; input: unknown }[] = []
  const record = (method: string, result: unknown) => async (input: unknown) => {
    calls.push({ method, input })
    return result
  }
  const service = {
    listMine: record("listMine", { data: [detail], page: { hasMore: false, nextCursor: null } }),
    getOrder: record("getOrder", detail),
    listEvents: record("listEvents", [event]),
    accept: record("accept", detail),
    markReady: record("markReady", { ...detail, status: "READY_FOR_DISPATCH" }),
    cancel: record("cancel", { ...detail, status: "CANCELLED" }),
  } as unknown as MarketSellerOrdersService
  return {
    controller: new MarketSellerOrdersController(identity, service, config),
    calls,
  }
}

function invoiceHarness() {
  const calls: { method: string; input: unknown }[] = []
  const record = (method: string, result: unknown) => async (input: unknown) => {
    calls.push({ method, input })
    return result
  }
  const service = {
    issue: record("issue", invoice),
    getInvoice: record("getInvoice", invoice),
  } as unknown as MarketInvoicesService
  return {
    controller: new MarketInvoicesController(identity, service, config),
    calls,
  }
}

describe("market seller orders controller", () => {
  it("uses session identity, parses strict inputs and sets ETags", async () => {
    const h = sellerHarness()
    await expect(
      h.controller.listMine(
        request({
          method: "GET",
          query: { status: "PAID", limit: "10" },
        }),
      ),
    ).resolves.toMatchObject({ data: [detail] })
    const response = reply()
    await expect(
      h.controller.getOrder(ORDER_ID, request({ method: "GET" }), response),
    ).resolves.toEqual(detail)
    expect(response.headers.etag).toBe(`"${LATER}"`)
    await h.controller.listEvents(ORDER_ID, request({ method: "GET" }))

    const acceptReply = reply()
    await h.controller.accept(
      ORDER_ID,
      {},
      request({ headers: { "if-match": `"${LATER}"` } }),
      acceptReply,
    )
    expect(acceptReply.headers.etag).toBe(`"${LATER}"`)
    await h.controller.markReady(ORDER_ID, {}, request(), reply())
    const cancelReply = reply()
    await h.controller.cancel(
      ORDER_ID,
      { reason: "Supplier unavailable" },
      request({ headers: { "if-match": `"${LATER}"` } }),
      cancelReply,
    )
    expect(cancelReply.headers.etag).toBe(`"${LATER}"`)

    expect(h.calls.map((call) => call.method)).toEqual([
      "listMine",
      "getOrder",
      "listEvents",
      "accept",
      "markReady",
      "cancel",
    ])
    expect(h.calls[0]?.input).toMatchObject({
      accountId: SELLER_ACCOUNT_ID,
      userId: SELLER_USER_ID,
      status: "PAID",
      limit: 10,
      context: { audience: "app", environment: "staging", correlationId: "request-1" },
    })
    expect(h.calls[3]?.input).toMatchObject({
      accountId: SELLER_ACCOUNT_ID,
      userId: SELLER_USER_ID,
      orderId: ORDER_ID,
      ifMatch: `"${LATER}"`,
    })
    expect(h.calls[5]?.input).toMatchObject({
      orderId: ORDER_ID,
      reason: "Supplier unavailable",
      ifMatch: `"${LATER}"`,
    })
  })

  it("rejects unknown/client authority fields, requires a session and rate-limits", async () => {
    const h = sellerHarness()
    for (const bad of [
      { status: "ACCEPTED" },
      { reservedUnits: 1 },
      { stock: 0 },
      { sellerAccountId: SELLER_ACCOUNT_ID },
    ]) {
      await expect(h.controller.accept(ORDER_ID, bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
      await expect(h.controller.markReady(ORDER_ID, bad, request(), reply())).rejects.toMatchObject(
        { code: "VALIDATION_FAILED", statusCode: 400 },
      )
    }
    for (const bad of [
      {},
      { reason: "x" },
      { reason: "Too short", refundRoute: "FULL_REFUND" },
      { reason: "Too short", status: "CANCELLED" },
    ]) {
      await expect(h.controller.cancel(ORDER_ID, bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    await expect(h.controller.listMine(request({ cookies: {} }))).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      statusCode: 401,
    })
    expect(h.calls).toHaveLength(0)

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await h.controller.getOrder(ORDER_ID, request({ method: "GET" }), reply())
    }
    await expect(
      h.controller.getOrder(ORDER_ID, request({ method: "GET" }), reply()),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })

  it("issues and reads immutable invoices with strict bodies and rate limits", async () => {
    const h = invoiceHarness()
    const issueReply = reply()
    await expect(
      h.controller.issueInvoice(
        ORDER_ID,
        {},
        request({ headers: { "if-match": `"${LATER}"` } }),
        issueReply,
      ),
    ).resolves.toEqual(invoice)
    expect(issueReply.headers.etag).toBe(`"${NOW}"`)
    const getReply = reply()
    await expect(
      h.controller.getInvoice(ORDER_ID, request({ method: "GET" }), getReply),
    ).resolves.toEqual(invoice)
    expect(getReply.headers.etag).toBe(`"${NOW}"`)
    expect(h.calls[0]?.input).toMatchObject({
      accountId: SELLER_ACCOUNT_ID,
      userId: SELLER_USER_ID,
      orderId: ORDER_ID,
      ifMatch: `"${LATER}"`,
    })
    expect(h.calls[1]?.input).toMatchObject({
      accountId: SELLER_ACCOUNT_ID,
      orderId: ORDER_ID,
    })

    for (const bad of [
      { reference: "INV-CLIENT" },
      { buyerPayment: "1.0000" },
      { currency: "USD" },
    ]) {
      await expect(
        h.controller.issueInvoice(ORDER_ID, bad, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.issueInvoice(ORDER_ID, {}, request({ cookies: {} }), reply()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", statusCode: 401 })

    for (let attempt = 0; attempt < 29; attempt += 1) {
      await h.controller.issueInvoice(ORDER_ID, {}, request(), reply())
    }
    await expect(h.controller.issueInvoice(ORDER_ID, {}, request(), reply())).rejects.toMatchObject(
      {
        code: "RATE_LIMITED",
        statusCode: 429,
        headers: { "retry-after": expect.any(String) },
      },
    )
  })
})
