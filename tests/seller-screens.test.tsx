import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { ApiClientError, type SessionResponse } from "../packages/api-client/src/index"
import {
  DENIALS,
  EARNINGS_WITHDRAWAL_REASON_CODES,
  type DenialCopy,
  type EarningsWithdrawalEligibility,
  type Inventory,
  type LaneStatus,
  type MerchantSalesSummary,
  type Order,
  type OrderEvent,
  type OrderInvoice,
  type Product,
  type SellerEarningsView as SellerEarningsData,
  type SellerOrderDetail,
  type Store,
  type TaxonomyAttribute,
  type TaxonomyNode,
  type TaxonomyRegistry,
  type WalletBalanceView,
} from "@hivorr/shared"
import { gradientTokens } from "../packages/design/src/index"
import { apiClient } from "../src/app/client"
import { expectResult } from "../src/app/expect-result"
import { AppProviders, createQueryClient } from "../src/app/providers"
import { SellerScreen, SellerShell } from "../src/app/shells/seller-shell"
import {
  ANALYTICS_PERIODS,
  PRODUCT_MEDIA_MAX_COUNT,
  WITHDRAWAL_REASON_COPY,
  SellerAddProductView,
  SellerAnalyticsView,
  SellerEarningsView,
  SellerInventoryAdjustDialog,
  SellerInventoryView,
  SellerInvoicePreviewDialog,
  SellerInvoicesView,
  SellerOrdersView,
  SellerOverviewView,
  SellerProductEditDialog,
  SellerProductsView,
  SellerProfileView,
  SellerStoreDialog,
  SellerTaxonomyFields,
  buildStorePickupAddress,
  analyticsPeriodBounds,
  attachProductMediaFiles,
  attributeFormFromProduct,
  buildProductAttributes,
  canIssueOrderInvoiceStatus,
  canSellerCancelOrderStatus,
  earningsNextCursor,
  nextWithdrawalKey,
  orderReference,
  productUpdateAttributes,
  sellerAccessFrom,
  sellerOrderIfMatchHeaders,
  taxonomyAttributes,
  taxonomyNodeName,
  taxonomyNodesForLevel,
  taxonomyProductTypes,
  taxonomySubcategories,
  uploadProductMediaFile,
  validateProductMediaFiles,
  type SellerPayoutAccount,
} from "../src/features/market/seller"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const BUYER_ID = "33333333-3333-4333-8333-333333333333"
const STORE_ID = "01900000-0000-7000-8000-000000000101"
const BUSINESS_ID = "01900000-0000-7000-8000-000000000102"
const PRODUCT_ID = "01900000-0000-7000-8000-000000000111"
const CATEGORY_ID = "01900000-0000-7000-8000-000000000121"
const SUBCATEGORY_ID = "01900000-0000-7000-8000-000000000122"
const PRODUCT_TYPE_ID = "01900000-0000-7000-8000-000000000123"
const ATTRIBUTE_ID = "01900000-0000-7000-8000-000000000124"
const ORDER_ID = "01900000-0000-7000-8000-000000000141"
const ORDER_ITEM_ID = "01900000-0000-7000-8000-000000000151"
const EVENT_ID = "01900000-0000-7000-8000-000000000161"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000171"
const LEDGER_ENTRY_ID = "01900000-0000-7000-8000-000000000172"
const INVOICE_ID = "01900000-0000-7000-8000-000000000173"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000181"
const AT = "2026-12-23T10:00:00.000Z"

const SELLER_CAPABILITIES: SessionResponse["capabilities"] = [
  "session.read",
  "profile.read.self",
  "market.product.draft",
  "market.product.publish",
  "market.inventory.manage",
  "market.order.fulfil",
  "market.invoice.issue",
  "market.earnings.receive",
]

function session(overrides: Partial<SessionResponse> = {}): SessionResponse {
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
    capabilities: SELLER_CAPABILITIES,
    kycTier: "tier_1",
    ...overrides,
  }
}

function unapprovedSession(): SessionResponse {
  return session({
    activities: [{ id: "market.sell", state: "ACTIVE" }],
    capabilities: ["session.read", "profile.read.self", "market.product.draft"],
    kycTier: "tier_0",
  })
}

function lane(overrides: Partial<LaneStatus> = {}): LaneStatus {
  return {
    lane: "seller",
    state: "APPROVED",
    reasonCode: null,
    hasActiveSubmission: true,
    updatedAt: AT,
    ...overrides,
  }
}

function node(overrides: Partial<TaxonomyNode> = {}): TaxonomyNode {
  return {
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
    ...overrides,
  }
}

function attribute(overrides: Partial<TaxonomyAttribute> = {}): TaxonomyAttribute {
  return {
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
    ...overrides,
  }
}

function taxonomy(): TaxonomyRegistry {
  return {
    nodes: [
      node(),
      node({
        id: SUBCATEGORY_ID,
        level: "subcategory",
        parentId: CATEGORY_ID,
        slug: "bags",
        name: "Bags",
      }),
      node({
        id: PRODUCT_TYPE_ID,
        level: "product_type",
        parentId: SUBCATEGORY_ID,
        slug: "tote",
        name: "Tote",
      }),
    ],
    attributes: [attribute()],
  }
}

