import type { FastifyReply, FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { ErrandsController } from "../server/src/api/errands.controller"
import { MarketOrdersController } from "../server/src/api/market-orders.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ErrandsService } from "../server/src/modules/errands"
import type { MarketOrdersService } from "../server/src/modules/market"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-000000000701"
const ERRAND_ID = "01900000-0000-7000-8000-000000000e01"
const NOW = "2026-12-23T00:00:00.000Z"
const LATER = "2026-12-23T00:01:00.000Z"

const settlement = {
  id: "01900000-0000-7000-8000-000000000901",
  activityId: "market.buy" as const,
  activityRef: ORDER_ID,
  escrowId: "01900000-0000-7000-8000-000000000902",
  escrowState: "funded" as const,
  status: "funded" as const,
  currency: "NGN" as const,
  itemSubtotal: "25000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "25700.0000",
  escrowIn: "25700.0000",
  held: "25700.0000",
  released: "0.0000",
  refunded: "0.0000",
  sellerCommissionBps: null,
  sellerCommission: "0.0000",
  sellerPayout: "0.0000",
  riderShareBps: null,
  riderPayout: "0.0000",
  platformDeliveryMargin: "0.0000",
  platformFee: "0.0000",
  releaseTrigger: null,
  fundedAt: NOW,
  releasedAt: null,
  fundingEntryId: "01900000-0000-7000-8000-000000000903",
  releaseEntryId: null,
}

const orderDetail = {
  id: ORDER_ID,
  buyerAccountId: ACCOUNT_ID,
  sellerAccountId: "33333333-3333-4333-8333-333333333333",
  storeId: "01900000-0000-7000-8000-000000000101",
  riderAccountId: "55555555-5555-4555-8555-555555555555",
  status: "COMPLETED" as const,
  itemSubtotal: "25000.0000",
  deliveryFee: "700.0000",
  buyerPayment: "25700.0000",
  currency: "NGN" as const,
  invoiceReference: null,
  placedAt: NOW,
  paidAt: NOW,
  acceptedAt: NOW,
  dispatchedAt: NOW,
  deliveredAt: NOW,
  completedAt: LATER,
  cancelledAt: null,
  createdAt: NOW,
  updatedAt: LATER,
  deliveryAddress: {
    recipientName: "Amara Diallo",
    phone: "+2348000000000",
    addressLine1: "12 Marina Road",
    city: "Lagos",
    state: "Lagos",
    country: "NG",
  },
  items: [
    {
      id: "01900000-0000-7000-8000-000000000801",
      orderId: ORDER_ID,
      productId: "01900000-0000-7000-8000-000000000201",
      storeId: "01900000-0000-7000-8000-000000000101",
      productTitle: "Indigo Basket",
      sku: "ZURI-001",
      unitPriceAmount: "25000.0000",
      quantity: 1,
      lineSubtotalAmount: "25000.0000",
      currency: "NGN" as const,
    },
  ],
}

const errand = {
  id: ERRAND_ID,
  requesterAccountId: ACCOUNT_ID,
  title: "Pick up sealed documents",
  description: "Collect the sealed envelope from reception and deliver it.",
  pickupAddress: orderDetail.deliveryAddress,
  dropoffAddress: orderDetail.deliveryAddress,
  weightKg: "1.500",
  status: "COMPLETED" as const,
  quotedFeeAmount: "700.0000",
  currency: "NGN" as const,
  assignedProviderAccountId: "55555555-5555-4555-8555-555555555555",
  submittedAt: NOW,
  completedAt: LATER,
  createdAt: NOW,
  updatedAt: LATER,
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
    url: overrides.url ?? "/v1/market/orders",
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
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  email: "buyer@example.test",
  account: { displayName: "Buyer" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function orderHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const orders = {
    fundOrder: record("fundOrder", settlement),
    confirmOrder: record("confirmOrder", orderDetail),
    getOrderSettlement: record("getOrderSettlement", settlement),
  } as unknown as MarketOrdersService
  return {
    controller: new MarketOrdersController(identity, orders, config),
    calls,
  }
}

function errandHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const errands = {
    fundErrand: record("fundErrand", {
      ...settlement,
      activityId: "errands.request",
      activityRef: ERRAND_ID,
    }),
    getSettlement: record("getSettlement", {
      ...settlement,
      activityId: "errands.request",
      activityRef: ERRAND_ID,
    }),
  } as unknown as ErrandsService
  return {
    controller: new ErrandsController(identity, errands, config),
    calls,
  }
}

describe("EP-04 split settlement controllers", () => {
  it("funds an order with a required Idempotency-Key, empty strict body and session identity", async () => {
    const h = orderHarness()
    const view = await h.controller.fundOrder(
      ORDER_ID,
      {},
      request({
        headers: { "idempotency-key": "fund-order-key-0001" },
        url: `/v1/market/orders/${ORDER_ID}/fund`,
      }),
    )
    expect(view).toEqual(settlement)
    expect(h.calls[0]).toMatchObject({
      method: "fundOrder",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        orderId: ORDER_ID,
        idempotencyKey: "fund-order-key-0001",
      },
    })
    expect(typeof h.calls[0]?.input.requestHash).toBe("string")

    await expect(
      h.controller.fundOrder(
        ORDER_ID,
        {},
        request({ headers: {}, url: `/v1/market/orders/${ORDER_ID}/fund` }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    for (const forbidden of [
      { amount: "1.0000" },
      { buyerPayment: "25700.0000" },
      { sellerPayout: "25000.0000" },
      { sellerCommissionBps: 500 },
      { paymentStatus: "PAID" },
      { payeeAccountId: ACCOUNT_ID },
    ]) {
      await expect(
        h.controller.fundOrder(
          ORDER_ID,
          forbidden,
          request({
            headers: { "idempotency-key": "fund-order-key-0002" },
            url: `/v1/market/orders/${ORDER_ID}/fund`,
          }),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("confirms an order with If-Match, returns an ETag and reads the participant settlement", async () => {
    const h = orderHarness()
    const confirmed = await h.controller.confirmOrder(
      ORDER_ID,
      {},
      request({
        method: "POST",
        headers: { "if-match": `"${NOW}"` },
        url: `/v1/market/orders/${ORDER_ID}/confirm`,
      }),
      reply(),
    )
    expect(confirmed).toEqual(orderDetail)
    expect(h.calls[0]).toMatchObject({
      method: "confirmOrder",
      input: { accountId: ACCOUNT_ID, orderId: ORDER_ID, ifMatch: `"${NOW}"` },
    })
    for (const forbidden of [{ releaseTrigger: "CONFIRMED" }, { sellerPayout: "1.0000" }]) {
      await expect(
        h.controller.confirmOrder(
          ORDER_ID,
          forbidden,
          request({ url: `/v1/market/orders/${ORDER_ID}/confirm` }),
          reply(),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    const settlementReply = await h.controller.getOrderSettlement(
      ORDER_ID,
      request({ method: "GET", url: `/v1/market/orders/${ORDER_ID}/settlement` }),
    )
    expect(settlementReply).toEqual(settlement)
    expect(h.calls.at(-1)).toMatchObject({
      method: "getOrderSettlement",
      input: { accountId: ACCOUNT_ID, orderId: ORDER_ID },
    })
  })

  it("funds and reads an errand settlement with requester session identity and strict empty bodies", async () => {
    const h = errandHarness()
    const view = await h.controller.fundErrand(
      ERRAND_ID,
      {},
      request({
        headers: { "idempotency-key": "fund-errand-key-0001" },
        url: `/v1/errands/${ERRAND_ID}/fund`,
      }),
    )
    expect(view).toMatchObject({ activityId: "errands.request", activityRef: ERRAND_ID })
    expect(h.calls[0]).toMatchObject({
      method: "fundErrand",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        errandId: ERRAND_ID,
        idempotencyKey: "fund-errand-key-0001",
      },
    })
    await expect(
      h.controller.fundErrand(
        ERRAND_ID,
        {},
        request({ headers: {}, url: `/v1/errands/${ERRAND_ID}/fund` }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    for (const forbidden of [
      { fee: "1.0000" },
      { quotedFeeAmount: "700.0000" },
      { riderPayout: "560.0000" },
      { status: "COMPLETED" },
    ]) {
      await expect(
        h.controller.fundErrand(
          ERRAND_ID,
          forbidden,
          request({
            headers: { "idempotency-key": "fund-errand-key-0002" },
            url: `/v1/errands/${ERRAND_ID}/fund`,
          }),
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    const settlementView = await h.controller.getSettlement(
      ERRAND_ID,
      request({ method: "GET", url: `/v1/errands/${ERRAND_ID}/settlement` }),
    )
    expect(settlementView).toMatchObject({ activityId: "errands.request", activityRef: ERRAND_ID })
    expect(h.calls.at(-1)).toMatchObject({
      method: "getSettlement",
      input: { accountId: ACCOUNT_ID, errandId: ERRAND_ID },
    })
    void errand
  })
})
