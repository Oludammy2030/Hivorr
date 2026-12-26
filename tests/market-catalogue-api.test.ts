import { describe, expect, it } from "vitest"
import type { FastifyReply, FastifyRequest } from "fastify"

import { MarketCatalogueController } from "../server/src/api/market-catalogue.controller"
import { MarketProductsController } from "../server/src/api/market-products.controller"
import { MarketStoresController } from "../server/src/api/market-stores.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  MarketCatalogueService,
  MarketMediaService,
  MarketProductsService,
  MarketStoresService,
} from "../server/src/modules/market"
import {
  ACCOUNT_ID,
  CATEGORY_ID,
  MEDIA_ID,
  MEDIA_KEY,
  PRODUCT_ID,
  PRODUCT_TYPE_ID,
  STORE_ID,
  SUBCATEGORY_ID,
  USER_ID,
} from "./helpers/market-catalogue-harness"

const NOW = "2026-12-21T00:00:00.000Z"
const LATER = "2026-12-21T01:00:00.000Z"

const storeView = {
  id: STORE_ID,
  ownerAccountId: ACCOUNT_ID,
  businessId: null,
  name: "Zuri Craft House",
  description: "Homeware from Lagos",
  categoryId: CATEGORY_ID,
  status: "ACTIVE" as const,
  createdAt: NOW,
  updatedAt: LATER,
}

const productView = {
  id: PRODUCT_ID,
  storeId: STORE_ID,
  sellerAccountId: ACCOUNT_ID,
  title: "Indigo Basket",
  description: "Handwoven storage basket",
  categoryId: CATEGORY_ID,
  subcategoryId: SUBCATEGORY_ID,
  productTypeId: PRODUCT_TYPE_ID,
  attributes: { material: "cotton" },
  priceAmount: "25000.0000",
  currency: "NGN" as const,
  weightKg: "1.500",
  sku: "ZURI-001",
  status: "DRAFT" as const,
  media: [],
  publishedAt: null,
  createdAt: NOW,
  updatedAt: LATER,
}

const mediaView = {
  id: MEDIA_ID,
  productId: PRODUCT_ID,
  mediaKey: MEDIA_KEY,
  contentType: "image/jpeg" as const,
  sizeBytes: 2048,
  position: 0,
  createdAt: NOW,
}

const inventoryView = {
  productId: PRODUCT_ID,
  storeId: STORE_ID,
  availableQuantity: 10,
  reservedQuantity: 0,
  updatedAt: LATER,
}

const uploadView = {
  mediaKey: MEDIA_KEY,
  bucket: "public-media" as const,
  uploadUrl: "https://storage.test/public-upload",
  headers: { "content-type": "image/jpeg" },
  expiresAt: "2026-12-21T00:10:00.000Z",
  publicUrl: "https://media.hivorr.test/products/1.jpg",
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
    email: "seller@example.test",
    account: { displayName: "Seller" },
  }
  return {
    session,
    identity: { getSession: async () => session } as unknown as IdentityService,
  }
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

function storesHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const { identity, session } = makeIdentity()
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const stores = {
    getMine: record("getMine", storeView),
    getOwned: record("getOwned", storeView),
    create: record("create", storeView),
    update: record("update", storeView),
  } as unknown as MarketStoresService
  return {
    controller: new MarketStoresController(identity, stores, config),
    calls,
    session,
  }
}

function productsHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const { identity, session } = makeIdentity()
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const products = {
    listMine: record("listMine", [productView]),
    create: record("create", productView),
    getMine: record("getMine", productView),
    update: record("update", { ...productView, title: "Updated", updatedAt: LATER }),
    publish: record("publish", { ...productView, status: "PUBLISHED", publishedAt: LATER }),
    pause: record("pause", { ...productView, status: "PAUSED" }),
    unpublish: record("unpublish", productView),
    archive: record("archive", { ...productView, status: "ARCHIVED" }),
    getInventory: record("getInventory", inventoryView),
    adjustInventory: record("adjustInventory", { ...inventoryView, availableQuantity: 12 }),
  } as unknown as MarketProductsService
  const media = {
    beginProductMediaUpload: record("beginProductMediaUpload", uploadView),
    addProductMedia: record("addProductMedia", { media: mediaView, productUpdatedAt: LATER }),
  } as unknown as MarketMediaService
  return {
    controller: new MarketProductsController(identity, products, media, config),
    calls,
    session,
  }
}

function catalogueHarness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const { identity, session } = makeIdentity()
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const catalogue = {
    browseProducts: record("browseProducts", {
      data: [],
      page: { hasMore: false, nextCursor: null },
    }),
    getPublicProduct: record("getPublicProduct", {}),
    browseStores: record("browseStores", {
      data: [],
      page: { hasMore: false, nextCursor: null },
    }),
    getPublicStore: record("getPublicStore", {}),
  } as unknown as MarketCatalogueService
  return {
    controller: new MarketCatalogueController(identity, catalogue, config),
    calls,
    session,
  }
}

const createStoreBody = {
  name: "Zuri Craft House",
  description: "Homeware from Lagos",
  categoryId: CATEGORY_ID,
}

const createProductBody = {
  title: "Indigo Basket",
  description: "Handwoven storage basket",
  categoryId: CATEGORY_ID,
  subcategoryId: SUBCATEGORY_ID,
  productTypeId: PRODUCT_TYPE_ID,
  attributes: { material: "cotton" },
  priceAmount: "25000.0000",
  currency: "NGN",
  weightKg: "1.500",
  sku: "ZURI-001",
}