function store(overrides: Partial<Store> = {}): Store {
  return {
    id: STORE_ID,
    ownerAccountId: ACCOUNT_ID,
    businessId: null,
    name: "Zuri Craft House",
    description: "Handmade pieces from local artisans",
    categoryId: CATEGORY_ID,
    status: "ACTIVE",
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function product(overrides: Partial<Product> = {}): Product {
  return {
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
  }
}

function inventory(overrides: Partial<Inventory> = {}): Inventory {
  return {
    productId: PRODUCT_ID,
    storeId: STORE_ID,
    availableQuantity: 12,
    reservedQuantity: 2,
    updatedAt: AT,
    ...overrides,
  }
}

function order(overrides: Partial<Order> = {}): Order {
  return {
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
  }
}

function invoice(overrides: Partial<OrderInvoice> = {}): OrderInvoice {
  return {
    id: INVOICE_ID,
    orderId: ORDER_ID,
    storeId: STORE_ID,
    sellerAccountId: ACCOUNT_ID,
    reference: "INV-20481",
    currency: "NGN",
    itemSubtotal: "18500.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "21000.0000",
    issuedAt: AT,
    ...overrides,
  }
}

function orderDetail(overrides: Partial<SellerOrderDetail> = {}): SellerOrderDetail {
  return {
    ...order(),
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
        orderId: ORDER_ID,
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
      orderId: ORDER_ID,
      storeId: STORE_ID,
      status: "PENDING",
      acceptedAt: null,
      readyForDispatchAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      cancelledAt: null,
      createdAt: AT,
      updatedAt: AT,
    },
    invoice: null,
    ...overrides,
  }
}

function orderEvent(overrides: Partial<OrderEvent> = {}): OrderEvent {
  return {
    id: EVENT_ID,
    orderId: ORDER_ID,
    status: "PAID",
    summary: "Order paid",
    occurredAt: AT,
    ...overrides,
  }
}

function earnings(overrides: Partial<SellerEarningsData> = {}): SellerEarningsData {
  return {
    summary: {
      currency: "NGN",
      gross: "20000.0000",
      fee: "1000.0000",
      net: "19000.0000",
    },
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
    ...overrides,
  }
}

function eligibility(
  overrides: Partial<EarningsWithdrawalEligibility> = {},
): EarningsWithdrawalEligibility {
  return {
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
    ...overrides,
  }
}

function balance(overrides: Partial<WalletBalanceView> = {}): WalletBalanceView {
  return {
    currency: "NGN",
    total: "125000.0000",
    available: "120000.0000",
    pending: "5000.0000",
    withdrawable: "100000.0000",
    ...overrides,
  }
}

function payoutAccount(overrides: Partial<SellerPayoutAccount> = {}): SellerPayoutAccount {
  return {
    id: PAYOUT_ACCOUNT_ID,
    bankCode: "058",
    bankName: "GTBank",
    accountName: "Zuri Craft House",
    accountNumberMasked: "******4182",
    state: "verified",
    boundAt: AT,
    createdAt: AT,
    ...overrides,
  }
}

function analytics(overrides: Partial<MerchantSalesSummary> = {}): MerchantSalesSummary {
  return {
    storeId: STORE_ID,
    from: "2026-11-25T10:00:00.000Z",
    to: AT,
    currency: "NGN",
    orderCount: 3,
    orderStatusCounts: {
      PENDING_PAYMENT: 0,
      PAID: 1,
      ACCEPTED: 1,
      READY_FOR_DISPATCH: 0,
      DISPATCHED: 0,
      DELIVERED: 0,
      COMPLETED: 1,
      CANCELLED: 0,
      DISPUTED: 0,
      REFUNDED: 0,
    },
    grossSales: "284000.0000",
    sellerFees: "14200.0000",
    netPayout: "269800.0000",
    bestSellers: [
      {
        productId: PRODUCT_ID,
        title: "Handwoven Market Tote",
        unitsSold: 18,
        grossSales: "333000.0000",
      },
    ],
    nextCursor: null,
    ...overrides,
  }
}

function render(pathname: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={pathname}>{element}</StaticRouter>)
}

function renderWithQuery(pathname: string, element: ReactNode): string {
  const queryClient = createQueryClient()
  return render(pathname, <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>)
}

function noop() {
  return undefined
}

describe("Seller token discipline, no client calculation and prototype protection", () => {
  const sellerRoot = path.resolve("src/features/market/seller")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  function readSellerFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) return readSellerFiles(full)
      return /\.(?:ts|tsx)$/.test(entry.name) ? [full] : []
    })
  }
  const files = [
    ...readSellerFiles(sellerRoot).map((file) => ({
      name: path.relative(sellerRoot, file),
      source: readFileSync(file, "utf8"),
    })),
    {
      name: "seller-shell.tsx",
      source: readFileSync(path.resolve("src/app/shells/seller-shell.tsx"), "utf8"),
    },
  ]

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(14)
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/#[0-9a-f]{3,8}\b/i)
      expect(code, file.name).not.toMatch(/\brgba?\(/i)
      expect(code, file.name).not.toMatch(/\bhsla?\(/i)
      for (const match of code.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
        expect(declaredTokens.has(match[1] as string), `${file.name}: ${match[1]}`).toBe(true)
      }
    }
  })

  it("contains no client financial/stock parsing, reduction or ranking sort", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
      expect(code, file.name).not.toMatch(
        /\.toLocaleString\(|\.toFixed\(|\bMath\.(?:round|floor|ceil|abs|pow)\(|\bBigInt\(/,
      )
    }
    // Unary + is intentionally limited to inventory delta and numeric taxonomy
    // attribute input normalization; period bounds use date-window arithmetic.
    const sellerSource = files
      .filter((file) => file.name !== "seller-shell.tsx")
      .map((file) => file.source)
      .join("\n")
    expect(sellerSource).not.toMatch(/\+[a-zA-Z]*(Amount|Fee|Net|Payout|Price|Balance|Quantity)\b/)
  })

  it("exposes the prototype Seller gradient through the additive token only", () => {
    expect(gradientTokens.seller).toBe("var(--hivorr-gradient-seller)")
    expect(theme).toContain("--hivorr-gradient-seller: linear-gradient(")
    expect(theme).toContain("#5b21b6 0%")
    expect(theme).toContain("#7c3aed 58%")
    expect(theme).toContain("#9b66f3 100%")
    expect(gradientTokens.buy).toBe("var(--hivorr-gradient-buy)")
    expect(gradientTokens.errand).toBe("var(--hivorr-gradient-errand)")
    expect(gradientTokens.hire).toBe("var(--hivorr-gradient-hire)")
    expect(gradientTokens.offer).toBe("var(--hivorr-gradient-offer)")
  })

  it("treats an API error envelope as a refusal", () => {
    expect(() =>
      expectResult({
        error: { code: "ACTIVITY_INACTIVE", message: "Activate Sell before publishing." },
      }),
    ).toThrowError(ApiClientError)
  })
})

describe("Seller shell and routes", () => {
  it("renders the prototype Seller navigation, badge and session identity", () => {
    const html = render(
      "/earn/sell",
      <SellerShell active="seller-home" session={session()}>
        <p>Seller content</p>
      </SellerShell>,
    )
    for (const label of [
      "Overview",
      "Products",
      "Add Product",
      "Orders",
      "Inventory",
      "Invoices",
      "Sales Analysis",
      "Earnings",
      "Profile",
    ]) {
      expect(html).toContain(label)
    }
    expect(html).toContain("Seller Dashboard")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain("Seller content")
    expect(html).toContain("/earn/sell/products")
    expect(html).toContain("/earn/sell/products/new")
    expect(html).toContain("/earn/sell/orders")
    expect(html).toContain("/earn/sell/inventory")
    expect(html).toContain("/earn/sell/invoices")
    expect(html).toContain("/earn/sell/analysis")
    expect(html).toContain("/earn/sell/earnings")
    expect(html).toContain("/earn/sell/profile")
    expect(html).toContain("/activities")
    expect(html).toContain("/messages")
    expect(html).toContain('aria-current="page"')
  })

  it("registers all nine Seller screens in the route table", () => {
    const source = readFileSync(path.resolve("src/app/routes.tsx"), "utf8")
    for (const name of [
      "SellerOverviewScreen",
      "SellerProductsScreen",
      "SellerAddProductScreen",
      "SellerOrdersScreen",
      "SellerInventoryScreen",
      "SellerInvoicesScreen",
      "SellerAnalyticsScreen",
      "SellerEarningsScreen",
      "SellerProfileScreen",
    ]) {
      expect(source).toContain(name)
    }
  })

  it("keeps the shell visible while the session is loading", () => {
    const queryClient = createQueryClient()
    const html = render(
      "/earn/sell",
      <AppProviders
        client={{ session: () => new Promise<SessionResponse>(() => undefined) }}
        queryClient={queryClient}
      >
        <SellerScreen active="seller-home">{() => <p>Private seller workspace</p>}</SellerScreen>
      </AppProviders>,
    )
    expect(html).toContain("Loading your Seller workspace")
    expect(html).toContain("Seller Dashboard")
    expect(html).not.toContain("Private seller workspace")
  })
})

