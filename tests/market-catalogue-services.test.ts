import { describe, expect, it } from "vitest"

import {
  ACCOUNT_ID,
  BUSINESS_ID,
  CATEGORY_ID,
  CATEGORY_ID_2,
  LATER,
  MEDIA_ID,
  MEDIA_KEY,
  NOW,
  OTHER_ACCOUNT_ID,
  OTHER_STORE_ID,
  PRODUCT_ID,
  PRODUCT_ID_2,
  PRODUCT_TYPE_ID,
  STORE_ID,
  SUBCATEGORY_ID,
  VERTICAL_ID,
  actor,
  catalogueProductRow,
  createMarketHarness,
  inventoryRow,
  mediaRow,
  otherActor,
  productRow,
  storeRow,
} from "./helpers/market-catalogue-harness"

const productBody = {
  title: "  Indigo Basket  ",
  description: "  Handwoven storage basket  ",
  categoryId: CATEGORY_ID,
  subcategoryId: SUBCATEGORY_ID,
  productTypeId: PRODUCT_TYPE_ID,
  attributes: { material: "cotton" },
  priceAmount: "25000.0000",
  currency: "NGN",
  weightKg: "1.500",
  sku: "  ZURI-001  ",
}

describe("market stores service", () => {
  it("creates the owner's store without seller-lane approval and audits it", async () => {
    const h = createMarketHarness({ verification: {} })
    const store = await h.stores.create({
      ...actor,
      name: "  Zuri Craft House  ",
      description: "  Homeware from Lagos  ",
      categoryId: CATEGORY_ID,
    })

    expect(store).toMatchObject({
      id: STORE_ID,
      ownerAccountId: ACCOUNT_ID,
      name: "Zuri Craft House",
      description: "Homeware from Lagos",
      categoryId: CATEGORY_ID,
      status: "ACTIVE",
    })
    expect(h.inserts[0]?.values).toEqual([
      ACCOUNT_ID,
      null,
      "Zuri Craft House",
      "Homeware from Lagos",
      CATEGORY_ID,
    ])
    expect(h.audits[0]?.[4]).toBe("market.store_created")
    expect(h.audits[0]?.[6]).toBe(STORE_ID)
    expect(h.audits[0]?.[15]).toBe("market.product.draft")
  })

  it("stores the owner-only pickup address and returns it only on owner reads", async () => {
    const pickupAddress = {
      addressLine1: "18 Admiralty Way",
      addressLine2: "Suite 4",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
    }
    const h = createMarketHarness({ verification: {} })
    const store = await h.stores.create({
      ...actor,
      name: "Zuri Craft House",
      pickupAddress,
    })
    expect(store.pickupAddress).toEqual(pickupAddress)
    expect(
      h.inserts.some((entry) => entry.text.includes("insert into market.store_pickup_locations")),
    ).toBe(true)
    expect(
      h.audits[0]?.some(
        (value) => typeof value === "string" && value.includes('"pickupAddressConfigured":true'),
      ),
    ).toBe(true)

    const updatedPickup = { ...pickupAddress, addressLine1: "20 Admiralty Way" }
    const updated = await h.stores.update({
      ...actor,
      storeId: STORE_ID,
      pickupAddress: updatedPickup,
    })
    expect(updated.pickupAddress).toEqual(updatedPickup)
  })

  it("denies store management without active market.sell and rejects invalid taxonomy", async () => {
    const inactive = createMarketHarness({
      activities: [{ activity_id: "market.sell", state: "INACTIVE" }],
    })
    await expect(
      inactive.stores.create({ ...actor, name: "Zuri Craft House" }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
    expect(inactive.inserts).toHaveLength(0)

    const badTaxonomy = createMarketHarness()
    await expect(
      badTaxonomy.stores.create({
        ...actor,
        name: "Zuri Craft House",
        categoryId: VERTICAL_ID,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(badTaxonomy.inserts).toHaveLength(0)
  })

  it("gates business-backed stores on business lane, representative membership and own business", async () => {
    const unapproved = createMarketHarness({
      verification: { business: "SUBMITTED" },
      business: { id: BUSINESS_ID, account_id: ACCOUNT_ID },
    })
    await expect(
      unapproved.stores.create({ ...actor, name: "Zuri Craft House", businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const noMember = createMarketHarness({
      verification: { business: "APPROVED" },
      member: false,
      business: { id: BUSINESS_ID, account_id: ACCOUNT_ID },
    })
    await expect(
      noMember.stores.create({ ...actor, name: "Zuri Craft House", businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "REPRESENTATIVE_REQUIRED", statusCode: 403 })

    const missingBusiness = createMarketHarness({
      verification: { business: "APPROVED" },
      business: null,
    })
    await expect(
      missingBusiness.stores.create({
        ...actor,
        name: "Zuri Craft House",
        businessId: BUSINESS_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const foreignBusiness = createMarketHarness({
      verification: { business: "APPROVED" },
      business: { id: BUSINESS_ID, account_id: OTHER_ACCOUNT_ID },
    })
    await expect(
      foreignBusiness.stores.create({
        ...actor,
        name: "Zuri Craft House",
        businessId: BUSINESS_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const approved = createMarketHarness({
      verification: { business: "APPROVED" },
      business: { id: BUSINESS_ID, account_id: ACCOUNT_ID },
      storeInsertRow: storeRow({ business_id: BUSINESS_ID }),
    })
    const store = await approved.stores.create({
      ...actor,
      name: "Zuri Craft House",
      businessId: BUSINESS_ID,
    })
    expect(store.businessId).toBe(BUSINESS_ID)
    expect(approved.audits[0]?.[8]).toContain('"businessBacked":true')
  })

  it("reads only owned stores and enforces If-Match on updates with audit", async () => {
    const h = createMarketHarness({
      storeRow: storeRow(),
      storeUpdatedRow: storeRow({ name: "Zuri Home", updated_at: new Date(LATER) }),
    })
    const mine = await h.stores.getMine(actor)
    expect(mine?.id).toBe(STORE_ID)
    const owned = await h.stores.getOwned({ ...actor, storeId: STORE_ID })
    expect(owned.ownerAccountId).toBe(ACCOUNT_ID)
    await expect(h.stores.getOwned({ ...otherActor, storeId: STORE_ID })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    await expect(
      h.stores.update({
        ...actor,
        storeId: STORE_ID,
        name: "Zuri Home",
        ifMatch: '"stale"',
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const updated = await h.stores.update({
      ...actor,
      storeId: STORE_ID,
      name: "Zuri Home",
      description: "   ",
      ifMatch: `"${NOW}"`,
    })
    expect(updated.name).toBe("Zuri Home")
    expect(updated.updatedAt).toBe(LATER)
    expect(h.audits[0]?.[4]).toBe("market.store_updated")
    expect(h.audits[0]?.[7]).toContain('"name":"Zuri Craft House"')
    expect(h.updates[0]?.values).toContain(null)
  })
})

describe("market products service", () => {
  it("creates a private draft with valid taxonomy and inventory before seller approval", async () => {
    const h = createMarketHarness({
      verification: {},
      storeLookupId: STORE_ID,
      productInsertRow: productRow({
        title: "Indigo Basket",
        description: "Handwoven storage basket",
        sku: "ZURI-001",
      }),
    })
    const product = await h.products.create({ ...actor, ...productBody })

    expect(product).toMatchObject({
      id: PRODUCT_ID,
      storeId: STORE_ID,
      sellerAccountId: ACCOUNT_ID,
      title: "Indigo Basket",
      status: "DRAFT",
      publishedAt: null,
      media: [],
      priceAmount: "25000.0000",
      currency: "NGN",
    })
    const productInsert = h.inserts.find((entry) =>
      entry.text.includes("insert into market.products"),
    )
    expect(productInsert?.values?.[0]).toBe(STORE_ID)
    expect(productInsert?.values?.[1]).toBe("Indigo Basket")
    expect(productInsert?.values?.[6]).toBe('{"material":"cotton"}')
    const inventoryInsert = h.inserts.find((entry) =>
      entry.text.includes("insert into market.inventory"),
    )
    expect(inventoryInsert?.values).toEqual([PRODUCT_ID])
    expect(h.audits[0]?.[4]).toBe("market.product_created")
    expect(h.audits[0]?.[15]).toBe("market.product.draft")
  })

  it("denies draft creation without active market.sell, valid taxonomy, store or NGN", async () => {
    const inactive = createMarketHarness({
      activities: [{ activity_id: "market.sell", state: "INACTIVE" }],
    })
    await expect(inactive.products.create({ ...actor, ...productBody })).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })

    const badTaxonomy = createMarketHarness()
    await expect(
      badTaxonomy.products.create({
        ...actor,
        ...productBody,
        categoryId: CATEGORY_ID_2,
        attributes: { material: "cotton" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const missingStore = createMarketHarness({ storeLookupId: null })
    await expect(missingStore.products.create({ ...actor, ...productBody })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const usd = createMarketHarness()
    await expect(
      usd.products.create({ ...actor, ...productBody, currency: "USD" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(usd.inserts).toHaveLength(0)
  })

  it("edits drafts without approval, enforces If-Match and requires approval for published edits", async () => {
    const draft = createMarketHarness({
      verification: {},
      productCurrentRow: productRow(),
      productUpdatedRow: productRow({
        title: "Updated basket",
        price_amount: "26000.0000",
        updated_at: new Date(LATER),
      }),
    })
    const updated = await draft.products.update({
      ...actor,
      productId: PRODUCT_ID,
      title: "  Updated basket  ",
      priceAmount: "26000.0000",
      ifMatch: `"${NOW}"`,
    })
    expect(updated.title).toBe("Updated basket")
    expect(updated.updatedAt).toBe(LATER)
    expect(draft.audits[0]?.[4]).toBe("market.product_updated")

    await expect(
      draft.products.update({
        ...actor,
        productId: PRODUCT_ID,
        title: "Stale",
        ifMatch: '"old"',
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const published = createMarketHarness({
      verification: {},
      productCurrentRow: productRow({ status: "PUBLISHED" }),
    })
    await expect(
      published.products.update({ ...actor, productId: PRODUCT_ID, title: "Nope" }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const approved = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "PUBLISHED" }),
      productUpdatedRow: productRow({
        status: "PUBLISHED",
        title: "Approved edit",
        updated_at: new Date(LATER),
      }),
    })
    const edited = await approved.products.update({
      ...actor,
      productId: PRODUCT_ID,
      title: "Approved edit",
    })
    expect(edited.title).toBe("Approved edit")

    const archived = createMarketHarness({
      productCurrentRow: productRow({ status: "ARCHIVED" }),
    })
    await expect(
      archived.products.update({ ...actor, productId: PRODUCT_ID, title: "Nope" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const notOwner = createMarketHarness({ productCurrentRow: productRow() })
    await expect(
      notOwner.products.update({
        ...otherActor,
        productId: PRODUCT_ID,
        title: "Hijacked",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("gates publish on active sell + approved seller lane, store state and valid taxonomy", async () => {
    const unapproved = createMarketHarness({ verification: {} })
    await expect(
      unapproved.products.publish({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
    expect(unapproved.updates).toHaveLength(0)
    expect(unapproved.audits).toHaveLength(0)

    const inactive = createMarketHarness({
      activities: [{ activity_id: "market.sell", state: "INACTIVE" }],
      verification: { seller: "APPROVED" },
    })
    await expect(
      inactive.products.publish({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const approved = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow(),
      productStoreStatus: "ACTIVE",
    })
    const published = await approved.products.publish({
      ...actor,
      productId: PRODUCT_ID,
      ifMatch: `"${NOW}"`,
    })
    expect(published.status).toBe("PUBLISHED")
    expect(published.publishedAt).toBe(LATER)
    expect(approved.audits[0]?.[4]).toBe("market.product_published")
    expect(approved.audits[0]?.[15]).toBe("market.product.publish")

    const suspendedStore = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow(),
      productStoreStatus: "SUSPENDED",
    })
    await expect(
      suspendedStore.products.publish({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const archived = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "ARCHIVED" }),
    })
    await expect(
      archived.products.publish({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })

  it("applies pause/unpublish/archive transitions with capability gates and idempotent terminal archive", async () => {
    const paused = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })
    const pausedView = await paused.products.pause({ ...actor, productId: PRODUCT_ID })
    expect(pausedView.status).toBe("PAUSED")
    expect(paused.audits[0]?.[4]).toBe("market.product_paused")

    const wrongPause = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "DRAFT" }),
    })
    await expect(
      wrongPause.products.pause({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const published = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })
    const unpublished = await published.products.unpublish({
      ...actor,
      productId: PRODUCT_ID,
    })
    expect(unpublished.status).toBe("DRAFT")
    expect(published.audits[0]?.[4]).toBe("market.product_unpublished")

    const unapprovedUnpublish = createMarketHarness({
      verification: {},
      productCurrentRow: productRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })
    await expect(
      unapprovedUnpublish.products.unpublish({ ...actor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const archiveDraft = createMarketHarness({
      verification: {},
      productCurrentRow: productRow({ status: "DRAFT" }),
    })
    const archived = await archiveDraft.products.archive({ ...actor, productId: PRODUCT_ID })
    expect(archived.status).toBe("ARCHIVED")
    expect(archiveDraft.audits[0]?.[4]).toBe("market.product_archived")

    const alreadyArchived = createMarketHarness({
      productCurrentRow: productRow({ status: "ARCHIVED" }),
    })
    const same = await alreadyArchived.products.archive({ ...actor, productId: PRODUCT_ID })
    expect(same.status).toBe("ARCHIVED")
    expect(alreadyArchived.updates).toHaveLength(0)
  })

  it("lists and reads owned products including drafts and hides non-owned products", async () => {
    const h = createMarketHarness({
      productCurrentRow: productRow(),
      productListRows: [productRow(), productRow({ id: PRODUCT_ID_2, title: "Second" })],
      mediaRows: [mediaRow(), mediaRow({ id: MEDIA_ID, product_id: PRODUCT_ID_2, position: 0 })],
    })
    const mine = await h.products.listMine(actor)
    expect(mine.map((item) => item.id)).toEqual([PRODUCT_ID, PRODUCT_ID_2])
    expect(mine[0]?.media).toHaveLength(1)

    const single = await h.products.getMine({ ...actor, productId: PRODUCT_ID })
    expect(single.id).toBe(PRODUCT_ID)
    await expect(
      h.products.getMine({ ...otherActor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(h.products.getMine({ ...actor, productId: "not-a-uuid" })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })

  it("reads and adjusts owned inventory only with approved seller lane and non-negative stock", async () => {
    const get = createMarketHarness({ inventory: inventoryRow() })
    const inventory = await get.products.getInventory({ ...actor, productId: PRODUCT_ID })
    expect(inventory).toMatchObject({
      productId: PRODUCT_ID,
      storeId: STORE_ID,
      availableQuantity: 10,
      reservedQuantity: 0,
    })
    await expect(
      get.products.getInventory({ ...otherActor, productId: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const approved = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow(),
      inventory: inventoryRow(),
    })
    const adjusted = await approved.products.adjustInventory({
      ...actor,
      productId: PRODUCT_ID,
      quantityDelta: 5,
      reason: "STOCK_RECEIVED",
    })
    expect(adjusted.availableQuantity).toBe(15)
    expect(approved.audits[0]?.[4]).toBe("market.inventory_adjusted")
    expect(approved.audits[0]?.[15]).toBe("market.inventory.manage")
    expect(approved.audits[0]?.[8]).toContain('"reason":"STOCK_RECEIVED"')

    const unapproved = createMarketHarness({
      verification: {},
      productCurrentRow: productRow(),
      inventory: inventoryRow(),
    })
    await expect(
      unapproved.products.adjustInventory({
        ...actor,
        productId: PRODUCT_ID,
        quantityDelta: 1,
        reason: "CORRECTION",
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
    expect(unapproved.updates).toHaveLength(0)

    const excessive = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow(),
      inventory: inventoryRow({ available_quantity: 2 }),
    })
    await expect(
      excessive.products.adjustInventory({
        ...actor,
        productId: PRODUCT_ID,
        quantityDelta: -3,
        reason: "SALE",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const archived = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "ARCHIVED" }),
      inventory: inventoryRow(),
    })
    await expect(
      archived.products.adjustInventory({
        ...actor,
        productId: PRODUCT_ID,
        quantityDelta: 1,
        reason: "CORRECTION",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    await expect(
      approved.products.adjustInventory({
        ...actor,
        productId: PRODUCT_ID,
        quantityDelta: 0.5,
        reason: "STOCK_RECEIVED",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})

describe("market media service", () => {
  it("validates and signs public-media uploads for active sellers before approval", async () => {
    const h = createMarketHarness({ verification: {} })
    const upload = await h.media.beginProductMediaUpload({
      ...actor,
      contentType: "image/jpeg",
      sizeBytes: 2048,
    })
    expect(upload).toMatchObject({
      bucket: "public-media",
      uploadUrl: "https://storage.test/public-upload",
      publicUrl: "https://media.hivorr.test/products/1.jpg",
    })
    expect(upload.mediaKey).toMatch(/^public-media\/products\/[0-9a-f-]{36}\.jpg$/)
    expect(h.presignCalls[0]).toMatchObject({
      bucket: "public",
      contentType: "image/jpeg",
      expiresIn: 600,
    })
    expect(String(h.presignCalls[0]?.key)).toMatch(/^products\/[0-9a-f-]{36}\.jpg$/)
    expect(h.inserts[0]?.text).toContain("insert into market.product_media_uploads")
    expect(h.audits[0]?.[4]).toBe("market.product_media_upload_granted")
  })

  it("rejects invalid media upload declarations, inactive sell and unconfigured storage", async () => {
    const h = createMarketHarness()
    await expect(
      h.media.beginProductMediaUpload({ ...actor, contentType: "image/svg+xml", sizeBytes: 2048 }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.media.beginProductMediaUpload({
        ...actor,
        contentType: "image/jpeg",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const inactive = createMarketHarness({
      activities: [{ activity_id: "market.sell", state: "INACTIVE" }],
    })
    await expect(
      inactive.media.beginProductMediaUpload({
        ...actor,
        contentType: "image/jpeg",
        sizeBytes: 2048,
      }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const unconfigured = createMarketHarness({ publicMediaConfigured: false })
    await expect(
      unconfigured.media.beginProductMediaUpload({
        ...actor,
        contentType: "image/jpeg",
        sizeBytes: 2048,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })

    const failing = createMarketHarness({ presignError: true })
    await expect(
      failing.media.beginProductMediaUpload({
        ...actor,
        contentType: "image/jpeg",
        sizeBytes: 2048,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
  })

  it("attaches owned public-media keys to drafts before approval and applies media limits", async () => {
    const h = createMarketHarness({
      verification: {},
      productCurrentRow: productRow(),
      mediaRows: [],
      mediaInsertRow: mediaRow({ position: 0 }),
    })
    const result = await h.media.addProductMedia({
      ...actor,
      productId: PRODUCT_ID,
      mediaKey: MEDIA_KEY,
    })
    expect(result.media).toMatchObject({
      id: MEDIA_ID,
      productId: PRODUCT_ID,
      mediaKey: MEDIA_KEY,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      position: 0,
    })
    expect(result.productUpdatedAt).toBe(LATER)
    expect(h.audits[0]?.[4]).toBe("market.product_media_added")
    expect(h.updates[0]?.text).toContain("set title = title")

    for (const badKey of [
      "private-documents/products/x.jpg",
      "public-media/products/not-a-uuid.jpg",
    ]) {
      await expect(
        h.media.addProductMedia({ ...actor, productId: PRODUCT_ID, mediaKey: badKey }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }

    const unowned = createMarketHarness({
      productCurrentRow: productRow(),
      uploads: new Map([
        [
          MEDIA_KEY,
          { owner_account_id: OTHER_ACCOUNT_ID, content_type: "image/jpeg", size_bytes: 2048 },
        ],
      ]),
    })
    await expect(
      unowned.media.addProductMedia({ ...actor, productId: PRODUCT_ID, mediaKey: MEDIA_KEY }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    await expect(
      h.media.addProductMedia({ ...otherActor, productId: PRODUCT_ID, mediaKey: MEDIA_KEY }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("gates media changes on published products, archived products, duplicates and the ten-item cap", async () => {
    const published = createMarketHarness({
      verification: {},
      productCurrentRow: productRow({ status: "PUBLISHED" }),
      mediaRows: [],
    })
    await expect(
      published.media.addProductMedia({
        ...actor,
        productId: PRODUCT_ID,
        mediaKey: MEDIA_KEY,
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const approvedPublished = createMarketHarness({
      verification: { seller: "APPROVED" },
      productCurrentRow: productRow({ status: "PUBLISHED" }),
      mediaRows: [],
      mediaInsertRow: mediaRow({ position: 0 }),
    })
    const attached = await approvedPublished.media.addProductMedia({
      ...actor,
      productId: PRODUCT_ID,
      mediaKey: MEDIA_KEY,
    })
    expect(attached.media.mediaKey).toBe(MEDIA_KEY)
    expect(approvedPublished.audits[0]?.[15]).toBe("market.product.publish")

    const archived = createMarketHarness({
      productCurrentRow: productRow({ status: "ARCHIVED" }),
      mediaRows: [],
    })
    await expect(
      archived.media.addProductMedia({ ...actor, productId: PRODUCT_ID, mediaKey: MEDIA_KEY }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const full = createMarketHarness({
      productCurrentRow: productRow(),
      mediaRows: Array.from({ length: 10 }, (_, index) =>
        mediaRow({
          id: `01900000-0000-7000-8000-${String(700 + index).padStart(12, "0")}`,
          media_key: `public-media/products/01900000-0000-7000-8000-${String(700 + index).padStart(12, "0")}.jpg`,
          position: index,
        }),
      ),
    })
    await expect(
      full.media.addProductMedia({ ...actor, productId: PRODUCT_ID, mediaKey: MEDIA_KEY }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const duplicate = createMarketHarness({
      productCurrentRow: productRow(),
      mediaRows: [mediaRow()],
    })
    await expect(
      duplicate.media.addProductMedia({ ...actor, productId: PRODUCT_ID, mediaKey: MEDIA_KEY }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const occupied = createMarketHarness({
      productCurrentRow: productRow(),
      mediaRows: [
        mediaRow({
          media_key: "public-media/products/01900000-0000-7000-8000-000000000409.jpg",
          position: 0,
        }),
      ],
    })
    await expect(
      occupied.media.addProductMedia({
        ...actor,
        productId: PRODUCT_ID,
        mediaKey: MEDIA_KEY,
        position: 0,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })
})

describe("market catalogue service", () => {
  it("returns a deterministic allowlisted product page with safe public-media keys and stock boolean", async () => {
    const h = createMarketHarness({
      catalogueProducts: [
        catalogueProductRow(),
        catalogueProductRow({
          id: PRODUCT_ID_2,
          title: "Second Product",
          available_quantity: 0,
          published_at: new Date(NOW),
          published_at_key: "2026-12-21T00:00:00.000000Z",
        }),
        catalogueProductRow({
          id: "01900000-0000-7000-8000-000000000203",
          title: "Third Product",
          published_at: new Date(NOW),
          published_at_key: "2026-12-21T00:00:00.000000Z",
        }),
      ],
      catalogueMedia: [
        { product_id: PRODUCT_ID, media_key: MEDIA_KEY },
        { product_id: PRODUCT_ID, media_key: "private-documents/products/leak.jpg" },
        {
          product_id: PRODUCT_ID_2,
          media_key: "public-media/products/01900000-0000-7000-8000-000000000409.jpg",
        },
      ],
    })
    const page = await h.catalogue.browseProducts({
      ...actor,
      query: { q: " basket ", categoryId: CATEGORY_ID, storeId: STORE_ID, limit: 2 },
    })
    expect(page.data).toHaveLength(2)
    expect(page.page.hasMore).toBe(true)
    expect(page.page.nextCursor).not.toBeNull()
    expect(Object.keys(page.data[0]!).sort()).toEqual(
      [
        "attributes",
        "categoryId",
        "currency",
        "description",
        "id",
        "inStock",
        "mediaKeys",
        "priceAmount",
        "productTypeId",
        "publishedAt",
        "status",
        "storeId",
        "subcategoryId",
        "title",
      ].sort(),
    )
    expect(page.data[0]).toMatchObject({
      id: PRODUCT_ID,
      storeId: STORE_ID,
      mediaKeys: [MEDIA_KEY],
      inStock: true,
    })
    expect(page.data[1]?.inStock).toBe(false)
    expect(JSON.stringify(page)).not.toContain(ACCOUNT_ID)
    expect(JSON.stringify(page)).not.toContain("private-documents")
    const listQuery = h.queries.find((query) => query.text.includes("from market.products p"))
    expect(listQuery?.values?.slice(0, 5)).toEqual(["basket", STORE_ID, CATEGORY_ID, null, null])
    expect(listQuery?.values?.[7]).toBe(3)
  })

  it("round-trips the opaque product and store cursors through list pagination", async () => {
    const productHarness = createMarketHarness({
      catalogueProducts: [
        catalogueProductRow(),
        catalogueProductRow({
          id: PRODUCT_ID_2,
          title: "Second Product",
          published_at: new Date(NOW),
          published_at_key: "2026-12-21T00:00:00.000000Z",
        }),
      ],
    })
    const first = await productHarness.catalogue.browseProducts({
      ...actor,
      query: { limit: 1 },
    })
    expect(first.page.hasMore).toBe(true)
    expect(first.page.nextCursor).toBeTruthy()
    await productHarness.catalogue.browseProducts({
      ...actor,
      query: { limit: 1, cursor: first.page.nextCursor! },
    })
    const secondQuery = productHarness.queries.filter((query) =>
      query.text.includes("from market.products p"),
    )[1]
    expect(secondQuery?.values?.[5]).toBe("2026-12-21T00:00:00.000000Z")
    expect(secondQuery?.values?.[6]).toBe(PRODUCT_ID)

    const storeHarness = createMarketHarness({
      catalogueStores: [
        {
          id: STORE_ID,
          name: "Zuri Craft House",
          description: "Homeware",
          category_id: CATEGORY_ID,
        },
        { id: OTHER_STORE_ID, name: "Other Store", description: null, category_id: null },
      ],
    })
    const stores = await storeHarness.catalogue.browseStores({
      ...actor,
      query: { limit: 1, q: "home" },
    })
    expect(stores.data).toEqual([
      {
        id: STORE_ID,
        name: "Zuri Craft House",
        description: "Homeware",
        categoryId: CATEGORY_ID,
      },
    ])
    expect(stores.page.hasMore).toBe(true)
    const nextStores = await storeHarness.catalogue.browseStores({
      ...actor,
      query: { limit: 1, q: "home", cursor: stores.page.nextCursor! },
    })
    expect(nextStores.data).toHaveLength(1)
    const storeQuery = storeHarness.queries.filter((query) =>
      query.text.includes("from market.stores s"),
    )[1]
    expect(storeQuery?.values?.[2]).toBe(STORE_ID)
  })

  it("reads public product/store detail only for published/active records and validates queries", async () => {
    const h = createMarketHarness({
      catalogueProductDetail: catalogueProductRow(),
      catalogueMedia: [{ product_id: PRODUCT_ID, media_key: MEDIA_KEY }],
      catalogueStoreDetail: {
        id: STORE_ID,
        name: "Zuri Craft House",
        description: "Homeware",
        category_id: CATEGORY_ID,
      },
    })
    const product = await h.catalogue.getPublicProduct({ ...actor, id: PRODUCT_ID })
    expect(product).toMatchObject({ id: PRODUCT_ID, mediaKeys: [MEDIA_KEY], inStock: true })
    expect(JSON.stringify(product)).not.toContain("sellerAccountId")
    const store = await h.catalogue.getPublicStore({ ...actor, id: STORE_ID })
    expect(store).toEqual({
      id: STORE_ID,
      name: "Zuri Craft House",
      description: "Homeware",
      categoryId: CATEGORY_ID,
    })
    expect(JSON.stringify(store)).not.toContain("ownerAccountId")
    await expect(
      h.catalogue.getPublicProduct({ ...actor, id: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(h.catalogue.getPublicStore({ ...actor, id: "not-a-uuid" })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const empty = createMarketHarness()
    await expect(
      empty.catalogue.getPublicProduct({ ...actor, id: PRODUCT_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(empty.catalogue.getPublicStore({ ...actor, id: STORE_ID })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })

  it("rejects tampered cursors, invalid limits and blank searches on catalogue queries", async () => {
    const h = createMarketHarness()
    await expect(
      h.catalogue.browseProducts({ ...actor, query: { cursor: "not-a-cursor" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.catalogue.browseProducts({ ...actor, query: { limit: 0 } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.catalogue.browseProducts({ ...actor, query: { q: "   " } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.catalogue.browseStores({ ...actor, query: { cursor: "not-a-cursor" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(h.catalogue.browseStores({ ...actor, query: { q: "   " } })).rejects.toMatchObject(
      { code: "VALIDATION_FAILED", statusCode: 400 },
    )
  })
})
