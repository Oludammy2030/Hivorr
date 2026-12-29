import {
  API_ERROR_CODES,
  ASSIGNMENT_CONTEXT_TYPES,
  ASSIGNMENT_STATUSES,
  CART_STATUSES,
  COMMERCE_RATING_CONTEXTS,
  COMMERCE_RATING_ROLES,
  COMMERCE_RATING_STATUSES,
  DELIVERY_LEG_STATUSES,
  DELIVERY_PROGRESS_ACTIONS,
  DELIVERY_STATUSES,
  DELIVERY_STOP_STATUSES,
  DISPATCH_EXCLUSION_REASONS,
  DISPATCH_SPEC_VERSION,
  ERRAND_OUTBOX_EVENT_TYPES,
  ERRAND_RELEASE_REASON_CODES,
  ERRAND_STATUSES,
  FULFILMENT_STATUSES,
  GEO_PROVIDER_IDS,
  INVENTORY_ADJUSTMENT_REASONS,
  MARKET_OUTBOX_EVENT_TYPES,
  NGN_CURRENCY,
  ORDER_STATUSES,
  PRODUCT_MEDIA_CONTENT_TYPES,
  PRODUCT_STATUSES,
  PROVIDER_AVAILABILITY_STATES,
  PROVIDER_TRANSPORT_TYPES,
  SHARED_REQUEST_POOL_KINDS,
  SPLIT_RELEASE_TRIGGERS,
  SPLIT_SETTLEMENT_ACTIVITIES,
  SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES,
  SPLIT_SETTLEMENT_STATUSES,
  STORE_STATUSES,
  TRACKING_EVENT_TYPES,
  TRACKING_STREAM_CONTEXT_TYPES,
  TRACKING_STREAM_EVENT_NAME,
  acceptAssignmentRequest,
  addCartItemRequest,
  addProductMediaRequest,
  adjustInventoryRequest,
  catalogueProductQuerySchema,
  catalogueStoreQuerySchema,
  apiErrorBodySchema,
  cancelErrandRequest,
  cancelOrderRequest,
  cartSchema,
  checkoutRequest,
  checkoutSummarySchema,
  commerceRatingSchema,
  completeDeliveryRequest,
  completeDeliveryStopRequest,
  confirmErrandCompletionRequest,
  confirmOrderRequest,
  createCommerceRatingRequest,
  createErrandRequest,
  createProductRequest,
  createStoreRequest,
  deliveryFeeConfigurationSchema,
  dispatchCandidateInputSchema,
  errandLifecycleSchema,
  errandListQuerySchema,
  errandReleaseEligibilitySchema,
  errandRequestSchema,
  errandSummarySchema,
  fulfilmentSchema,
  fundErrandRequest,
  fundOrderRequest,
  geoCoordinateSchema,
  geoDistanceQuerySchema,
  geoRadiusInputSchema,
  geocodingQuerySchema,
  merchantAnalyticsQuerySchema,
  merchantSalesSummarySchema,
  ngnCurrencySchema,
  orderDetailSchema,
  orderInvoiceSchema,
  orderItemSchema,
  orderListQuerySchema,
  orderSchema,
  placeOrderRequest,
  sellerOrderActionRequest,
  sellerOrderDetailSchema,
  postalAddressSchema,
  productMediaUploadRequest,
  productMediaUploadSchema,
  proofOfDeliveryEvidenceSchema,
  proofOfDeliveryUploadRequest,
  progressDeliveryRequest,
  providerProfileSchema,
  publicProductSchema,
  publicStoreSchema,
  requestPoolQuerySchema,
  riderEarningsEntrySchema,
  riderPerformanceQuerySchema,
  riderPerformanceSummarySchema,
  sellerCommissionConfigurationSchema,
  sellerEarningsEntrySchema,
  sharedRequestPoolItemSchema,
  splitBreakdownSchema,
  splitSettlementSchema,
  submitErrandRequest,
  trackingEventListQuerySchema,
  trackingEventSchema,
  trackingStreamEventSchema,
  trackingStreamQuerySchema,
  updateErrandDraftRequest,
  updateProductRequest,
  updateProviderAvailabilityRequest,
  updateStoreRequest,
  upsertProviderProfileRequest,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  CAPABILITY_RULES,
  evaluateCapability,
  type AccessContext,
} from "../server/src/domain/capabilities"
import { buildDocument } from "../server/src/openapi/build"

const ID = "018f7f5e-7c4a-7c2b-9a1f-2c3d4e5f6a7b"
const ID2 = "018f7f5e-7c4a-7c2b-9a1f-2c3d4e5f6a7c"
const ID3 = "018f7f5e-7c4a-7c2b-9a1f-2c3d4e5f6a7d"
const AT = "2026-12-21T00:00:00.000Z"

const address = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

const base: AccessContext = {
  authenticated: true,
  audience: "app",
  environment: "staging",
  grants: [],
}