describe("Seller access helpers and gates", () => {
  it("allows drafts pre-approval and gates publish/stock/fulfil/invoice/earnings", () => {
    const draftOnly = sellerAccessFrom(unapprovedSession(), lane({ state: "SUBMITTED" }))
    expect(draftOnly.canDraft).toBe(true)
    expect(draftOnly.canPublish).toBe(false)
    expect(draftOnly.canInventory).toBe(false)
    expect(draftOnly.canFulfil).toBe(false)
    expect(draftOnly.canInvoice).toBe(false)
    expect(draftOnly.canEarnings).toBe(false)
    expect(draftOnly.canContinueObligations).toBe(false)

    const approved = sellerAccessFrom(session(), lane())
    expect(approved.canDraft).toBe(true)
    expect(approved.canPublish).toBe(true)
    expect(approved.canInventory).toBe(true)
    expect(approved.canFulfil).toBe(true)
    expect(approved.canInvoice).toBe(true)
    expect(approved.canEarnings).toBe(true)
    expect(approved.canContinueObligations).toBe(true)
  })

  it("keeps open obligations continuable after Sell deactivation", () => {
    const inactive = sellerAccessFrom(
      session({
        activities: [{ id: "market.sell", state: "SUSPENDED" }],
        capabilities: ["session.read"],
      }),
      lane(),
    )
    expect(inactive.activityActive).toBe(false)
    expect(inactive.canDraft).toBe(false)
    expect(inactive.canFulfil).toBe(false)
    expect(inactive.canContinueObligations).toBe(true)
  })
})

describe("Seller Overview", () => {
  it("renders server-returned store, analytics, listings and stock values", () => {
    const html = render(
      "/earn/sell",
      <SellerOverviewView
        session={session()}
        store={store({ businessId: BUSINESS_ID })}
        products={[product()]}
        inventories={[inventory()]}
        orders={[order()]}
        analytics={analytics()}
        sellerLane={lane()}
        businessLane={lane({ lane: "business" })}
      />,
    )
    expect(html).toContain("I WANT TO SELL")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain("NGN 284000.0000")
    expect(html).toContain("NGN 269800.0000")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("Available 12 · Reserved 2")
    expect(html).toContain("Business-backed")
    expect(html).toContain("Business verification")
    expect(html).not.toContain("$")
  })

  it("shows explicit empty, loading, denial and unapproved-lane states", () => {
    const empty = render(
      "/earn/sell",
      <SellerOverviewView
        session={unapprovedSession()}
        store={null}
        products={[]}
        orders={[]}
        sellerLane={lane({ state: "SUBMITTED" })}
        denial={DENIALS.ACTIVITY_INACTIVE}
        ordersDenial={DENIALS.VERIFICATION_REQUIRED}
      />,
    )
    expect(empty).toContain("Open your seller store")
    expect(empty).toContain("Create store")
    expect(empty).toContain("No product listings yet")
    expect(empty).toContain("Seller verification is not approved")
    expect(empty).toContain("Drafts remain available before approval")
    expect(empty).toContain("That activity is switched off")
    expect(empty).toContain("Verification needed first")

    const loading = render(
      "/earn/sell",
      <SellerOverviewView
        session={session()}
        store={null}
        products={[]}
        orders={[]}
        storeLoading
        productsLoading
        ordersLoading
        analyticsLoading
        sellerLane={lane()}
      />,
    )
    expect(loading).toContain("Loading your listings")
    expect(loading).toContain("Loading seller orders")
  })
})

describe("Seller Products", () => {
  function productsProps(overrides: Partial<Parameters<typeof SellerProductsView>[0]> = {}) {
    return {
      session: session(),
      sellerLane: lane(),
      products: [product()],
      inventories: { [PRODUCT_ID]: inventory() },
      onEdit: noop,
      onActionRequest: noop,
      ...overrides,
    }
  }

  it("renders server price, stock, status and real lifecycle actions", () => {
    const html = render("/earn/sell/products", <SellerProductsView {...productsProps()} />)
    expect(html).toContain("Products")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("ZC-TOTE-01")
    expect(html).toContain("NGN 18500.0000")
    expect(html).toContain("12 available · 2 reserved")
    expect(html).toContain("Edit")
    expect(html).toContain("Pause")
    expect(html).toContain("Unpublish")
    expect(html).toContain("Archive")
    expect(html).toContain("Acquisition cost, unit gross profit")
    expect(html).not.toContain("$")
  })

  it("shows draft publish action, archived lock, empty and unapproved states", () => {
    const draft = render(
      "/earn/sell/products",
      <SellerProductsView
        {...productsProps({
          session: unapprovedSession(),
          sellerLane: lane({ state: "SUBMITTED" }),
          products: [product({ status: "DRAFT" })],
        })}
      />,
    )
    expect(draft).toContain("Publish")
    expect(draft).toContain("Seller verification is not approved")
    expect(draft).toContain("Drafts remain available before approval")
    expect(draft).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Publish[\s\S]*?<\/button>/)
    expect(draft).toContain("approve seller verification before publishing")

    const archived = render(
      "/earn/sell/products",
      <SellerProductsView
        {...productsProps({
          products: [product({ status: "ARCHIVED" })],
          inventories: {},
        })}
      />,
    )
    expect(archived).toContain("Archived products cannot be edited or republished.")
    expect(archived).not.toContain(">Edit<")

    const empty = render(
      "/earn/sell/products",
      <SellerProductsView {...productsProps({ products: [], inventories: {}, loading: true })} />,
    )
    expect(empty).toContain("Loading your products")
  })

  it("renders the edit dialog with accessible fields and taxonomy controls", () => {
    const html = renderWithQuery(
      "/earn/sell/products",
      <SellerProductEditDialog
        product={product()}
        registry={taxonomy()}
        onClose={noop}
        onSaved={noop}
      />,
    )
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain("Edit Handwoven Market Tote")
    expect(html).toContain("Product title *")
    expect(html).toContain("Selling price (NGN) *")
    expect(html).toContain("Material *")
    expect(html).toContain("Product images")
    expect(html).toContain("Add images")
    expect(html).toContain("Save changes")
  })

  it("blocks edit save while taxonomy is loading or failed and offers retry", () => {
    const loading = renderWithQuery(
      "/earn/sell/products",
      <SellerProductEditDialog
        product={product()}
        registry={{ nodes: [], attributes: [] }}
        taxonomyLoading
        onClose={noop}
        onSaved={noop}
      />,
    )
    expect(loading).toContain("Loading active product taxonomy before edits can be saved")
    expect(loading).toMatch(/<button[^>]*disabled[^>]*>Save changes<\/button>/)

    const denied = renderWithQuery(
      "/earn/sell/products",
      <SellerProductEditDialog
        product={product()}
        registry={{ nodes: [], attributes: [] }}
        taxonomyDenial={DENIALS.SERVICE_UNAVAILABLE}
        onRetryTaxonomy={noop}
        onClose={noop}
        onSaved={noop}
      />,
    )
    expect(denied).toContain("Temporarily unavailable")
    expect(denied).toContain("Retry taxonomy")
    expect(denied).toMatch(/<button[^>]*disabled[^>]*>Save changes<\/button>/)
  })
})

