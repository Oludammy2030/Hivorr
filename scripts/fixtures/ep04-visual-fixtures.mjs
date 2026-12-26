/**
 * Deterministic EP-04 visual/interaction fixtures (EP-04-054).
 *
 * All identities, timestamps, amounts, dispute references, signed-URL hosts
 * and confirmation-code values are synthetic and fixed. The slice harness
 * serves these through the real shells, components, generated client and
 * formatters so every EP-04 screen/state captures bit-identically.
 */
export const EP04_IDS = {
  buyerAccount: "11111111-1111-4111-8111-111111111111",
  sellerAccount: "33333333-3333-4333-8333-333333333333",
  riderAccount: "44444444-4444-4444-8444-444444444444",
  store: "01900000-0000-7000-8000-000000000101",
  business: "01900000-0000-7000-8000-000000000102",
  product: "01900000-0000-7000-8000-000000000111",
  orderDelivered: "01900000-0000-7000-8000-000000000141",
  orderCompleted: "01900000-0000-7000-8000-000000000142",
  draftErrand: "01900000-0000-7000-8000-00000000e101",
  activeErrand: "01900000-0000-7000-8000-00000000e102",
  completedErrand: "01900000-0000-7000-8000-00000000e103",
  activeAssignment: "01900000-0000-7000-8000-00000000a201",
  historyAssignment: "01900000-0000-7000-8000-00000000a202",
  activeDelivery: "01900000-0000-7000-8000-00000000d201",
  historyDelivery: "01900000-0000-7000-8000-00000000d202",
  errandDelivery: "01900000-0000-7000-8000-00000000d203",
  dispute: "01900000-0000-7000-8000-00000000b201",
  disputeCase: "01900000-0000-7000-8000-00000000b202",
  evidenceClean: "01900000-0000-7000-8000-00000000b203",
  evidencePending: "01900000-0000-7000-8000-00000000b204",
  ratingHidden: "01900000-0000-7000-8000-00000000b301",
  ratingReceived: "01900000-0000-7000-8000-00000000b302",
  ratingErrandReceived: "01900000-0000-7000-8000-00000000b303",
  proofEvidence: "01900000-0000-7000-8000-00000000f201",
  trackingOrder1: "01900000-0000-7000-8000-00000000c301",
  trackingOrder2: "01900000-0000-7000-8000-00000000c302",
  trackingErrand1: "01900000-0000-7000-8000-00000000c303",
  trackingDeliveredLast: "01900000-0000-7000-8000-00000000c313",
  recipientConfirmationCode: "482913",
}

const BUYER = EP04_IDS.buyerAccount
const USER = "22222222-2222-4222-8222-222222222222"
const SELLER = EP04_IDS.sellerAccount
const RIDER = EP04_IDS.riderAccount
const STORE = EP04_IDS.store
const BUSINESS = EP04_IDS.business
const PRODUCT = EP04_IDS.product
const CATEGORY = "01900000-0000-7000-8000-000000000121"
const SUBCATEGORY = "01900000-0000-7000-8000-000000000122"
const PRODUCT_TYPE = "01900000-0000-7000-8000-000000000123"
const ATTRIBUTE = "01900000-0000-7000-8000-000000000124"
const CART = "01900000-0000-7000-8000-000000000131"
const CART_ITEM = "01900000-0000-7000-8000-000000000132"
const ORDER_DELIVERED = EP04_IDS.orderDelivered
const ORDER_COMPLETED = EP04_IDS.orderCompleted
const ORDER_ITEM_ONE = "01900000-0000-7000-8000-000000000151"
const SETTLEMENT_DELIVERED = "01900000-0000-7000-8000-000000000171"
const SETTLEMENT_COMPLETED = "01900000-0000-7000-8000-000000000172"
const ERP_SETTLEMENT_ACTIVE = "01900000-0000-7000-8000-00000000e201"
const ERP_SETTLEMENT_COMPLETED = "01900000-0000-7000-8000-00000000e202"
const PAYOUT_ACCOUNT = "01900000-0000-7000-8000-000000000181"
const INVOICE_COMPLETED = "01900000-0000-7000-8000-000000000191"
const INVOICE_DELIVERED = "01900000-0000-7000-8000-000000000192"
const DRAFT_ERRAND = EP04_IDS.draftErrand
const ACTIVE_ERRAND = EP04_IDS.activeErrand
const COMPLETED_ERRAND = EP04_IDS.completedErrand
const ASSIGNMENT_ACTIVE = EP04_IDS.activeAssignment
const ASSIGNMENT_HISTORY = EP04_IDS.historyAssignment
const DELIVERY_ACTIVE = EP04_IDS.activeDelivery
const DELIVERY_HISTORY = EP04_IDS.historyDelivery
const DELIVERY_ERRAND = EP04_IDS.errandDelivery
const DISPUTE = EP04_IDS.dispute
const CASE = EP04_IDS.disputeCase
const EVIDENCE_CLEAN = EP04_IDS.evidenceClean
const EVIDENCE_PENDING = EP04_IDS.evidencePending
const RATING_HIDDEN = EP04_IDS.ratingHidden
const RATING_RECEIVED = EP04_IDS.ratingReceived
const RATING_ERRAND = EP04_IDS.ratingErrandReceived
const PROOF = EP04_IDS.proofEvidence
const POOL_DELIVERY = "01900000-0000-7000-8000-00000000c201"
const POOL_ERRAND = "01900000-0000-7000-8000-00000000c202"
const HEARTBEAT_EXPIRY = "2026-12-24T10:30:00.000Z"
const SIGNED_LINK_EXPIRY = "2099-01-01T00:00:00.000Z"
const AT = "2026-12-24T10:00:00.000Z"
const LATER = "2026-12-24T10:10:00.000Z"
const EARLIER = "2026-12-20T10:00:00.000Z"
const SHA_A = "a".repeat(64)
const SHA_B = "b".repeat(64)

const ALL_ACTIVITIES = [
  "market.buy",
  "services.hire",
  "errands.request",
  "market.sell",
  "services.offer",
  "logistics.provide",
]

const CAPABILITIES = {
  buyer: [
    "session.read",
    "profile.read.self",
    "market.catalog.browse",
    "market.cart.manage",
    "market.order.place",
    "market.order.cancel",
    "market.order.dispute",
    "wallet.read",
    "messaging.thread.read",
    "messaging.message.send",
    "notification.read",
  ],
  errand: [
    "session.read",
    "profile.read.self",
    "errands.request.create",
    "errands.request.cancel",
    "errands.request.track",
    "wallet.read",
    "messaging.thread.read",
    "messaging.message.send",
    "notification.read",
  ],
  seller: [
    "session.read",
    "profile.read.self",
    "market.product.draft",
    "market.product.publish",
    "market.inventory.manage",
    "market.order.fulfil",
    "market.order.dispute",
    "market.invoice.issue",
    "market.earnings.receive",
    "wallet.read",
    "wallet.withdraw",
    "messaging.thread.read",
    "messaging.message.send",
    "notification.read",
  ],
  rider: [
    "session.read",
    "profile.read.self",
    "logistics.pool.browse",
    "logistics.assignment.accept",
    "logistics.delivery.progress",
    "logistics.delivery.complete",
    "logistics.earnings.receive",
    "wallet.read",
    "wallet.withdraw",
    "messaging.thread.read",
    "messaging.message.send",
    "notification.read",
  ],
}

function sessionFor(mode) {
  const role = mode === "errand" ? "errand" : mode
  const accountId = role === "seller" ? SELLER : role === "rider" ? RIDER : BUYER
  const email = `${role}@example.test`
  const displayName =
    role === "seller" ? "Zuri Craft House" : role === "rider" ? "Kemi Adisa" : "Amara Diallo"
  const activeActivity =
    role === "seller"
      ? "market.sell"
      : role === "rider"
        ? "logistics.provide"
        : role === "errand"
          ? "errands.request"
          : "market.buy"
  return {
    sessionId: `session-${role}`,
    accountId,
    userId: USER,
    email,
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-25T10:00:00.000Z",
    idleExpiresAt: "2026-12-24T22:00:00.000Z",
    account: { id: accountId, email, displayName, status: "active" },
    activities: [{ id: activeActivity, state: "ACTIVE" }],
    capabilities: CAPABILITIES[role] ?? CAPABILITIES.buyer,
    kycTier: "tier_1",
  }
}

const balances = [
  {
    currency: "NGN",
    total: "125000.0000",
    available: "120000.0000",
    pending: "5000.0000",
    withdrawable: "100000.0000",
  },
]

