import { describe, expect, it } from "vitest"

import {
  ACCOUNT_ID,
  LATER,
  OTHER_ACCOUNT_ID,
  PRODUCT_ID,
  PRODUCT_ID_2,
  STORE_ID,
  actor,
  otherActor,
} from "./helpers/market-catalogue-harness"
import {
  SECOND_STORE_ID,
  cartProduct,
  commissionConfigurationRow,
  createCartOrdersHarness,
  deliveryAddress,
  feeConfigurationRow,
} from "./helpers/market-cart-orders-harness"

const THIRD_PRODUCT_ID = "01900000-0000-7000-8000-000000000299"

describe("market cart service", () => {
  it("creates an active cart lazily and derives line totals and current prices from products", async () => {
    const h = createCartOrdersHarness({
      products: [
        cartProduct(),
        cartProduct({
          id: PRODUCT_ID_2,
          title: "Ankara Set",
          priceAmount: "12500.5000",
          weightKg: "0.500",
          sku: "ZURI-002",
          mediaKey: null,
        }),
      ],
    })
    await expect(h.cart.getCart(actor)).resolves.toBeNull()

    const added = await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    expect(added).toMatchObject({
      buyerAccountId: ACCOUNT_ID,
      storeId: STORE_ID,
      status: "ACTIVE",
      itemSubtotal: "50000.0000",
      currency: "NGN",
    })
    expect(added.items).toEqual([
      expect.objectContaining({
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        productTitle: "Indigo Basket",
        mediaKey: "public-media/products/01900000-0000-7000-8000-00000000a001.jpg",
        unitPriceAmount: "25000.0000",
        quantity: 2,
        lineSubtotalAmount: "50000.0000",
        currency: "NGN",
      }),
    ])
    expect(h.auditLog.map((entry) => entry[4])).toEqual([
      "market.cart_created",
      "market.cart_item_added",
    ])
    expect(h.auditLog[1]?.[15]).toBe("market.cart.manage")

    const second = await h.cart.addItem({ ...actor, productId: PRODUCT_ID_2, quantity: 3 })
    expect(second.items).toHaveLength(2)
    expect(second.itemSubtotal).toBe("87501.5000")

    // A product price change is reflected immediately by the cart view.
    h.products.get(PRODUCT_ID)!.price_amount = "30000.0000"
    const current = await h.cart.getCart(actor)
    expect(current?.items.find((item) => item.productId === PRODUCT_ID)?.unitPriceAmount).toBe(
      "30000.0000",
    )
    expect(current?.itemSubtotal).toBe("97501.5000")
  })

  it("requires active market.buy for cart mutations but keeps owner reads", async () => {
    const inactive = createCartOrdersHarness({
      activities: [{ activity_id: "market.buy", state: "INACTIVE" }],
    })
    await expect(
      inactive.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
    await expect(inactive.cart.getCart(actor)).resolves.toBeNull()
    expect(inactive.auditLog).toHaveLength(0)
  })

  it("enforces one store per cart, blocks self-purchase and 99 quantity cap / 50 lines", async () => {
    const h = createCartOrdersHarness({
      products: [
        cartProduct(),
        cartProduct({ id: THIRD_PRODUCT_ID, storeId: SECOND_STORE_ID, title: "Other Store Item" }),
      ],
    })
    await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 40 })
    await expect(
      h.cart.addItem({ ...actor, productId: THIRD_PRODUCT_ID, quantity: 1 }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const capped = await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 59 })
    expect(capped.items[0]?.quantity).toBe(99)
    await expect(
      h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const self = createCartOrdersHarness({
      products: [
        cartProduct({ sellerAccountId: ACCOUNT_ID, storeId: STORE_ID, title: "Own Product" }),
      ],
    })
    await expect(
      self.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 }),
    ).rejects.toMatchObject({ code: "SELF_DEALING_FORBIDDEN", statusCode: 403 })

    const hidden = createCartOrdersHarness({
      products: [cartProduct({ status: "DRAFT" })],
    })
    await expect(
      hidden.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      hidden.cart.addItem({ ...actor, productId: "not-a-uuid", quantity: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("limits a cart to 50 distinct lines", async () => {
    const products = Array.from({ length: 51 }, (_, index) =>
      cartProduct({
        id: `01900000-0000-7000-8000-${String(800 + index).padStart(12, "0")}`,
        title: `Product ${index + 1}`,
        mediaKey: null,
      }),
    )
    const h = createCartOrdersHarness({ products })
    for (const product of products.slice(0, 50)) {
      await h.cart.addItem({ ...actor, productId: product.id, quantity: 1 })
    }
    await expect(
      h.cart.addItem({ ...actor, productId: products[50]!.id, quantity: 1 }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("updates and removes only owned active cart items and clears the store binding when empty", async () => {
    const h = createCartOrdersHarness({
      products: [
        cartProduct(),
        cartProduct({ id: THIRD_PRODUCT_ID, storeId: SECOND_STORE_ID, title: "Other Store Item" }),
      ],
    })
    const added = await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    const itemId = added.items[0]!.id
    const updated = await h.cart.updateItem({ ...actor, itemId, quantity: 4 })
    expect(updated.items[0]?.quantity).toBe(4)
    expect(updated.itemSubtotal).toBe("100000.0000")
    expect(h.auditLog.at(-1)?.[4]).toBe("market.cart_item_updated")

    await expect(h.cart.updateItem({ ...otherActor, itemId, quantity: 1 })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    await expect(h.cart.updateItem({ ...actor, itemId, quantity: 0 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(
      h.cart.updateItem({ ...actor, itemId: "not-a-uuid", quantity: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    h.products.get(PRODUCT_ID)!.status = "PAUSED"
    await expect(h.cart.updateItem({ ...actor, itemId, quantity: 5 })).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    const removed = await h.cart.removeItem({ ...actor, itemId })
    expect(removed.storeId).toBeNull()
    expect(removed.items).toEqual([])
    expect(removed.itemSubtotal).toBe("0.0000")
    expect(h.auditLog.at(-1)?.[4]).toBe("market.cart_item_removed")

    h.products.get(PRODUCT_ID)!.status = "PUBLISHED"
    const rebound = await h.cart.addItem({
      ...actor,
      productId: THIRD_PRODUCT_ID,
      quantity: 1,
    })
    expect(rebound.storeId).toBe(SECOND_STORE_ID)
    await expect(
      h.cart.removeItem({ ...otherActor, itemId: rebound.items[0]!.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("market checkout summary", () => {
  it("computes subtotal, delivery fee and buyer payment from effective config and server distance", async () => {
    const distance = { value: "5.000", calls: [] as unknown[] }
    const h = createCartOrdersHarness({
      products: [cartProduct()],
      distanceProvider: {
        async resolveDistance(input) {
          distance.calls.push(input)
          return { distanceKm: distance.value }
        },
      },
    })
    await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    const auditsBefore = h.auditLog.length
    const summary = await h.checkout.getSummary({ ...actor, deliveryAddress })

    expect(summary).toMatchObject({
      cartId: expect.any(String),
      storeId: STORE_ID,
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
    })
    expect(summary.items).toHaveLength(1)
    expect(distance.calls[0]).toEqual({
      storeId: STORE_ID,
      deliveryAddress: {
        ...deliveryAddress,
        recipientName: "Amara Diallo",
      },
    })
    expect(h.auditLog).toHaveLength(auditsBefore)
    expect(h.orderRows.size).toBe(0)
  })

  it("loads the seller pickup origin and forwards it to the distance provider", async () => {
    const calls: unknown[] = []
    const h = createCartOrdersHarness({
      products: [cartProduct()],
      pickupAddress: {
        address_line1: "18 Admiralty Way",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
      },
      distanceProvider: {
        async resolveDistance(input) {
          calls.push(input)
          return { distanceKm: "5.000" }
        },
      },
    })
    await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    const summary = await h.checkout.getSummary({ ...actor, deliveryAddress })
    expect(summary.buyerPayment).toBe("50700.0000")
    expect(calls[0]).toMatchObject({
      storeId: STORE_ID,
      pickupAddress: {
        addressLine1: "18 Admiralty Way",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
      },
    })
  })

  it("includes excess weight charge and canonical totals", async () => {
    const h = createCartOrdersHarness({
      products: [cartProduct({ weightKg: "3.000" })],
      distanceKm: "4.500",
    })
    await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    // distance 4.5km with 3km included -> ceil(1.5) = 2 km units * 100 = 200
    // weight 6kg with 5kg included -> ceil(1kg) = 1 kg unit * 50 = 50; base 500 -> 750
    const summary = await h.checkout.getSummary({ ...actor, deliveryAddress })
    expect(summary).toMatchObject({
      itemSubtotal: "50000.0000",
      deliveryFee: "750.0000",
      buyerPayment: "50750.0000",
    })
  })

  it("denies missing, ambiguous, out-of-window and wrong-currency configuration without fallback", async () => {
    const fee = feeConfigurationRow()
    const commission = commissionConfigurationRow()
    for (const [label, options] of [
      ["missing fee", { products: [cartProduct()], feeConfigurations: [] }],
      ["missing commission", { products: [cartProduct()], commissionConfigurations: [] }],
      [
        "ambiguous fee",
        {
          products: [cartProduct()],
          feeConfigurations: [
            fee,
            feeConfigurationRow({
              id: "01900000-0000-7000-8000-000000000702",
              effective_from: "2026-02-01T00:00:00.000Z",
            }),
          ],
        },
      ],
      [
        "ambiguous commission",
        {
          products: [cartProduct()],
          commissionConfigurations: [
            commission,
            commissionConfigurationRow({
              id: "01900000-0000-7000-8000-000000000712",
              effective_from: "2026-02-01T00:00:00.000Z",
            }),
          ],
        },
      ],
      [
        "future only",
        {
          products: [cartProduct()],
          feeConfigurations: [
            feeConfigurationRow({
              effective_from: "2027-01-01T00:00:00.000Z",
            }),
          ],
        },
      ],
      [
        "expired only",
        {
          products: [cartProduct()],
          feeConfigurations: [
            feeConfigurationRow({
              effective_from: "2025-01-01T00:00:00.000Z",
              effective_to: "2026-01-01T00:00:00.000Z",
            }),
          ],
        },
      ],
      [
        "USD only",
        {
          products: [cartProduct()],
          feeConfigurations: [feeConfigurationRow({ currency: "USD" })],
        },
      ],
    ] as const) {
      const h = createCartOrdersHarness(options)
      await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
      await expect(
        h.checkout.getSummary({ ...actor, deliveryAddress }),
        label,
      ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    }
  })

  it("requires active buy + KYC tier_1 and fails closed on distance provider errors", async () => {
    const inactive = createCartOrdersHarness({
      activities: [{ activity_id: "market.buy", state: "INACTIVE" }],
    })
    await expect(inactive.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject(
      { code: "ACTIVITY_INACTIVE", statusCode: 403 },
    )

    const tier0 = createCartOrdersHarness({ kycTier: "tier_0" })
    await expect(tier0.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject({
      code: "KYC_REQUIRED",
      statusCode: 403,
    })

    const empty = createCartOrdersHarness()
    await expect(empty.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })

    const failing = createCartOrdersHarness({
      distanceProvider: {
        async resolveDistance() {
          throw new Error("provider down")
        },
      },
    })
    await failing.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
    await expect(failing.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject({
      code: "GEO_PROVIDER_UNAVAILABLE",
      statusCode: 503,
    })

    const invalidDistance = createCartOrdersHarness({ distanceKm: "not-a-distance" })
    await invalidDistance.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
    await expect(
      invalidDistance.checkout.getSummary({ ...actor, deliveryAddress }),
    ).rejects.toMatchObject({ code: "GEO_PROVIDER_UNAVAILABLE", statusCode: 503 })
  })

  it("denies unavailable products, insufficient stock, self-purchase and invalid addresses", async () => {
    const unavailable = createCartOrdersHarness()
    await unavailable.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
    unavailable.products.get(PRODUCT_ID)!.status = "PAUSED"
    await expect(
      unavailable.checkout.getSummary({ ...actor, deliveryAddress }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const stock = createCartOrdersHarness({
      products: [cartProduct({ availableQuantity: 1 })],
    })
    await stock.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    await expect(stock.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })

    const self = createCartOrdersHarness({
      products: [cartProduct({ sellerAccountId: ACCOUNT_ID })],
    })
    // Add was denied earlier; simulate store ownership changing after the item was added.
    const normal = createCartOrdersHarness()
    await normal.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
    normal.stores.get(STORE_ID)!.owner_account_id = ACCOUNT_ID
    await expect(normal.checkout.getSummary({ ...actor, deliveryAddress })).rejects.toMatchObject({
      code: "SELF_DEALING_FORBIDDEN",
      statusCode: 403,
    })
    expect(self.orderRows.size).toBe(0)

    const normal2 = createCartOrdersHarness()
    await normal2.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
    await expect(
      normal2.checkout.getSummary({
        ...actor,
        deliveryAddress: { ...deliveryAddress, country: "Nigeria" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})

describe("market orders service", () => {
  async function preparedHarness(options: Parameters<typeof createCartOrdersHarness>[0] = {}) {
    const h = createCartOrdersHarness(options)
    await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 2 })
    return h
  }

  it("places an order from the cart with immutable snapshots, event, audit and checked-out cart", async () => {
    const h = await preparedHarness()
    const order = await h.orders.placeOrder({
      ...actor,
      deliveryAddress,
      idempotencyKey: "order-key-00000001",
      requestHash: "hash-1",
    })

    expect(order).toMatchObject({
      buyerAccountId: ACCOUNT_ID,
      sellerAccountId: OTHER_ACCOUNT_ID,
      storeId: STORE_ID,
      riderAccountId: null,
      status: "PENDING_PAYMENT",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
      invoiceReference: null,
      deliveryAddress,
    })
    expect(order.items).toEqual([
      expect.objectContaining({
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        productTitle: "Indigo Basket",
        sku: "ZURI-001",
        unitPriceAmount: "25000.0000",
        quantity: 2,
        lineSubtotalAmount: "50000.0000",
        currency: "NGN",
      }),
    ])
    expect(order.placedAt).toBeTruthy()
    expect([...h.carts.values()][0]?.status).toBe("CHECKED_OUT")
    expect([...h.orderEvents.values()]).toEqual([
      expect.objectContaining({
        order_id: order.id,
        status: "PENDING_PAYMENT",
        summary: "Order placed",
        actor_account_id: ACCOUNT_ID,
      }),
    ])
    const placedAudit = h.auditLog.find((entry) => entry[4] === "market.order_placed")
    expect(placedAudit?.[15]).toBe("market.order.place")
    expect(String(placedAudit?.[8])).not.toContain(deliveryAddress.addressLine1)
    expect(String(placedAudit?.[8])).not.toContain(deliveryAddress.phone)
    expect(h.orderRows.size).toBe(1)
    await expect(h.cart.getCart(actor)).resolves.toBeNull()
  })

  it("replays the same idempotency key and body without a second order or side effect", async () => {
    const h = await preparedHarness()
    const input = {
      ...actor,
      deliveryAddress,
      idempotencyKey: "order-key-replay-1",
      requestHash: "hash-replay",
    }
    const first = await h.orders.placeOrder(input)
    const replay = await h.orders.placeOrder(input)
    expect(replay).toEqual(first)
    expect(h.orderRows.size).toBe(1)
    expect(h.orderEvents.size).toBe(1)
    expect(h.auditLog.filter((entry) => entry[4] === "market.order_placed")).toHaveLength(1)

    await expect(
      h.orders.placeOrder({
        ...input,
        deliveryAddress: { ...deliveryAddress, addressLine1: "99 Other Street" },
        requestHash: "hash-different",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(h.orderRows.size).toBe(1)
  })

  it("denies placement on missing config, tier_0 KYC, inactive buy and self-purchase", async () => {
    const missingConfig = await preparedHarness({
      feeConfigurations: [],
    })
    await expect(
      missingConfig.orders.placeOrder({
        ...actor,
        deliveryAddress,
        idempotencyKey: "order-key-missing",
        requestHash: "hash-missing",
      }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_MISSING", statusCode: 409 })
    expect(missingConfig.orderRows.size).toBe(0)
    expect([...missingConfig.carts.values()][0]?.status).toBe("ACTIVE")

    const tier0 = await preparedHarness({ kycTier: "tier_0" })
    await expect(
      tier0.orders.placeOrder({
        ...actor,
        deliveryAddress,
        idempotencyKey: "order-key-tier0",
        requestHash: "hash-tier0",
      }),
    ).rejects.toMatchObject({ code: "KYC_REQUIRED", statusCode: 403 })
    expect(tier0.orderRows.size).toBe(0)

    const activities = [{ activity_id: "market.buy", state: "ACTIVE" }]
    const inactive = await preparedHarness({ activities })
    activities[0]!.state = "INACTIVE"
    // Cart item was added before activity became inactive.
    await expect(
      inactive.orders.placeOrder({
        ...actor,
        deliveryAddress,
        idempotencyKey: "order-key-inactive",
        requestHash: "hash-inactive",
      }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const self = await preparedHarness()
    self.stores.get(STORE_ID)!.owner_account_id = ACCOUNT_ID
    await expect(
      self.orders.placeOrder({
        ...actor,
        deliveryAddress,
        idempotencyKey: "order-key-self",
        requestHash: "hash-self",
      }),
    ).rejects.toMatchObject({ code: "SELF_DEALING_FORBIDDEN", statusCode: 403 })
    expect(self.orderRows.size).toBe(0)
  })

  it("lists buyer orders with pagination/status and hides other accounts", async () => {
    const h = createCartOrdersHarness({
      products: [cartProduct({ availableQuantity: 100 })],
    })
    const placedIds: string[] = []
    for (let index = 0; index < 3; index += 1) {
      await h.cart.addItem({ ...actor, productId: PRODUCT_ID, quantity: 1 })
      const order = await h.orders.placeOrder({
        ...actor,
        deliveryAddress,
        idempotencyKey: `order-key-list-000${index}`,
        requestHash: `hash-list-${index}`,
      })
      placedIds.push(order.id)
    }
    const first = await h.orders.listMine({ ...actor, limit: 2 })
    expect(first.data).toHaveLength(2)
    expect(first.data.map((order) => order.id)).toEqual([placedIds[2], placedIds[1]])
    expect(first.page.hasMore).toBe(true)
    expect(first.page.nextCursor).not.toBeNull()
    expect("deliveryAddress" in first.data[0]!).toBe(false)
    expect("items" in first.data[0]!).toBe(false)

    const second = await h.orders.listMine({
      ...actor,
      limit: 2,
      cursor: first.page.nextCursor!,
    })
    expect(second.data.map((order) => order.id)).toEqual([placedIds[0]])
    expect(second.page.hasMore).toBe(false)
    expect(second.page.nextCursor).toBeNull()

    const filtered = await h.orders.listMine({ ...actor, status: "PAID" })
    expect(filtered.data).toEqual([])

    await expect(h.orders.listMine({ ...actor, cursor: "not-a-cursor" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(h.orders.listMine({ ...actor, limit: 0 })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    await expect(h.orders.listMine({ ...actor, status: "UNKNOWN" as never })).rejects.toMatchObject(
      { code: "VALIDATION_FAILED", statusCode: 400 },
    )

    const detail = await h.orders.getDetail({ ...actor, orderId: placedIds[0]! })
    expect(detail.deliveryAddress).toEqual(deliveryAddress)
    expect(detail.items).toHaveLength(1)
    await expect(
      h.orders.getDetail({ ...otherActor, orderId: placedIds[0]! }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    const events = await h.orders.listEvents({ ...actor, orderId: placedIds[0]! })
    expect(events).toEqual([
      expect.objectContaining({ orderId: placedIds[0], status: "PENDING_PAYMENT" }),
    ])
    await expect(
      h.orders.listEvents({ ...otherActor, orderId: placedIds[0]! }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("cancels pre-dispatch orders with event/audit, is idempotent and denies post-dispatch/foreign/capability", async () => {
    const h = await preparedHarness()
    const order = await h.orders.placeOrder({
      ...actor,
      deliveryAddress,
      idempotencyKey: "order-key-cancel-1",
      requestHash: "hash-cancel",
    })
    const cancelled = await h.orders.cancel({
      ...actor,
      orderId: order.id,
      reason: "Changed my mind",
      ifMatch: `"${order.updatedAt}"`,
    })
    expect(cancelled.status).toBe("CANCELLED")
    expect(cancelled.cancelledAt).toBe(LATER)
    const events = await h.orders.listEvents({ ...actor, orderId: order.id })
    expect(events.map((event) => event.status)).toEqual(["PENDING_PAYMENT", "CANCELLED"])
    const audit = h.auditLog.find((entry) => entry[4] === "market.order_cancelled")
    expect(audit?.[13]).toBe("Changed my mind")
    expect(audit?.[15]).toBe("market.order.cancel")

    const second = await h.orders.cancel({
      ...actor,
      orderId: order.id,
      reason: "Changed my mind",
    })
    expect(second.status).toBe("CANCELLED")
    expect((await h.orders.listEvents({ ...actor, orderId: order.id })).length).toBe(2)
    expect(h.auditLog.filter((entry) => entry[4] === "market.order_cancelled")).toHaveLength(1)

    await expect(
      h.orders.cancel({ ...otherActor, orderId: order.id, reason: "Not mine" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await expect(
      h.orders.cancel({
        ...actor,
        orderId: order.id,
        reason: "Stale",
        ifMatch: '"stale"',
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const post = await preparedHarness()
    const postOrder = await post.orders.placeOrder({
      ...actor,
      deliveryAddress,
      idempotencyKey: "order-key-cancel-post",
      requestHash: "hash-post",
    })
    post.orderRows.get(postOrder.id)!.status = "DISPATCHED"
    await expect(
      post.orders.cancel({
        ...actor,
        orderId: postOrder.id,
        reason: "Too late",
      }),
    ).rejects.toMatchObject({ code: "CANCELLATION_NOT_PERMITTED", statusCode: 409 })

    const cancelActivities = [{ activity_id: "market.buy", state: "ACTIVE" }]
    const inactive = await preparedHarness({ activities: cancelActivities })
    cancelActivities[0]!.state = "INACTIVE"
    await expect(
      inactive.orders.cancel({
        ...actor,
        orderId: "01900000-0000-7000-8000-000000009999",
        reason: "Inactive",
      }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
  })
})