describe("Seller Add Product", () => {
  function addProps(overrides: Partial<Parameters<typeof SellerAddProductView>[0]> = {}) {
    return {
      session: session(),
      sellerLane: lane(),
      store: store(),
      taxonomy: taxonomy(),
      onSave: async () => ({ product: product({ status: "DRAFT" }) }),
      ...overrides,
    }
  }

  it("renders the four-step draft listing flow with taxonomy and media guidance", () => {
    const html = render("/earn/sell/products/new", <SellerAddProductView {...addProps()} />)
    expect(html).toContain("Create a product listing")
    expect(html).toContain("DRAFT LISTING")
    expect(html).toContain("Product title *")
    expect(html).toContain("Fashion &amp; Beauty")
    expect(html).toContain("Select a category first")
    expect(html).toContain("Continue")
    expect(html).toContain("STEP 1 OF 4")
    expect(html).not.toContain("Unit acquisition cost")
    expect(html).not.toContain("$")
    expect(html).toMatch(/<button[^>]*aria-label="Step 2: Pricing"[^>]*disabled/)
    expect(html).not.toContain("Choose images")
  })

  it("shows store requirement and unapproved draft notice without hiding drafts", () => {
    const html = render(
      "/earn/sell/products/new",
      <SellerAddProductView
        {...addProps({
          session: unapprovedSession(),
          sellerLane: lane({ state: "SUBMITTED" }),
          store: null,
        })}
      />,
    )
    expect(html).toContain("Seller verification is not approved")
    expect(html).toContain("Create your seller store first")
    expect(html).toContain("Seller profile")
    expect(html).toContain("Drafts remain available before approval")
  })
})

describe("Seller Orders", () => {
  function ordersProps(overrides: Partial<Parameters<typeof SellerOrdersView>[0]> = {}) {
    return {
      session: session(),
      sellerLane: lane(),
      orders: [order()],
      loading: false,
      loadingMore: false,
      hasMore: false,
      onLoadMore: noop,
      statusFilter: "",
      onStatusFilterChange: noop,
      onSelectOrder: noop,
      cancelReason: "",
      onCancelReasonChange: noop,
      onOpenDialog: noop,
      onCloseDialog: noop,
      onConfirmAccept: noop,
      onConfirmReady: noop,
      onConfirmCancel: noop,
      onConfirmIssueInvoice: noop,
      ...overrides,
    }
  }

  it("renders paid order detail with server totals, items, address, events and actions", () => {
    const html = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail(),
          events: [orderEvent()],
        })}
      />,
    )
    expect(html).toContain("Seller orders")
    expect(html).toContain(`#${ORDER_ID}`)
    expect(html).toContain("NGN 21000.0000")
    expect(html).toContain("NGN 18500.0000")
    expect(html).toContain("NGN 2500.0000")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("14 Admiralty Way")
    expect(html).toContain("Order paid")
    expect(html).toContain("Accept order")
    expect(html).toContain("Cancel order")
    expect(html).toContain("Issue invoice")
    expect(html).not.toContain("Assign rider")
  })

  it("changes action affordances by server status and respects deactivation continuation", () => {
    const accepted = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "ACCEPTED", acceptedAt: AT }),
        })}
      />,
    )
    expect(accepted).toContain("Mark ready for dispatch")
    expect(accepted).toContain("Cancel order")

    const ready = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "READY_FOR_DISPATCH" }),
        })}
      />,
    )
    expect(ready).toContain("Dispatch stays in the logistics pool")
    expect(ready).toContain("Cancel order")

    const completed = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "COMPLETED" }),
        })}
      />,
    )
    expect(completed).toContain("No seller fulfilment action is available")

    const pending = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "PENDING_PAYMENT", paidAt: null }),
        })}
      />,
    )
    expect(pending).toContain("Waiting for buyer payment")

    const deactivated = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          session: session({
            activities: [{ id: "market.sell", state: "SUSPENDED" }],
            capabilities: ["session.read"],
          }),
          sellerLane: lane(),
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "ACCEPTED", acceptedAt: AT }),
        })}
      />,
    )
    expect(deactivated).toContain(
      "Sell activity is suspended — existing obligations stay available",
    )
    expect(deactivated).toContain("Mark ready for dispatch")
    expect(deactivated).toContain("Review the current status in")

    const restricted = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          session: session({
            activities: [{ id: "market.sell", state: "RESTRICTED" }],
            capabilities: ["session.read"],
          }),
          sellerLane: lane(),
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail({ status: "PAID" }),
        })}
      />,
    )
    expect(restricted).toContain(
      "Sell activity is restricted — existing obligations stay available",
    )
    expect(restricted).toContain("New drafts, publishing, stock changes, accepting orders")
    expect(restricted).toContain("disabled")
  })

  it("renders accessible cancel/accept dialogs and server refusal copy", () => {
    const cancel = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail(),
          dialog: "cancel",
          cancelReason: "Out of stock",
        })}
      />,
    )
    expect(cancel).toContain('role="dialog"')
    expect(cancel).toContain('aria-modal="true"')
    expect(cancel).toContain("Cancellation reason *")
    expect(cancel).toContain("Out of stock")
    expect(cancel).toContain("Cancel order")

    const denied = render(
      "/earn/sell/orders",
      <SellerOrdersView
        {...ordersProps({
          selectedOrderId: ORDER_ID,
          selectedOrder: orderDetail(),
          dialog: "accept",
          actionDenial: DENIALS.VERIFICATION_REQUIRED,
        })}
      />,
    )
    expect(denied).toContain("Verification needed first")
    expect(denied).toContain("Go to verification")
  })

  it("shows loading, empty and denied list states", () => {
    const loading = render(
      "/earn/sell/orders",
      <SellerOrdersView {...ordersProps({ orders: [], loading: true })} />,
    )
    expect(loading).toContain("Loading seller orders")

    const denied = render(
      "/earn/sell/orders",
      <SellerOrdersView {...ordersProps({ orders: [], denial: DENIALS.VERIFICATION_REQUIRED })} />,
    )
    expect(denied).toContain("Verification needed first")
    expect(denied).toContain("No seller orders found")
  })
})