function payoutAccounts(mode) {
  const name =
    mode === "seller" ? "Zuri Craft House" : mode === "rider" ? "Kemi Adisa" : "Amara Diallo"
  return [
    {
      id: PAYOUT_ACCOUNT,
      bankCode: "058",
      bankName: "GTBank",
      accountName: name,
      accountNumberMasked: "******4182",
      state: "verified",
      boundAt: AT,
      createdAt: AT,
    },
  ]
}

function statement(mode) {
  const prefix = mode === "errand" ? "HESC" : "HSBC"
  const activityId = mode === "errand" ? "errands.request" : "market.buy"
  return [
    {
      postingId: "01900000-0000-7000-8000-000000000201",
      entryId: "01900000-0000-7000-8000-000000000202",
      reference: `${prefix}-001`,
      entryKind: "escrow_hold",
      currency: "NGN",
      direction: "debit",
      amount: mode === "errand" ? "700.0000" : "21000.0000",
      signedAmount: mode === "errand" ? "-700.0000" : "-21000.0000",
      activityId,
      occurredAt: AT,
    },
  ]
}

const taxonomy = {
  nodes: [
    {
      id: CATEGORY,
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
      id: SUBCATEGORY,
      taxonomy: "product",
      level: "subcategory",
      parentId: CATEGORY,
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
      id: PRODUCT_TYPE,
      taxonomy: "product",
      level: "product_type",
      parentId: SUBCATEGORY,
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
      id: ATTRIBUTE,
      nodeId: PRODUCT_TYPE,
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

const publicStore = {
  id: STORE,
  name: "Zuri Craft House",
  description: "Handmade pieces from local artisans",
  categoryId: CATEGORY,
}

const product = {
  id: PRODUCT,
  storeId: STORE,
  sellerAccountId: SELLER,
  title: "Handwoven Market Tote",
  description: "A durable everyday tote handwoven by local artisans.",
  categoryId: CATEGORY,
  subcategoryId: SUBCATEGORY,
  productTypeId: PRODUCT_TYPE,
  attributes: { material: "Cotton" },
  priceAmount: "18500.0000",
  currency: "NGN",
  weightKg: "0.500",
  sku: "ZC-TOTE-01",
  status: "PUBLISHED",
  media: [
    {
      id: "01900000-0000-7000-8000-000000000112",
      productId: PRODUCT,
      mediaKey: `public-media/products/${PRODUCT}/tote.jpg`,
      contentType: "image/jpeg",
      sizeBytes: 1200,
      position: 0,
      createdAt: AT,
    },
  ],
  publishedAt: AT,
  createdAt: AT,
  updatedAt: AT,
}

const publicProduct = {
  id: PRODUCT,
  storeId: STORE,
  title: product.title,
  description: product.description,
  categoryId: CATEGORY,
  subcategoryId: SUBCATEGORY,
  productTypeId: PRODUCT_TYPE,
  attributes: { Material: "Cotton" },
  priceAmount: "18500.0000",
  currency: "NGN",
  mediaKeys: [`public-media/products/${PRODUCT}/tote.jpg`],
  inStock: true,
  status: "PUBLISHED",
  publishedAt: AT,
}

const cart = {
  id: CART,
  buyerAccountId: BUYER,
  storeId: STORE,
  status: "ACTIVE",
  items: [
    {
      id: CART_ITEM,
      cartId: CART,
      productId: PRODUCT,
      storeId: STORE,
      productTitle: "Handwoven Market Tote",
      mediaKey: `public-media/products/${PRODUCT}/tote.jpg`,
      unitPriceAmount: "18500.0000",
      quantity: 2,
      lineSubtotalAmount: "37000.0000",
      currency: "NGN",
    },
  ],
  itemSubtotal: "37000.0000",
  currency: "NGN",
  createdAt: AT,
  updatedAt: AT,
}

const checkoutSummary = {
  cartId: CART,
  storeId: STORE,
  items: cart.items,
  itemSubtotal: "37000.0000",
  deliveryFee: "2500.0000",
  buyerPayment: "39500.0000",
  currency: "NGN",
}

function order(overrides = {}) {
  return {
    id: ORDER_DELIVERED,
    buyerAccountId: BUYER,
    sellerAccountId: SELLER,
    storeId: STORE,
    riderAccountId: RIDER,
    status: "DELIVERED",
    itemSubtotal: "37000.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "39500.0000",
    currency: "NGN",
    invoiceReference: "INV-20481",
    placedAt: AT,
    paidAt: AT,
    acceptedAt: AT,
    dispatchedAt: AT,
    deliveredAt: AT,
    completedAt: null,
    cancelledAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

const orderDelivered = order()
const orderCompleted = order({
  id: ORDER_COMPLETED,
  status: "COMPLETED",
  invoiceReference: "INV-20482",
  placedAt: EARLIER,
  paidAt: EARLIER,
  acceptedAt: EARLIER,
  dispatchedAt: EARLIER,
  deliveredAt: EARLIER,
  completedAt: EARLIER,
  createdAt: EARLIER,
  updatedAt: EARLIER,
})

const deliveryAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "14 Admiralty Way",
  addressLine2: "Flat 3",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  postalCode: "106104",
}

function orderDetail(base) {
  return {
    ...base,
    deliveryAddress,
    items: [
      {
        id: ORDER_ITEM_ONE,
        orderId: base.id,
        productId: PRODUCT,
        storeId: STORE,
        productTitle: "Handwoven Market Tote",
        sku: "ZC-TOTE-01",
        unitPriceAmount: "18500.0000",
        quantity: 2,
        lineSubtotalAmount: "37000.0000",
        currency: "NGN",
      },
    ],
  }
}

const fulfilment = {
  id: "01900000-0000-7000-8000-000000000153",
  orderId: ORDER_COMPLETED,
  storeId: STORE,
  status: "DELIVERED",
  acceptedAt: EARLIER,
  readyForDispatchAt: EARLIER,
  dispatchedAt: EARLIER,
  deliveredAt: EARLIER,
  cancelledAt: null,
  createdAt: EARLIER,
  updatedAt: EARLIER,
}

const invoiceCompleted = {
  id: INVOICE_COMPLETED,
  orderId: ORDER_COMPLETED,
  storeId: STORE,
  sellerAccountId: SELLER,
  reference: "INV-20482",
  currency: "NGN",
  itemSubtotal: "37000.0000",
  deliveryFee: "2500.0000",
  buyerPayment: "39500.0000",
  issuedAt: EARLIER,
}

const invoiceDelivered = {
  ...invoiceCompleted,
  id: INVOICE_DELIVERED,
  orderId: ORDER_DELIVERED,
  reference: "INV-20481",
  issuedAt: AT,
}

function sellerOrderDetail(base) {
  const detail = orderDetail(base)
  return {
    ...detail,
    fulfilment: {
      ...fulfilment,
      orderId: base.id,
      status: base.status === "COMPLETED" ? "DELIVERED" : "DISPATCHED",
    },
    invoice: base.id === ORDER_COMPLETED ? invoiceCompleted : invoiceDelivered,
  }
}

function orderEvents(base) {
  const statuses =
    base.id === ORDER_COMPLETED
      ? [
          ["PENDING_PAYMENT", "Order placed"],
          ["PAID", "Order paid"],
          ["ACCEPTED", "Order accepted"],
          ["READY_FOR_DISPATCH", "Order ready for dispatch"],
          ["DISPATCHED", "Order dispatched"],
          ["DELIVERED", "Order delivered"],
          ["COMPLETED", "Order completed"],
        ]
      : [
          ["PENDING_PAYMENT", "Order placed"],
          ["PAID", "Order paid"],
          ["DISPATCHED", "Order dispatched"],
          ["DELIVERED", "Order delivered"],
        ]
  return statuses.map(([status, summary], index) => ({
    id: `01900000-0000-7000-8000-0000000003${String(index + 1).padStart(2, "0")}`,
    orderId: base.id,
    status,
    summary,
    occurredAt: index === 0 ? base.placedAt : AT,
  }))
}

function settlementFor(base) {
  if (base.id === ORDER_COMPLETED) {
    return {
      id: SETTLEMENT_COMPLETED,
      activityId: "market.buy",
      activityRef: ORDER_COMPLETED,
      escrowId: "01900000-0000-7000-8000-000000000173",
      escrowState: "released",
      status: "released",
      currency: "NGN",
      itemSubtotal: "37000.0000",
      deliveryFee: "2500.0000",
      buyerPayment: "39500.0000",
      escrowIn: "39500.0000",
      held: "0.0000",
      released: "39500.0000",
      refunded: "0.0000",
      sellerCommissionBps: 500,
      sellerCommission: "185.0000",
      sellerPayout: "36815.0000",
      riderShareBps: 2000,
      riderPayout: "500.0000",
      platformDeliveryMargin: "2000.0000",
      platformFee: "185.0000",
      releaseTrigger: "CONFIRMED",
      fundedAt: EARLIER,
      releasedAt: EARLIER,
      fundingEntryId: "01900000-0000-7000-8000-000000000174",
      releaseEntryId: "01900000-0000-7000-8000-000000000175",
    }
  }
  return {
    id: SETTLEMENT_DELIVERED,
    activityId: "market.buy",
    activityRef: ORDER_DELIVERED,
    escrowId: "01900000-0000-7000-8000-000000000176",
    escrowState: "held",
    status: "funded",
    currency: "NGN",
    itemSubtotal: "37000.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "39500.0000",
    escrowIn: "39500.0000",
    held: "39500.0000",
    released: "0.0000",
    refunded: "0.0000",
    sellerCommissionBps: 500,
    sellerCommission: "185.0000",
    sellerPayout: "36815.0000",
    riderShareBps: 2000,
    riderPayout: "500.0000",
    platformDeliveryMargin: "2000.0000",
    platformFee: "185.0000",
    releaseTrigger: null,
    fundedAt: AT,
    releasedAt: null,
    fundingEntryId: "01900000-0000-7000-8000-000000000177",
    releaseEntryId: null,
  }
}

const merchantAnalytics = {
  storeId: STORE,
  from: "2026-11-24T10:00:00.000Z",
  to: AT,
  currency: "NGN",
  orderCount: 3,
  orderStatusCounts: {
    PENDING_PAYMENT: 0,
    PAID: 0,
    ACCEPTED: 0,
    READY_FOR_DISPATCH: 0,
    DISPATCHED: 0,
    DELIVERED: 1,
    COMPLETED: 2,
    CANCELLED: 0,
    DISPUTED: 0,
    REFUNDED: 0,
  },
  grossSales: "284000.0000",
  sellerFees: "14200.0000",
  netPayout: "269800.0000",
  bestSellers: [
    {
      productId: PRODUCT,
      title: "Handwoven Market Tote",
      unitsSold: 18,
      grossSales: "333000.0000",
    },
  ],
  nextCursor: null,
}

const sellerEarnings = {
  summary: { currency: "NGN", gross: "20000.0000", fee: "1000.0000", net: "19000.0000" },
  entries: [
    {
      settlementId: SETTLEMENT_COMPLETED,
      orderId: ORDER_COMPLETED,
      ledgerEntryId: "01900000-0000-7000-8000-000000000411",
      currency: "NGN",
      itemSubtotal: "20000.0000",
      sellerCommissionBps: 500,
      sellerCommission: "1000.0000",
      sellerPayout: "19000.0000",
      releaseTrigger: "CONFIRMED",
      releasedAt: EARLIER,
    },
  ],
}

const sellerEligibility = {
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
}

function errandSummaries() {
  return [
    {
      id: ACTIVE_ERRAND,
      title: "Prescription collection",
      status: "IN_PROGRESS",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "1.500",
      quotedFeeAmount: "700.0000",
      currency: "NGN",
      createdAt: AT,
      updatedAt: LATER,
    },
    {
      id: DRAFT_ERRAND,
      title: "Weekend market pickup",
      status: "DRAFT",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "2.000",
      quotedFeeAmount: null,
      currency: "NGN",
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: COMPLETED_ERRAND,
      title: "Document delivery",
      status: "COMPLETED",
      pickupArea: "Ikeja, Lagos",
      dropoffArea: "Victoria Island, Lagos",
      weightKg: "0.500",
      quotedFeeAmount: "900.0000",
      currency: "NGN",
      createdAt: EARLIER,
      updatedAt: EARLIER,
    },
  ]
}

const pickupAddress = {
  recipientName: "MedPlus Pharmacy",
  phone: "+2348000000001",
  addressLine1: "12 Admiralty Way",
  addressLine2: "Lekki Phase 1",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  postalCode: "106104",
}

const dropoffAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "14 Admiralty Way",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

function errandRequest(status, id) {
  const quote =
    status === "DRAFT"
      ? {
          quotedFeeAmount: null,
          distanceKm: null,
          quotedRiderPayout: null,
          assignedProviderAccountId: null,
          submittedAt: null,
          completedAt: null,
        }
      : {
          quotedFeeAmount: "700.0000",
          distanceKm: "5.000",
          quotedRiderPayout: "560.0000",
          assignedProviderAccountId: RIDER,
          submittedAt: AT,
          completedAt: status === "COMPLETED" ? EARLIER : null,
        }
  return {
    id,
    requesterAccountId: BUYER,
    title:
      id === DRAFT_ERRAND
        ? "Weekend market pickup"
        : id === COMPLETED_ERRAND
          ? "Document delivery"
          : "Prescription collection",
    description: "Collect a prepared prescription using reference RX-1844.",
    pickupAddress,
    dropoffAddress,
    weightKg: "1.500",
    status,
    currency: "NGN",
    createdAt: status === "COMPLETED" ? EARLIER : AT,
    updatedAt: status === "COMPLETED" ? EARLIER : AT,
    refundRoute: null,
    cancelledAt: null,
    ...quote,
  }
}

const draftReview = {
  errandId: DRAFT_ERRAND,
  status: "DRAFT",
  title: "Weekend market pickup",
  pickupArea: "Lagos, Lagos",
  dropoffArea: "Lagos, Lagos",
  weightKg: "2.000",
  distanceKm: "5.000",
  quotedFeeAmount: "700.0000",
  quotedRiderPayout: "560.0000",
  currency: "NGN",
}

function errandLifecycle(id) {
  const completed = id === COMPLETED_ERRAND
  const errandId = completed ? COMPLETED_ERRAND : ACTIVE_ERRAND
  return {
    errandId,
    status: completed ? "COMPLETED" : "IN_PROGRESS",
    title: completed ? "Document delivery" : "Prescription collection",
    pickupArea: completed ? "Ikeja, Lagos" : "Lagos, Lagos",
    dropoffArea: completed ? "Victoria Island, Lagos" : "Lagos, Lagos",
    weightKg: completed ? "0.500" : "1.500",
    distanceKm: "5.000",
    quotedFeeAmount: completed ? "900.0000" : "700.0000",
    quotedRiderPayout: completed ? "720.0000" : "560.0000",
    currency: "NGN",
    refundRoute: null,
    submittedAt: completed ? EARLIER : AT,
    deliveredAt: completed ? EARLIER : null,
    confirmedAt: completed ? EARLIER : null,
    completedAt: completed ? EARLIER : null,
    cancelledAt: null,
    createdAt: completed ? EARLIER : AT,
    updatedAt: completed ? EARLIER : LATER,
    releaseEligibility: completed
      ? { eligible: true, reasonCode: "CONFIRMED", autoReleaseAt: null }
      : { eligible: false, reasonCode: "AWAITING_COMPLETION", autoReleaseAt: null },
    events: completed
      ? [
          {
            id: "01900000-0000-7000-8000-00000000e301",
            errandId,
            status: "SUBMITTED",
            summary: "Errand submitted to the shared request pool",
            occurredAt: EARLIER,
          },
          {
            id: "01900000-0000-7000-8000-00000000e302",
            errandId,
            status: "COMPLETED",
            summary: "Errand completed",
            occurredAt: EARLIER,
          },
        ]
      : [
          {
            id: "01900000-0000-7000-8000-00000000e301",
            errandId,
            status: "SUBMITTED",
            summary: "Errand submitted to the shared request pool",
            occurredAt: AT,
          },
          {
            id: "01900000-0000-7000-8000-00000000e302",
            errandId,
            status: "ASSIGNED",
            summary: "Provider assigned by the server",
            occurredAt: LATER,
          },
          {
            id: "01900000-0000-7000-8000-00000000e303",
            errandId,
            status: "IN_PROGRESS",
            summary: "Provider started the errand",
            occurredAt: LATER,
          },
        ],
  }
}

function errandSettlement(id) {
  const completed = id === COMPLETED_ERRAND
  return {
    id: completed ? ERP_SETTLEMENT_COMPLETED : ERP_SETTLEMENT_ACTIVE,
    activityId: "errands.request",
    activityRef: completed ? COMPLETED_ERRAND : ACTIVE_ERRAND,
    escrowId: completed
      ? "01900000-0000-7000-8000-00000000e211"
      : "01900000-0000-7000-8000-00000000e210",
    escrowState: completed ? "released" : "held",
    status: completed ? "released" : "funded",
    currency: "NGN",
    itemSubtotal: "0.0000",
    deliveryFee: completed ? "900.0000" : "700.0000",
    buyerPayment: completed ? "900.0000" : "700.0000",
    escrowIn: completed ? "900.0000" : "700.0000",
    held: completed ? "0.0000" : "700.0000",
    released: completed ? "900.0000" : "0.0000",
    refunded: "0.0000",
    sellerCommissionBps: null,
    sellerCommission: "0.0000",
    sellerPayout: "0.0000",
    riderShareBps: 8000,
    riderPayout: completed ? "720.0000" : "560.0000",
    platformDeliveryMargin: completed ? "180.0000" : "140.0000",
    platformFee: completed ? "180.0000" : "140.0000",
    releaseTrigger: completed ? "CONFIRMED" : null,
    fundedAt: completed ? EARLIER : AT,
    releasedAt: completed ? EARLIER : null,
    fundingEntryId: completed
      ? "01900000-0000-7000-8000-00000000e213"
      : "01900000-0000-7000-8000-00000000e212",
    releaseEntryId: completed ? "01900000-0000-7000-8000-00000000e214" : null,
  }
}

const providerProfile = {
  id: "01900000-0000-7000-8000-000000000901",
  accountId: RIDER,
  displayName: "Kemi Adisa",
  serviceAreaText: "Lagos · 30 km radius",
  transportType: "CAR",
  availability: "AVAILABLE",
  active: true,
  createdAt: AT,
  updatedAt: AT,
}

function assignments() {
  return {
    active: {
      id: ASSIGNMENT_ACTIVE,
      contextType: "order",
      contextId: ORDER_DELIVERED,
      providerAccountId: RIDER,
      status: "IN_PROGRESS",
      offeredAt: AT,
      acceptedAt: AT,
      startedAt: AT,
      completedAt: null,
      cancelledAt: null,
      expiresAt: AT,
      createdAt: AT,
      updatedAt: AT,
    },
    history: {
      id: ASSIGNMENT_HISTORY,
      contextType: "order",
      contextId: ORDER_COMPLETED,
      providerAccountId: RIDER,
      status: "COMPLETED",
      offeredAt: EARLIER,
      acceptedAt: EARLIER,
      startedAt: EARLIER,
      completedAt: EARLIER,
      cancelledAt: null,
      expiresAt: EARLIER,
      createdAt: EARLIER,
      updatedAt: EARLIER,
    },
  }
}

function deliveryFor(kind) {
  if (kind === "active") {
    return {
      id: DELIVERY_ACTIVE,
      assignmentId: ASSIGNMENT_ACTIVE,
      contextType: "order",
      contextId: ORDER_DELIVERED,
      status: "ARRIVED",
      stops: [
        {
          id: "01900000-0000-7000-8000-00000000d211",
          deliveryId: DELIVERY_ACTIVE,
          sequence: 1,
          label: "Lagos Storefront",
          status: "COMPLETED",
          completedAt: AT,
        },
        {
          id: "01900000-0000-7000-8000-00000000d212",
          deliveryId: DELIVERY_ACTIVE,
          sequence: 2,
          label: "Lekki dropoff",
          status: "COMPLETED",
          completedAt: AT,
        },
      ],
      legs: [
        {
          id: "01900000-0000-7000-8000-00000000d213",
          deliveryId: DELIVERY_ACTIVE,
          sequence: 1,
          status: "COMPLETED",
          startedAt: AT,
          completedAt: AT,
        },
      ],
      completedAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
  }
  if (kind === "errand") {
    return {
      id: DELIVERY_ERRAND,
      assignmentId: ASSIGNMENT_ACTIVE,
      contextType: "errand",
      contextId: ACTIVE_ERRAND,
      status: "IN_TRANSIT",
      stops: [
        {
          id: "01900000-0000-7000-8000-00000000d221",
          deliveryId: DELIVERY_ERRAND,
          sequence: 1,
          label: "MedPlus Pharmacy pickup",
          status: "COMPLETED",
          completedAt: AT,
        },
        {
          id: "01900000-0000-7000-8000-00000000d222",
          deliveryId: DELIVERY_ERRAND,
          sequence: 2,
          label: "Admiralty Way dropoff",
          status: "PENDING",
          completedAt: null,
        },
      ],
      legs: [
        {
          id: "01900000-0000-7000-8000-00000000d223",
          deliveryId: DELIVERY_ERRAND,
          sequence: 1,
          status: "IN_PROGRESS",
          startedAt: AT,
          completedAt: null,
        },
      ],
      completedAt: null,
      createdAt: AT,
      updatedAt: LATER,
    }
  }
  return {
    id: DELIVERY_HISTORY,
    assignmentId: ASSIGNMENT_HISTORY,
    contextType: "order",
    contextId: ORDER_COMPLETED,
    status: "DELIVERED",
    stops: [
      {
        id: "01900000-0000-7000-8000-00000000d231",
        deliveryId: DELIVERY_HISTORY,
        sequence: 1,
        label: "Lagos Storefront",
        status: "COMPLETED",
        completedAt: EARLIER,
      },
      {
        id: "01900000-0000-7000-8000-00000000d232",
        deliveryId: DELIVERY_HISTORY,
        sequence: 2,
        label: "Lekki dropoff",
        status: "COMPLETED",
        completedAt: EARLIER,
      },
    ],
    legs: [
      {
        id: "01900000-0000-7000-8000-00000000d233",
        deliveryId: DELIVERY_HISTORY,
        sequence: 1,
        status: "COMPLETED",
        startedAt: EARLIER,
        completedAt: EARLIER,
      },
    ],
    completedAt: EARLIER,
    createdAt: EARLIER,
    updatedAt: EARLIER,
  }
}

function trackingEventsFor(contextType, contextId, deliveryId, terminal) {
  const base = [
    {
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
      stopSequence: null,
      occurredAt: AT,
    },
    {
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
      occurredAt: LATER,
    },
    {
      sequence: 3,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "IN_TRANSIT",
      stopSequence: 1,
      occurredAt: LATER,
    },
  ]
  const rows = terminal
    ? [
        ...base,
        {
          sequence: 4,
          eventType: "DELIVERY_PROGRESS",
          deliveryStatus: "ARRIVED",
          stopSequence: 2,
          occurredAt: LATER,
        },
        {
          sequence: 5,
          eventType: "DELIVERY_COMPLETED",
          deliveryStatus: "DELIVERED",
          stopSequence: 2,
          occurredAt: LATER,
        },
      ]
    : [
        ...base,
        {
          sequence: 4,
          eventType: "DELIVERY_PROGRESS",
          deliveryStatus: "ARRIVED",
          stopSequence: 2,
          occurredAt: LATER,
        },
      ]
  return rows.map((row, index) => ({
    id: `01900000-0000-7000-8000-00000000c${String(310 + index + (terminal ? 20 : 0)).padStart(3, "0")}`,
    contextType,
    contextId,
    deliveryId,
    ...row,
  }))
}

function eventStream(events) {
  return events
    .map((event) => `id: ${event.id}\nevent: tracking\ndata: ${JSON.stringify(event)}\n\n`)
    .join("")
}

function ratingsViewFor(contextType, contextId, mode) {
  if (contextType === "order") {
    if (contextId === ORDER_DELIVERED) {
      return {
        contextType: "order",
        contextId,
        contextStatus: "DELIVERED",
        completedAt: null,
        ratingWindowClosesAt: null,
        windowOpen: false,
        canSubmit: false,
        availableTargetRoles: [],
        myRatings: [],
        receivedRatings: [],
      }
    }
    if (contextId !== ORDER_COMPLETED) return null
    const hidden = {
      id: RATING_HIDDEN,
      contextType: "order",
      contextId,
      raterAccountId: BUYER,
      raterRole: "buyer",
      targetAccountId: RIDER,
      targetRole: "rider",
      rating: 5,
      comment: "Handled the parcel carefully.",
      status: "SUBMITTED",
      createdAt: EARLIER,
      revealedAt: null,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    }
    const receivedFromSeller = {
      id: RATING_RECEIVED,
      contextType: "order",
      contextId,
      raterAccountId: SELLER,
      raterRole: "seller",
      targetAccountId: BUYER,
      targetRole: "buyer",
      rating: 4,
      comment: "Clear payment and timely confirmation.",
      status: "REVEALED",
      createdAt: EARLIER,
      revealedAt: EARLIER,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    }
    const receivedFromBuyer = {
      id: RATING_RECEIVED,
      contextType: "order",
      contextId,
      raterAccountId: BUYER,
      raterRole: "buyer",
      targetAccountId: SELLER,
      targetRole: "seller",
      rating: 4,
      comment: "Well packed and arrived on time.",
      status: "REVEALED",
      createdAt: EARLIER,
      revealedAt: EARLIER,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    }
    if (mode === "seller") {
      return {
        contextType: "order",
        contextId,
        contextStatus: "COMPLETED",
        completedAt: EARLIER,
        ratingWindowClosesAt: HEARTBEAT_EXPIRY,
        windowOpen: true,
        canSubmit: true,
        availableTargetRoles: ["buyer"],
        myRatings: [],
        receivedRatings: [receivedFromBuyer],
      }
    }
    if (mode === "rider") {
      return {
        contextType: "order",
        contextId,
        contextStatus: "COMPLETED",
        completedAt: EARLIER,
        ratingWindowClosesAt: HEARTBEAT_EXPIRY,
        windowOpen: true,
        canSubmit: true,
        availableTargetRoles: ["buyer"],
        myRatings: [],
        receivedRatings: [
          {
            ...receivedFromBuyer,
            targetAccountId: RIDER,
            targetRole: "rider",
            comment: "Very careful rider and clear updates.",
          },
        ],
      }
    }
    return {
      contextType: "order",
      contextId,
      contextStatus: "COMPLETED",
      completedAt: EARLIER,
      ratingWindowClosesAt: HEARTBEAT_EXPIRY,
      windowOpen: true,
      canSubmit: true,
      availableTargetRoles: ["seller"],
      myRatings: [hidden],
      receivedRatings: [receivedFromSeller],
    }
  }
  if (contextId === COMPLETED_ERRAND) {
    if (mode === "rider") {
      return {
        contextType: "errand",
        contextId,
        contextStatus: "COMPLETED",
        completedAt: EARLIER,
        ratingWindowClosesAt: "2027-01-03T10:00:00.000Z",
        windowOpen: true,
        canSubmit: true,
        availableTargetRoles: ["requester"],
        myRatings: [],
        receivedRatings: [],
      }
    }
    return {
      contextType: "errand",
      contextId,
      contextStatus: "COMPLETED",
      completedAt: EARLIER,
      ratingWindowClosesAt: "2027-01-03T10:00:00.000Z",
      windowOpen: true,
      canSubmit: true,
      availableTargetRoles: ["rider"],
      myRatings: [],
      receivedRatings: [
        {
          id: RATING_ERRAND,
          contextType: "errand",
          contextId,
          raterAccountId: RIDER,
          raterRole: "rider",
          targetAccountId: BUYER,
          targetRole: "requester",
          rating: 5,
          comment: "Ready at pickup and clear instructions.",
          status: "REVEALED",
          createdAt: EARLIER,
          revealedAt: EARLIER,
          moderatedAt: null,
          moderationReason: null,
          response: null,
        },
      ],
    }
  }
  if (contextId === ACTIVE_ERRAND) {
    return {
      contextType: "errand",
      contextId,
      contextStatus: "IN_PROGRESS",
      completedAt: null,
      ratingWindowClosesAt: null,
      windowOpen: false,
      canSubmit: false,
      availableTargetRoles: [],
      myRatings: [],
      receivedRatings: [],
    }
  }
  return null
}

function disputeFor(activityId, activityRef, mode) {
  const openedBy = mode === "seller" ? BUYER : mode === "rider" ? BUYER : BUYER
  return {
    id: DISPUTE,
    reference: "DSP-ABC123456",
    caseId: CASE,
    caseReference: "CASE-XYZ987654",
    caseStatus: "UNDER_REVIEW",
    activityId,
    activityRef,
    escrowId: "01900000-0000-7000-8000-000000000176",
    deliveryId: activityId === "market.buy" ? DELIVERY_HISTORY : null,
    openedByAccountId: openedBy,
    respondentAccountId: SELLER,
    currency: "NGN",
    disputedAmount: activityId === "market.buy" ? "21000.0000" : "700.0000",
    status: "UNDER_REVIEW",
    outcome: null,
    releaseAmount: null,
    refundAmount: null,
    createdAt: AT,
    updatedAt: AT,
    resolvedAt: null,
  }
}

function evidenceList() {
  return [
    {
      evidenceId: EVIDENCE_CLEAN,
      contentType: "image/png",
      sizeBytes: 2048,
      sha256: SHA_A,
      scanState: "CLEAN",
      uploadedAt: AT,
    },
    {
      evidenceId: EVIDENCE_PENDING,
      contentType: "application/pdf",
      sizeBytes: 4096,
      sha256: SHA_B,
      scanState: "PENDING",
      uploadedAt: AT,
    },
  ]
}

function eventsAfterCursor(events, cursor) {
  if (!cursor) return events
  const index = events.findIndex((event) => event.id === cursor)
  return index >= 0 ? events.slice(index + 1) : events
}

function trackingStreamResponse(contextType, contextId, cursor) {
  let events
  if (contextType === "order") {
    if (contextId === ORDER_COMPLETED) {
      events = trackingEventsFor("order", ORDER_COMPLETED, DELIVERY_HISTORY, true)
    } else if (contextId === ORDER_DELIVERED) {
      events = trackingEventsFor("order", ORDER_DELIVERED, DELIVERY_ACTIVE, false)
    }
  } else if (contextType === "errand") {
    if (contextId === ACTIVE_ERRAND) {
      events = trackingEventsFor("errand", ACTIVE_ERRAND, DELIVERY_ERRAND, false)
    } else if (contextId === COMPLETED_ERRAND) {
      events = trackingEventsFor("errand", COMPLETED_ERRAND, DELIVERY_HISTORY, true)
    }
  }
  if (!events) return null
  return {
    status: 200,
    contentType: "text/event-stream",
    body: eventStream(eventsAfterCursor(events, cursor)),
  }
}

export function createEp04Fixtures() {
  let mode = "buyer"
  let refusals = new Set()
  let openedDisputes = []
  let calls = []
  let delays = new Map()
  let submittedRatings = []
  let ratingResponses = new Map()
  let nextRatingId = 0

  function ok(body) {
    return { status: 200, body }
  }
  function created(body) {
    return { status: 201, body }
  }
  function error(code, message, status) {
    return { status, body: { error: { code, message } } }
  }
  function notFound() {
    return error("NOT_FOUND", "That could not be found.", 404)
  }
  function raterRoleFor(currentMode) {
    if (currentMode === "seller") return "seller"
    if (currentMode === "rider") return "rider"
    if (currentMode === "errand") return "requester"
    return "buyer"
  }
  function applyRatingState(view) {
    if (!view) return view
    const role = raterRoleFor(mode)
    const extraMine = submittedRatings.filter(
      (rating) =>
        rating.contextType === view.contextType &&
        rating.contextId === view.contextId &&
        rating.raterRole === role,
    )
    const myRatings = [
      ...view.myRatings.map((rating) => ({
        ...rating,
        response: ratingResponses.get(rating.id) ?? rating.response,
      })),
      ...extraMine,
    ]
    const receivedRatings = view.receivedRatings
      .map((rating) => ({
        ...rating,
        response: ratingResponses.get(rating.id) ?? rating.response,
      }))
      .filter((rating) => rating.status === "REVEALED")
    const ratedTargets = myRatings.map((rating) => rating.targetRole)
    const availableTargetRoles = view.availableTargetRoles.filter(
      (targetRole) => !ratedTargets.includes(targetRole),
    )
    return {
      ...view,
      availableTargetRoles,
      canSubmit: view.windowOpen && availableTargetRoles.length > 0,
      myRatings,
      receivedRatings,
    }
  }

  async function handle({ pathname, method, url, headers, body }) {
    const search = url?.searchParams ?? new URLSearchParams()
    const query = url?.search ?? ""
    const lastEventId = headers?.["last-event-id"]
    calls.push(
      `${method} ${pathname}${query}${lastEventId ? ` [last-event-id=${lastEventId}]` : ""}`,
    )
    const delayKey = `${method} ${pathname}`
    if (delays.has(delayKey)) {
      await new Promise((resolve) => setTimeout(resolve, delays.get(delayKey)))
    }
    // --- session, activities, verification, wallet -------------------------
    if (method === "GET" && pathname === "/v1/session") return ok(sessionFor(mode))
    if (method === "GET" && pathname === "/v1/activities") {
      const active =
        mode === "seller"
          ? "market.sell"
          : mode === "rider"
            ? "logistics.provide"
            : mode === "errand"
              ? "errands.request"
              : "market.buy"
      return ok(ALL_ACTIVITIES.map((id) => ({ id, state: id === active ? "ACTIVE" : "INACTIVE" })))
    }
    if (method === "GET" && /^\/v1\/verification\/[^/]+\/status$/.test(pathname)) {
      const lane = pathname.split("/")[3]
      return ok({
        lane,
        state: "APPROVED",
        reasonCode: null,
        hasActiveSubmission: true,
        updatedAt: AT,
      })
    }
    if (method === "GET" && pathname === "/v1/wallet/balance") return ok(balances)
    if (method === "GET" && pathname === "/v1/wallet/payout-accounts")
      return ok(payoutAccounts(mode))
    if (method === "GET" && pathname === "/v1/wallet/statement") return ok(statement(mode))
    if (method === "GET" && pathname === "/v1/taxonomy") return ok(taxonomy)

    // --- market catalogue, cart, checkout ----------------------------------
    if (method === "GET" && pathname === "/v1/market/catalogue/products") {
      return ok({ data: [publicProduct], page: { hasMore: false, nextCursor: null } })
    }
    if (method === "GET" && pathname === `/v1/market/catalogue/products/${PRODUCT}`) {
      return ok(publicProduct)
    }
    if (method === "GET" && pathname === "/v1/market/catalogue/stores") {
      return ok({ data: [publicStore], page: { hasMore: false, nextCursor: null } })
    }
    if (method === "GET" && pathname === `/v1/market/catalogue/stores/${STORE}`) {
      return ok(publicStore)
    }
    if (method === "GET" && pathname === "/v1/market/cart") return ok(cart)
    if (method === "POST" && pathname === "/v1/market/cart/items") return created(cart)
    if (method === "PATCH" && pathname.startsWith("/v1/market/cart/items/")) return ok(cart)
    if (method === "DELETE" && pathname.startsWith("/v1/market/cart/items/")) return ok(cart)
    if (method === "POST" && pathname === "/v1/market/cart/checkout") return ok(checkoutSummary)

    // --- market orders ------------------------------------------------------
    if (method === "GET" && pathname === "/v1/market/orders") {
      return ok({
        data: [orderDelivered, orderCompleted],
        page: { hasMore: false, nextCursor: null },
      })
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_DELIVERED}`) {
      return ok(orderDetail(orderDelivered))
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_COMPLETED}`) {
      return ok(orderDetail(orderCompleted))
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_DELIVERED}/events`) {
      return ok(orderEvents(orderDelivered))
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_COMPLETED}/events`) {
      return ok(orderEvents(orderCompleted))
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_DELIVERED}/settlement`) {
      return ok(settlementFor(orderDelivered))
    }
    if (method === "GET" && pathname === `/v1/market/orders/${ORDER_COMPLETED}/settlement`) {
      return ok(settlementFor(orderCompleted))
    }
    if (
      method === "POST" &&
      /^\/v1\/market\/orders\/[^/]+\/(fund|confirm|cancel)$/.test(pathname)
    ) {
      const action = pathname.split("/").pop()
      const refusalKey = `order-${action}`
      if (refusals.has(refusalKey)) {
        return error(
          action === "cancel" ? "CANCELLATION_NOT_PERMITTED" : "INVALID_STATE_TRANSITION",
          "That action is not permitted in the current state.",
          409,
        )
      }
      if (action === "fund") return ok(settlementFor(orderDelivered))
      if (action === "confirm") return ok({ ...orderDelivered, status: "COMPLETED" })
      return ok({ ...orderDelivered, status: "CANCELLED" })
    }

    // --- seller store, products, orders, invoices, analytics, earnings -----
    if (method === "GET" && pathname === "/v1/market/stores/mine") {
      return ok({
        id: STORE,
        ownerAccountId: SELLER,
        businessId: BUSINESS,
        name: "Zuri Craft House",
        description: "Handmade pieces from local artisans",
        categoryId: CATEGORY,
        status: "ACTIVE",
        createdAt: AT,
        updatedAt: AT,
      })
    }
    if (method === "GET" && pathname === "/v1/market/products/mine") return ok([product])
    if (method === "GET" && pathname === `/v1/market/products/${PRODUCT}/inventory`) {
      return ok({
        productId: PRODUCT,
        storeId: STORE,
        availableQuantity: 12,
        reservedQuantity: 2,
        updatedAt: AT,
      })
    }
    if (method === "GET" && pathname === "/v1/market/seller/orders") {
      return ok({
        data: [orderCompleted, orderDelivered],
        page: { hasMore: false, nextCursor: null },
      })
    }
    if (method === "GET" && /^\/v1\/market\/seller\/orders\/[^/]+$/.test(pathname)) {
      const id = pathname.split("/")[5]
      if (id === ORDER_COMPLETED) return ok(sellerOrderDetail(orderCompleted))
      if (id === ORDER_DELIVERED) return ok(sellerOrderDetail(orderDelivered))
      return notFound()
    }
    if (method === "GET" && /^\/v1\/market\/seller\/orders\/[^/]+\/events$/.test(pathname)) {
      const id = pathname.split("/")[5]
      if (id === ORDER_COMPLETED) return ok(orderEvents(orderCompleted))
      if (id === ORDER_DELIVERED) return ok(orderEvents(orderDelivered))
      return notFound()
    }
    if (method === "GET" && /^\/v1\/market\/seller\/orders\/[^/]+\/invoice$/.test(pathname)) {
      const id = pathname.split("/")[5]
      if (id === ORDER_COMPLETED) return ok(invoiceCompleted)
      if (id === ORDER_DELIVERED) return ok(invoiceDelivered)
      return notFound()
    }
    if (
      method === "POST" &&
      /^\/v1\/market\/seller\/orders\/[^/]+\/(accept|ready|cancel|invoice)$/.test(pathname)
    ) {
      if (refusals.has("seller-order-action")) {
        return error("INVALID_STATE_TRANSITION", "The order cannot take that action.", 409)
      }
      if (pathname.endsWith("/invoice")) return ok(invoiceDelivered)
      return ok(orderDelivered)
    }
    if (method === "GET" && pathname === "/v1/market/analytics") return ok(merchantAnalytics)
    if (method === "GET" && /^\/v1\/market\/ratings\/[^/]+$/.test(pathname)) {
      const accountId = pathname.split("/")[4]
      return ok({
        accountId,
        asSeller:
          accountId === SELLER
            ? { ratingCount: 4, ratingAverage: 4.75 }
            : { ratingCount: 0, ratingAverage: null },
        asRider:
          accountId === RIDER
            ? { ratingCount: 4, ratingAverage: 4.75 }
            : { ratingCount: 0, ratingAverage: null },
        asBuyer: { ratingCount: 0, ratingAverage: null },
      })
    }
    if (method === "GET" && pathname === "/v1/market/earnings/withdrawal-eligibility") {
      return ok(sellerEligibility)
    }
    if (method === "GET" && pathname === "/v1/market/earnings") return ok(sellerEarnings)
    if (method === "POST" && pathname === "/v1/market/earnings/withdrawals") {
      if (refusals.has("withdrawal")) {
        return error("INSUFFICIENT_FUNDS", "Not enough withdrawable money.", 403)
      }
      return created({
        id: "01900000-0000-7000-8000-000000000951",
        reference: "WDR-0001",
        amount: "1000.0000",
        currency: "NGN",
        status: "REQUESTED",
      })
    }

    // --- errands ------------------------------------------------------------
    if (method === "GET" && pathname === "/v1/errands") {
      return ok({
        data: errandSummaries(),
        page: { hasMore: false, nextCursor: null },
      })
    }
    if (method === "GET" && pathname === `/v1/errands/${DRAFT_ERRAND}/review`) {
      return ok(draftReview)
    }
    if (method === "GET" && pathname === `/v1/errands/${DRAFT_ERRAND}`) {
      return mode === "buyer" || mode === "errand"
        ? ok(errandRequest("DRAFT", DRAFT_ERRAND))
        : notFound()
    }
    if (method === "GET" && pathname === `/v1/errands/${ACTIVE_ERRAND}`) {
      return mode === "buyer" || mode === "errand"
        ? ok(errandRequest("IN_PROGRESS", ACTIVE_ERRAND))
        : notFound()
    }
    if (method === "GET" && pathname === `/v1/errands/${COMPLETED_ERRAND}`) {
      return mode === "buyer" || mode === "errand"
        ? ok(errandRequest("COMPLETED", COMPLETED_ERRAND))
        : notFound()
    }
    if (method === "GET" && /^\/v1\/errands\/[^/]+\/lifecycle$/.test(pathname)) {
      const id = pathname.split("/")[3]
      if (id === ACTIVE_ERRAND || id === COMPLETED_ERRAND) return ok(errandLifecycle(id))
      return notFound()
    }
    if (method === "GET" && /^\/v1\/errands\/[^/]+\/settlement$/.test(pathname)) {
      const id = pathname.split("/")[3]
      if (id === ACTIVE_ERRAND || id === COMPLETED_ERRAND) return ok(errandSettlement(id))
      return notFound()
    }
    if (
      method === "POST" &&
      /^\/v1\/errands\/[^/]+\/(fund|confirm|cancel|submit)$/.test(pathname)
    ) {
      const action = pathname.split("/").pop()
      if (refusals.has(`errand-${action}`)) {
        return error(
          action === "cancel" ? "CANCELLATION_NOT_PERMITTED" : "INVALID_STATE_TRANSITION",
          "That action is not permitted in the current state.",
          409,
        )
      }
      if (action === "fund") return ok(errandSettlement(ACTIVE_ERRAND))
      if (action === "confirm") return ok(errandLifecycle(ACTIVE_ERRAND))
      return ok(errandRequest(action === "submit" ? "SUBMITTED" : "CANCELLED", ACTIVE_ERRAND))
    }
    if (method === "POST" && pathname === "/v1/errands")
      return created(errandRequest("DRAFT", DRAFT_ERRAND))
    if (method === "PATCH" && /^\/v1\/errands\/[^/]+$/.test(pathname)) {
      return ok(errandRequest("DRAFT", DRAFT_ERRAND))
    }

    // --- commerce ratings ---------------------------------------------------
    if (method === "GET" && /^\/v1\/market\/orders\/[^/]+\/ratings$/.test(pathname)) {
      const id = pathname.split("/")[4]
      const view = applyRatingState(ratingsViewFor("order", id, mode))
      return view ? ok(view) : notFound()
    }
    if (method === "GET" && /^\/v1\/errands\/[^/]+\/ratings$/.test(pathname)) {
      const id = pathname.split("/")[3]
      const view = applyRatingState(ratingsViewFor("errand", id, mode))
      return view ? ok(view) : notFound()
    }
    if (method === "GET" && /^\/v1\/errands\/ratings\/[^/]+$/.test(pathname)) {
      const accountId = pathname.split("/")[4]
      return ok({
        accountId,
        asRequester:
          accountId === BUYER
            ? { ratingCount: 2, ratingAverage: 5 }
            : { ratingCount: 0, ratingAverage: null },
        asRider:
          accountId === RIDER
            ? { ratingCount: 4, ratingAverage: 4.75 }
            : { ratingCount: 0, ratingAverage: null },
      })
    }
    if (method === "POST" && /^\/v1\/market\/orders\/[^/]+\/ratings$/.test(pathname)) {
      if (refusals.has("rating-submit")) {
        return error("INVALID_STATE_TRANSITION", "The rating could not be submitted.", 409)
      }
      const id = pathname.split("/")[4]
      const role = raterRoleFor(mode)
      const targetRole =
        body && typeof body.targetRole === "string"
          ? body.targetRole
          : mode === "buyer"
            ? "seller"
            : "buyer"
      const ratingValue =
        body && typeof body.rating === "number" && body.rating >= 1 && body.rating <= 5
          ? body.rating
          : 5
      const comment =
        body && typeof body.comment === "string" && body.comment.trim() ? body.comment.trim() : null
      nextRatingId += 1
      const createdRating = {
        id: `01900000-0000-7000-8000-00000000b3${String(10 + nextRatingId).padStart(2, "0")}`,
        contextType: "order",
        contextId: id,
        raterAccountId: sessionFor(mode).accountId,
        raterRole: role,
        targetAccountId: targetRole === "seller" ? SELLER : targetRole === "rider" ? RIDER : BUYER,
        targetRole,
        rating: ratingValue,
        comment,
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
        response: null,
      }
      submittedRatings = [...submittedRatings, createdRating]
      return created(createdRating)
    }
    if (method === "POST" && /^\/v1\/errands\/[^/]+\/ratings$/.test(pathname)) {
      if (refusals.has("rating-submit")) {
        return error("INVALID_STATE_TRANSITION", "The rating could not be submitted.", 409)
      }
      const id = pathname.split("/")[3]
      const role = raterRoleFor(mode)
      const targetRole =
        body && typeof body.targetRole === "string"
          ? body.targetRole
          : mode === "rider"
            ? "requester"
            : "rider"
      const ratingValue =
        body && typeof body.rating === "number" && body.rating >= 1 && body.rating <= 5
          ? body.rating
          : 5
      const comment =
        body && typeof body.comment === "string" && body.comment.trim() ? body.comment.trim() : null
      nextRatingId += 1
      const createdRating = {
        id: `01900000-0000-7000-8000-00000000b3${String(30 + nextRatingId).padStart(2, "0")}`,
        contextType: "errand",
        contextId: id,
        raterAccountId: sessionFor(mode).accountId,
        raterRole: role,
        targetAccountId: targetRole === "rider" ? RIDER : BUYER,
        targetRole,
        rating: ratingValue,
        comment,
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
        response: null,
      }
      submittedRatings = [...submittedRatings, createdRating]
      return created(createdRating)
    }
    if (method === "POST" && /^\/v1\/(market|errands)\/ratings\/[^/]+\/response$/.test(pathname)) {
      if (refusals.has("rating-response")) {
        return error("CONFLICT", "A response already exists.", 409)
      }
      const ratingId = pathname.split("/")[4]
      const response = {
        id: `01900000-0000-7000-8000-00000000b4${String(10 + ratingResponses.size).padStart(2, "0")}`,
        ratingId,
        responderAccountId: sessionFor(mode).accountId,
        body:
          body && typeof body.body === "string" && body.body.trim()
            ? body.body.trim()
            : "Thank you for the feedback.",
        createdAt: AT,
      }
      ratingResponses = new Map(ratingResponses).set(ratingId, response)
      return created(response)
    }

    // --- commerce disputes --------------------------------------------------
    if (method === "GET" && /^\/v1\/market\/orders\/[^/]+\/disputes$/.test(pathname)) {
      const id = pathname.split("/")[4]
      if (id === ORDER_COMPLETED)
        return ok([
          disputeFor("market.buy", ORDER_COMPLETED, mode),
          ...openedDisputes.filter((d) => d.activityRef === ORDER_COMPLETED),
        ])
      if (id === ORDER_DELIVERED)
        return ok(openedDisputes.filter((d) => d.activityRef === ORDER_DELIVERED))
      return notFound()
    }
    if (method === "GET" && /^\/v1\/errands\/[^/]+\/disputes$/.test(pathname)) {
      const id = pathname.split("/")[3]
      if (id === ACTIVE_ERRAND || id === COMPLETED_ERRAND) {
        return ok(openedDisputes.filter((d) => d.activityRef === id))
      }
      return notFound()
    }
    if (method === "POST" && /^\/v1\/(market\/orders|errands)\/[^/]+\/disputes$/.test(pathname)) {
      if (refusals.has("dispute-open")) {
        return error(
          "INVALID_STATE_TRANSITION",
          "A dispute cannot be opened for this request.",
          409,
        )
      }
      const segments = pathname.split("/")
      const id = segments[segments.length - 2]
      const activityId = pathname.includes("/errands/") ? "errands.request" : "market.buy"
      const opened = {
        ...disputeFor(activityId, id, mode),
        id: "01900000-0000-7000-8000-00000000b299",
        reference: "DSP-NEW123456",
        caseId: "01900000-0000-7000-8000-00000000b298",
        caseReference: "CASE-NEW987654",
        caseStatus: "OPEN",
        status: "OPENED",
        createdAt: LATER,
        updatedAt: LATER,
      }
      openedDisputes = [opened, ...openedDisputes]
      return created(opened)
    }
    if (method === "GET" && /^\/v1\/disputes\/[^/]+\/evidence$/.test(pathname)) {
      return ok(evidenceList())
    }
    if (method === "GET" && /^\/v1\/disputes\/[^/]+\/evidence\/[^/]+\/read$/.test(pathname)) {
      const evidenceId = pathname.split("/")[5]
      return ok({
        url: `https://signed.example.test/evidence/${evidenceId}?token=synthetic-read-token`,
        expiresAt: SIGNED_LINK_EXPIRY,
      })
    }
    if (method === "POST" && /^\/v1\/disputes\/[^/]+\/evidence$/.test(pathname)) {
      return created({
        evidenceId: "01900000-0000-7000-8000-00000000b205",
        uploadUrl: "https://upload.example.test/private/evidence?token=synthetic-upload-token",
        headers: { "x-upload-token": "synthetic-upload-token" },
        expiresAt: SIGNED_LINK_EXPIRY,
        scanState: "PENDING",
      })
    }
    if (method === "GET" && /^\/v1\/disputes\/[^/]+$/.test(pathname)) {
      return ok(disputeFor("market.buy", ORDER_COMPLETED, mode))
    }

    // --- logistics ----------------------------------------------------------
    if (method === "GET" && pathname === "/v1/logistics/provider/profile") {
      return ok(mode === "rider" ? providerProfile : null)
    }
    if (method === "GET" && pathname === "/v1/logistics/request-pool") {
      const kind = search.get("kind")
      const rows = [
        {
          id: POOL_DELIVERY,
          kind: "delivery",
          pickupArea: "Lekki Phase 1",
          dropoffArea: "Victoria Island",
          itemSummary: "Small fashion parcel",
          weightKg: "1.250",
          distanceKm: "8.4",
          quotedDeliveryFee: "3600.0000",
          quotedRiderPayout: "2800.0000",
          currency: "NGN",
          expiresAt: null,
          createdAt: AT,
        },
        {
          id: POOL_ERRAND,
          kind: "errand",
          pickupArea: "Yaba, Lagos",
          dropoffArea: "Ikeja, Lagos",
          itemSummary: "Envelope pickup",
          weightKg: "0.500",
          distanceKm: "6.2",
          quotedDeliveryFee: "2200.0000",
          quotedRiderPayout: "1700.0000",
          currency: "NGN",
          expiresAt: null,
          createdAt: AT,
        },
      ]
      return ok({
        data: kind ? rows.filter((row) => row.kind === kind) : rows,
        page: { hasMore: false, nextCursor: null },
      })
    }
    if (method === "GET" && pathname === "/v1/logistics/assignments") {
      const list = assignments()
      const status = search.get("status")
      if (
        status === "OFFERED" ||
        status === "ACCEPTED" ||
        status === "COMPLETED" ||
        status === "CANCELLED" ||
        status === "EXPIRED"
      ) {
        return ok([])
      }
      if (status === "IN_PROGRESS") return ok([list.active])
      return ok([list.active, list.history])
    }
    if (method === "GET" && /^\/v1\/logistics\/assignments\/[^/]+$/.test(pathname)) {
      const id = pathname.split("/")[4]
      const list = assignments()
      if (id === ASSIGNMENT_ACTIVE) return ok(list.active)
      if (id === ASSIGNMENT_HISTORY) return ok(list.history)
      return notFound()
    }
    if (
      method === "GET" &&
      pathname === `/v1/logistics/deliveries/assignment/${ASSIGNMENT_ACTIVE}`
    ) {
      return ok(deliveryFor("active"))
    }
    if (
      method === "GET" &&
      pathname === `/v1/logistics/deliveries/assignment/${ASSIGNMENT_HISTORY}`
    ) {
      return ok(deliveryFor("history"))
    }
    if (
      method === "GET" &&
      /^\/v1\/logistics\/deliveries\/[^/]+\/confirmation-code$/.test(pathname)
    ) {
      const id = pathname.split("/")[4]
      if (refusals.has("confirmation-code")) {
        return error("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
      }
      if (mode === "rider") return notFound()
      if (mode === "seller") return notFound()
      if (id === DELIVERY_ACTIVE) {
        return ok({ deliveryId: id, code: EP04_IDS.recipientConfirmationCode })
      }
      if (id === DELIVERY_HISTORY || id === DELIVERY_ERRAND) {
        return ok({ deliveryId: id, code: null })
      }
      return notFound()
    }
    if (method === "GET" && /^\/v1\/logistics\/deliveries\/[^/]+\/events$/.test(pathname)) {
      const id = pathname.split("/")[4]
      if (id === DELIVERY_ACTIVE)
        return ok(trackingEventsFor("order", ORDER_DELIVERED, DELIVERY_ACTIVE, false))
      if (id === DELIVERY_HISTORY)
        return ok(trackingEventsFor("order", ORDER_COMPLETED, DELIVERY_HISTORY, true))
      if (id === DELIVERY_ERRAND)
        return ok(trackingEventsFor("errand", ACTIVE_ERRAND, DELIVERY_ERRAND, false))
      return notFound()
    }
    if (
      method === "GET" &&
      /^\/v1\/logistics\/deliveries\/[^/]+\/proof-of-delivery$/.test(pathname)
    ) {
      const id = pathname.split("/")[4]
      if (id !== DELIVERY_ACTIVE && id !== DELIVERY_HISTORY && id !== DELIVERY_ERRAND)
        return notFound()
      return ok({
        deliveryId: id,
        note: null,
        evidence: [
          {
            evidenceId: PROOF,
            contentType: "image/jpeg",
            sizeBytes: 2048,
            sha256: SHA_A,
            scanState: "CLEAN",
          },
        ],
        recordedAt: null,
      })
    }
    if (method === "GET" && /^\/v1\/logistics\/deliveries\/[^/]+$/.test(pathname)) {
      const id = pathname.split("/")[4]
      if (id === DELIVERY_ACTIVE) return ok(deliveryFor("active"))
      if (id === DELIVERY_HISTORY) return ok(deliveryFor("history"))
      if (id === DELIVERY_ERRAND) return ok(deliveryFor("errand"))
      return notFound()
    }
    if (
      method === "POST" &&
      /^\/v1\/logistics\/deliveries\/[^/]+\/(progress|stops\/complete|complete)$/.test(pathname)
    ) {
      if (refusals.has("delivery-action")) {
        return error("INVALID_STATE_TRANSITION", "The delivery cannot take that action.", 409)
      }
      return ok(deliveryFor("active"))
    }
    if (method === "GET" && pathname === "/v1/logistics/earnings/withdrawal-eligibility") {
      return ok({
        role: "rider",
        eligible: true,
        tier: "tier_1",
        accountActive: true,
        activityActive: true,
        identityApproved: true,
        laneApproved: true,
        payoutDestinationVerified: true,
        payoutAccountRequired: false,
        financialHold: false,
        withdrawableBalance: "2880.0000",
        withdrawalLimitConfigured: true,
        reasons: [],
      })
    }
    if (method === "GET" && pathname === "/v1/logistics/earnings") {
      return ok({
        summary: { currency: "NGN", gross: "3600.0000", fee: "720.0000", net: "2880.0000" },
        entries: [
          {
            settlementId: SETTLEMENT_COMPLETED,
            activityId: "market.buy",
            activityRef: ORDER_COMPLETED,
            ledgerEntryId: "01900000-0000-7000-8000-000000000412",
            currency: "NGN",
            deliveryFee: "3600.0000",
            riderShareBps: 8000,
            riderPayout: "2880.0000",
            platformDeliveryMargin: "720.0000",
            releaseTrigger: "CONFIRMED",
            releasedAt: EARLIER,
          },
        ],
      })
    }
    if (method === "POST" && pathname === "/v1/logistics/earnings/withdrawals") {
      if (refusals.has("withdrawal")) {
        return error("INSUFFICIENT_FUNDS", "Not enough withdrawable money.", 403)
      }
      return created({
        id: "01900000-0000-7000-8000-000000000952",
        reference: "WDR-0002",
        amount: "1000.0000",
        currency: "NGN",
        status: "REQUESTED",
      })
    }
    if (method === "GET" && pathname === "/v1/logistics/performance") {
      return ok({
        riderAccountId: RIDER,
        from: "2026-11-24T10:00:00.000Z",
        to: AT,
        currency: "NGN",
        completedDeliveries: 3,
        onTimeDeliveries: 2,
        onTimeRate: 0.6667,
        ratingCount: 4,
        ratingAverage: 4.75,
        totalEarnings: "8640.0000",
        deliveries: [
          {
            deliveryId: DELIVERY_HISTORY,
            contextType: "order",
            contextId: ORDER_COMPLETED,
            acceptedAt: EARLIER,
            completedAt: EARLIER,
            onTime: true,
          },
          {
            deliveryId: DELIVERY_ACTIVE,
            contextType: "order",
            contextId: ORDER_DELIVERED,
            acceptedAt: AT,
            completedAt: LATER,
            onTime: false,
          },
        ],
        nextCursor: null,
      })
    }

    // --- participant tracking stream (SSE) ----------------------------------
    if (
      method === "GET" &&
      /^\/v1\/logistics\/tracking\/stream\/(order|errand)\/[^/]+$/.test(pathname)
    ) {
      if (refusals.has("tracking-stream")) {
        return error("SERVICE_UNAVAILABLE", "The tracking stream is unavailable.", 503)
      }
      const parts = pathname.split("/")
      const contextType = parts[5]
      const contextId = parts[6]
      const cursor = search.get("cursor") ?? lastEventId
      const stream = trackingStreamResponse(contextType, contextId, cursor)
      return stream ?? notFound()
    }

    return null
  }

  return {
    handle,
    sessionFor,
    setMode(nextMode) {
      mode = nextMode
      refusals = new Set()
      openedDisputes = []
      calls = []
      delays = new Map()
      submittedRatings = []
      ratingResponses = new Map()
      nextRatingId = 0
    },
    setRefusal(key) {
      refusals.add(key)
    },
    clearRefusals() {
      refusals = new Set()
    },
    clearRefusal() {
      refusals = new Set()
    },
    setDelay(key, milliseconds) {
      delays = new Map(delays).set(key, milliseconds)
    },
    clearDelays() {
      delays = new Map()
    },
    calls() {
      return [...calls]
    },
    getMode() {
      return mode
    },
  }
}
