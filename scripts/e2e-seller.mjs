#!/usr/bin/env node
// Playwright browser verification for EP-04-051 Seller (Sell) surfaces.
//
// Serves the local production slice build (`dist/slice.html`) with synthetic
// mocked API fixtures only; no staging/production data or credentials are used.
//
// Usage:
//   pnpm build
//   node scripts/e2e-seller.mjs
import { mkdirSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"

import { chromium } from "@playwright/test"

const WIDTHS = [375, 768, 1280]
const PORT = 4185
const BASE = `http://127.0.0.1:${PORT}`
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const BUYER_ID = "33333333-3333-4333-8333-333333333333"
const STORE_ID = "01900000-0000-7000-8000-000000000101"
const BUSINESS_ID = "01900000-0000-7000-8000-000000000102"
const PRODUCT_ID = "01900000-0000-7000-8000-000000000111"
const PRODUCT_ID_2 = "01900000-0000-7000-8000-000000000112"
const PRODUCT_ID_3 = "01900000-0000-7000-8000-000000000113"
const CATEGORY_ID = "01900000-0000-7000-8000-000000000121"
const SUBCATEGORY_ID = "01900000-0000-7000-8000-000000000122"
const PRODUCT_TYPE_ID = "01900000-0000-7000-8000-000000000123"
const ATTRIBUTE_ID = "01900000-0000-7000-8000-000000000124"
const ORDER_ID = "01900000-0000-7000-8000-000000000141"
const ORDER_ISSUED_ID = "01900000-0000-7000-8000-000000000142"
const ORDER_ITEM_ID = "01900000-0000-7000-8000-000000000151"
const EVENT_ID = "01900000-0000-7000-8000-000000000161"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000171"
const LEDGER_ENTRY_ID = "01900000-0000-7000-8000-000000000172"
const INVOICE_ID = "01900000-0000-7000-8000-000000000173"
const INVOICE_ISSUED_ID = "01900000-0000-7000-8000-000000000174"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000181"
const AT = "2026-12-23T10:00:00.000Z"

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

const VENDORED_FONTS = path.join("scripts", "fixtures", "fonts")
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url ?? "/", BASE).pathname)
  if (pathname.startsWith("/fonts/")) {
    try {
      const body = readFileSync(path.join(VENDORED_FONTS, pathname.replace(/^\/fonts\//, "")))
      response.writeHead(200, {
        "content-type": TYPES[path.extname(pathname)] ?? "application/octet-stream",
        "cache-control": "no-store",
      })
      response.end(body)
      return
    } catch {
      response.writeHead(404, { "content-type": "text/plain" })
      response.end("no such font")
      return
    }
  }
  const file = pathname === "/" ? "slice.html" : pathname.replace(/^\//, "")
  const resolved = path.join("dist", file)
  const send = (body, type) => {
    response.writeHead(200, { "content-type": type, "cache-control": "no-store" })
    response.end(body)
  }
  try {
    const body = readFileSync(resolved)
    send(body, TYPES[path.extname(resolved)] ?? "application/octet-stream")
  } catch {
    send(readFileSync(path.join("dist", "slice.html")), TYPES[".html"])
  }
})
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve))

function makeInvoice(overrides = {}) {
  return {
    id: INVOICE_ID,
    orderId: ORDER_ID,
    storeId: STORE_ID,
    sellerAccountId: ACCOUNT_ID,
    reference: "INV-NEW-1",
    currency: "NGN",
    itemSubtotal: "18500.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "21000.0000",
    issuedAt: AT,
    ...overrides,
  }
}