describe("market stores controller", () => {
  it("uses the session identity, returns ETags and passes If-Match", async () => {
    const h = storesHarness()
    const response = reply()
    await expect(h.controller.getMine(request({ method: "GET" }), response)).resolves.toEqual(
      storeView,
    )
    expect(response.headers.etag).toBe(`"${LATER}"`)

    const created = reply()
    await h.controller.create(createStoreBody, request(), created)
    expect(h.calls[1]?.method).toBe("create")
    expect(h.calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      name: "Zuri Craft House",
      description: "Homeware from Lagos",
      categoryId: CATEGORY_ID,
      context: { audience: "app", environment: "staging", correlationId: "request-1" },
    })
    expect(created.headers.etag).toBe(`"${LATER}"`)

    const updated = reply()
    await h.controller.update(
      STORE_ID,
      { name: "Zuri Home", description: null },
      request({ headers: { "if-match": `W/"${LATER}"` }, method: "PATCH" }),
      updated,
    )
    expect(h.calls[2]?.input).toMatchObject({
      storeId: STORE_ID,
      name: "Zuri Home",
      description: null,
      ifMatch: `W/"${LATER}"`,
    })
    await h.controller.getOwned(STORE_ID, request({ method: "GET" }), reply())
    expect(h.calls[3]?.input).toMatchObject({ storeId: STORE_ID })
  })

  it("rejects client-authority fields on store create/update and rate limits", async () => {
    const h = storesHarness()
    for (const bad of [
      { ...createStoreBody, ownerAccountId: ACCOUNT_ID },
      { ...createStoreBody, status: "SUSPENDED" },
      { ...createStoreBody, name: "no" },
    ]) {
      await expect(h.controller.create(bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    await expect(
      h.controller.update(STORE_ID, { status: "CLOSED" }, request(), reply()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await h.controller.getMine(request({ method: "GET" }), reply())
    }
    await expect(h.controller.getMine(request({ method: "GET" }), reply())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })
})

describe("market products controller", () => {
  it("creates drafts, signs uploads, adds media and returns ETags", async () => {
    const h = productsHarness()
    const created = reply()
    await h.controller.create(createProductBody, request(), created)
    expect(h.calls[0]?.method).toBe("create")
    expect(h.calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      ...createProductBody,
    })
    expect(created.headers.etag).toBe(`"${LATER}"`)

    await expect(
      h.controller.beginMediaUpload(
        { contentType: "image/jpeg", sizeBytes: 2048 },
        request({ url: "/v1/market/products/media-upload" }),
      ),
    ).resolves.toEqual(uploadView)
    expect(h.calls[1]?.method).toBe("beginProductMediaUpload")
    expect(h.calls[1]?.input).toMatchObject({ contentType: "image/jpeg", sizeBytes: 2048 })

    const added = reply()
    await expect(
      h.controller.addMedia(
        PRODUCT_ID,
        { mediaKey: MEDIA_KEY, position: 0 },
        request({ method: "POST" }),
        added,
      ),
    ).resolves.toEqual(mediaView)
    expect(h.calls[2]?.input).toMatchObject({
      productId: PRODUCT_ID,
      mediaKey: MEDIA_KEY,
      position: 0,
    })
    expect(added.headers.etag).toBe(`"${LATER}"`)
  })

  it("lists/reads products and applies If-Match to updates and lifecycle actions", async () => {
    const h = productsHarness()
    await h.controller.listMine(request({ method: "GET" }))
    await h.controller.getMine(PRODUCT_ID, request({ method: "GET" }), reply())

    for (const [path, callName] of [
      ["publish", "publish"],
      ["pause", "pause"],
      ["unpublish", "unpublish"],
      ["archive", "archive"],
    ] as const) {
      const result = reply()
      const view = await h.controller[path](
        PRODUCT_ID,
        request({ headers: { "if-match": `"${LATER}"` } }),
        result,
      )
      expect(view.id).toBe(PRODUCT_ID)
      expect(result.headers.etag).toBe(`"${LATER}"`)
      const call = h.calls.find((entry) => entry.method === callName)
      expect(call?.input).toMatchObject({ productId: PRODUCT_ID, ifMatch: `"${LATER}"` })
    }

    const updated = reply()
    await h.controller.update(
      PRODUCT_ID,
      { title: "Updated" },
      request({ headers: { "if-match": `"${LATER}"` } }),
      updated,
    )
    expect(h.calls.at(-1)?.input).toMatchObject({ title: "Updated", ifMatch: `"${LATER}"` })
    expect(updated.headers.etag).toBe(`"${LATER}"`)
  })

  it("reads and adjusts inventory with AT and strict body validation", async () => {
    const h = productsHarness()
    const inv = reply()
    await expect(
      h.controller.getInventory(PRODUCT_ID, request({ method: "GET" }), inv),
    ).resolves.toEqual(inventoryView)
    expect(inv.headers.etag).toBe(`"${LATER}"`)

    const adjusted = reply()
    await expect(
      h.controller.adjustInventory(
        PRODUCT_ID,
        { quantityDelta: 2, reason: "STOCK_RECEIVED" },
        request(),
        adjusted,
      ),
    ).resolves.toMatchObject({ availableQuantity: 12 })
    expect(adjusted.headers.etag).toBe(`"${LATER}"`)
    expect(h.calls.at(-1)?.input).toMatchObject({
      productId: PRODUCT_ID,
      quantityDelta: 2,
      reason: "STOCK_RECEIVED",
    })

    for (const bad of [
      { quantityDelta: 2, reason: "STOCK_RECEIVED", availableQuantity: 100 },
      { quantityDelta: 2, reason: "STOCK_RECEIVED", productId: PRODUCT_ID },
      { quantityDelta: 2, reason: "UNKNOWN" },
      { quantityDelta: 1.5, reason: "STOCK_RECEIVED" },
    ]) {
      await expect(
        h.controller.adjustInventory(PRODUCT_ID, bad, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("rejects unknown fields and client authority on product/media requests and rate limits writes", async () => {
    const h = productsHarness()
    for (const bad of [
      { ...createProductBody, storeId: STORE_ID },
      { ...createProductBody, sellerAccountId: ACCOUNT_ID },
      { ...createProductBody, status: "PUBLISHED" },
      { ...createProductBody, costPrice: "100.0000" },
      { ...createProductBody, currency: "USD" },
    ]) {
      await expect(h.controller.create(bad, request(), reply())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      { contentType: "image/jpeg", sizeBytes: 2048, mediaKey: MEDIA_KEY },
      { contentType: "image/jpeg", sizeBytes: 2048, bucket: "public-media" },
      { contentType: "image/svg+xml", sizeBytes: 2048 },
      { contentType: "image/jpeg", sizeBytes: 0 },
    ]) {
      await expect(
        h.controller.beginMediaUpload(bad, request({ url: "/v1/market/products/media-upload" })),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      { mediaKey: MEDIA_KEY, position: 0, productId: PRODUCT_ID },
      { mediaKey: MEDIA_KEY, position: 21 },
      { mediaKey: MEDIA_KEY, position: 1.5 },
      { mediaKey: "", position: 0 },
    ]) {
      await expect(
        h.controller.addMedia(PRODUCT_ID, bad, request(), reply()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.controller.update(PRODUCT_ID, { status: "PUBLISHED" }, request(), reply()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(h.calls).toHaveLength(0)

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await h.controller.create(createProductBody, request(), reply())
    }
    await expect(h.controller.create(createProductBody, request(), reply())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })
})

describe("market catalogue controller", () => {
  it("parses strict discovery queries and passes the session identity", async () => {
    const h = catalogueHarness()
    await h.controller.browseProducts(
      request({
        method: "GET",
        query: {
          q: "basket",
          storeId: STORE_ID,
          categoryId: CATEGORY_ID,
          subcategoryId: SUBCATEGORY_ID,
          productTypeId: PRODUCT_TYPE_ID,
          cursor: "opaque",
          limit: "25",
        },
      }),
    )
    expect(h.calls[0]).toMatchObject({
      method: "browseProducts",
      input: {
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        query: {
          q: "basket",
          storeId: STORE_ID,
          categoryId: CATEGORY_ID,
          subcategoryId: SUBCATEGORY_ID,
          productTypeId: PRODUCT_TYPE_ID,
          cursor: "opaque",
          limit: 25,
        },
      },
    })
    await h.controller.browseStores(
      request({ method: "GET", query: { q: "zuri", categoryId: CATEGORY_ID, limit: "10" } }),
    )
    expect(h.calls[1]?.input).toMatchObject({
      query: { q: "zuri", categoryId: CATEGORY_ID, limit: 10 },
    })
    await h.controller.getPublicProduct(PRODUCT_ID, request({ method: "GET" }))
    await h.controller.getPublicStore(STORE_ID, request({ method: "GET" }))
    expect(h.calls.map((call) => call.method)).toEqual([
      "browseProducts",
      "browseStores",
      "getPublicProduct",
      "getPublicStore",
    ])
  })

  it("rejects ranking/placement authority and invalid query values, and rate limits reads", async () => {
    const h = catalogueHarness()
    for (const query of [
      { score: "99" },
      { weight: "1" },
      { sort: "price_asc" },
      { promoted: "true" },
      { limit: "0" },
      { limit: "101" },
      { storeId: "not-a-uuid" },
    ]) {
      await expect(
        h.controller.browseProducts(request({ method: "GET", query })),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const query of [{ rank: "1" }, { limit: "101" }, { categoryId: "bad" }]) {
      await expect(
        h.controller.browseStores(request({ method: "GET", query })),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(h.calls).toHaveLength(0)

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await h.controller.browseStores(request({ method: "GET" }))
    }
    await expect(h.controller.browseStores(request({ method: "GET" }))).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
  })
})
