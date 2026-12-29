import { z } from "zod"

import { moneyAmountSchema, ngnCurrencySchema, weightKgSchema } from "./finance.js"
import { postalAddressSchema } from "./geo.js"

/**
 * Local Market (`market`) vocabulary and contracts (EP-04).
 *
 * One vocabulary across the API, worker and clients. States are the approved
 * domain vocabulary; transition rules live in the service layer and database.
 * Requests are strict and never accept a client-supplied party, owner, status,
 * fee, totals, score or eligibility authority.
 */
export const STORE_STATUSES = ["ACTIVE", "SUSPENDED", "CLOSED"] as const

export type StoreStatus = (typeof STORE_STATUSES)[number]

export const PRODUCT_STATUSES = ["DRAFT", "PUBLISHED", "PAUSED", "ARCHIVED"] as const

export type ProductStatus = (typeof PRODUCT_STATUSES)[number]

export const PRODUCT_MEDIA_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const

export type ProductMediaContentType = (typeof PRODUCT_MEDIA_CONTENT_TYPES)[number]

export const PRODUCT_MEDIA_MAX_BYTES = 10 * 1024 * 1024

export const CART_STATUSES = ["ACTIVE", "CHECKED_OUT", "ABANDONED"] as const

export type CartStatus = (typeof CART_STATUSES)[number]

export const CART_MAX_ITEMS = 50
export const CART_ITEM_MAX_QUANTITY = 99

/**
 * Order vocabulary. Cancellation before/after dispatch follows D-04-06; the
 * exact pre/post boundary is G0-10 and is enforced in the service layer, not
 * encoded in this list.
 */
export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
  "DISPUTED",
  "REFUNDED",
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const FULFILMENT_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
  "CANCELLED",
] as const

export type FulfilmentStatus = (typeof FULFILMENT_STATUSES)[number]

export const INVENTORY_ADJUSTMENT_REASONS = [
  "STOCK_RECEIVED",
  "SALE",
  "RESERVATION",
  "RESERVATION_RELEASE",
  "RETURN",
  "CORRECTION",
] as const

export type InventoryAdjustmentReason = (typeof INVENTORY_ADJUSTMENT_REASONS)[number]

/**
 * Transactional outbox vocabulary for seller commerce operations (EP-04-024).
 * Events carry server-owned order/invoice facts only (never delivery address
 * or contact details); notification templates/delivery arrive with EP-04-043.
 */
export const MARKET_OUTBOX_EVENT_TYPES = [
  "market.order_placed",
  "market.order_paid",
  "market.order_accepted",
  "market.order_ready_for_dispatch",
  "market.order_dispatched",
  "market.order_delivered",
  "market.order_completed",
  "market.order_cancelled",
  "market.invoice_issued",
] as const

export type MarketOutboxEventType = (typeof MARKET_OUTBOX_EVENT_TYPES)[number]

export const marketOutboxEventTypeSchema = z.enum(MARKET_OUTBOX_EVENT_TYPES)

export const COMMERCE_RATING_ROLES = ["buyer", "requester", "seller", "rider"] as const

export type CommerceRatingRole = (typeof COMMERCE_RATING_ROLES)[number]

export const COMMERCE_RATING_CONTEXTS = ["order", "errand"] as const

export type CommerceRatingContext = (typeof COMMERCE_RATING_CONTEXTS)[number]

/**
 * D-04-09 (G0-01 decided 2026-12-24) rating vocabulary. A rating is hidden
 * while SUBMITTED, becomes REVEALED when the counterparty pair both submit or
 * the 14-day window closes, and is hidden from aggregates/projections when
 * MODERATED. Outcomes are not edited or deleted.
 */
export const COMMERCE_RATING_STATUSES = ["SUBMITTED", "REVEALED", "MODERATED"] as const

export type CommerceRatingStatus = (typeof COMMERCE_RATING_STATUSES)[number]