function makeFixtures() {
  const store = {
    id: STORE_ID,
    ownerAccountId: ACCOUNT_ID,
    businessId: BUSINESS_ID,
    name: "Zuri Craft House",
    description: "Handmade pieces from local artisans",
    categoryId: CATEGORY_ID,
    status: "ACTIVE",
    createdAt: AT,
    updatedAt: AT,
    legalName: "SECRET LEGAL NAME LTD",
  }
  const product = (overrides = {}) => ({
    id: PRODUCT_ID,
    storeId: STORE_ID,
    sellerAccountId: ACCOUNT_ID,
    title: "Handwoven Market Tote",
    description: "A durable everyday tote handwoven by local artisans.",
    categoryId: CATEGORY_ID,
    subcategoryId: SUBCATEGORY_ID,
    productTypeId: PRODUCT_TYPE_ID,
    attributes: { material: "Cotton" },
    priceAmount: "18500.0000",
    currency: "NGN",
    weightKg: "0.500",
    sku: "ZC-TOTE-01",
    status: "PUBLISHED",
    media: [
      {
        id: "01900000-0000-7000-8000-000000000191",
        productId: PRODUCT_ID,
        mediaKey: `public-media/products/${PRODUCT_ID}/tote.jpg`,
        contentType: "image/jpeg",
        sizeBytes: 1200,
        position: 0,
        createdAt: AT,
      },
    ],
    publishedAt: AT,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  })
  const taxonomy = {
    nodes: [
      {
        id: CATEGORY_ID,
        taxonomy: "product",
        level: "category",
        parentId: null,
        slug: "fashion",
        name: "Fashion & Beauty",
        description: null,
        version: 1,
        effectiveFrom: AT,
        effectiveTo: null,
        isActive: true,
        createdAt: AT,
        updatedAt: AT,
      },
      {
        id: SUBCATEGORY_ID,
        taxonomy: "product",
        level: "subcategory",
        parentId: CATEGORY_ID,
        slug: "bags",
        name: "Bags",
        description: null,
        version: 1,
        effectiveFrom: AT,
        effectiveTo: null,
        isActive: true,
        createdAt: AT,
        updatedAt: AT,
      },
      {
        id: PRODUCT_TYPE_ID,
        taxonomy: "product",
        level: "product_type",
        parentId: SUBCATEGORY_ID,
        slug: "tote",
        name: "Tote",
        description: null,
        version: 1,
        effectiveFrom: AT,
        effectiveTo: null,
        isActive: true,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    attributes: [
      {
        id: ATTRIBUTE_ID,
        nodeId: PRODUCT_TYPE_ID,
        key: "material",
        label: "Material",
        dataType: "text",
        isRequired: true,
        enumValues: null,
        unit: null,
        sortOrder: 0,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
  }
  const order = (overrides = {}) => ({
    id: ORDER_ID,
    buyerAccountId: BUYER_ID,
    sellerAccountId: ACCOUNT_ID,
    storeId: STORE_ID,
    riderAccountId: null,
    status: "PAID",
    itemSubtotal: "18500.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "21000.0000",
    currency: "NGN",
    invoiceReference: null,
    placedAt: AT,
    paidAt: AT,
    acceptedAt: null,
    dispatchedAt: null,
    deliveredAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  })
  return {
    mode: "approved",
    denyNextPublish: false,
    session: null,
    store,
    products: [
      product(),
      product({
        id: PRODUCT_ID_2,
        title: "Ankara Weekend Set",
        sku: "ZC-ANK-04",
        status: "DRAFT",
        priceAmount: "32000.0000",
      }),
      product({
        id: PRODUCT_ID_3,
        title: "Artisan Storage Set",
        sku: "ZC-HOME-08",
        status: "ARCHIVED",
        priceAmount: "24500.0000",
      }),
    ],
    inventories: {
      [PRODUCT_ID]: {
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        availableQuantity: 12,
        reservedQuantity: 2,
        updatedAt: AT,
      },
      [PRODUCT_ID_2]: {
        productId: PRODUCT_ID_2,
        storeId: STORE_ID,
        availableQuantity: 0,
        reservedQuantity: 0,
        updatedAt: AT,
      },
      [PRODUCT_ID_3]: {
        productId: PRODUCT_ID_3,
        storeId: STORE_ID,
        availableQuantity: 4,
        reservedQuantity: 0,
        updatedAt: AT,
      },
    },
    orders: [
      order(),
      order({
        id: ORDER_ISSUED_ID,
        status: "COMPLETED",
        invoiceReference: "INV-ISSUED-1",
        completedAt: AT,
      }),
    ],
    invoices: {
      [ORDER_ISSUED_ID]: makeInvoice({
        id: INVOICE_ISSUED_ID,
        orderId: ORDER_ISSUED_ID,
        reference: "INV-ISSUED-1",
      }),
    },
    taxonomy,
    requests: [],
    uploads: [],
  }
}

function sellerSession(mode) {
  if (mode === "unapproved") {
    return {
      sessionId: "session-1",
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      email: "seller@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: "2026-12-24T10:00:00.000Z",
      idleExpiresAt: "2026-12-23T22:00:00.000Z",
      account: {
        id: ACCOUNT_ID,
        email: "seller@example.test",
        displayName: "Zuri Craft House",
        status: "active",
      },
      activities: [{ id: "market.sell", state: "ACTIVE" }],
      capabilities: ["session.read", "profile.read.self", "market.product.draft"],
      kycTier: "tier_0",
    }
  }
  return {
    sessionId: "session-1",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "seller@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-24T10:00:00.000Z",
    idleExpiresAt: "2026-12-23T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "seller@example.test",
      displayName: "Zuri Craft House",
      status: "active",
    },
    activities: [{ id: "market.sell", state: "ACTIVE" }],
    capabilities: [
      "session.read",
      "profile.read.self",
      "market.product.draft",
      "market.product.publish",
      "market.inventory.manage",
      "market.order.fulfil",
      "market.invoice.issue",
      "market.earnings.receive",
    ],
    kycTier: "tier_1",
  }
}

function lane(laneName, state = "APPROVED") {
  return {
    lane: laneName,
    state,
    reasonCode: null,
    hasActiveSubmission: state !== "NOT_STARTED",
    updatedAt: AT,
  }
}

function orderDetail(fixtures, order) {
  return {
    ...order,
    deliveryAddress: {
      recipientName: "Amara Diallo",
      phone: "+2348000000000",
      addressLine1: "14 Admiralty Way",
      addressLine2: "Flat 3",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
      postalCode: "106104",
    },
    items: [
      {
        id: ORDER_ITEM_ID,
        orderId: order.id,
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        productTitle: "Handwoven Market Tote",
        sku: "ZC-TOTE-01",
        unitPriceAmount: "18500.0000",
        quantity: 1,
        lineSubtotalAmount: "18500.0000",
        currency: "NGN",
      },
    ],
    fulfilment: {
      id: "01900000-0000-7000-8000-000000000152",
      orderId: order.id,
      storeId: STORE_ID,
      status:
        order.status === "ACCEPTED"
          ? "ACCEPTED"
          : order.status === "READY_FOR_DISPATCH"
            ? "READY_FOR_DISPATCH"
            : "PENDING",
      acceptedAt: order.acceptedAt,
      readyForDispatchAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      cancelledAt: order.cancelledAt,
      createdAt: AT,
      updatedAt: AT,
    },
    invoice: fixtures.invoices[order.id] ?? null,
  }
}

async function mockApi(page, fixtures) {
  const vendoredCss = readFileSync(
    path.join("scripts", "fixtures", "fonts", "fonts.css"),
    "utf8",
  ).replaceAll("/fonts/", `${BASE}/fonts/`)
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === "127.0.0.1") return route.continue()
    if (url.hostname === "fonts.googleapis.com") {
      return route.fulfill({ status: 200, contentType: "text/css", body: vendoredCss })
    }
    return route.abort()
  })
  await page.route("**/upload/**", async (route) => {
    fixtures.uploads.push({
      method: route.request().method(),
      url: route.request().url(),
      contentType: route.request().headers()["content-type"],
    })
    return route.fulfill({ status: 200, contentType: "text/plain", body: "ok" })
  })
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname.replace(/^\/api/, "")
    const method = request.method()
    const body = method === "GET" || method === "DELETE" ? undefined : request.postDataJSON?.()
    fixtures.requests.push({
      method,
      pathname: pathname + url.search,
      headers: request.headers(),
      body,
    })
    const json = (payload, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(payload) })
    const error = (code, message, status = 403) => json({ error: { code, message } }, status)
    const denied =
      fixtures.mode === "unapproved" &&
      (pathname.startsWith("/v1/market/seller/orders") ||
        pathname === "/v1/market/products/publish" ||
        /\/v1\/market\/products\/[^/]+\/publish$/.test(pathname) ||
        /\/v1\/market\/products\/[^/]+\/inventory\/adjust$/.test(pathname) ||
        /\/v1\/market\/seller\/orders\/[^/]+\/invoice$/.test(pathname) ||
        pathname === "/v1/market/earnings/withdrawals")
    if (denied)
      return error(
        "VERIFICATION_REQUIRED",
        "Seller verification must be approved before this action.",
      )

    if (pathname === "/v1/session") {
      if (fixtures.mode === "anonymous") {
        return error("UNAUTHENTICATED", "Sign in required.", 401)
      }
      if (fixtures.mode === "error") {
        return error("SERVICE_UNAVAILABLE", "Session unavailable.", 503)
      }
      if (fixtures.mode === "loading") {
        await new Promise((resolve) => setTimeout(resolve, 700))
      }
      return json(sellerSession(fixtures.mode))
    }
    if (pathname === "/v1/activities") return json([{ id: "market.sell", state: "ACTIVE" }])
    const laneMatch = /^\/v1\/verification\/([a-z]+)\/status$/.exec(pathname)
    if (laneMatch && method === "GET") {
      if (fixtures.mode === "unapproved" && laneMatch[1] === "seller")
        return json(lane("seller", "SUBMITTED"))
      if (fixtures.mode === "unapproved" && laneMatch[1] === "kyc")
        return json(lane("kyc", "DRAFT"))
      return json(lane(laneMatch[1]))
    }
    if (pathname === "/v1/market/stores/mine" && method === "GET") return json(fixtures.store)
    if (pathname === "/v1/market/stores" && method === "POST") {
      fixtures.store = {
        ...fixtures.store,
        id: STORE_ID,
        ownerAccountId: ACCOUNT_ID,
        businessId: null,
        status: "ACTIVE",
        createdAt: AT,
        updatedAt: AT,
        ...body,
      }
      return json(fixtures.store, 201)
    }
    if (pathname === `/v1/market/stores/${STORE_ID}` && method === "PATCH") {
      fixtures.store = { ...fixtures.store, ...body, updatedAt: AT }
      return json(fixtures.store)
    }
    if (pathname === "/v1/taxonomy" && method === "GET") return json(fixtures.taxonomy)
    if (pathname === "/v1/market/products/mine" && method === "GET") return json(fixtures.products)
    if (pathname === "/v1/market/products" && method === "POST") {
      const created = {
        id: PRODUCT_ID_3,
        storeId: STORE_ID,
        sellerAccountId: ACCOUNT_ID,
        status: "DRAFT",
        media: [],
        publishedAt: null,
        createdAt: AT,
        updatedAt: AT,
        ...body,
      }
      fixtures.products = [created, ...fixtures.products]
      return json(created, 201)
    }
    if (pathname === "/v1/market/products/media-upload" && method === "POST") {
      return json(
        {
          mediaKey: "public-media/products/01900000-0000-7000-8000-000000000999/img.jpg",
          bucket: "public-media",
          uploadUrl: `${BASE}/upload/media-1`,
          headers: { "content-type": "image/jpeg" },
          expiresAt: AT,
          publicUrl: null,
        },
        201,
      )
    }
    const mediaMatch = /^\/v1\/market\/products\/([^/]+)\/media$/.exec(pathname)
    if (mediaMatch && method === "POST") {
      const product = fixtures.products.find((item) => item.id === mediaMatch[1])
      const media = {
        id: "01900000-0000-7000-8000-000000000192",
        productId: mediaMatch[1],
        mediaKey: body.mediaKey,
        contentType: "image/jpeg",
        sizeBytes: 1200,
        position: body.position ?? product?.media.length ?? 0,
        createdAt: AT,
      }
      if (product) product.media = [...product.media, media]
      return json(media, 201)
    }
    const inventoryMatch = /^\/v1\/market\/products\/([^/]+)\/inventory$/.exec(pathname)
    if (inventoryMatch && method === "GET") return json(fixtures.inventories[inventoryMatch[1]])
    const adjustMatch = /^\/v1\/market\/products\/([^/]+)\/inventory\/adjust$/.exec(pathname)
    if (adjustMatch && method === "POST") {
      const current = fixtures.inventories[adjustMatch[1]]
      const next = {
        ...current,
        availableQuantity: current.availableQuantity + body.quantityDelta,
        updatedAt: AT,
      }
      fixtures.inventories[adjustMatch[1]] = next
      return json(next)
    }
    const productActionMatch =
      /^\/v1\/market\/products\/([^/]+)\/(publish|pause|unpublish|archive)$/.exec(pathname)
    if (productActionMatch && method === "POST") {
      if (fixtures.denyNextPublish && productActionMatch[2] === "publish") {
        fixtures.denyNextPublish = false
        return error(
          "VERIFICATION_REQUIRED",
          "Seller verification must be approved before publishing products.",
        )
      }
      const product = fixtures.products.find((item) => item.id === productActionMatch[1])
      const nextStatus =
        productActionMatch[2] === "publish"
          ? "PUBLISHED"
          : productActionMatch[2] === "pause"
            ? "PAUSED"
            : productActionMatch[2] === "unpublish"
              ? "DRAFT"
              : "ARCHIVED"
      product.status = nextStatus
      product.updatedAt = AT
      return json(product)
    }
    const productMatch = /^\/v1\/market\/products\/([^/]+)$/.exec(pathname)
    if (productMatch && method === "PATCH") {
      const product = fixtures.products.find((item) => item.id === productMatch[1])
      Object.assign(product, body, { updatedAt: AT })
      return json(product)
    }
    if (pathname === "/v1/market/seller/orders" && method === "GET") {
      const status = url.searchParams.get("status")
      const data = fixtures.orders.filter((item) => !status || item.status === status)
      return json({ data, page: { hasMore: false, nextCursor: null } })
    }
    const orderEventsMatch = /^\/v1\/market\/seller\/orders\/([^/]+)\/events$/.exec(pathname)
    if (orderEventsMatch && method === "GET") {
      return json([
        {
          id: EVENT_ID,
          orderId: orderEventsMatch[1],
          status: fixtures.orders.find((item) => item.id === orderEventsMatch[1])?.status ?? "PAID",
          summary: "Order paid",
          occurredAt: AT,
        },
      ])
    }
    const orderInvoiceMatch = /^\/v1\/market\/seller\/orders\/([^/]+)\/invoice$/.exec(pathname)
    if (orderInvoiceMatch && method === "GET") {
      const existing = fixtures.invoices[orderInvoiceMatch[1]]
      return existing ? json(existing) : error("NOT_FOUND", "The invoice was not found.", 404)
    }
    if (orderInvoiceMatch && method === "POST") {
      const order = fixtures.orders.find((item) => item.id === orderInvoiceMatch[1])
      const existing = fixtures.invoices[orderInvoiceMatch[1]]
      if (existing) return json(existing)
      const created = makeInvoice({ orderId: order.id })
      fixtures.invoices[order.id] = created
      order.invoiceReference = created.reference
      order.updatedAt = AT
      return json(created)
    }
    const orderActionMatch = /^\/v1\/market\/seller\/orders\/([^/]+)\/(accept|ready|cancel)$/.exec(
      pathname,
    )
    if (orderActionMatch && method === "POST") {
      const order = fixtures.orders.find((item) => item.id === orderActionMatch[1])
      if (orderActionMatch[2] === "accept") {
        order.status = "ACCEPTED"
        order.acceptedAt = AT
      } else if (orderActionMatch[2] === "ready") {
        order.status = "READY_FOR_DISPATCH"
      } else {
        order.status = "CANCELLED"
        order.cancelledAt = AT
      }
      order.updatedAt = AT
      return json(orderDetail(fixtures, order))
    }
    const orderMatch = /^\/v1\/market\/seller\/orders\/([^/]+)$/.exec(pathname)
    if (orderMatch && method === "GET") {
      const order = fixtures.orders.find((item) => item.id === orderMatch[1])
      return order
        ? json(orderDetail(fixtures, order))
        : error("NOT_FOUND", "The order was not found.", 404)
    }
    if (pathname === "/v1/market/analytics" && method === "GET") {
      const from = url.searchParams.get("from")
      const to = url.searchParams.get("to")
      const short = Date.parse(to) - Date.parse(from) <= 8 * 24 * 60 * 60 * 1000
      return json({
        storeId: STORE_ID,
        from,
        to,
        currency: "NGN",
        orderCount: short ? 1 : 3,
        orderStatusCounts: {
          PENDING_PAYMENT: 0,
          PAID: short ? 0 : 1,
          ACCEPTED: short ? 0 : 1,
          READY_FOR_DISPATCH: 0,
          DISPATCHED: 0,
          DELIVERED: 0,
          COMPLETED: short ? 1 : 1,
          CANCELLED: 0,
          DISPUTED: 0,
          REFUNDED: 0,
        },
        grossSales: short ? "70000.0000" : "284000.0000",
        sellerFees: short ? "3500.0000" : "14200.0000",
        netPayout: short ? "66500.0000" : "269800.0000",
        bestSellers: [
          {
            productId: PRODUCT_ID,
            title: "Handwoven Market Tote",
            unitsSold: short ? 4 : 18,
            grossSales: short ? "74000.0000" : "333000.0000",
          },
        ],
        nextCursor: null,
      })
    }
    if (pathname === "/v1/market/earnings" && method === "GET") {
      return json({
        summary: { currency: "NGN", gross: "20000.0000", fee: "1000.0000", net: "19000.0000" },
        entries: [
          {
            settlementId: SETTLEMENT_ID,
            orderId: ORDER_ID,
            ledgerEntryId: LEDGER_ENTRY_ID,
            currency: "NGN",
            itemSubtotal: "20000.0000",
            sellerCommissionBps: 500,
            sellerCommission: "1000.0000",
            sellerPayout: "19000.0000",
            releaseTrigger: "CONFIRMED",
            releasedAt: AT,
          },
        ],
      })
    }
    if (pathname === "/v1/market/earnings/withdrawal-eligibility" && method === "GET") {
      if (fixtures.mode === "unapproved") {
        return json({
          role: "seller",
          eligible: false,
          tier: "tier_0",
          accountActive: true,
          activityActive: true,
          identityApproved: true,
          laneApproved: false,
          payoutDestinationVerified: false,
          payoutAccountRequired: true,
          financialHold: false,
          withdrawableBalance: "19000.0000",
          withdrawalLimitConfigured: true,
          reasons: ["LANE_NOT_APPROVED", "KYC_REQUIRED", "PAYOUT_ACCOUNT_REQUIRED"],
        })
      }
      return json({
        role: "seller",
        eligible: true,
        tier: "tier_1",
        accountActive: true,
        activityActive: true,
        identityApproved: true,
        laneApproved: true,
        payoutDestinationVerified: true,
        payoutAccountRequired: false,
        financialHold: false,
        withdrawableBalance: "19000.0000",
        withdrawalLimitConfigured: true,
        reasons: [],
      })
    }
    if (pathname === "/v1/market/earnings/withdrawals" && method === "POST") {
      return json(
        {
          id: "44444444-4444-4444-8444-444444444444",
          reference: "PAY-9001",
          payoutAccountId: PAYOUT_ACCOUNT_ID,
          accountNumberLast4: "4182",
          amount: "19000.0000",
          currency: "NGN",
          status: "REQUESTED",
          provider: null,
          providerReference: null,
          failureCode: null,
          createdAt: AT,
          completedAt: null,
        },
        201,
      )
    }
    if (pathname === "/v1/wallet/balance" && method === "GET") {
      return json([
        {
          currency: "NGN",
          total: "125000.0000",
          available: "120000.0000",
          pending: "5000.0000",
          withdrawable: "100000.0000",
        },
      ])
    }
    if (pathname === "/v1/wallet/payout-accounts" && method === "GET") {
      return json([
        {
          id: PAYOUT_ACCOUNT_ID,
          bankCode: "058",
          bankName: "GTBank",
          accountName: "Zuri Craft House",
          accountNumberMasked: "******4182",
          state: "verified",
          boundAt: AT,
          createdAt: AT,
        },
      ])
    }
    if (pathname === "/v1/auth/sign-out" && method === "POST") {
      return route.fulfill({ status: 204, body: "" })
    }
    return error("NOT_FOUND", `no fixture for ${method} ${pathname}`, 404)
  })
}