describe("EP-04 commerce, errand and logistics contracts", () => {
  it("owns the approved commerce, errand and logistics state vocabularies", () => {
    expect(GEO_PROVIDER_IDS).toEqual(["mapbox"])
    expect(STORE_STATUSES).toEqual(["ACTIVE", "SUSPENDED", "CLOSED"])
    expect(PRODUCT_STATUSES).toEqual(["DRAFT", "PUBLISHED", "PAUSED", "ARCHIVED"])
    expect(PRODUCT_MEDIA_CONTENT_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"])
    expect(CART_STATUSES).toEqual(["ACTIVE", "CHECKED_OUT", "ABANDONED"])
    expect(ORDER_STATUSES).toContain("PENDING_PAYMENT")
    expect(ORDER_STATUSES).toContain("COMPLETED")
    expect(ORDER_STATUSES).toContain("DISPUTED")
    expect(FULFILMENT_STATUSES).toContain("DISPATCHED")
    expect(INVENTORY_ADJUSTMENT_REASONS).toContain("RESERVATION")
    expect(COMMERCE_RATING_ROLES).toEqual(["buyer", "requester", "seller", "rider"])
    expect(COMMERCE_RATING_CONTEXTS).toEqual(["order", "errand"])
    expect(COMMERCE_RATING_STATUSES).toEqual(["SUBMITTED", "REVEALED", "MODERATED"])
    expect(ERRAND_STATUSES).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
      "REFUNDED",
    ])
    expect(ERRAND_OUTBOX_EVENT_TYPES).toEqual([
      "errand.draft_created",
      "errand.draft_updated",
      "errand.submitted",
      "errand.assigned",
      "errand.progressed",
      "errand.delivered",
      "errand.cancelled",
      "errand.completed",
    ])
    expect(ERRAND_RELEASE_REASON_CODES).toEqual([
      "AWAITING_COMPLETION",
      "AWAITING_WINDOW",
      "AUTO_RELEASE_DUE",
      "CONFIRMED",
      "DISPUTE_OPEN",
      "CANCELLED",
      "INVALID_TIMESTAMP",
    ])
    expect(PROVIDER_TRANSPORT_TYPES).toContain("MOTORCYCLE")
    expect(PROVIDER_AVAILABILITY_STATES).toEqual(["AVAILABLE", "BUSY", "OFFLINE"])
    expect(SHARED_REQUEST_POOL_KINDS).toEqual(["delivery", "errand"])
    expect(DISPATCH_SPEC_VERSION).toBe("ep04-v1")
    expect(DISPATCH_EXCLUSION_REASONS).toEqual(
      expect.arrayContaining([
        "IDENTITY_NOT_APPROVED",
        "LOGISTICS_NOT_APPROVED",
        "KYC_REQUIRED",
        "PAYOUT_DESTINATION_REQUIRED",
        "OUT_OF_RADIUS",
        "SELF_REQUEST",
        "ALREADY_ASSIGNED",
      ]),
    )
    expect(ASSIGNMENT_CONTEXT_TYPES).toEqual(["order", "errand"])
    expect(ASSIGNMENT_STATUSES).toContain("ACCEPTED")
    expect(DELIVERY_STATUSES).toContain("DELIVERED")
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
    expect(FULFILMENT_STATUSES).toContain("READY_FOR_DISPATCH")
    expect(DELIVERY_LEG_STATUSES).toContain("PENDING")
    expect(DELIVERY_STOP_STATUSES).toContain("COMPLETED")
    expect(DELIVERY_PROGRESS_ACTIONS).toEqual(["PICK_UP", "START_TRANSIT", "ARRIVE"])
    expect(TRACKING_EVENT_TYPES).toContain("DELIVERY_COMPLETED")
    expect(TRACKING_STREAM_CONTEXT_TYPES).toEqual(["order", "errand", "delivery"])
    expect(TRACKING_STREAM_EVENT_NAME).toBe("tracking")
    expect(trackingStreamQuerySchema.safeParse({}).success).toBe(true)
    expect(trackingStreamQuerySchema.safeParse({ cursor: ID }).success).toBe(true)
    expect(trackingStreamQuerySchema.safeParse({ cursor: "" }).success).toBe(false)
    expect(trackingStreamQuerySchema.safeParse({ cursor: ID, limit: "10" }).success).toBe(false)
    expect(trackingStreamEventSchema).toBe(trackingEventSchema)
    expect(NGN_CURRENCY).toBe("NGN")
    expect(SPLIT_SETTLEMENT_ACTIVITIES).toEqual(["market.buy", "errands.request"])
    expect(SPLIT_SETTLEMENT_STATUSES).toEqual([
      "funded",
      "released",
      "refunded",
      "partially_refunded",
    ])
    expect(SPLIT_RELEASE_TRIGGERS).toEqual([
      "CONFIRMED",
      "AUTO_RELEASE_DUE",
      "DUAL_CONTROL_OUTCOME",
    ])
    expect(SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES).toEqual([
      "escrow.split_funded",
      "escrow.split_released",
      "escrow.split_funding_denied",
      "escrow.split_release_denied",
      "escrow.split_refund_requested",
      "escrow.split_refund_rejected",
      "escrow.split_refunded",
      "escrow.split_reversed",
    ])
    expect(fundOrderRequest.safeParse({}).success).toBe(true)
    expect(fundOrderRequest.safeParse({ amount: "1.0000" }).success).toBe(false)
    expect(confirmOrderRequest.safeParse({}).success).toBe(true)
    expect(confirmOrderRequest.safeParse({ releaseNow: true }).success).toBe(false)
    expect(fundErrandRequest.safeParse({}).success).toBe(true)
    expect(fundErrandRequest.safeParse({ fee: "1.0000" }).success).toBe(false)
    expect(
      splitSettlementSchema.safeParse({
        id: ID,
        activityId: "market.buy",
        activityRef: ID2,
        escrowId: ID3,
        escrowState: "released",
        status: "released",
        currency: "NGN",
        itemSubtotal: "25000.0000",
        deliveryFee: "700.0000",
        buyerPayment: "25700.0000",
        escrowIn: "25700.0000",
        held: "0.0000",
        released: "25700.0000",
        refunded: "0.0000",
        sellerCommissionBps: 500,
        sellerCommission: "1250.0000",
        sellerPayout: "23750.0000",
        riderShareBps: 8000,
        riderPayout: "560.0000",
        platformDeliveryMargin: "140.0000",
        platformFee: "1390.0000",
        releaseTrigger: "CONFIRMED",
        fundedAt: AT,
        releasedAt: AT,
        fundingEntryId: ID,
        releaseEntryId: ID2,
      }).success,
    ).toBe(true)
  })

  it("accepts nullable earnings rates only for dual-control partial-refund report fields", () => {
    const sellerEntry = {
      settlementId: ID,
      orderId: ID2,
      ledgerEntryId: ID3,
      currency: "NGN",
      itemSubtotal: "15000.0000",
      sellerCommissionBps: null,
      sellerCommission: "0.0000",
      sellerPayout: "15000.0000",
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      releasedAt: AT,
    }
    const riderEntry = {
      settlementId: ID,
      activityId: "market.buy",
      activityRef: ID2,
      ledgerEntryId: ID3,
      currency: "NGN",
      deliveryFee: "5000.0000",
      riderShareBps: null,
      riderPayout: "4000.0000",
      platformDeliveryMargin: "1000.0000",
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      releasedAt: AT,
    }
    expect(sellerEarningsEntrySchema.safeParse(sellerEntry).success).toBe(true)
    expect(riderEarningsEntrySchema.safeParse(riderEntry).success).toBe(true)
    expect(
      sellerEarningsEntrySchema.safeParse({ ...sellerEntry, sellerCommissionBps: 500 }).success,
    ).toBe(true)
    expect(
      sellerEarningsEntrySchema.safeParse({ ...sellerEntry, sellerCommissionBps: 10_001 }).success,
    ).toBe(false)
    expect(riderEarningsEntrySchema.safeParse({ ...riderEntry, riderShareBps: 8000 }).success).toBe(
      true,
    )
    expect(riderEarningsEntrySchema.safeParse({ ...riderEntry, riderShareBps: -1 }).success).toBe(
      false,
    )
    expect(
      sellerEarningsEntrySchema.safeParse({ ...sellerEntry, releaseTrigger: "CONFIRMED" }).success,
    ).toBe(false)
    expect(
      sellerEarningsEntrySchema.safeParse({ ...sellerEntry, sellerCommission: "1.0000" }).success,
    ).toBe(false)
    expect(
      riderEarningsEntrySchema.safeParse({ ...riderEntry, releaseTrigger: "AUTO_RELEASE_DUE" })
        .success,
    ).toBe(false)
    expect(
      sellerEarningsEntrySchema.safeParse({
        ...sellerEntry,
        sellerCommissionBps: 500,
        releaseTrigger: "CONFIRMED",
      }).success,
    ).toBe(true)
  })

  it("accepts valid commerce requests and rejects unknown fields and client authority", () => {
    expect(createStoreRequest.safeParse({ name: "Zuri Craft House" }).success).toBe(true)
    expect(
      createStoreRequest.safeParse({ name: "Zuri Craft House", ownerAccountId: ID }).success,
    ).toBe(false)
    expect(
      createStoreRequest.safeParse({ name: "Zuri Craft House", status: "ACTIVE" }).success,
    ).toBe(false)
    expect(updateStoreRequest.safeParse({ description: "Homeware" }).success).toBe(true)
    expect(updateStoreRequest.safeParse({ status: "SUSPENDED" }).success).toBe(false)

    const product = {
      title: "Indigo Basket",
      description: "Handwoven storage basket",
      categoryId: ID2,
      priceAmount: "25000.0000",
      currency: "NGN",
      weightKg: "1.500",
    }
    expect(createProductRequest.safeParse(product).success).toBe(true)
    expect(createProductRequest.safeParse({ ...product, sellerAccountId: ID }).success).toBe(false)
    expect(createProductRequest.safeParse({ ...product, storeId: ID }).success).toBe(false)
    expect(createProductRequest.safeParse({ ...product, status: "PUBLISHED" }).success).toBe(false)
    expect(createProductRequest.safeParse({ ...product, costPrice: "100.0000" }).success).toBe(
      false,
    )
    expect(createProductRequest.safeParse({ ...product, currency: "USD" }).success).toBe(false)
    expect(createProductRequest.safeParse({ ...product, weightKg: "-1" }).success).toBe(false)
    expect(updateProductRequest.safeParse({ status: "PUBLISHED" }).success).toBe(false)
    expect(updateProductRequest.safeParse({ priceAmount: "26000.0000" }).success).toBe(true)
    expect(
      addProductMediaRequest.safeParse({ mediaKey: "public-media/products/1.jpg" }).success,
    ).toBe(true)
    expect(
      addProductMediaRequest.safeParse({
        mediaKey: "public-media/products/1.jpg",
        position: 21,
      }).success,
    ).toBe(false)
    expect(
      addProductMediaRequest.safeParse({
        mediaKey: "public-media/products/1.jpg",
        bucket: "public-media",
      }).success,
    ).toBe(false)
    expect(
      catalogueProductQuerySchema.safeParse({
        q: "basket",
        storeId: ID,
        categoryId: ID2,
        limit: "25",
      }).success,
    ).toBe(true)
    for (const bad of [{ score: "99" }, { sort: "price_asc" }, { promoted: "true" }]) {
      expect(catalogueProductQuerySchema.safeParse(bad).success).toBe(false)
      expect(catalogueStoreQuerySchema.safeParse(bad).success).toBe(false)
    }
    expect(catalogueStoreQuerySchema.safeParse({ q: "zuri", limit: "10" }).success).toBe(true)

    expect(
      productMediaUploadRequest.safeParse({ contentType: "image/jpeg", sizeBytes: 2048 }).success,
    ).toBe(true)
    expect(
      productMediaUploadRequest.safeParse({ contentType: "image/svg+xml", sizeBytes: 2048 })
        .success,
    ).toBe(false)
    expect(
      productMediaUploadRequest.safeParse({
        contentType: "image/jpeg",
        sizeBytes: 2048,
        bucket: "public-media",
      }).success,
    ).toBe(false)
    expect(
      productMediaUploadSchema.safeParse({
        mediaKey: "public-media/products/1.jpg",
        bucket: "public-media",
        uploadUrl: "https://storage.test/upload",
        headers: { "content-type": "image/jpeg" },
        expiresAt: AT,
        publicUrl: null,
      }).success,
    ).toBe(true)
    expect(
      productMediaUploadSchema.safeParse({
        mediaKey: "private-documents/products/1.jpg",
        bucket: "private-documents",
        uploadUrl: "https://storage.test/upload",
        headers: {},
        expiresAt: AT,
        publicUrl: null,
      }).success,
    ).toBe(false)

    const publicProduct = {
      id: ID,
      storeId: ID2,
      title: "Indigo Basket",
      description: "Handwoven storage basket",
      categoryId: ID2,
      subcategoryId: null,
      productTypeId: null,
      attributes: {},
      priceAmount: "25000.0000",
      currency: "NGN",
      mediaKeys: ["public-media/products/1.jpg"],
      inStock: true,
      status: "PUBLISHED",
      publishedAt: AT,
    }
    expect(publicProductSchema.safeParse(publicProduct).success).toBe(true)
    expect(publicProductSchema.safeParse({ ...publicProduct, sellerAccountId: ID }).success).toBe(
      false,
    )
    expect(publicProductSchema.safeParse({ ...publicProduct, stockQuantity: 4 }).success).toBe(
      false,
    )
    expect(
      publicStoreSchema.safeParse({
        id: ID,
        name: "Zuri Craft House",
        description: null,
        categoryId: null,
      }).success,
    ).toBe(true)
    expect(
      publicStoreSchema.safeParse({
        id: ID,
        name: "Zuri Craft House",
        description: null,
        categoryId: null,
        ownerAccountId: ID2,
      }).success,
    ).toBe(false)
    expect(adjustInventoryRequest.safeParse({ quantityDelta: -2, reason: "SALE" }).success).toBe(
      true,
    )
    expect(
      adjustInventoryRequest.safeParse({ quantityDelta: -2, reason: "SALE", productId: ID })
        .success,
    ).toBe(false)
    expect(adjustInventoryRequest.safeParse({ quantityDelta: 1, reason: "UNKNOWN" }).success).toBe(
      false,
    )
  })

  it("rejects client-calculated cart, checkout and order values", () => {
    expect(addCartItemRequest.safeParse({ productId: ID, quantity: 2 }).success).toBe(true)
    for (const field of ["unitPriceAmount", "priceAmount", "lineSubtotalAmount", "currency"]) {
      expect(
        addCartItemRequest.safeParse({ productId: ID, quantity: 2, [field]: "1.0000" }).success,
        field,
      ).toBe(false)
    }
    expect(addCartItemRequest.safeParse({ productId: ID, quantity: 0 }).success).toBe(false)
    expect(addCartItemRequest.safeParse({ productId: ID, quantity: 100 }).success).toBe(false)

    expect(checkoutRequest.safeParse({ deliveryAddress: address }).success).toBe(true)
    for (const field of [
      "itemSubtotal",
      "deliveryFee",
      "buyerPayment",
      "currency",
      "discountAmount",
    ]) {
      expect(
        checkoutRequest.safeParse({ deliveryAddress: address, [field]: "100.0000" }).success,
        field,
      ).toBe(false)
    }
    expect(placeOrderRequest.safeParse({ deliveryAddress: address }).success).toBe(true)
    expect(
      placeOrderRequest.safeParse({ deliveryAddress: address, buyerAccountId: ID }).success,
    ).toBe(false)
    expect(placeOrderRequest.safeParse({ deliveryAddress: address, status: "PAID" }).success).toBe(
      false,
    )
    expect(postalAddressSchema.safeParse({ ...address, extra: "x" }).success).toBe(false)
    expect(postalAddressSchema.safeParse({ ...address, country: "Nigeria" }).success).toBe(false)

    const cartItem = {
      id: ID,
      cartId: ID2,
      productId: ID3,
      storeId: ID2,
      productTitle: "Indigo Basket",
      mediaKey: null,
      unitPriceAmount: "25000.0000",
      quantity: 1,
      lineSubtotalAmount: "25000.0000",
      currency: "NGN",
    }
    const cart = {
      id: ID2,
      buyerAccountId: ID,
      storeId: ID2,
      status: "ACTIVE",
      items: [cartItem],
      itemSubtotal: "25000.0000",
      currency: "NGN",
      createdAt: AT,
      updatedAt: AT,
    }
    expect(cartSchema.safeParse(cart).success).toBe(true)
    expect(cartSchema.safeParse({ ...cart, deliveryFee: "1000.0000" }).success).toBe(false)
    expect(
      checkoutSummarySchema.safeParse({
        cartId: ID2,
        storeId: ID2,
        items: [cartItem],
        itemSubtotal: "25000.0000",
        deliveryFee: "1000.0000",
        buyerPayment: "26000.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
    expect(
      checkoutSummarySchema.safeParse({
        cartId: ID2,
        storeId: ID2,
        items: [cartItem],
        itemSubtotal: "25000.0000",
        deliveryFee: "1000.0000",
        buyerPayment: "26000.0000",
        currency: "NGN",
        discountAmount: "500.0000",
      }).success,
    ).toBe(false)

    const orderItem = {
      id: ID3,
      orderId: ID,
      productId: ID2,
      storeId: ID2,
      productTitle: "Indigo Basket",
      sku: null,
      unitPriceAmount: "25000.0000",
      quantity: 1,
      lineSubtotalAmount: "25000.0000",
      currency: "NGN",
    }
    const order = {
      id: ID,
      buyerAccountId: ID,
      sellerAccountId: ID2,
      storeId: ID2,
      riderAccountId: null,
      status: "PAID",
      itemSubtotal: "25000.0000",
      deliveryFee: "1000.0000",
      buyerPayment: "26000.0000",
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
    }
    expect(orderItemSchema.safeParse(orderItem).success).toBe(true)
    expect(orderSchema.safeParse(order).success).toBe(true)
    expect(
      orderDetailSchema.safeParse({ ...order, deliveryAddress: address, items: [orderItem] })
        .success,
    ).toBe(true)
    expect(
      orderDetailSchema.safeParse({
        ...order,
        deliveryAddress: address,
        items: [orderItem],
        refundAmount: "1.0000",
      }).success,
    ).toBe(false)
    expect(cancelOrderRequest.safeParse({ reason: "Changed my mind" }).success).toBe(true)
    expect(
      cancelOrderRequest.safeParse({ reason: "Changed my mind", refundAmount: "26000.0000" })
        .success,
    ).toBe(false)
    expect(
      cancelOrderRequest.safeParse({ reason: "Changed my mind", status: "CANCELLED" }).success,
    ).toBe(false)
    expect(orderListQuerySchema.parse({ limit: "25", status: "PAID" })).toMatchObject({
      limit: 25,
      status: "PAID",
    })
    for (const field of ["buyerAccountId", "sellerAccountId", "score", "order", "refundAmount"]) {
      expect(orderListQuerySchema.safeParse({ [field]: 1 }).success, field).toBe(false)
    }

    const invoice = {
      id: ID,
      orderId: ID2,
      storeId: ID2,
      sellerAccountId: ID,
      reference: `INV-${ID2.replace(/-/g, "").toUpperCase()}`,
      currency: "NGN",
      itemSubtotal: "25000.0000",
      deliveryFee: "1000.0000",
      buyerPayment: "26000.0000",
      issuedAt: AT,
    }
    expect(orderInvoiceSchema.safeParse(invoice).success).toBe(true)
    expect(orderInvoiceSchema.safeParse({ ...invoice, currency: "USD" }).success).toBe(false)
    const fulfilment = {
      id: ID3,
      orderId: ID2,
      storeId: ID2,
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
    expect(
      sellerOrderDetailSchema.safeParse({
        ...order,
        deliveryAddress: address,
        items: [orderItem],
        fulfilment,
        invoice,
      }).success,
    ).toBe(true)
    expect(
      sellerOrderDetailSchema.safeParse({
        ...order,
        deliveryAddress: address,
        items: [orderItem],
        fulfilment,
        invoice,
        buyerFeeAmount: "1.0000",
      }).success,
    ).toBe(false)
    expect(sellerOrderActionRequest.safeParse({}).success).toBe(true)
    expect(sellerOrderActionRequest.safeParse({ status: "READY_FOR_DISPATCH" }).success).toBe(false)
  })

  it("defines errand, rating and analytics contracts without inventing G0-01 or G0-10", () => {
    const errand = {
      id: ID,
      requesterAccountId: ID,
      title: "Pick up documents",
      description: "Collect sealed documents from Marina",
      pickupAddress: address,
      dropoffAddress: { ...address, addressLine1: "15 Adeola Odeku" },
      weightKg: "1.000",
      status: "DRAFT",
      quotedFeeAmount: null,
      currency: "NGN",
      assignedProviderAccountId: null,
      submittedAt: null,
      completedAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    expect(errandRequestSchema.safeParse(errand).success).toBe(true)
    expect(
      errandSummarySchema.safeParse({
        id: ID,
        title: "Pick up documents",
        status: "DRAFT",
        pickupArea: "Lagos",
        dropoffArea: "Lagos",
        weightKg: "1.000",
        quotedFeeAmount: null,
        currency: "NGN",
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      errandSummarySchema.safeParse({
        id: ID,
        title: "Pick up documents",
        status: "DRAFT",
        pickupArea: "Lagos",
        dropoffArea: "Lagos",
        weightKg: "1.000",
        quotedFeeAmount: null,
        currency: "NGN",
        createdAt: AT,
        updatedAt: AT,
        pickupAddress: address,
      }).success,
    ).toBe(false)

    expect(
      createErrandRequest.safeParse({
        title: "Pick up documents",
        description: "Collect sealed documents",
        pickupAddress: address,
        dropoffAddress: address,
        weightKg: "1.000",
      }).success,
    ).toBe(true)
    for (const field of [
      "requesterAccountId",
      "status",
      "quotedFeeAmount",
      "distanceKm",
      "feeAmount",
    ]) {
      expect(
        createErrandRequest.safeParse({
          title: "Pick up documents",
          description: "Collect sealed documents",
          pickupAddress: address,
          dropoffAddress: address,
          weightKg: "1.000",
          [field]: "client-value",
        }).success,
        field,
      ).toBe(false)
    }
    expect(updateErrandDraftRequest.safeParse({ title: "Updated errand" }).success).toBe(true)
    expect(updateErrandDraftRequest.safeParse({ status: "SUBMITTED" }).success).toBe(false)
    expect(submitErrandRequest.safeParse({}).success).toBe(true)
    expect(submitErrandRequest.safeParse({ status: "SUBMITTED" }).success).toBe(false)
    expect(cancelErrandRequest.safeParse({ reason: "No longer needed" }).success).toBe(true)
    expect(
      cancelErrandRequest.safeParse({ reason: "No longer needed", refundAmount: "1" }).success,
    ).toBe(false)
    expect(confirmErrandCompletionRequest.safeParse({}).success).toBe(true)
    expect(confirmErrandCompletionRequest.safeParse({ releaseNow: true }).success).toBe(false)
    expect(errandListQuerySchema.parse({ limit: "10", status: "SUBMITTED" })).toMatchObject({
      limit: 10,
      status: "SUBMITTED",
    })
    expect(errandListQuerySchema.safeParse({ requesterAccountId: ID }).success).toBe(false)

    const releaseEligibility = {
      eligible: false,
      reasonCode: "AWAITING_WINDOW",
      autoReleaseAt: AT,
    }
    expect(errandReleaseEligibilitySchema.safeParse(releaseEligibility).success).toBe(true)
    expect(
      errandReleaseEligibilitySchema.safeParse({ ...releaseEligibility, amount: "1.0000" }).success,
    ).toBe(false)
    const lifecycle = {
      errandId: ID,
      status: "DELIVERED",
      title: "Pick up documents",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "1.000",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      refundRoute: null,
      submittedAt: AT,
      deliveredAt: AT,
      confirmedAt: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: AT,
      updatedAt: AT,
      releaseEligibility,
      events: [
        {
          id: ID2,
          errandId: ID,
          status: "DELIVERED",
          summary: "Errand delivered",
          occurredAt: AT,
        },
      ],
    }
    expect(errandLifecycleSchema.safeParse(lifecycle).success).toBe(true)
    for (const forbidden of [
      { pickupAddress: address },
      { dropoffAddress: address },
      { description: "Collect sealed documents" },
      { requesterAccountId: ID },
      { assignedProviderAccountId: ID2 },
    ]) {
      expect(errandLifecycleSchema.safeParse({ ...lifecycle, ...forbidden }).success).toBe(false)
    }

    // G0-01 decided 2026-12-24 (D-04-09): integer 1-5, per-pair double-blind.
    expect(
      createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 5, comment: "Good" })
        .success,
    ).toBe(true)
    expect(createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 0 }).success).toBe(
      false,
    )
    expect(createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 6 }).success).toBe(
      false,
    )
    expect(
      createCommerceRatingRequest.safeParse({
        targetRole: "seller",
        rating: 5,
        reviewerAccountId: ID,
      }).success,
    ).toBe(false)
    expect(
      commerceRatingSchema.safeParse({
        id: ID,
        contextType: "order",
        contextId: ID2,
        raterAccountId: ID,
        raterRole: "buyer",
        targetAccountId: ID2,
        targetRole: "seller",
        rating: 5,
        comment: "Good",
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
      }).success,
    ).toBe(true)
    expect(
      commerceRatingSchema.safeParse({
        id: ID,
        contextType: "order",
        contextId: ID2,
        raterAccountId: ID,
        raterRole: "buyer",
        targetAccountId: ID2,
        targetRole: "seller",
        rating: 5,
        comment: "Good",
        status: "REVEALED",
        createdAt: AT,
        revealedAt: AT,
        moderatedAt: null,
        moderationReason: null,
      }).success,
    ).toBe(true)
    expect(
      commerceRatingSchema.safeParse({
        id: ID,
        contextType: "order",
        contextId: ID2,
        raterAccountId: ID,
        raterRole: "buyer",
        targetAccountId: ID2,
        targetRole: "seller",
        rating: 5,
        comment: "Good",
        status: "REVEALED",
        createdAt: AT,
        revealedAt: AT,
        moderatedAt: null,
        moderationReason: null,
        evidenceId: ID,
      }).success,
    ).toBe(false)

    expect(merchantAnalyticsQuerySchema.parse({ from: AT, to: AT, limit: "20" })).toMatchObject({
      from: AT,
      to: AT,
      limit: 20,
    })
    for (const field of ["storeId", "sellerAccountId", "score", "orderBy"]) {
      expect(
        merchantAnalyticsQuerySchema.safeParse({ from: AT, to: AT, [field]: 1 }).success,
        field,
      ).toBe(false)
    }
    const merchantStatusCounts = {
      PENDING_PAYMENT: 0,
      PAID: 0,
      ACCEPTED: 0,
      READY_FOR_DISPATCH: 0,
      DISPATCHED: 0,
      DELIVERED: 0,
      COMPLETED: 1,
      CANCELLED: 0,
      DISPUTED: 0,
      REFUNDED: 0,
    }
    expect(
      merchantSalesSummarySchema.safeParse({
        storeId: ID,
        from: AT,
        to: AT,
        currency: "NGN",
        orderCount: 1,
        orderStatusCounts: merchantStatusCounts,
        grossSales: "25000.0000",
        sellerFees: "0.0000",
        netPayout: "25000.0000",
        bestSellers: [
          { productId: ID2, title: "Indigo Basket", unitsSold: 1, grossSales: "25000.0000" },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true)
    expect(
      merchantSalesSummarySchema.safeParse({
        storeId: ID,
        from: AT,
        to: AT,
        currency: "USD",
        orderCount: 1,
        orderStatusCounts: merchantStatusCounts,
        grossSales: "25000.0000",
        sellerFees: "0.0000",
        netPayout: "25000.0000",
        bestSellers: [],
        nextCursor: null,
      }).success,
    ).toBe(false)
    expect(
      merchantSalesSummarySchema.safeParse({
        storeId: ID,
        from: AT,
        to: AT,
        currency: "NGN",
        orderCount: 1,
        orderStatusCounts: merchantStatusCounts,
        grossSales: "25000.0000",
        sellerFees: "0.0000",
        netPayout: "25000.0000",
        bestSellers: [],
        nextCursor: null,
        buyerAccountId: ID2,
      }).success,
    ).toBe(false)
  })

  it("keeps geo, dispatch, pool and delivery inputs server-controlled and privacy-minimal", () => {
    expect(geoCoordinateSchema.safeParse({ latitude: 6.45, longitude: 3.39 }).success).toBe(true)
    expect(geoCoordinateSchema.safeParse({ latitude: 91, longitude: 3.39 }).success).toBe(false)
    expect(geocodingQuerySchema.safeParse({ address: "12 Marina Road, Lagos" }).success).toBe(true)
    for (const field of ["accessToken", "provider", "score", "distanceMetres"]) {
      expect(
        geocodingQuerySchema.safeParse({ address: "12 Marina Road", [field]: "x" }).success,
        field,
      ).toBe(false)
    }
    expect(
      geoDistanceQuerySchema.safeParse({
        from: { latitude: 6.45, longitude: 3.39 },
        to: { latitude: 6.5, longitude: 3.4 },
      }).success,
    ).toBe(true)
    expect(
      geoDistanceQuerySchema.safeParse({
        from: { latitude: 6.45, longitude: 3.39 },
        to: { latitude: 6.5, longitude: 3.4 },
        distanceMetres: 1000,
      }).success,
    ).toBe(false)
    expect(
      geoRadiusInputSchema.safeParse({
        origin: { latitude: 6.45, longitude: 3.39 },
        radiusMetres: 5000,
        candidates: [{ id: ID, coordinate: { latitude: 6.46, longitude: 3.4 } }],
      }).success,
    ).toBe(true)
    for (const field of ["score", "weight", "clientWeight", "paidPlacement"]) {
      expect(
        geoRadiusInputSchema.safeParse({
          origin: { latitude: 6.45, longitude: 3.39 },
          radiusMetres: 5000,
          candidates: [],
          [field]: 1,
        }).success,
        field,
      ).toBe(false)
    }

    expect(
      upsertProviderProfileRequest.safeParse({
        displayName: "Kemi Adisa",
        serviceAreaText: "Lagos Island",
        transportType: "MOTORCYCLE",
        availability: "AVAILABLE",
      }).success,
    ).toBe(true)
    for (const field of [
      "accountId",
      "kycTier",
      "identityApproved",
      "logisticsApproved",
      "payoutAccountBound",
    ]) {
      expect(
        upsertProviderProfileRequest.safeParse({
          displayName: "Kemi Adisa",
          serviceAreaText: "Lagos Island",
          transportType: "MOTORCYCLE",
          availability: "AVAILABLE",
          [field]: true,
        }).success,
        field,
      ).toBe(false)
    }
    expect(updateProviderAvailabilityRequest.safeParse({ availability: "BUSY" }).success).toBe(true)
    expect(
      updateProviderAvailabilityRequest.safeParse({ availability: "BUSY", accountId: ID }).success,
    ).toBe(false)
    expect(
      providerProfileSchema.safeParse({
        id: ID,
        accountId: ID2,
        displayName: "Kemi Adisa",
        serviceAreaText: "Lagos Island",
        transportType: "MOTORCYCLE",
        availability: "AVAILABLE",
        active: true,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)

    for (const field of ["score", "weight", "eligibility", "paidPlacement", "radiusKm"]) {
      expect(requestPoolQuerySchema.safeParse({ [field]: 1 }).success, field).toBe(false)
    }
    expect(requestPoolQuerySchema.parse({ limit: "10", kind: "errand" })).toMatchObject({
      limit: 10,
      kind: "errand",
    })

    const poolItem = {
      id: ID,
      kind: "errand",
      pickupArea: "Lagos Island",
      dropoffArea: "Lekki",
      itemSummary: "Sealed documents",
      weightKg: "1.000",
      distanceKm: "12.500",
      quotedDeliveryFee: "1800.0000",
      quotedRiderPayout: "1440.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: AT,
    }
    expect(sharedRequestPoolItemSchema.safeParse(poolItem).success).toBe(true)
    for (const field of ["contactPhone", "exactAddress", "requesterAccountId", "buyerAccountId"]) {
      expect(
        sharedRequestPoolItemSchema.safeParse({ ...poolItem, [field]: "x" }).success,
        field,
      ).toBe(false)
    }

    const candidate = {
      providerAccountId: ID,
      distanceMetres: 1200,
      withinRadius: true,
      serviceAreaMatch: true,
      transportMatch: true,
      providerProfileActive: true,
      providerAvailable: true,
      accountActive: true,
      activityActive: true,
      identityApproved: true,
      logisticsApproved: true,
      kycEligible: true,
      payoutDestinationVerified: true,
      hasActiveAssignment: false,
      isRequesterAccount: false,
      requestEligible: true,
    }
    expect(dispatchCandidateInputSchema.safeParse(candidate).success).toBe(true)
    for (const field of ["score", "weight", "rank", "paidPlacement", "eligibility", "feeAmount"]) {
      expect(
        dispatchCandidateInputSchema.safeParse({ ...candidate, [field]: 1 }).success,
        field,
      ).toBe(false)
    }

    expect(acceptAssignmentRequest.safeParse({}).success).toBe(true)
    expect(acceptAssignmentRequest.safeParse({ status: "ACCEPTED" }).success).toBe(false)
    expect(acceptAssignmentRequest.safeParse({ providerAccountId: ID }).success).toBe(false)
    expect(acceptAssignmentRequest.safeParse({ accept: true }).success).toBe(false)

    expect(progressDeliveryRequest.safeParse({ action: "PICK_UP" }).success).toBe(true)
    expect(
      progressDeliveryRequest.safeParse({ action: "PICK_UP", status: "DELIVERED" }).success,
    ).toBe(false)
    expect(progressDeliveryRequest.safeParse({ action: "FLY" }).success).toBe(false)
    expect(completeDeliveryStopRequest.safeParse({ stopId: ID }).success).toBe(true)
    expect(completeDeliveryStopRequest.safeParse({ stopId: ID, status: "COMPLETED" }).success).toBe(
      false,
    )
    expect(
      completeDeliveryRequest.safeParse({
        note: "Handed over",
        evidenceIds: [ID],
        confirmationCode: "123456",
      }).success,
    ).toBe(true)
    expect(
      completeDeliveryRequest.safeParse({
        note: "Handed over",
        evidenceIds: [ID],
        confirmationCode: "123456",
        deliveredAt: AT,
      }).success,
    ).toBe(false)
    expect(
      completeDeliveryRequest.safeParse({ note: "Handed over", evidenceIds: [ID] }).success,
    ).toBe(false)
    expect(completeDeliveryRequest.safeParse({ confirmationCode: "12345" }).success).toBe(false)
    expect(
      completeDeliveryRequest.safeParse({
        confirmationCode: "123456",
        evidenceIds: [ID, ID, ID, ID, ID, ID],
      }).success,
    ).toBe(false)

    expect(
      proofOfDeliveryUploadRequest.safeParse({
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }).success,
    ).toBe(true)
    expect(
      proofOfDeliveryUploadRequest.safeParse({
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }).success,
    ).toBe(false)
    for (const field of ["objectKey", "bucket", "publicUrl"]) {
      expect(
        proofOfDeliveryUploadRequest.safeParse({
          contentType: "image/jpeg",
          sizeBytes: 2048,
          sha256: "a".repeat(64),
          [field]: "private-documents/x",
        }).success,
        field,
      ).toBe(false)
    }
    const evidence = {
      evidenceId: ID,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
      scanState: "CLEAN",
    }
    expect(proofOfDeliveryEvidenceSchema.safeParse(evidence).success).toBe(true)
    expect(
      proofOfDeliveryEvidenceSchema.safeParse({ ...evidence, contentType: "application/pdf" })
        .success,
    ).toBe(false)
    expect(
      proofOfDeliveryEvidenceSchema.safeParse({ ...evidence, objectKey: "private-documents/x" })
        .success,
    ).toBe(false)

    const trackingEvent = {
      id: ID,
      contextType: "order",
      contextId: ID2,
      deliveryId: ID3,
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "PICKED_UP",
      stopSequence: null,
      occurredAt: AT,
    }
    expect(trackingEventSchema.safeParse(trackingEvent).success).toBe(true)
    for (const field of ["address", "latitude", "phone", "contactPhone"]) {
      expect(trackingEventSchema.safeParse({ ...trackingEvent, [field]: "x" }).success, field).toBe(
        false,
      )
    }
    expect(trackingEventListQuerySchema.safeParse({ orderId: ID }).success).toBe(false)
    expect(trackingEventListQuerySchema.parse({ limit: "10" })).toMatchObject({ limit: 10 })

    expect(
      riderPerformanceQuerySchema.safeParse({ from: AT, to: AT, riderAccountId: ID }).success,
    ).toBe(false)
    expect(riderPerformanceQuerySchema.parse({ from: AT, to: AT, limit: "15" })).toMatchObject({
      limit: 15,
    })
    const riderDelivery = {
      deliveryId: ID,
      contextType: "order",
      contextId: ID2,
      acceptedAt: AT,
      completedAt: AT,
      onTime: true,
    }
    expect(
      riderPerformanceSummarySchema.safeParse({
        riderAccountId: ID,
        from: AT,
        to: AT,
        currency: "NGN",
        completedDeliveries: 3,
        onTimeDeliveries: 3,
        onTimeRate: 1,
        ratingCount: 0,
        ratingAverage: null,
        totalEarnings: "4320.0000",
        deliveries: [riderDelivery],
        nextCursor: null,
      }).success,
    ).toBe(true)
    expect(
      riderPerformanceSummarySchema.safeParse({
        riderAccountId: ID,
        from: AT,
        to: AT,
        currency: "USD",
        completedDeliveries: 3,
        onTimeDeliveries: 3,
        onTimeRate: 1,
        ratingCount: 0,
        ratingAverage: null,
        totalEarnings: "4320.0000",
        deliveries: [],
        nextCursor: null,
      }).success,
    ).toBe(false)
    expect(
      riderPerformanceSummarySchema.safeParse({
        riderAccountId: ID,
        from: AT,
        to: AT,
        currency: "NGN",
        completedDeliveries: 3,
        onTimeDeliveries: 3,
        onTimeRate: 1,
        ratingCount: 0,
        ratingAverage: null,
        totalEarnings: "4320.0000",
        deliveries: [{ ...riderDelivery, address: "12 Marina Road" }],
        nextCursor: null,
      }).success,
    ).toBe(false)
  })

  it("defines effective-dated fee configuration and split breakdown in NGN minor-unit-safe shapes", () => {
    expect(ngnCurrencySchema.safeParse("NGN").success).toBe(true)
    expect(ngnCurrencySchema.safeParse("USD").success).toBe(false)

    const feeConfig = {
      id: ID,
      currency: "NGN",
      baseFee: "500.0000",
      includedKm: "3.000",
      perKmFee: "100.0000",
      includedKg: "5.000",
      perKgFee: "50.0000",
      riderShareBps: 8000,
      effectiveFrom: AT,
      effectiveTo: null,
      createdAt: AT,
    }
    expect(deliveryFeeConfigurationSchema.safeParse(feeConfig).success).toBe(true)
    expect(
      deliveryFeeConfigurationSchema.safeParse({ ...feeConfig, currency: "USD" }).success,
    ).toBe(false)
    expect(
      deliveryFeeConfigurationSchema.safeParse({ ...feeConfig, riderShareBps: 10001 }).success,
    ).toBe(false)
    expect(
      deliveryFeeConfigurationSchema.safeParse({ ...feeConfig, includedKm: "3.1234" }).success,
    ).toBe(false)
    expect(
      deliveryFeeConfigurationSchema.safeParse({ ...feeConfig, baseFee: "-1.0000" }).success,
    ).toBe(false)

    const commission = {
      id: ID,
      sellerCommissionBps: 0,
      currency: "NGN",
      effectiveFrom: AT,
      effectiveTo: null,
      createdAt: AT,
    }
    expect(sellerCommissionConfigurationSchema.safeParse(commission).success).toBe(true)
    expect(
      sellerCommissionConfigurationSchema.safeParse({ ...commission, sellerCommissionBps: 500 })
        .success,
    ).toBe(true)
    expect(
      sellerCommissionConfigurationSchema.safeParse({ ...commission, sellerCommissionBps: 10001 })
        .success,
    ).toBe(false)
    expect(
      sellerCommissionConfigurationSchema.safeParse({ ...commission, currency: "USD" }).success,
    ).toBe(false)

    const split = {
      itemSubtotal: "10000.0000",
      sellerCommissionBps: 500,
      sellerCommission: "500.0000",
      sellerPayout: "9500.0000",
      deliveryFee: "1000.0000",
      riderShareBps: 8000,
      riderPayout: "800.0000",
      platformDeliveryMargin: "200.0000",
      platformFee: "700.0000",
      buyerPayment: "11000.0000",
      currency: "NGN",
    }
    expect(splitBreakdownSchema.safeParse(split).success).toBe(true)
    expect(splitBreakdownSchema.safeParse({ ...split, currency: "USD" }).success).toBe(false)
    const { sellerPayout: _sellerPayout, ...missing } = split
    expect(splitBreakdownSchema.safeParse(missing).success).toBe(false)
    expect(splitBreakdownSchema.safeParse({ ...split, extra: "1.0000" }).success).toBe(false)
  })

  it("adds stable EP-04 error codes and accepts them in the error envelope", () => {
    for (const code of [
      "GEO_PROVIDER_UNAVAILABLE",
      "DISPATCH_UNAVAILABLE",
      "ASSIGNMENT_ALREADY_ACCEPTED",
      "PAYEE_NOT_ELIGIBLE",
      "CANCELLATION_NOT_PERMITTED",
      "DELIVERY_STOP_OUT_OF_ORDER",
    ]) {
      expect(API_ERROR_CODES).toContain(code)
      expect(
        apiErrorBodySchema.safeParse({ error: { code, message: "Refused." } }).success,
        code,
      ).toBe(true)
    }
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length)
    expect(
      apiErrorBodySchema.safeParse({ error: { code: "NOT_A_REAL_CODE", message: "Nope." } })
        .success,
    ).toBe(false)
  })

  it("aligns market, errand and logistics capability rules with matrix §9.3, D-04-02 and TG-03", () => {
    // market.order.place: activity + KYC floor (threshold evaluated by finance limit at placement)
    const buyer = { ...base, activities: ["market.buy" as const] }
    expect(evaluateCapability({ ...buyer, kycTier: "tier_0" }, "market.order.place")).toEqual({
      allowed: false,
      reason: "KYC_REQUIRED",
    })
    expect(evaluateCapability({ ...buyer, kycTier: "tier_1" }, "market.order.place")).toEqual({
      allowed: true,
    })
    expect(
      evaluateCapability({ ...buyer, kycTier: "tier_1", activities: [] }, "market.order.place"),
    ).toEqual({
      allowed: false,
      reason: "ACTIVITY_INACTIVE",
    })

    // Seller lane gates publish/inventory/fulfil/invoice; drafts allowed before approval
    const sellerBase = { ...base, activities: ["market.sell" as const] }
    expect(
      evaluateCapability({ ...sellerBase, kycTier: "tier_0" }, "market.product.draft"),
    ).toEqual({
      allowed: true,
    })
    for (const capability of [
      "market.product.publish",
      "market.inventory.manage",
      "market.order.fulfil",
      "market.invoice.issue",
    ] as const) {
      expect(evaluateCapability({ ...sellerBase, kycTier: "tier_0" }, capability)).toEqual({
        allowed: false,
        reason: "VERIFICATION_REQUIRED",
      })
      expect(
        evaluateCapability(
          { ...sellerBase, kycTier: "tier_0", verification: { seller: "APPROVED" } },
          capability,
        ),
      ).toEqual({ allowed: true })
    }
    expect(
      evaluateCapability(
        { ...sellerBase, kycTier: "tier_0", verification: { seller: "APPROVED" } },
        "market.earnings.receive",
      ),
    ).toEqual({ allowed: false, reason: "KYC_REQUIRED" })
    expect(
      evaluateCapability(
        { ...sellerBase, kycTier: "tier_1", verification: { seller: "APPROVED" } },
        "market.earnings.receive",
      ),
    ).toEqual({ allowed: true })

    // Errands: activity only per matrix §9.3
    const requester = { ...base, activities: ["errands.request" as const] }
    for (const capability of [
      "errands.request.create",
      "errands.request.cancel",
      "errands.request.track",
    ] as const) {
      expect(evaluateCapability(requester, capability)).toEqual({ allowed: true })
      expect(evaluateCapability({ ...requester, activities: [] }, capability)).toEqual({
        allowed: false,
        reason: "ACTIVITY_INACTIVE",
      })
    }

    // Pool browse remains activity-only per matrix; projection adds server eligibility
    const providerBase = { ...base, activities: ["logistics.provide" as const] }
    expect(CAPABILITY_RULES["logistics.pool.browse"]).toMatchObject({
      activity: "logistics.provide",
    })
    expect(CAPABILITY_RULES["logistics.pool.browse"].verifications).toBeUndefined()
    expect(evaluateCapability(providerBase, "logistics.pool.browse")).toEqual({ allowed: true })

    // Assignment accept: activity + identity + logistics lane + KYC tier_1+ + verified payout destination
    const eligibleProvider: AccessContext = {
      ...providerBase,
      verification: { identity: "APPROVED", logistics: "APPROVED" },
      kycTier: "tier_1",
      payoutAccountBound: true,
    }
    expect(evaluateCapability(eligibleProvider, "logistics.assignment.accept")).toEqual({
      allowed: true,
    })
    expect(CAPABILITY_RULES["logistics.assignment.accept"].requiresPayoutAccount).toBe(true)
    for (const denied of [
      { ...eligibleProvider, activities: [] },
      { ...eligibleProvider, verification: { logistics: "APPROVED" as const } },
      { ...eligibleProvider, verification: { identity: "APPROVED" as const } },
      { ...eligibleProvider, kycTier: "tier_0" as const },
      { ...eligibleProvider, payoutAccountBound: false },
    ]) {
      expect(evaluateCapability(denied, "logistics.assignment.accept").allowed).toBe(false)
    }

    for (const capability of [
      "logistics.delivery.progress",
      "logistics.delivery.complete",
    ] as const) {
      expect(
        evaluateCapability(
          {
            ...providerBase,
            verification: { identity: "APPROVED", logistics: "APPROVED" },
          },
          capability,
        ),
      ).toEqual({ allowed: true })
      expect(
        evaluateCapability(
          { ...providerBase, verification: { logistics: "APPROVED" } },
          capability,
        ),
      ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
    }
    expect(
      evaluateCapability(
        {
          ...providerBase,
          verification: { identity: "APPROVED", logistics: "APPROVED" },
          kycTier: "tier_0",
        },
        "logistics.earnings.receive",
      ),
    ).toEqual({ allowed: false, reason: "KYC_REQUIRED" })
    expect(
      evaluateCapability(
        {
          ...providerBase,
          verification: { identity: "APPROVED", logistics: "APPROVED" },
          kycTier: "tier_1",
        },
        "logistics.earnings.receive",
      ),
    ).toEqual({ allowed: true })
  })

  it("publishes EP-04 contract components in OpenAPI and keeps requests strict", () => {
    const document = buildDocument()
    const schemas = (document.components?.schemas ?? {}) as Record<
      string,
      { additionalProperties?: unknown; enum?: unknown }
    >
    for (const name of [
      "GeoCoordinate",
      "PostalAddress",
      "GeocodingQuery",
      "GeoDistanceQuery",
      "GeoRadiusInput",
      "StaticMapRequest",
      "Store",
      "PublicStore",
      "CreateStoreRequest",
      "UpdateStoreRequest",
      "Product",
      "PublicProduct",
      "ProductMediaUploadRequest",
      "ProductMediaUpload",
      "CreateProductRequest",
      "UpdateProductRequest",
      "Inventory",
      "AdjustInventoryRequest",
      "Cart",
      "CartItem",
      "AddCartItemRequest",
      "UpdateCartItemRequest",
      "CheckoutRequest",
      "CheckoutSummary",
      "PlaceOrderRequest",
      "Order",
      "OrderDetail",
      "OrderItem",
      "OrderListQuery",
      "CancelOrderRequest",
      "OrderInvoice",
      "CommerceRating",
      "CreateCommerceRatingRequest",
      "MerchantAnalyticsQuery",
      "MerchantBestSeller",
      "MerchantOrderStatusCounts",
      "MerchantSalesSummary",
      "ErrandStatus",
      "ErrandRequest",
      "ErrandSummary",
      "CreateErrandRequest",
      "UpdateErrandDraftRequest",
      "SubmitErrandRequest",
      "CancelErrandRequest",
      "ConfirmErrandCompletionRequest",
      "ErrandListQuery",
      "ProviderProfile",
      "UpsertProviderProfileRequest",
      "UpdateProviderAvailabilityRequest",
      "SharedRequestPoolItem",
      "RequestPoolQuery",
      "RequestPoolPage",
      "DispatchCandidateInput",
      "DispatchEligibilityDecision",
      "DispatchResult",
      "Assignment",
      "AcceptAssignmentRequest",
      "CreateDispatchRequest",
      "DispatchBroadcast",
      "AssignmentListQuery",
      "Delivery",
      "DeliveryStop",
      "CompleteDeliveryStopRequest",
      "CompleteDeliveryRequest",
      "ProofOfDeliveryUploadRequest",
      "ProofOfDeliveryEvidence",
      "ProofOfDeliveryView",
      "TrackingEvent",
      "TrackingEventListQuery",
      "RiderCompletedDelivery",
      "RiderPerformanceSummary",
      "SellerCommissionConfiguration",
      "DeliveryFeeConfiguration",
      "SplitBreakdown",
    ]) {
      expect(schemas[name], name).toBeDefined()
    }
    for (const name of [
      "CreateStoreRequest",
      "UpdateStoreRequest",
      "CreateProductRequest",
      "UpdateProductRequest",
      "ProductMediaUploadRequest",
      "AddCartItemRequest",
      "UpdateCartItemRequest",
      "CheckoutRequest",
      "PlaceOrderRequest",
      "CancelOrderRequest",
      "CreateCommerceRatingRequest",
      "CreateErrandRequest",
      "UpdateErrandDraftRequest",
      "SubmitErrandRequest",
      "CancelErrandRequest",
      "ConfirmErrandCompletionRequest",
      "UpsertProviderProfileRequest",
      "UpdateProviderAvailabilityRequest",
      "AcceptAssignmentRequest",
      "CreateDispatchRequest",
      "ProgressDeliveryRequest",
      "CompleteDeliveryStopRequest",
      "CompleteDeliveryRequest",
      "ProofOfDeliveryUploadRequest",
      "GeocodingQuery",
      "GeoDistanceQuery",
      "GeoRadiusInput",
      "StaticMapRequest",
    ]) {
      expect(schemas[name]?.additionalProperties, name).toBe(false)
    }
    for (const name of [
      "ErrandListQuery",
      "OrderListQuery",
      "RequestPoolQuery",
      "AssignmentListQuery",
      "TrackingEventListQuery",
      "RiderPerformanceQuery",
      "MerchantAnalyticsQuery",
    ]) {
      expect(schemas[name]?.additionalProperties, name).toBe(false)
    }
  })
})
