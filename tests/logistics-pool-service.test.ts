import { describe, expect, it } from "vitest"

import {
  ACCOUNT_ID,
  BUYER_ACCOUNT_ID,
  DELIVERY_ORDER_ID,
  ERRAND_ID,
  SELLER_ACCOUNT_ID,
  actor,
  createLogisticsHarness,
  deliveryAddress,
} from "./helpers/logistics-harness"

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

function poolReadQueries(h: ReturnType<typeof createLogisticsHarness>, start: number) {
  return h.queries
    .slice(start)
    .filter(
      (entry) =>
        entry.text.includes("from market.delivery_request_pool_page(") ||
        entry.text.includes("from errands.errand_requests"),
    )
}

describe("logistics shared request pool service", () => {
  it("combines delivery and errand requests in deterministic order with only safe fields", async () => {
    const h = createLogisticsHarness()
    h.seedDeliveryOrder({
      delivery_address: {
        ...deliveryAddress,
        recipientName: "Private Recipient",
        phone: "+2348000000009",
        addressLine1: "12 Secret Marina Road",
        addressLine2: "Flat 4B",
      },
    })
    h.seedErrand({
      requester_account_id: BUYER_ACCOUNT_ID,
      title: "Pick up sealed documents",
      pickup_area: "Lagos, Lagos",
      dropoff_area: "Abuja, FCT",
    })

    // Excluded variants: own requests, assigned/non-ready requests, missing quote.
    h.seedErrand({
      id: "01900000-0000-7000-8000-00000000e201",
      requester_account_id: ACCOUNT_ID,
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000d201",
      buyer_account_id: ACCOUNT_ID,
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000d202",
      seller_account_id: ACCOUNT_ID,
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000d203",
      rider_account_id: "66666666-6666-4666-8666-666666666667",
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000d204",
      status: "CANCELLED",
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000d205",
      quoted_rider_payout: null,
    })
    h.seedErrand({
      id: "01900000-0000-7000-8000-00000000e202",
      assigned_provider_account_id: "66666666-6666-4666-8666-666666666667",
    })
    h.seedErrand({
      id: "01900000-0000-7000-8000-00000000e203",
      status: "CANCELLED",
    })

    const page = await h.pool.browse({ ...actor, limit: 10 })
    expect(page.data.map((item) => [item.kind, item.id])).toEqual([
      ["delivery", DELIVERY_ORDER_ID],
      ["errand", ERRAND_ID],
    ])
    expect(page.data[0]).toEqual({
      id: DELIVERY_ORDER_ID,
      kind: "delivery",
      pickupArea: "Lagos Storefront",
      dropoffArea: "Lagos, Lagos",
      itemSummary: "1x Indigo Basket",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: "2026-12-23T00:00:00.000Z",
    })
    expect(page.data[1]).toEqual({
      id: ERRAND_ID,
      kind: "errand",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Abuja, FCT",
      itemSummary: "Pick up sealed documents",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: "2026-12-23T00:00:01.000Z",
    })
    expect(page.page).toEqual({ hasMore: false, nextCursor: null })
    const serialized = JSON.stringify(page)
    for (const secret of [
      "Private Recipient",
      "+2348000000009",
      "12 Secret Marina Road",
      "Flat 4B",
      BUYER_ACCOUNT_ID,
      SELLER_ACCOUNT_ID,
      "01900000-0000-7000-8000-00000000e201",
      "01900000-0000-7000-8000-00000000d201",
    ]) {
      expect(serialized).not.toContain(secret)
    }
  })

  it("filters by kind and does not query the excluded source", async () => {
    const h = createLogisticsHarness()
    h.seedDeliveryOrder()
    h.seedErrand()
    const deliveryOnly = await h.pool.browse({ ...actor, kind: "delivery", limit: 10 })
    expect(deliveryOnly.data.map((item) => item.kind)).toEqual(["delivery"])
    expect(deliveryOnly.data[0]?.id).toBe(DELIVERY_ORDER_ID)

    const startErrand = h.queries.length
    const errandOnly = await h.pool.browse({ ...actor, kind: "errand", limit: 10 })
    expect(errandOnly.data.map((item) => item.kind)).toEqual(["errand"])
    expect(errandOnly.data[0]?.id).toBe(ERRAND_ID)
    expect(
      h.queries
        .slice(startErrand)
        .some((entry) => entry.text.includes("from market.delivery_request_pool_page(")),
    ).toBe(false)
    expect(
      h.queries
        .slice(startErrand)
        .some((entry) => entry.text.includes("from errands.errand_requests")),
    ).toBe(true)
  })

  it("enforces active logistics.provide, approved identity/logistics lanes and KYC tier_1+", async () => {
    const h = createLogisticsHarness()
    h.seedDeliveryOrder()
    h.seedErrand()

    h.access.activities = [{ activity_id: "logistics.provide", state: "INACTIVE" }]
    let before = h.queries.length
    await expectFailure(h.pool.browse(actor), "ACTIVITY_INACTIVE", 403)
    expect(poolReadQueries(h, before)).toEqual([])

    h.access.activities = [{ activity_id: "logistics.provide", state: "ACTIVE" }]
    h.access.verification = { identity: "UNDER_REVIEW", logistics: "APPROVED" }
    before = h.queries.length
    await expectFailure(h.pool.browse(actor), "VERIFICATION_REQUIRED", 403)
    expect(poolReadQueries(h, before)).toEqual([])

    h.access.verification = { identity: "APPROVED", logistics: "NOT_STARTED" }
    before = h.queries.length
    await expectFailure(h.pool.browse(actor), "VERIFICATION_REQUIRED", 403)
    expect(poolReadQueries(h, before)).toEqual([])

    h.access.verification = { identity: "APPROVED", logistics: "APPROVED" }
    h.access.kycTier = "tier_0"
    before = h.queries.length
    await expectFailure(h.pool.browse(actor), "KYC_REQUIRED", 403)
    expect(poolReadQueries(h, before)).toEqual([])

    // Visibility does not require a payout destination or an existing profile;
    // acceptance does (see provider service tests and EP-04-020).
    h.access.kycTier = "tier_1"
    h.access.payoutBound = false
    expect(h.profiles.size).toBe(0)
    const cutoff = h.queries.length
    const page = await h.pool.browse({ ...actor, limit: 10 })
    expect(page.data).toHaveLength(2)
    const readQueries = poolReadQueries(h, cutoff)
    expect(readQueries).toHaveLength(2)
    for (const query of readQueries) {
      expect(query.values[0]).toBe(ACCOUNT_ID)
    }
    h.access.kycTier = "tier_2"
    await expect(h.pool.browse({ ...actor, limit: 10 })).resolves.toMatchObject({
      page: { hasMore: false },
    })
  })

  it("merges equal timestamps by id and paginates with an opaque cursor without duplicates", async () => {
    const h = createLogisticsHarness({ deliveryOrders: [], errandRequests: [] })
    const sameTime = new Date("2026-12-23T00:00:00.000Z")
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000a0a1",
      created_at: sameTime,
    })
    h.seedErrand({
      id: "01900000-0000-7000-8000-00000000a0a2",
      created_at: sameTime,
    })
    h.seedDeliveryOrder({
      id: "01900000-0000-7000-8000-00000000a0a0",
      created_at: sameTime,
    })
    h.seedErrand({
      id: "01900000-0000-7000-8000-00000000a0a3",
      created_at: new Date("2026-12-23T00:00:00.001Z"),
    })

    const first = await h.pool.browse({ ...actor, limit: 2 })
    expect(first.data.map((item) => item.id)).toEqual([
      "01900000-0000-7000-8000-00000000a0a0",
      "01900000-0000-7000-8000-00000000a0a1",
    ])
    expect(first.page.hasMore).toBe(true)
    expect(first.page.nextCursor).not.toBeNull()

    const second = await h.pool.browse({
      ...actor,
      limit: 2,
      cursor: first.page.nextCursor!,
    })
    expect(second.data.map((item) => item.id)).toEqual([
      "01900000-0000-7000-8000-00000000a0a2",
      "01900000-0000-7000-8000-00000000a0a3",
    ])
    expect(second.page).toEqual({ hasMore: false, nextCursor: null })

    const third = await h.pool.browse({
      ...actor,
      limit: 2,
      cursor: first.page.nextCursor!,
      kind: "errand",
    })
    expect(third.data.map((item) => item.id)).toEqual([
      "01900000-0000-7000-8000-00000000a0a2",
      "01900000-0000-7000-8000-00000000a0a3",
    ])
    expect(third.page).toEqual({ hasMore: false, nextCursor: null })
  })

  it("rejects invalid limits, kinds and cursors without reading pool tables", async () => {
    const h = createLogisticsHarness()
    h.seedDeliveryOrder()
    const before = h.queries.length
    for (const [input, code] of [
      [{ ...actor, limit: 0 }, "VALIDATION_FAILED"],
      [{ ...actor, limit: 101 }, "VALIDATION_FAILED"],
      [{ ...actor, limit: 1.5 }, "VALIDATION_FAILED"],
      [{ ...actor, kind: "parcel" as never }, "VALIDATION_FAILED"],
      [{ ...actor, cursor: "not-a-cursor" }, "VALIDATION_FAILED"],
    ] as const) {
      await expectFailure(h.pool.browse(input), code, 400)
    }
    expect(poolReadQueries(h, before)).toEqual([])
  })
})