export const COMMERCE_RATING_MIN = 1
export const COMMERCE_RATING_MAX = 5
export const COMMERCE_RATING_WINDOW_DAYS = 14
export const COMMERCE_RATING_COMMENT_MAX_LENGTH = 2000
export const COMMERCE_RATING_RESPONSE_MAX_LENGTH = 2000
export const COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH = 1000

/** Transactional outbox events for commerce/errand ratings (EP-04-040). */
export const COMMERCE_RATING_OUTBOX_EVENT_TYPES = [
  "commerce.rating_submitted",
  "commerce.rating_revealed",
  "commerce.rating_response_posted",
  "commerce.rating_moderated",
] as const

export type CommerceRatingOutboxEventType = (typeof COMMERCE_RATING_OUTBOX_EVENT_TYPES)[number]

export const commerceRatingOutboxEventTypeSchema = z.enum(COMMERCE_RATING_OUTBOX_EVENT_TYPES)

export const storeStatusSchema = z.enum(STORE_STATUSES)
export const productStatusSchema = z.enum(PRODUCT_STATUSES)
export const productMediaContentTypeSchema = z.enum(PRODUCT_MEDIA_CONTENT_TYPES)
export const cartStatusSchema = z.enum(CART_STATUSES)
export const orderStatusSchema = z.enum(ORDER_STATUSES)
export const fulfilmentStatusSchema = z.enum(FULFILMENT_STATUSES)
export const inventoryAdjustmentReasonSchema = z.enum(INVENTORY_ADJUSTMENT_REASONS)
export const commerceRatingRoleSchema = z.enum(COMMERCE_RATING_ROLES)
export const commerceRatingContextSchema = z.enum(COMMERCE_RATING_CONTEXTS)
export const commerceRatingStatusSchema = z.enum(COMMERCE_RATING_STATUSES)

// --- Stores -----------------------------------------------------------------

/**
 * Seller-owned store pickup origin used server-side to compute delivery
 * distance. It is never projected on public storefront views or logs and does
 * not carry recipient/contact fields (G0-05 data minimisation).
 */
export const storePickupAddressSchema = z.strictObject({
  addressLine1: z.string().min(3).max(200),
  addressLine2: z.string().min(1).max(200).optional(),
  city: z.string().min(1).max(120),
  state: z.string().min(1).max(120),
  country: z.string().regex(/^[A-Z]{2}$/),
  postalCode: z.string().min(1).max(20).optional(),
})

export type StorePickupAddress = z.infer<typeof storePickupAddressSchema>

export const storeSchema = z.strictObject({
  id: z.string().uuid(),
  ownerAccountId: z.string().uuid(),
  businessId: z.string().uuid().nullable(),
  name: z.string().min(3).max(160),
  description: z.string().max(2000).nullable(),
  categoryId: z.string().uuid().nullable(),
  status: storeStatusSchema,
  pickupAddress: storePickupAddressSchema.nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Store = z.infer<typeof storeSchema>

/** Public storefront projection: no owner/business account or private fields. */
export const publicStoreSchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string().min(3).max(160),
  description: z.string().max(2000).nullable(),
  categoryId: z.string().uuid().nullable(),
})

export type PublicStore = z.infer<typeof publicStoreSchema>

export const createStoreRequest = z.strictObject({
  name: z.string().min(3).max(160),
  description: z.string().max(2000).optional(),
  categoryId: z.string().uuid().optional(),
  businessId: z.string().uuid().optional(),
  pickupAddress: storePickupAddressSchema.optional(),
})

export type CreateStoreRequest = z.infer<typeof createStoreRequest>

export const updateStoreRequest = z.strictObject({
  name: z.string().min(3).max(160).optional(),
  description: z.string().max(2000).nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  pickupAddress: storePickupAddressSchema.optional(),
})

export type UpdateStoreRequest = z.infer<typeof updateStoreRequest>