let failures = 0
function check(label, condition) {
  if (condition) console.log(`  ok  ${label}`)
  else {
    failures += 1
    console.error(`FAIL  ${label}`)
  }
}

const browser = await chromium.launch()
try {
  const routes = [
    ["/earn/sell", "I WANT TO SELL"],
    ["/earn/sell/products", "Products"],
    ["/earn/sell/products/new", "Create a product listing"],
    ["/earn/sell/orders", "Seller orders"],
    ["/earn/sell/inventory", "Inventory"],
    ["/earn/sell/invoices", "Invoices & documents"],
    ["/earn/sell/analysis", "Sales Analysis"],
    ["/earn/sell/earnings", "Earnings"],
    ["/earn/sell/profile", "Profile & account"],
  ]
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const pageErrors = []
    page.on("pageerror", (error) => pageErrors.push(String(error)))
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    for (const [route, text] of routes) {
      await page.goto(`${BASE}${route}`, { waitUntil: "load" })
      await page.getByText(text, { exact: false }).first().waitFor({ timeout: 20000 })
      const bodyText = await page.locator("body").innerText()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      check(
        `route ${route} at ${width}px renders without 404`,
        !bodyText.includes("Page not found"),
      )
      check(`route ${route} at ${width}px has no horizontal overflow (${overflow})`, overflow <= 1)
      if (width === 375) {
        const mobileNav = page.getByRole("navigation", { name: "Seller mobile navigation" })
        check(`route ${route} at 375px shows mobile bottom navigation`, await mobileNav.isVisible())
        check(
          `route ${route} at 375px mobile bottom navigation has five destinations`,
          (await mobileNav.getByRole("link").count()) === 5,
        )
        check(
          `route ${route} at 375px hides desktop sidebar`,
          !(await page
            .locator("aside")
            .first()
            .isVisible()
            .catch(() => false)),
        )
      } else {
        check(
          `route ${route} at ${width}px shows sidebar`,
          await page.locator("aside").first().isVisible(),
        )
      }
    }
    check(`no uncaught page errors at ${width}px`, pageErrors.length === 0)
    await page.close()
  }

  // Mobile drawer focus/Escape/focus-return.
  {
    const page = await browser.newPage({ viewport: { width: 375, height: 900 } })
    await mockApi(page, makeFixtures())
    await page.goto(`${BASE}/earn/sell`, { waitUntil: "load" })
    await page.getByText("I WANT TO SELL").waitFor({ timeout: 20000 })
    const toggle = page.getByRole("button", { name: "Toggle Seller navigation" })
    await toggle.click()
    const drawer = page.getByRole("dialog", { name: "Seller navigation" })
    await drawer.waitFor()
    check(
      "mobile drawer takes focus",
      await drawer.evaluate((node) => node.contains(document.activeElement)),
    )
    await page.keyboard.press("Escape")
    await drawer.waitFor({ state: "detached" })
    check("Escape closes mobile drawer", true)
    check(
      "focus returns to mobile menu toggle",
      (await toggle.evaluate((node) => node === document.activeElement)) === true,
    )
    await page.close()
  }

  // Products edit dialog focus/Escape and lifecycle action.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/products`, { waitUntil: "load" })
    await page.getByText("Handwoven Market Tote").waitFor({ timeout: 20000 })
    const editButton = page.getByRole("button", { name: "Edit" }).first()
    await editButton.focus()
    await editButton.click()
    const dialog = page.getByRole("dialog", { name: "Edit Handwoven Market Tote" })
    await dialog.waitFor()
    check(
      "product edit dialog takes focus",
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    check(
      "product edit dialog offers a real media recovery control",
      await dialog.getByRole("button", { name: "Add images" }).isVisible(),
    )
    for (let index = 0; index < 8; index += 1) {
      await page.keyboard.press("Tab")
    }
    check(
      "Tab keeps focus inside the product edit dialog",
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    check("Escape closes product edit dialog", true)
    check(
      "focus returns to Edit control",
      (await editButton.evaluate((node) => node === document.activeElement)) === true,
    )
    await page.getByRole("button", { name: "Pause" }).first().click()
    const pauseDialog = page.getByRole("dialog", { name: "Pause this product?" })
    await pauseDialog.waitFor()
    await pauseDialog.getByRole("button", { name: "Pause product" }).click()
    await page.getByText("Product paused.").waitFor({ timeout: 10000 })
    check(
      "product pause calls server endpoint",
      fixtures.requests.some(
        (entry) =>
          entry.method === "POST" && entry.pathname === `/v1/market/products/${PRODUCT_ID}/pause`,
      ),
    )
    await page.close()
  }

  // Add Product draft with signed public-media upload flow.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/products/new`, { waitUntil: "load" })
    await page.getByText("Create a product listing").waitFor({ timeout: 20000 })
    check(
      "unvisited Add Product steps are disabled",
      await page.getByRole("button", { name: "Step 4: Review" }).isDisabled(),
    )
    await page.getByLabel("Product title *").fill("New Woven Basket")
    await page
      .getByLabel("Description *")
      .fill("A new basket draft created through the Seller workspace.")
    await page.getByLabel("Category *").selectOption(CATEGORY_ID)
    await page.getByLabel("Subcategory").selectOption(SUBCATEGORY_ID)
    await page.getByLabel("Product type").selectOption(PRODUCT_TYPE_ID)
    await page.getByLabel("Material *").fill("Raffia")
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByLabel("Selling price (NGN) *").fill("12000")
    await page.getByLabel("Weight (kg) *").fill("0.75")
    await page.getByLabel("SKU").fill("ZC-NEW-01")
    await page.getByRole("button", { name: "Continue" }).click()
    const chooseButton = page.getByRole("button", { name: "Choose images" })
    await chooseButton.focus()
    check(
      "media picker button is keyboard focusable",
      (await chooseButton.evaluate((node) => node === document.activeElement)) === true,
    )
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      chooseButton.press("Enter"),
    ])
    await fileChooser.setFiles({
      name: "basket.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("fake-jpeg"),
    })
    await page.getByText("basket.jpg").waitFor()
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByText("READY TO SAVE AS DRAFT").waitFor()
    await page.getByRole("button", { name: "Save draft" }).click()
    await page.getByText("DRAFT SAVED").waitFor({ timeout: 20000 })
    const createRequest = fixtures.requests.find(
      (entry) => entry.method === "POST" && entry.pathname === "/v1/market/products",
    )
    check("draft create request sent", Boolean(createRequest))
    check(
      "draft create request uses strict taxonomy and attributes",
      createRequest?.body?.title === "New Woven Basket" &&
        createRequest?.body?.categoryId === CATEGORY_ID &&
        createRequest?.body?.subcategoryId === SUBCATEGORY_ID &&
        createRequest?.body?.productTypeId === PRODUCT_TYPE_ID &&
        createRequest?.body?.attributes?.material === "Raffia" &&
        createRequest?.body?.priceAmount === "12000" &&
        createRequest?.body?.currency === "NGN" &&
        createRequest?.body?.weightKg === "0.75",
    )
    check(
      "media upload grant requested through public-media endpoint",
      fixtures.requests.some(
        (entry) => entry.method === "POST" && entry.pathname === "/v1/market/products/media-upload",
      ),
    )
    check(
      "signed upload PUT executed",
      fixtures.uploads.some(
        (entry) => entry.method === "PUT" && entry.url.includes("/upload/media-1"),
      ),
    )
    check(
      "media attached after draft creation",
      fixtures.requests.some(
        (entry) =>
          entry.method === "POST" &&
          /^\/v1\/market\/products\/[^/]+\/media$/.test(entry.pathname) &&
          entry.body?.mediaKey ===
            "public-media/products/01900000-0000-7000-8000-000000000999/img.jpg" &&
          entry.body?.position === undefined,
      ),
    )
    await page.close()
  }

  // Orders: detail, ETag headers, issue invoice, accept, ready, cancel, dialog focus.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/orders`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Seller orders" }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "View" }).first().click()
    await page.getByRole("heading", { name: `Order #${ORDER_ID}` }).waitFor({ timeout: 10000 })
    check(
      "order detail shows server totals",
      (await page.locator("body").innerText()).includes("NGN 21000.0000"),
    )
    await page.getByRole("button", { name: "Issue invoice" }).click()
    const issueDialog = page.getByRole("dialog", { name: "Issue this invoice?" })
    await issueDialog.waitFor()
    await issueDialog.getByRole("button", { name: "Issue invoice" }).click()
    await page
      .getByText("Invoice INV-NEW-1 issued from the order totals.")
      .waitFor({ timeout: 10000 })
    const issueRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/market/seller/orders/${ORDER_ID}/invoice`,
    )
    check("invoice issue sends If-Match ETag", issueRequest?.headers?.["if-match"] === `"${AT}"`)

    await page.getByRole("button", { name: "Accept order" }).click()
    const acceptDialog = page.getByRole("dialog", { name: "Accept this order?" })
    await acceptDialog.waitFor()
    check(
      "order dialog takes focus",
      await acceptDialog.evaluate((node) => node.contains(document.activeElement)),
    )
    await page.keyboard.press("Escape")
    await acceptDialog.waitFor({ state: "detached" })
    check(
      "Escape closes order dialog and returns focus",
      (await page
        .getByRole("button", { name: "Accept order" })
        .evaluate((node) => node === document.activeElement)) === true,
    )
    await page.getByRole("button", { name: "Accept order" }).click()
    const acceptAgain = page.getByRole("dialog", { name: "Accept this order?" })
    await acceptAgain.getByRole("button", { name: "Accept order" }).click()
    await page.getByText("Order accepted.").waitFor({ timeout: 10000 })
    const acceptRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" && entry.pathname === `/v1/market/seller/orders/${ORDER_ID}/accept`,
    )
    check("accept order sends If-Match ETag", acceptRequest?.headers?.["if-match"] === `"${AT}"`)

    await page.getByRole("button", { name: "Mark ready for dispatch" }).click()
    const readyDialog = page.getByRole("dialog", { name: "Mark ready for dispatch?" })
    await readyDialog.getByRole("button", { name: "Mark ready" }).click()
    await page.getByText("Order marked ready for dispatch.").waitFor({ timeout: 10000 })
    const readyRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" && entry.pathname === `/v1/market/seller/orders/${ORDER_ID}/ready`,
    )
    check("mark ready sends If-Match ETag", readyRequest?.headers?.["if-match"] === `"${AT}"`)

    await page.getByRole("button", { name: "Cancel order" }).click()
    const cancelDialog = page.getByRole("dialog", { name: "Cancel this order?" })
    await cancelDialog.getByLabel("Cancellation reason *").fill("Buyer requested cancellation")
    await cancelDialog.getByRole("button", { name: "Cancel order" }).click()
    await page.getByText("Order cancelled.").waitFor({ timeout: 10000 })
    const cancelRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" && entry.pathname === `/v1/market/seller/orders/${ORDER_ID}/cancel`,
    )
    check(
      "cancel order sends If-Match ETag and reason",
      cancelRequest?.headers?.["if-match"] === `"${AT}"` &&
        cancelRequest?.body?.reason === "Buyer requested cancellation",
    )
    await page.close()
  }

  // Inventory adjustment.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/inventory`, { waitUntil: "load" })
    await page.getByText("Handwoven Market Tote").waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Adjust" }).first().click()
    const dialog = page.getByRole("dialog", { name: "Adjust inventory" })
    await dialog.waitFor()
    check(
      "inventory dialog takes focus",
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    await dialog.getByLabel("Quantity change *").fill("5")
    await dialog.getByLabel("Reason *").selectOption("STOCK_RECEIVED")
    await dialog.getByRole("button", { name: "Save adjustment" }).click()
    await page
      .getByText("Inventory updated for Handwoven Market Tote: 17 available, 2 reserved.")
      .waitFor({ timeout: 10000 })
    const adjustRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/market/products/${PRODUCT_ID}/inventory/adjust`,
    )
    check(
      "inventory adjustment sends signed delta and reason",
      adjustRequest?.body?.quantityDelta === 5 && adjustRequest?.body?.reason === "STOCK_RECEIVED",
    )
    await page.close()
  }

  // Invoices preview and issue.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/invoices`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Invoices & documents" }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Preview" }).click()
    const preview = page.getByRole("dialog", { name: "Invoice INV-ISSUED-1" })
    await preview.waitFor()
    check(
      "invoice preview shows server values",
      (await preview.innerText()).includes("NGN 21000.0000"),
    )
    await preview.getByRole("button", { name: "Close" }).click()
    await preview.waitFor({ state: "detached" })
    await page.getByRole("button", { name: "Issue invoice" }).click()
    const issueDialog = page.getByRole("dialog", { name: "Issue this invoice?" })
    await issueDialog.getByRole("button", { name: "Issue invoice" }).click()
    const newPreview = page.getByRole("dialog", { name: "Invoice INV-NEW-1" })
    await newPreview.waitFor({ timeout: 10000 })
    check(
      "issued invoice preview opens with server invoice",
      (await newPreview.innerText()).includes("INV-NEW-1"),
    )
    const issueRequest = fixtures.requests.find(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/market/seller/orders/${ORDER_ID}/invoice`,
    )
    check(
      "invoices screen issue sends If-Match ETag",
      issueRequest?.headers?.["if-match"] === `"${AT}"`,
    )
    await page.close()
  }

  // Analytics period tabs.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/analysis`, { waitUntil: "load" })
    await page.getByText("NGN 284000.0000").first().waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "7 days" }).click()
    await page.getByText("NGN 70000.0000").first().waitFor({ timeout: 10000 })
    check(
      "analytics period tab updates server period query",
      fixtures.requests.some((entry) => entry.pathname.startsWith("/v1/market/analytics?")),
    )
    check(
      "analytics period button reflects pressed state",
      (await page.getByRole("button", { name: "7 days" }).getAttribute("aria-pressed")) === "true",
    )
    await page.close()
  }

  // Earnings withdrawal with Idempotency-Key.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/earnings`, { waitUntil: "load" })
    await page.getByText("Eligible to withdraw").waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Withdraw earnings" }).click()
    const dialog = page.getByRole("dialog", { name: "Withdraw seller earnings?" })
    await dialog.waitFor()
    check(
      "withdrawal dialog takes focus",
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    check(
      "withdrawal dialog prefills server withdrawable balance",
      (await dialog.getByLabel("Amount (NGN) *").inputValue()) === "19000.0000",
    )
    await dialog.getByRole("button", { name: "Request withdrawal" }).click()
    await page
      .getByText("Withdrawal request PAY-9001 is Requested for NGN 19000.0000.")
      .waitFor({ timeout: 10000 })
    const withdrawalRequest = fixtures.requests.find(
      (entry) => entry.method === "POST" && entry.pathname === "/v1/market/earnings/withdrawals",
    )
    check(
      "withdrawal sends Idempotency-Key header",
      /^[0-9a-f-]{36}$/i.test(withdrawalRequest?.headers?.["idempotency-key"] ?? ""),
    )
    check(
      "withdrawal sends server amount and payout account",
      withdrawalRequest?.body?.amount === "19000.0000" &&
        withdrawalRequest?.body?.currency === "NGN" &&
        withdrawalRequest?.body?.payoutAccountId === PAYOUT_ACCOUNT_ID,
    )
    await page.close()
  }

  // Profile store edit, business-backed display, no legal-name exposure, sign out.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/profile`, { waitUntil: "load" })
    await page.getByText("Business-backed").first().waitFor({ timeout: 20000 })
    const text = await page.locator("body").innerText()
    check("profile displays business-backed store", text.includes("Business-backed"))
    check("profile never exposes legal name", !text.includes("SECRET LEGAL NAME LTD"))
    await page.getByRole("button", { name: "Edit store" }).click()
    const dialog = page.getByRole("dialog", { name: "Edit store profile" })
    await dialog.waitFor()
    await dialog
      .getByLabel("Store description")
      .fill("Updated store description from browser check")
    await dialog.getByRole("button", { name: "Save store" }).click()
    await page.getByText("Store profile saved.").waitFor({ timeout: 10000 })
    await page.getByText("Updated store description from browser check").waitFor({ timeout: 10000 })
    const patchRequest = fixtures.requests.find(
      (entry) => entry.method === "PATCH" && entry.pathname === `/v1/market/stores/${STORE_ID}`,
    )
    check(
      "store edit sends server update request",
      patchRequest?.body?.description === "Updated store description from browser check",
    )
    await page.getByRole("button", { name: "Sign out" }).click()
    await page.getByText("Welcome back").waitFor({ timeout: 10000 })
    check(
      "sign out calls auth endpoint",
      fixtures.requests.some(
        (entry) => entry.method === "POST" && entry.pathname === "/v1/auth/sign-out",
      ),
    )
    await page.close()
  }

  // Unapproved seller: drafts allowed, gated actions are disabled with explicit reasons.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.mode = "unapproved"
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/products`, { waitUntil: "load" })
    await page.getByText("Seller verification is not approved").waitFor({ timeout: 20000 })
    check(
      "unapproved publish action is disabled with visible reason",
      (await page.getByRole("button", { name: "Publish", exact: true }).first().isDisabled()) &&
        (await page.getByText("Drafts remain available before approval").first().isVisible()),
    )

    await page.goto(`${BASE}/earn/sell/inventory`, { waitUntil: "load" })
    await page.getByText("Seller verification is not approved").waitFor({ timeout: 20000 })
    check(
      "unapproved inventory adjustment is disabled with visible reason",
      (await page.getByRole("button", { name: "Adjust" }).first().isDisabled()) &&
        (await page.getByText("changing stock").first().isVisible()),
    )

    await page.goto(`${BASE}/earn/sell/orders`, { waitUntil: "load" })
    await page.getByText("Verification needed first").first().waitFor({ timeout: 20000 })
    check("unapproved seller order list shows explicit refusal", true)

    await page.goto(`${BASE}/earn/sell/earnings`, { waitUntil: "load" })
    await page.getByText("Withdrawal is not available yet").waitFor({ timeout: 20000 })
    const earningsText = await page.locator("body").innerText()
    check(
      "unapproved withdrawal shows server reasons and disabled action",
      earningsText.includes("Seller verification is not approved") &&
        earningsText.includes("Raise your identity tier first") &&
        (await page.getByRole("button", { name: "Withdraw earnings" }).isDisabled()),
    )

    await page.goto(`${BASE}/earn/sell/products/new`, { waitUntil: "load" })
    await page.getByText("Seller verification is not approved").waitFor({ timeout: 20000 })
    await page.getByLabel("Product title *").fill("Pre-approval Draft Basket")
    await page
      .getByLabel("Description *")
      .fill("Draft created before seller verification approval.")
    await page.getByLabel("Category *").selectOption(CATEGORY_ID)
    await page.getByLabel("Subcategory").selectOption(SUBCATEGORY_ID)
    await page.getByLabel("Product type").selectOption(PRODUCT_TYPE_ID)
    await page.getByLabel("Material *").fill("Raffia")
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByLabel("Selling price (NGN) *").fill("9000")
    await page.getByLabel("Weight (kg) *").fill("0.4")
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByText("READY TO SAVE AS DRAFT").waitFor()
    await page.getByRole("button", { name: "Save draft" }).click()
    await page.getByText("DRAFT SAVED").waitFor({ timeout: 20000 })
    check("unapproved seller can still create a draft", true)
    await page.close()
  }

  // Server remains authoritative if a gated action is attempted from an allowed-looking UI.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.denyNextPublish = true
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/sell/products`, { waitUntil: "load" })
    await page.getByText("Handwoven Market Tote").waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Publish", exact: true }).first().click()
    const publishDialog = page.getByRole("dialog", { name: "Publish this product?" })
    await publishDialog.waitFor()
    await publishDialog.getByRole("button", { name: "Publish product" }).click()
    await publishDialog.getByText("Verification needed first").waitFor({ timeout: 10000 })
    check("server refusal still renders when a gated action is attempted", true)
    await publishDialog.getByRole("button", { name: "Close" }).click()
    await page.close()
  }

  // SellerScreen session gate: loading, anonymous and error states keep the shell visible.
  {
    const loadingPage = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const loadingFixtures = makeFixtures()
    loadingFixtures.mode = "loading"
    await mockApi(loadingPage, loadingFixtures)
    await loadingPage.goto(`${BASE}/earn/sell`, { waitUntil: "domcontentloaded" })
    await loadingPage.getByText("Loading your Seller workspace").waitFor({ timeout: 10000 })
    check("SellerScreen shows loading state while session loads", true)
    await loadingPage.getByText("I WANT TO SELL").waitFor({ timeout: 20000 })
    await loadingPage.close()

    const anonymousPage = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const anonymousFixtures = makeFixtures()
    anonymousFixtures.mode = "anonymous"
    await mockApi(anonymousPage, anonymousFixtures)
    await anonymousPage.goto(`${BASE}/earn/sell`, { waitUntil: "load" })
    await anonymousPage.getByText("Sign in to continue").waitFor({ timeout: 20000 })
    check("SellerScreen anonymous state offers sign in", true)
    await anonymousPage.close()

    const errorPage = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const errorFixtures = makeFixtures()
    errorFixtures.mode = "error"
    await mockApi(errorPage, errorFixtures)
    await errorPage.goto(`${BASE}/earn/sell`, { waitUntil: "load" })
    await errorPage.getByText("Your session could not be loaded").waitFor({ timeout: 20000 })
    check(
      "SellerScreen error state offers session retry",
      await errorPage.getByRole("button", { name: "Retry session" }).isVisible(),
    )
    await errorPage.close()
  }
} catch (error) {
  failures += 1
  console.error("FAIL  browser check crashed:", error)
  mkdirSync(path.join("artifacts", "e2e"), { recursive: true })
} finally {
  await browser.close()
  server.close()
}

if (failures > 0) {
  console.error(`\nseller browser check: FAILED (${failures})`)
  process.exit(1)
}
console.log("\nseller browser check: OK")