describe("Seller Inventory", () => {
  it("renders server quantities and real adjust affordance without client totals", () => {
    const html = render(
      "/earn/sell/inventory",
      <SellerInventoryView
        session={session()}
        sellerLane={lane()}
        products={[product()]}
        inventories={{ [PRODUCT_ID]: inventory() }}
      />,
    )
    expect(html).toContain("Inventory")
    expect(html).toContain("Available")
    expect(html).toContain("12")
    expect(html).toContain("Reserved")
    expect(html).toContain("Adjust")
    expect(html).toContain("does not sum units")
    expect(html).not.toContain("Stock value")
  })

  it("locks archived stock, shows denial/loading and opens the adjustment dialog", () => {
    const archived = render(
      "/earn/sell/inventory",
      <SellerInventoryView
        session={session()}
        sellerLane={lane()}
        products={[product({ status: "ARCHIVED" })]}
        inventories={{ [PRODUCT_ID]: inventory() }}
      />,
    )
    expect(archived).toContain("Archived stock cannot be changed.")
    expect(archived).not.toContain(">Adjust<")

    const empty = render(
      "/earn/sell/inventory",
      <SellerInventoryView
        session={unapprovedSession()}
        sellerLane={lane({ state: "SUBMITTED" })}
        products={[]}
        inventories={{}}
        loading
        denial={DENIALS.VERIFICATION_REQUIRED}
      />,
    )
    expect(empty).toContain("Loading inventory")
    expect(empty).toContain("Verification needed first")
    expect(empty).toContain("Seller verification is not approved")

    const noProducts = render(
      "/earn/sell/inventory",
      <SellerInventoryView
        session={session()}
        sellerLane={lane()}
        products={[]}
        inventories={{}}
      />,
    )
    expect(noProducts).toContain("No products to manage yet")

    const unapproved = render(
      "/earn/sell/inventory",
      <SellerInventoryView
        session={unapprovedSession()}
        sellerLane={lane({ state: "SUBMITTED" })}
        products={[product()]}
        inventories={{ [PRODUCT_ID]: inventory() }}
      />,
    )
    expect(unapproved).toContain("Seller verification is not approved")
    expect(unapproved).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Adjust[\s\S]*?<\/button>/)
    expect(unapproved).toContain("approve seller verification before adjusting stock")

    const dialog = renderWithQuery(
      "/earn/sell/inventory",
      <SellerInventoryAdjustDialog
        product={product()}
        inventory={inventory()}
        onClose={noop}
        onAdjusted={noop}
      />,
    )
    expect(dialog).toContain('role="dialog"')
    expect(dialog).toContain("Adjust inventory")
    expect(dialog).toContain("Quantity change *")
    expect(dialog).toContain("Reason *")
    expect(dialog).toContain("Stock received")
    expect(dialog).toContain("Save adjustment")
  })
})

describe("Seller Invoices", () => {
  it("renders issued/not-issued orders and immutable preview without dead controls", () => {
    const issued = order({ invoiceReference: "INV-20481", status: "COMPLETED" })
    const html = render(
      "/earn/sell/invoices",
      <SellerInvoicesView
        session={session()}
        sellerLane={lane()}
        orders={[issued, order()]}
        hasMore={false}
        onLoadMore={noop}
        onPreview={noop}
        onIssueRequest={noop}
      />,
    )
    expect(html).toContain("Invoices &amp; documents")
    expect(html).toContain("INV-20481")
    expect(html).toContain("Preview")
    expect(html).toContain("Issue invoice")
    expect(html).toContain("Not issued")
    expect(html).toContain("Downloading or sending invoice documents is not available")
    expect(html).not.toContain(">Download<")
    expect(html).not.toContain("Send invoice")

    const preview = render(
      "/earn/sell/invoices",
      <SellerInvoicePreviewDialog order={issued} invoice={invoice()} onClose={noop} />,
    )
    expect(preview).toContain('role="dialog"')
    expect(preview).toContain("Invoice INV-20481")
    expect(preview).toContain("NGN 18500.0000")
    expect(preview).toContain("NGN 2500.0000")
    expect(preview).toContain("NGN 21000.0000")
    expect(preview).toContain("Payment status is separate")
  })

  it("shows empty, loading and denied invoice states", () => {
    const empty = render(
      "/earn/sell/invoices",
      <SellerInvoicesView
        session={session()}
        sellerLane={lane()}
        orders={[]}
        loading
        hasMore={false}
        onLoadMore={noop}
        onPreview={noop}
        onIssueRequest={noop}
        denial={DENIALS.FORBIDDEN}
      />,
    )
    expect(empty).toContain("Loading invoices")
    expect(empty).toContain("Not allowed on this account")
  })
})