/** Strict public storefront discovery query. Ranking or paid-placement fields fail. */
export const catalogueStoreQuerySchema = z.strictObject({
  q: z.string().min(1).max(120).optional(),
  categoryId: z.string().uuid().optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type CatalogueStoreQuery = z.infer<typeof catalogueStoreQuerySchema>

// --- Products, taxonomy bindings, media and inventory ----------------------

export const productAttributesSchema = z.record(
  z.string().min(1).max(80),
  z.union([z.string().max(200), z.number(), z.boolean()]),
)

export type ProductAttributes = z.infer<typeof productAttributesSchema>

export const productTaxonomyBindingSchema = z.strictObject({
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().nullable(),
  productTypeId: z.string().uuid().nullable(),
  attributes: productAttributesSchema,
})

export type ProductTaxonomyBinding = z.infer<typeof productTaxonomyBindingSchema>

export const productMediaSchema = z.strictObject({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  mediaKey: z.string().min(1).max(512),
  contentType: productMediaContentTypeSchema,
  sizeBytes: z.number().int().positive().max(PRODUCT_MEDIA_MAX_BYTES),
  position: z.number().int().nonnegative().max(20),
  createdAt: z.string().datetime(),
})

export type ProductMedia = z.infer<typeof productMediaSchema>

export const productMediaUploadRequest = z.strictObject({
  contentType: productMediaContentTypeSchema,
  sizeBytes: z.number().int().min(1).max(PRODUCT_MEDIA_MAX_BYTES),
})

export type ProductMediaUploadRequest = z.infer<typeof productMediaUploadRequest>

/** Pre-signed public-media upload; bucket and key are server-owned. */
export const productMediaUploadSchema = z.strictObject({
  mediaKey: z.string().min(1).max(512),
  bucket: z.literal("public-media"),
  uploadUrl: z.string().min(1),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string().datetime(),
  publicUrl: z.string().min(1).nullable(),
})

export type ProductMediaUpload = z.infer<typeof productMediaUploadSchema>

/** Attach an owned `public-media/products/...` upload key to a product. */
export const addProductMediaRequest = z.strictObject({
  mediaKey: z.string().min(1).max(512),
  position: z.number().int().min(0).max(20).optional(),
})

export type AddProductMediaRequest = z.infer<typeof addProductMediaRequest>

/** Strict public product discovery query. Ranking or placement fields fail. */
export const catalogueProductQuerySchema = z.strictObject({
  q: z.string().min(1).max(120).optional(),
  storeId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  subcategoryId: z.string().uuid().optional(),
  productTypeId: z.string().uuid().optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type CatalogueProductQuery = z.infer<typeof catalogueProductQuerySchema>

export const productSchema = z.strictObject({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  sellerAccountId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().nullable(),
  productTypeId: z.string().uuid().nullable(),
  attributes: productAttributesSchema,
  priceAmount: moneyAmountSchema,
  currency: ngnCurrencySchema,
  weightKg: weightKgSchema,
  sku: z.string().min(1).max(80).nullable(),
  status: productStatusSchema,
  media: z.array(productMediaSchema).max(10),
  publishedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Product = z.infer<typeof productSchema>

/** Public catalogue projection: no owner, internal stock or draft fields. */
export const publicProductSchema = z.strictObject({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().nullable(),
  productTypeId: z.string().uuid().nullable(),
  attributes: productAttributesSchema,
  priceAmount: moneyAmountSchema,
  currency: ngnCurrencySchema,
  mediaKeys: z.array(z.string().min(1).max(512)).max(10),
  inStock: z.boolean(),
  status: productStatusSchema,
  publishedAt: z.string().datetime().nullable(),
})

export type PublicProduct = z.infer<typeof publicProductSchema>

export const createProductRequest = z.strictObject({
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().optional(),
  productTypeId: z.string().uuid().optional(),
  attributes: productAttributesSchema.optional(),
  priceAmount: moneyAmountSchema,
  currency: ngnCurrencySchema,
  weightKg: weightKgSchema,
  sku: z.string().min(1).max(80).optional(),
})

export type CreateProductRequest = z.infer<typeof createProductRequest>

export const updateProductRequest = z.strictObject({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(1).max(4000).optional(),
  categoryId: z.string().uuid().optional(),
  subcategoryId: z.string().uuid().nullable().optional(),
  productTypeId: z.string().uuid().nullable().optional(),
  attributes: productAttributesSchema.optional(),
  priceAmount: moneyAmountSchema.optional(),
  currency: ngnCurrencySchema.optional(),
  weightKg: weightKgSchema.optional(),
  sku: z.string().min(1).max(80).nullable().optional(),
})

export type UpdateProductRequest = z.infer<typeof updateProductRequest>

export const inventorySchema = z.strictObject({
  productId: z.string().uuid(),
  storeId: z.string().uuid(),
  availableQuantity: z.number().int().nonnegative(),
  reservedQuantity: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
})

export type Inventory = z.infer<typeof inventorySchema>

export const adjustInventoryRequest = z.strictObject({
  quantityDelta: z.number().int().min(-1000000).max(1000000),
  reason: inventoryAdjustmentReasonSchema,
})

export type AdjustInventoryRequest = z.infer<typeof adjustInventoryRequest>

// --- Cart and checkout ------------------------------------------------------

export const cartItemSchema = z.strictObject({
  id: z.string().uuid(),
  cartId: z.string().uuid(),
  productId: z.string().uuid(),
  storeId: z.string().uuid(),
  productTitle: z.string().min(3).max(160),
  mediaKey: z.string().min(1).max(512).nullable(),
  unitPriceAmount: moneyAmountSchema,
  quantity: z.number().int().min(1).max(CART_ITEM_MAX_QUANTITY),
  lineSubtotalAmount: moneyAmountSchema,
  currency: ngnCurrencySchema,
})

export type CartItem = z.infer<typeof cartItemSchema>

/**
 * One active cart per buyer. A cart carries a single store (D-04-07: one
 * seller per order); totals are server-derived from current product prices.
 */
export const cartSchema = z.strictObject({
  id: z.string().uuid(),
  buyerAccountId: z.string().uuid(),
  storeId: z.string().uuid().nullable(),
  status: cartStatusSchema,
  items: z.array(cartItemSchema).max(CART_MAX_ITEMS),
  itemSubtotal: moneyAmountSchema,
  currency: ngnCurrencySchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Cart = z.infer<typeof cartSchema>

export const addCartItemRequest = z.strictObject({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(CART_ITEM_MAX_QUANTITY),
})

export type AddCartItemRequest = z.infer<typeof addCartItemRequest>

export const updateCartItemRequest = z.strictObject({
  quantity: z.number().int().min(1).max(CART_ITEM_MAX_QUANTITY),
})

export type UpdateCartItemRequest = z.infer<typeof updateCartItemRequest>

/** Checkout takes only the delivery address; totals are server-derived. */
export const checkoutRequest = z.strictObject({
  deliveryAddress: postalAddressSchema,
})

export type CheckoutRequest = z.infer<typeof checkoutRequest>

/** Server-computed checkout quote from owned prices and effective-dated fees. */
export const checkoutSummarySchema = z.strictObject({
  cartId: z.string().uuid(),
  storeId: z.string().uuid(),
  items: z.array(cartItemSchema).min(1).max(CART_MAX_ITEMS),
  itemSubtotal: moneyAmountSchema,
  deliveryFee: moneyAmountSchema,
  buyerPayment: moneyAmountSchema,
  currency: ngnCurrencySchema,
})

export type CheckoutSummary = z.infer<typeof checkoutSummarySchema>

export const placeOrderRequest = z.strictObject({
  deliveryAddress: postalAddressSchema,
})

export type PlaceOrderRequest = z.infer<typeof placeOrderRequest>

/** Funding takes no client fields: the payment, payer and split are server-owned. */
export const fundOrderRequest = z.strictObject({})

export type FundOrderRequest = z.infer<typeof fundOrderRequest>

/** Buyer confirmation takes no client fields: release authority is server-owned. */
export const confirmOrderRequest = z.strictObject({})

export type ConfirmOrderRequest = z.infer<typeof confirmOrderRequest>

// --- Orders, fulfilment and invoices ----------------------------------------

export const orderItemSchema = z.strictObject({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  productId: z.string().uuid(),
  storeId: z.string().uuid(),
  productTitle: z.string().min(3).max(160),
  sku: z.string().min(1).max(80).nullable(),
  unitPriceAmount: moneyAmountSchema,
  quantity: z.number().int().positive(),
  lineSubtotalAmount: moneyAmountSchema,
  currency: ngnCurrencySchema,
})

export type OrderItem = z.infer<typeof orderItemSchema>

export const orderSchema = z.strictObject({
  id: z.string().uuid(),
  buyerAccountId: z.string().uuid(),
  sellerAccountId: z.string().uuid(),
  storeId: z.string().uuid(),
  riderAccountId: z.string().uuid().nullable(),
  status: orderStatusSchema,
  itemSubtotal: moneyAmountSchema,
  deliveryFee: moneyAmountSchema,
  buyerPayment: moneyAmountSchema,
  currency: ngnCurrencySchema,
  invoiceReference: z.string().min(1).max(64).nullable(),
  placedAt: z.string().datetime(),
  paidAt: z.string().datetime().nullable(),
  acceptedAt: z.string().datetime().nullable(),
  dispatchedAt: z.string().datetime().nullable(),
  deliveredAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Order = z.infer<typeof orderSchema>

/** Participant-only order detail: includes items and the delivery address. */
export const orderDetailSchema = z.strictObject({
  ...orderSchema.shape,
  deliveryAddress: postalAddressSchema,
  items: z.array(orderItemSchema).min(1).max(100),
})

export type OrderDetail = z.infer<typeof orderDetailSchema>

export const orderEventSchema = z.strictObject({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  status: orderStatusSchema,
  summary: z.string().min(1).max(500),
  occurredAt: z.string().datetime(),
})

export type OrderEvent = z.infer<typeof orderEventSchema>

export const orderListQuerySchema = z.strictObject({
  status: orderStatusSchema.optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type OrderListQuery = z.infer<typeof orderListQuerySchema>

/** Cancellation carries only a reason; refunds are server-computed. */
export const cancelOrderRequest = z.strictObject({
  reason: z.string().min(3).max(1000),
})

export type CancelOrderRequest = z.infer<typeof cancelOrderRequest>

export const orderInvoiceSchema = z.strictObject({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  storeId: z.string().uuid(),
  sellerAccountId: z.string().uuid(),
  reference: z.string().min(3).max(64),
  currency: ngnCurrencySchema,
  itemSubtotal: moneyAmountSchema,
  deliveryFee: moneyAmountSchema,
  buyerPayment: moneyAmountSchema,
  issuedAt: z.string().datetime(),
})

export type OrderInvoice = z.infer<typeof orderInvoiceSchema>

/** Seller-side fulfilment record for an order (EP-04-024). */
export const fulfilmentSchema = z.strictObject({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  storeId: z.string().uuid(),
  status: fulfilmentStatusSchema,
  acceptedAt: z.string().datetime().nullable(),
  readyForDispatchAt: z.string().datetime().nullable(),
  dispatchedAt: z.string().datetime().nullable(),
  deliveredAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Fulfilment = z.infer<typeof fulfilmentSchema>

/**
 * Seller-participant order detail: the order snapshot, items, participant
 * delivery address, current fulfilment and issued invoice (if any). Only the
 * owning seller may read it; addresses/contacts never appear in lists, audit
 * or outbox payloads.
 */
export const sellerOrderDetailSchema = z.strictObject({
  ...orderDetailSchema.shape,
  fulfilment: fulfilmentSchema.nullable(),
  invoice: orderInvoiceSchema.nullable(),
})

export type SellerOrderDetail = z.infer<typeof sellerOrderDetailSchema>

/** Strict empty body for seller accept/mark-ready/invoice-issue actions. */
export const sellerOrderActionRequest = z.strictObject({})

export type SellerOrderActionRequest = z.infer<typeof sellerOrderActionRequest>

// --- Ratings (D-04-09, decided 2026-12-24) ---------------------------------

export const commerceRatingSchema = z.strictObject({
  id: z.string().uuid(),
  contextType: commerceRatingContextSchema,
  contextId: z.string().uuid(),
  raterAccountId: z.string().uuid(),
  raterRole: commerceRatingRoleSchema,
  targetAccountId: z.string().uuid(),
  targetRole: commerceRatingRoleSchema,
  /** D-04-09: integer rating 1–5 (matches the prototype's 5-star display). */
  rating: z.number().int().min(COMMERCE_RATING_MIN).max(COMMERCE_RATING_MAX),
  comment: z.string().max(COMMERCE_RATING_COMMENT_MAX_LENGTH).nullable(),
  status: commerceRatingStatusSchema,
  createdAt: z.string().datetime(),
  revealedAt: z.string().datetime().nullable(),
  moderatedAt: z.string().datetime().nullable(),
  moderationReason: z.string().max(COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH).nullable(),
})

export type CommerceRating = z.infer<typeof commerceRatingSchema>

/** One immutable response by the reviewed party to a revealed rating (D-04-09). */
export const commerceRatingResponseSchema = z.strictObject({
  id: z.string().uuid(),
  ratingId: z.string().uuid(),
  responderAccountId: z.string().uuid(),
  body: z.string().min(1).max(COMMERCE_RATING_RESPONSE_MAX_LENGTH),
  createdAt: z.string().datetime(),
})

export type CommerceRatingResponse = z.infer<typeof commerceRatingResponseSchema>

export const commerceRatingDetailSchema = z.strictObject({
  ...commerceRatingSchema.shape,
  response: commerceRatingResponseSchema.nullable(),
})

export type CommerceRatingDetail = z.infer<typeof commerceRatingDetailSchema>

/**
 * Participant view of one order/errand's double-blind rating state. Own
 * ratings are shown in `myRatings`; counterparty ratings about the caller are
 * shown only once REVEALED (and never while hidden or moderated).
 */
export const commerceRatingsViewSchema = z.strictObject({
  contextType: commerceRatingContextSchema,
  contextId: z.string().uuid(),
  contextStatus: z.string().min(1).max(40),
  completedAt: z.string().datetime().nullable(),
  ratingWindowClosesAt: z.string().datetime().nullable(),
  windowOpen: z.boolean(),
  canSubmit: z.boolean(),
  availableTargetRoles: z.array(commerceRatingRoleSchema).max(4),
  myRatings: z.array(commerceRatingDetailSchema).max(4),
  receivedRatings: z.array(commerceRatingDetailSchema).max(4),
})

export type CommerceRatingsView = z.infer<typeof commerceRatingsViewSchema>

export const createCommerceRatingRequest = z.strictObject({
  targetRole: commerceRatingRoleSchema,
  rating: z.number().int().min(COMMERCE_RATING_MIN).max(COMMERCE_RATING_MAX),
  comment: z.string().max(COMMERCE_RATING_COMMENT_MAX_LENGTH).optional(),
})

export type CreateCommerceRatingRequest = z.infer<typeof createCommerceRatingRequest>

export const createCommerceRatingResponseRequest = z.strictObject({
  body: z.string().min(1).max(COMMERCE_RATING_RESPONSE_MAX_LENGTH),
})

export type CreateCommerceRatingResponseRequest = z.infer<
  typeof createCommerceRatingResponseRequest
>

export const moderateCommerceRatingRequest = z.strictObject({
  reason: z.string().min(1).max(COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH),
})

export type ModerateCommerceRatingRequest = z.infer<typeof moderateCommerceRatingRequest>

/** Server-computed aggregate over revealed, non-moderated ratings only. */
export const commerceRatingAggregateSchema = z.strictObject({
  ratingCount: z.number().int().nonnegative(),
  ratingAverage: z.number().min(COMMERCE_RATING_MIN).max(COMMERCE_RATING_MAX).nullable(),
})

export type CommerceRatingAggregate = z.infer<typeof commerceRatingAggregateSchema>

export const marketRatingSummarySchema = z.strictObject({
  accountId: z.string().uuid(),
  asSeller: commerceRatingAggregateSchema,
  asRider: commerceRatingAggregateSchema,
  asBuyer: commerceRatingAggregateSchema,
})

export type MarketRatingSummary = z.infer<typeof marketRatingSummarySchema>

export const errandRatingSummarySchema = z.strictObject({
  accountId: z.string().uuid(),
  asRequester: commerceRatingAggregateSchema,
  asRider: commerceRatingAggregateSchema,
})

export type ErrandRatingSummary = z.infer<typeof errandRatingSummarySchema>

// --- Merchant analytics -----------------------------------------------------

export const merchantAnalyticsQuerySchema = z.strictObject({
  from: z.string().datetime(),
  to: z.string().datetime(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type MerchantAnalyticsQuery = z.infer<typeof merchantAnalyticsQuerySchema>

/**
 * Best-seller row across reportable orders in the period. `grossSales` is the
 * original immutable order-item snapshot line subtotal (pre-refund), so it can
 * exceed the realized summary gross for partially refunded orders.
 */
export const merchantBestSellerSchema = z.strictObject({
  productId: z.string().uuid(),
  title: z.string().min(1).max(160),
  unitsSold: z.number().int().nonnegative(),
  grossSales: moneyAmountSchema,
})

export type MerchantBestSeller = z.infer<typeof merchantBestSellerSchema>

/** Per-status counts for orders placed in the requested period for the caller's store. */
export const merchantOrderStatusCountsSchema = z.strictObject({
  PENDING_PAYMENT: z.number().int().nonnegative(),
  PAID: z.number().int().nonnegative(),
  ACCEPTED: z.number().int().nonnegative(),
  READY_FOR_DISPATCH: z.number().int().nonnegative(),
  DISPATCHED: z.number().int().nonnegative(),
  DELIVERED: z.number().int().nonnegative(),
  COMPLETED: z.number().int().nonnegative(),
  CANCELLED: z.number().int().nonnegative(),
  DISPUTED: z.number().int().nonnegative(),
  REFUNDED: z.number().int().nonnegative(),
})

export type MerchantOrderStatusCounts = z.infer<typeof merchantOrderStatusCountsSchema>

/**
 * Server-derived merchant sales summary from reportable (`released` or
 * dual-control `partially_refunded`) order settlements windowed by `released_at`
 * and placed order records. Financial metrics use the realized net-of-refund
 * basis and are ledger-reconciled: `grossSales` is the released item subtotal or
 * the partially refunded `seller_payout + seller_commission`, `sellerFees` is
 * the recorded seller commission (zero for a partial outcome), and `netPayout`
 * is the recorded seller payout matching release-entry wallet debits, so
 * `grossSales - sellerFees = netPayout`. Best-seller `grossSales` remains the
 * immutable original order-item snapshot line subtotal for reportable orders
 * and can exceed the realized summary gross after a partial refund. The
 * best-seller page is newest-period, deterministic units/gross/product-id
 * descending/ascending with an opaque keyset cursor.
 */
export const merchantSalesSummarySchema = z.strictObject({
  storeId: z.string().uuid(),
  from: z.string().datetime(),
  to: z.string().datetime(),
  currency: ngnCurrencySchema,
  orderCount: z.number().int().nonnegative(),
  orderStatusCounts: merchantOrderStatusCountsSchema,
  grossSales: moneyAmountSchema,
  sellerFees: moneyAmountSchema,
  netPayout: moneyAmountSchema,
  bestSellers: z.array(merchantBestSellerSchema).max(100),
  nextCursor: z.string().min(1).max(1024).nullable(),
})

export type MerchantSalesSummary = z.infer<typeof merchantSalesSummarySchema>

export function isProductStatus(value: string): value is ProductStatus {
  return (PRODUCT_STATUSES as readonly string[]).includes(value)
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value)
}