describe("Seller Sales Analysis", () => {
  function analyticsProps(overrides: Partial<Parameters<typeof SellerAnalyticsView>[0]> = {}) {
    return {
      period: "30d" as const,
      onPeriodChange: noop,
      summary: analytics(),
      bestSellers: analytics().bestSellers,
      loading: false,
      loadingMore: false,
      hasMore: false,
      onLoadMore: noop,
      ...overrides,
    }
  }

  it("renders server totals, status counts and best sellers without client ranking", () => {
    const html = render("/earn/sell/analysis", <SellerAnalyticsView {...analyticsProps()} />)
    expect(html).toContain("Sales Analysis")
    expect(html).toContain("NGN 284000.0000")
    expect(html).toContain("NGN 14200.0000")
    expect(html).toContain("NGN 269800.0000")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("18 units sold")
    expect(html).toContain("NGN 333000.0000")
    expect(html).toContain("7 days")
    expect(html).toContain("30 days")
    expect(html).toContain("90 days")
    expect(html).toContain("No time-series chart is drawn")
    expect(html).not.toContain("$")
  })

  it("shows empty, loading and denial states", () => {
    const empty = render(
      "/earn/sell/analysis",
      <SellerAnalyticsView
        {...analyticsProps({ summary: undefined, bestSellers: [], loading: true })}
      />,
    )
    expect(empty).toContain("Loading best-selling products")
    expect(empty).toContain("Loading order status counts")

    const denied = render(
      "/earn/sell/analysis",
      <SellerAnalyticsView
        {...analyticsProps({
          summary: undefined,
          bestSellers: [],
          denial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(denied).toContain("Temporarily unavailable")
    expect(denied).toContain("No reportable sales in this period")
  })
})

describe("Seller Earnings", () => {
  function earningsProps(overrides: Partial<Parameters<typeof SellerEarningsView>[0]> = {}) {
    return {
      earnings: earnings(),
      eligibility: eligibility(),
      balances: [balance()],
      accounts: [payoutAccount()],
      loading: false,
      hasMore: false,
      loadingMore: false,
      onLoadMore: noop,
      withdrawOpen: false,
      payoutAccountId: PAYOUT_ACCOUNT_ID,
      onPayoutAccountChange: noop,
      amount: "19000.0000",
      onAmountChange: noop,
      onOpenWithdraw: noop,
      onCloseWithdraw: noop,
      onConfirmWithdraw: noop,
      ...overrides,
    }
  }

  it("renders server wallet, earnings summary, entries, eligibility and withdrawal controls", () => {
    const html = render("/earn/sell/earnings", <SellerEarningsView {...earningsProps()} />)
    expect(html).toContain("Earnings")
    expect(html).toContain("NGN 125000.0000")
    expect(html).toContain("NGN 20000.0000")
    expect(html).toContain("NGN 1000.0000")
    expect(html).toContain("NGN 19000.0000")
    expect(html).toContain("Gross earnings (latest page)")
    expect(html).toContain("Summary tiles show the server summary for the newest earnings page")
    expect(html).toContain("Released")
    expect(html).toContain("500 bps")
    expect(html).toContain("Eligible to withdraw")
    expect(html).toContain("Withdraw earnings")
    expect(html).toContain("GTBank · ******4182")
    expect(html).toContain("No client calculation")
    expect(html).not.toContain("$")
  })

  it("renders a partial-refund outcome entry without a commission rate", () => {
    const html = render(
      "/earn/sell/earnings",
      <SellerEarningsView
        {...earningsProps({
          earnings: {
            summary: {
              currency: "NGN",
              gross: "15000.0000",
              fee: "0.0000",
              net: "15000.0000",
            },
            entries: [
              {
                ...earnings().entries[0]!,
                itemSubtotal: "15000.0000",
                sellerCommissionBps: null,
                sellerCommission: "0.0000",
                sellerPayout: "15000.0000",
                releaseTrigger: "DUAL_CONTROL_OUTCOME",
              },
            ],
          },
        })}
      />,
    )
    expect(html).toContain(
      "Partial refund outcome: commission rate not applicable; realized net-of-refund basis",
    )
    expect(html).not.toContain("null bps")
  })

  it("shows pagination for older earnings pages without claiming a lifetime total", () => {
    const html = render(
      "/earn/sell/earnings",
      <SellerEarningsView
        {...earningsProps({ hasMore: true, loadingMore: false, onLoadMore: noop })}
      />,
    )
    expect(html).toContain("Load more earnings")
    expect(html).toContain("Load more pages to")
  })

  it("shows all server withdrawal denial reasons and disabled action", () => {
    const blocked = eligibility({
      eligible: false,
      tier: "tier_0",
      activityActive: false,
      laneApproved: false,
      payoutDestinationVerified: false,
      payoutAccountRequired: true,
      withdrawableBalance: "0.0000",
      withdrawalLimitConfigured: false,
      reasons: [
        "ACTIVITY_INACTIVE",
        "LANE_NOT_APPROVED",
        "KYC_REQUIRED",
        "PAYOUT_ACCOUNT_REQUIRED",
        "INSUFFICIENT_FUNDS",
        "LIMIT_NOT_CONFIGURED",
      ],
    })
    const html = render(
      "/earn/sell/earnings",
      <SellerEarningsView {...earningsProps({ eligibility: blocked })} />,
    )
    expect(html).toContain("Withdrawal is not available yet")
    expect(html).toContain("Sell activity is not active")
    expect(html).toContain("Seller verification is not approved")
    expect(html).toContain("Raise your identity tier first")
    expect(html).toContain("Add a verified payout account")
    expect(html).toContain("No withdrawable balance yet")
    expect(html).toContain("Withdrawal limits are not configured")
    expect(html).toContain("disabled")
  })

  it("renders the withdrawal dialog and empty/denied states", () => {
    const dialog = render(
      "/earn/sell/earnings",
      <SellerEarningsView
        {...earningsProps({
          withdrawOpen: true,
          withdrawDenial: DENIALS.PAYOUT_ACCOUNT_REQUIRED,
        })}
      />,
    )
    expect(dialog).toContain('role="dialog"')
    expect(dialog).toContain("No payout account yet")
    expect(dialog).toContain("Add a payout account")

    const empty = render(
      "/earn/sell/earnings",
      <SellerEarningsView
        {...earningsProps({
          earnings: { summary: earnings().summary, entries: [] },
          accounts: [],
          balances: [],
          eligibility: undefined,
          loading: true,
        })}
      />,
    )
    expect(empty).toContain("No reportable seller earnings yet")
    expect(empty).toContain("Loading withdrawal eligibility")
  })
})

describe("Seller Profile", () => {
  function profileProps(overrides: Partial<Parameters<typeof SellerProfileView>[0]> = {}) {
    return {
      session: session(),
      store: store({ businessId: BUSINESS_ID }),
      taxonomy: taxonomy(),
      activities: [
        { id: "market.sell" as const, state: "ACTIVE" as const },
        { id: "market.buy" as const, state: "ACTIVE" as const },
      ],
      lanes: [
        lane({ lane: "identity" }),
        lane({ lane: "seller" }),
        lane({ lane: "kyc" }),
        lane({ lane: "business" }),
      ],
      payoutAccounts: [payoutAccount()],
      onSignOut: noop,
      onDismissSignOutDenial: noop,
      ...overrides,
    }
  }

  it("renders business-backed store state without exposing legal-name data", () => {
    const storeWithExtra = {
      ...store({ businessId: BUSINESS_ID }),
      legalName: "SECRET LEGAL NAME LTD",
    } as unknown as Store
    const html = render(
      "/earn/sell/profile",
      <SellerProfileView {...profileProps({ store: storeWithExtra })} />,
    )
    expect(html).toContain("Profile &amp; account")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain("Business-backed")
    expect(html).toContain("Business verification")
    expect(html).toContain("Verification lanes")
    expect(html).toContain("Seller lane")
    expect(html).toContain("Activity identities")
    expect(html).toContain("Sign out")
    expect(html).not.toContain("SECRET LEGAL NAME LTD")
    expect(html).toContain("registration details stay private")
  })

  it("shows a visible reason when store actions are disabled by inactive Sell activity", () => {
    const inactive = session({
      activities: [{ id: "market.sell", state: "SUSPENDED" }],
      capabilities: ["session.read"],
    })
    const html = render(
      "/earn/sell/profile",
      <SellerProfileView {...profileProps({ session: inactive, store: store() })} />,
    )
    expect(html).toContain("Store changes are disabled because Sell activity is suspended.")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Edit store<\/button>/)
  })

  it("renders empty store, loading/denial and accessible store dialog", () => {
    const empty = render(
      "/earn/sell/profile",
      <SellerProfileView
        {...profileProps({
          store: null,
          activities: [],
          lanes: [],
          payoutAccounts: [],
          loading: true,
          denial: DENIALS.FORBIDDEN,
          signOutDenial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(empty).toContain("Loading seller store")
    expect(empty).toContain("Not allowed on this account")
    expect(empty).toContain("Temporarily unavailable")
    expect(empty).toContain("No payout account yet")

    const noStore = render(
      "/earn/sell/profile",
      <SellerProfileView
        {...profileProps({
          store: null,
          activities: [],
          lanes: [],
          payoutAccounts: [],
        })}
      />,
    )
    expect(noStore).toContain("No seller store yet")

    const dialog = renderWithQuery(
      "/earn/sell/profile",
      <SellerStoreDialog store={null} registry={taxonomy()} onClose={noop} onSaved={noop} />,
    )
    expect(dialog).toContain('role="dialog"')
    expect(dialog).toContain("Create your seller store")
    expect(dialog).toContain("Store name *")
    expect(dialog).toContain("Store category")
    expect(dialog).toContain("Pickup address *")
    expect(dialog).toContain("Pickup city *")
    expect(dialog).toContain("Pickup state *")
    expect(dialog).toContain("Pickup country *")
    expect(dialog).toContain("Pickup postal code")
    expect(dialog).toContain('value="NG"')
    expect(dialog).toContain(
      "Your pickup address is used only to calculate delivery fees. It is never shown on public storefront views, receipts or request pools.",
    )
    expect(dialog).toContain("Create store")

    const editDialog = renderWithQuery(
      "/earn/sell/profile",
      <SellerStoreDialog
        store={{
          id: STORE_ID,
          ownerAccountId: ACCOUNT_ID,
          businessId: null,
          name: "Zuri Craft House",
          description: "Homeware from Lagos",
          categoryId: null,
          status: "ACTIVE",
          pickupAddress: {
            addressLine1: "18 Admiralty Way",
            addressLine2: "Suite 4",
            city: "Lagos",
            state: "Lagos",
            country: "NG",
            postalCode: "106104",
          },
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }}
        registry={taxonomy()}
        onClose={noop}
        onSaved={noop}
      />,
    )
    expect(editDialog).toContain('value="18 Admiralty Way"')
    expect(editDialog).toContain('value="Suite 4"')
    expect(editDialog).toContain('value="106104"')
    expect(editDialog).toContain("Save store")
  })

  it("validates and builds the seller pickup address payload", () => {
    expect(
      buildStorePickupAddress({
        addressLine1: " 18 Admiralty Way ",
        addressLine2: " Suite 4 ",
        city: " Lagos ",
        state: " Lagos ",
        country: "ng",
        postalCode: " 106104 ",
      }),
    ).toEqual({
      pickupAddress: {
        addressLine1: "18 Admiralty Way",
        addressLine2: "Suite 4",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
        postalCode: "106104",
      },
    })
    expect(
      buildStorePickupAddress({
        addressLine1: "x",
        addressLine2: "",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
        postalCode: "",
      }).error,
    ).toContain("pickup address")
    expect(
      buildStorePickupAddress({
        addressLine1: "18 Admiralty Way",
        addressLine2: "",
        city: "Lagos",
        state: "Lagos",
        country: "N1",
        postalCode: "",
      }).error,
    ).toContain("two-letter country code")
  })
})

describe("Seller helpers", () => {
  it("builds strict product attributes and validates required taxonomy values", () => {
    const definitions = [attribute()]
    expect(buildProductAttributes(definitions, { material: " Cotton " })).toEqual({
      attributes: { material: "Cotton" },
    })
    expect(buildProductAttributes(definitions, {}).error).toBe("Enter Material.")
    const numberDef = attribute({ key: "weight", label: "Weight", dataType: "number" })
    expect(buildProductAttributes([numberDef], { weight: "2.5" })).toEqual({
      attributes: { weight: 2.5 },
    })
    expect(buildProductAttributes([numberDef], { weight: "two" }).error).toBe(
      "Weight must be a number.",
    )
    const boolDef = attribute({
      key: "handmade",
      label: "Handmade",
      dataType: "boolean",
      isRequired: false,
    })
    expect(buildProductAttributes([boolDef], { handmade: "true" })).toEqual({
      attributes: { handmade: true },
    })
    const enumDef = attribute({
      key: "colour",
      label: "Colour",
      dataType: "enum",
      enumValues: ["Indigo", "Natural"],
      isRequired: false,
    })
    expect(buildProductAttributes([enumDef], { colour: "Indigo" })).toEqual({
      attributes: { colour: "Indigo" },
    })
    expect(buildProductAttributes([enumDef], { colour: "Red" }).error).toBe(
      "Choose a supported value for Colour.",
    )
  })

  it("exposes taxonomy selectors without sorting and preserves server order", () => {
    const registry = taxonomy()
    expect(taxonomyNodesForLevel(registry, "category").map((entry) => entry.name)).toEqual([
      "Fashion & Beauty",
    ])
    expect(taxonomySubcategories(registry, CATEGORY_ID).map((entry) => entry.name)).toEqual([
      "Bags",
    ])
    expect(taxonomyProductTypes(registry, SUBCATEGORY_ID).map((entry) => entry.name)).toEqual([
      "Tote",
    ])
    expect(taxonomyAttributes(registry, PRODUCT_TYPE_ID).map((entry) => entry.key)).toEqual([
      "material",
    ])
    expect(taxonomyNodeName(registry, CATEGORY_ID)).toBe("Fashion & Beauty")
    expect(taxonomyNodeName(registry, null)).toBe("Not selected")
    expect(attributeFormFromProduct(product())).toEqual({ material: "Cotton" })
  })

  it("validates media files and returns refusals for unsupported uploads", async () => {
    const fakeFile = (type: string, size: number): File =>
      ({ name: "image", type, size }) as unknown as File
    expect(validateProductMediaFiles([])).toBeUndefined()
    expect(validateProductMediaFiles([fakeFile("image/jpeg", 100)])).toBeUndefined()
    expect(validateProductMediaFiles([fakeFile("application/pdf", 100)])).toContain("JPEG")
    expect(validateProductMediaFiles([fakeFile("image/png", 11 * 1024 * 1024)])).toContain("10 MiB")
    expect(PRODUCT_MEDIA_MAX_COUNT).toBe(10)
    const tooMany = Array.from({ length: 11 }, () => fakeFile("image/jpeg", 100))
    expect(validateProductMediaFiles(tooMany)).toContain("up to 10")
    const refused = await uploadProductMediaFile(fakeFile("application/pdf", 100))
    expect(refused.denial?.title).toBe("Check the details")
    expect(refused.mediaKey).toBeUndefined()
  })

  it("uploads signed public-media files with the server-issued URL and headers", async () => {
    const file = { name: "tote.jpg", type: "image/jpeg", size: 1200 } as unknown as File
    const begin = vi.spyOn(apiClient, "beginProductMediaUpload").mockResolvedValue({
      mediaKey: "public-media/products/test/tote.jpg",
      bucket: "public-media",
      uploadUrl: "https://upload.example.test/media",
      headers: { "content-type": "image/jpeg" },
      expiresAt: AT,
      publicUrl: null,
    } as never)
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 } as Response)
    vi.stubGlobal("fetch", fetchMock)
    try {
      const outcome = await uploadProductMediaFile(file)
      expect(outcome).toEqual({ mediaKey: "public-media/products/test/tote.jpg" })
      expect(begin).toHaveBeenCalledWith({ contentType: "image/jpeg", sizeBytes: 1200 })
      expect(fetchMock).toHaveBeenCalledWith("https://upload.example.test/media", {
        method: "PUT",
        headers: { "content-type": "image/jpeg" },
        body: file,
      })

      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 } as Response)
      const refused = await uploadProductMediaFile(file)
      expect(refused.mediaKey).toBeUndefined()
      expect(refused.denial?.explanation).toContain("403")
    } finally {
      begin.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("tracks partial media attachments and retries only remaining files without reused positions", async () => {
    const fileA = { name: "a.jpg", type: "image/jpeg", size: 1200 } as unknown as File
    const fileB = { name: "b.jpg", type: "image/jpeg", size: 1300 } as unknown as File
    let uploads = 0
    const begin = vi.spyOn(apiClient, "beginProductMediaUpload").mockImplementation(async () => {
      uploads += 1
      return {
        mediaKey: `public-media/products/test/img-${uploads}.jpg`,
        bucket: "public-media",
        uploadUrl: `https://upload.example.test/${uploads}`,
        headers: { "content-type": "image/jpeg" },
        expiresAt: AT,
        publicUrl: null,
      } as never
    })
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 } as Response)
    vi.stubGlobal("fetch", fetchMock)
    const add = vi
      .spyOn(apiClient, "addProductMedia")
      .mockResolvedValueOnce({
        id: "01900000-0000-7000-8000-000000000193",
        productId: PRODUCT_ID,
        mediaKey: "public-media/products/test/img-1.jpg",
        contentType: "image/jpeg",
        sizeBytes: 1200,
        position: 0,
        createdAt: AT,
      } as never)
      .mockResolvedValueOnce({
        error: { code: "CONFLICT", message: "That product media position is already used." },
      } as never)
      .mockResolvedValueOnce({
        id: "01900000-0000-7000-8000-000000000194",
        productId: PRODUCT_ID,
        mediaKey: "public-media/products/test/img-3.jpg",
        contentType: "image/jpeg",
        sizeBytes: 1300,
        position: 1,
        createdAt: AT,
      } as never)
    try {
      const first = await attachProductMediaFiles(PRODUCT_ID, [fileA, fileB])
      expect(first.attached).toHaveLength(1)
      expect(first.remainingFiles).toEqual([fileB])
      expect(first.denial?.title).toBe("Not possible in the current state")
      expect(add.mock.calls[0]?.[1]).toEqual({
        mediaKey: "public-media/products/test/img-1.jpg",
      })

      const retry = await attachProductMediaFiles(PRODUCT_ID, first.remainingFiles)
      expect(retry.attached).toHaveLength(1)
      expect(retry.remainingFiles).toEqual([])
      expect(retry.denial).toBeUndefined()
      expect(add.mock.calls[2]?.[1]).toEqual({
        mediaKey: "public-media/products/test/img-3.jpg",
      })
    } finally {
      begin.mockRestore()
      add.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("preserves existing attributes when taxonomy definitions are unavailable for an unchanged type", () => {
    expect(
      productUpdateAttributes({
        productTypeId: PRODUCT_TYPE_ID,
        originalProductTypeId: PRODUCT_TYPE_ID,
        definitions: [],
        values: {},
        existingAttributes: { material: "Cotton" },
      }),
    ).toEqual({})
    expect(
      productUpdateAttributes({
        productTypeId: PRODUCT_TYPE_ID,
        originalProductTypeId: PRODUCT_TYPE_ID,
        definitions: [attribute()],
        values: {},
        existingAttributes: { material: "Cotton" },
      }).error,
    ).toBe("Enter Material.")
    expect(
      productUpdateAttributes({
        productTypeId: "",
        originalProductTypeId: PRODUCT_TYPE_ID,
        definitions: [],
        values: {},
        existingAttributes: { material: "Cotton" },
      }),
    ).toEqual({ attributes: {} })
  })

  it("constructs server ETag headers and idempotency/earnings cursors", () => {
    expect(sellerOrderIfMatchHeaders(AT)).toEqual({ "If-Match": `"${AT}"` })
    const generate = vi.fn(() => "generated-key")
    expect(nextWithdrawalKey("existing-key", generate)).toBe("existing-key")
    expect(generate).not.toHaveBeenCalled()
    expect(nextWithdrawalKey(null, generate)).toBe("generated-key")
    expect(generate).toHaveBeenCalledTimes(1)
    const page = Array.from({ length: 50 }, (_, index) => ({
      ...earnings().entries[0]!,
      settlementId: `01900000-0000-7000-8000-${String(index).padStart(12, "0")}`,
    }))
    expect(earningsNextCursor(page.slice(0, 49))).toBeUndefined()
    expect(earningsNextCursor(page)).toEqual({
      before: AT,
      beforeId: "01900000-0000-7000-8000-000000000049",
    })
  })

  it("computes analytics period bounds and maps order status affordances", () => {
    const anchor = new Date(AT)
    const bounds = analyticsPeriodBounds("7d", anchor)
    expect(bounds.to).toBe(AT)
    expect(bounds.from).toBe("2026-12-16T10:00:00.000Z")
    expect(ANALYTICS_PERIODS.map((entry) => entry.value)).toEqual(["7d", "30d", "90d"])
    expect(canSellerCancelOrderStatus("PAID")).toBe(true)
    expect(canSellerCancelOrderStatus("READY_FOR_DISPATCH")).toBe(true)
    expect(canSellerCancelOrderStatus("DISPATCHED")).toBe(false)
    expect(canIssueOrderInvoiceStatus("PAID")).toBe(true)
    expect(canIssueOrderInvoiceStatus("CANCELLED")).toBe(false)
    expect(orderReference(order({ invoiceReference: "INV-20481" }))).toBe("INV-20481")
    expect(orderReference(order())).toBe(ORDER_ID)
  })

  it("provides human copy for every server withdrawal reason code", () => {
    for (const code of EARNINGS_WITHDRAWAL_REASON_CODES) {
      const copy: DenialCopy = WITHDRAWAL_REASON_COPY[code]
      expect(copy.title.length).toBeGreaterThan(0)
      expect(copy.explanation.length).toBeGreaterThan(0)
    }
  })

  it("renders taxonomy controls with active options and no dead fields", () => {
    const html = render(
      "/earn/sell/products/new",
      <SellerTaxonomyFields
        registry={taxonomy()}
        categoryId={CATEGORY_ID}
        subcategoryId={SUBCATEGORY_ID}
        productTypeId={PRODUCT_TYPE_ID}
        attributes={{ material: "Cotton" }}
        onCategoryChange={noop}
        onSubcategoryChange={noop}
        onProductTypeChange={noop}
        onAttributeChange={noop}
      />,
    )
    expect(html).toContain("Category *")
    expect(html).toContain("Fashion &amp; Beauty")
    expect(html).toContain("Bags")
    expect(html).toContain("Tote")
    expect(html).toContain("Material *")
    expect(html).toContain("Cotton")
    expect(html).toContain("controlled by Hivorr administrators")
  })
})
