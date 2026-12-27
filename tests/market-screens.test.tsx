import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { ApiClientError, type SessionResponse } from "../packages/api-client/src/index"
import { DENIALS } from "../packages/shared/src/index"
import type {
  Cart,
  CheckoutSummary,
  LaneStatus,
  Order,
  OrderDetail,
  OrderEvent,
  PublicProduct,
  PublicStore,
  SplitSettlement,
  TaxonomyNode,
  WalletBalanceView,
  WalletStatementEntry,
} from "@hivorr/shared"

import { MarketScreen, MarketShell } from "../src/app/shells/market-shell"
import { MarketStatTile } from "../src/features/market/ui"
import { SellerStatTile } from "../src/features/market/seller/ui"
import { ProStatCard } from "../src/features/services/professional/ui"
import { expectResult } from "../src/app/expect-result"
import {
  EMPTY_MARKET_ADDRESS,
  MarketBrowseView,
  MarketCartView,
  MarketCheckoutView,
  MarketFilterDialog,
  MarketHomeView,
  MarketOrderConfirmationView,
  MarketOrderDetailView,
  MarketOrdersView,
  MarketPaymentsView,
  MarketProductView,
  MarketProfileView,
  MarketSavedView,
} from "../src/features/market"
import type {
  MarketAddressFormState,
  MarketOrderDialog,
  MarketPayoutAccount,
} from "../src/features/market"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const STORE_ID = "01900000-0000-7000-8000-000000000101"
const PRODUCT_ID = "01900000-0000-7000-8000-000000000111"
const PRODUCT_ID_2 = "01900000-0000-7000-8000-000000000112"
const CATEGORY_ID = "01900000-0000-7000-8000-000000000121"
const CART_ID = "01900000-0000-7000-8000-000000000131"
const CART_ITEM_ID = "01900000-0000-7000-8000-000000000132"
const ORDER_ID = "01900000-0000-7000-8000-000000000141"
const ORDER_ID_2 = "01900000-0000-7000-8000-000000000142"
const ORDER_ITEM_ID = "01900000-0000-7000-8000-000000000151"
const EVENT_ID = "01900000-0000-7000-8000-000000000161"
const EVENT_ID_2 = "01900000-0000-7000-8000-000000000162"
const SETTLEMENT_ID = "01900000-0000-7000-8000-000000000171"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000181"
const AT = "2026-12-23T10:00:00.000Z"

function session(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    sessionId: "session-1",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "amara@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-24T10:00:00.000Z",
    idleExpiresAt: "2026-12-23T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "amara@example.test",
      displayName: "Amara Diallo",
      status: "active",
    },
    activities: [{ id: "market.buy", state: "ACTIVE" }],
    capabilities: ["session.read", "market.buy"],
    kycTier: "tier_1",
    ...overrides,
  }
}

function category(overrides: Partial<TaxonomyNode> = {}): TaxonomyNode {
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

function store(overrides: Partial<PublicStore> = {}): PublicStore {
  return {
    id: STORE_ID,
    name: "Zuri Craft House",
    description: "Handmade pieces from local artisans",
    categoryId: CATEGORY_ID,
    ...overrides,
  }
}

function product(overrides: Partial<PublicProduct> = {}): PublicProduct {
  return {
    id: PRODUCT_ID,
    storeId: STORE_ID,
    title: "Handwoven Market Tote",
    description: "A durable everyday tote handwoven by local artisans.",
    categoryId: CATEGORY_ID,
    subcategoryId: null,
    productTypeId: null,
    attributes: { Material: "Cotton" },
    priceAmount: "18500.0000",
    currency: "NGN",
    mediaKeys: [`public-media/products/${PRODUCT_ID}/tote.jpg`],
    inStock: true,
    status: "PUBLISHED",
    publishedAt: AT,
    ...overrides,
  }
}

function cart(overrides: Partial<Cart> = {}): Cart {
  return {
    id: CART_ID,
    buyerAccountId: ACCOUNT_ID,
    storeId: STORE_ID,
    status: "ACTIVE",
    items: [
      {
        id: CART_ITEM_ID,
        cartId: CART_ID,
        productId: PRODUCT_ID,
        storeId: STORE_ID,
        productTitle: "Handwoven Market Tote",
        mediaKey: `public-media/products/${PRODUCT_ID}/tote.jpg`,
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
    ...overrides,
  }
}

function checkoutSummary(overrides: Partial<CheckoutSummary> = {}): CheckoutSummary {
  return {
    cartId: CART_ID,
    storeId: STORE_ID,
    items: cart().items,
    itemSubtotal: "37000.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "39500.0000",
    currency: "NGN",
    ...overrides,
  }
}

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID,
    buyerAccountId: ACCOUNT_ID,
    sellerAccountId: OTHER_ACCOUNT_ID,
    storeId: STORE_ID,
    riderAccountId: null,
    status: "PENDING_PAYMENT",
    itemSubtotal: "37000.0000",
    deliveryFee: "2500.0000",
    buyerPayment: "39500.0000",
    currency: "NGN",
    invoiceReference: "INV-20481",
    placedAt: AT,
    paidAt: null,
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

function orderDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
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
        quantity: 2,
        lineSubtotalAmount: "37000.0000",
        currency: "NGN",
      },
    ],
    ...overrides,
  }
}

function orderEvent(overrides: Partial<OrderEvent> = {}): OrderEvent {
  return {
    id: EVENT_ID,
    orderId: ORDER_ID,
    status: "PENDING_PAYMENT",
    summary: "Order placed",
    occurredAt: AT,
    ...overrides,
  }
}

function settlement(overrides: Partial<SplitSettlement> = {}): SplitSettlement {
  return {
    id: SETTLEMENT_ID,
    activityId: "market.buy",
    activityRef: ORDER_ID,
    escrowId: "01900000-0000-7000-8000-000000000172",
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
    fundingEntryId: "01900000-0000-7000-8000-000000000173",
    releaseEntryId: null,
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

function statementEntry(overrides: Partial<WalletStatementEntry> = {}): WalletStatementEntry {
  return {
    postingId: "01900000-0000-7000-8000-000000000191",
    entryId: "01900000-0000-7000-8000-000000000192",
    reference: "HSBC-001",
    entryKind: "escrow_hold",
    currency: "NGN",
    direction: "debit",
    amount: "21000.0000",
    signedAmount: "-21000.0000",
    activityId: "market.buy",
    occurredAt: AT,
    ...overrides,
  }
}

function payoutAccount(overrides: Partial<MarketPayoutAccount> = {}): MarketPayoutAccount {
  return {
    id: PAYOUT_ACCOUNT_ID,
    bankCode: "058",
    bankName: "GTBank",
    accountName: "Amara Diallo",
    accountNumberMasked: "******4182",
    state: "verified",
    boundAt: AT,
    createdAt: AT,
    ...overrides,
  }
}

function lane(overrides: Partial<LaneStatus> = {}): LaneStatus {
  return {
    lane: "identity",
    state: "APPROVED",
    reasonCode: null,
    hasActiveSubmission: true,
    updatedAt: AT,
    ...overrides,
  }
}

function render(pathname: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={pathname}>{element}</StaticRouter>)
}

function noop() {
  return undefined
}

describe("Local Market token discipline and no client calculation", () => {
  const marketRoot = path.resolve("src/features/market")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  const files = [
    ...readdirSync(marketRoot)
      .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
      .map((entry) => ({
        name: entry,
        source: readFileSync(path.join(marketRoot, entry), "utf8"),
      })),
    {
      name: "market-shell.tsx",
      source: readFileSync(path.resolve("src/app/shells/market-shell.tsx"), "utf8"),
    },
  ]

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(9)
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

  it("contains no client financial arithmetic, parsing or ranking sort", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
    }
  })

  it("treats an API error envelope as a refusal", () => {
    expect(() =>
      expectResult({
        error: { code: "ACTIVITY_INACTIVE", message: "Activate Buy before shopping." },
      }),
    ).toThrowError(ApiClientError)
  })
})

describe("Local Market shell", () => {
  it("renders the approved navigation, cart badge and session identity", () => {
    const html = render(
      "/explore/market",
      <MarketShell active="market-home" session={session()} cartCount={2}>
        <p>Market content</p>
      </MarketShell>,
    )
    for (const label of [
      "Market Home",
      "Browse Products",
      "Saved Products",
      "Cart",
      "My Orders",
      "Payments",
      "Profile",
    ]) {
      expect(html).toContain(label)
    }
    expect(html).toContain("Local Market")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("Market content")
    expect(html).toContain("/explore/market/browse")
    expect(html).toContain("/explore/market/orders")
    expect(html).toContain("/explore/market/payments")
    expect(html).toContain("/explore/market/profile")
    expect(html).toContain("/activities")
    expect(html).toContain("/messages")
    expect(html).toContain('aria-label="Cart, 2 items"')
    expect(html).toContain('aria-current="page"')
  })

  it("registers the Local Market route/manifest names used by the shell", () => {
    const source = readFileSync(path.resolve("src/app/routes.tsx"), "utf8")
    for (const name of [
      "MarketHomeScreen",
      "MarketBrowseScreen",
      "MarketSavedScreen",
      "MarketProductScreen",
      "MarketCartScreen",
      "MarketCheckoutScreen",
      "MarketOrderConfirmationScreen",
      "MarketOrdersScreen",
      "MarketOrderDetailScreen",
      "MarketPaymentsScreen",
      "MarketProfileScreen",
    ]) {
      expect(source).toContain(name)
    }
    expect(MarketScreen).toBeTypeOf("function")
  })
})

describe("Market Home", () => {
  it("renders prototype hierarchy, categories, server-priced products and store links", () => {
    const html = render(
      "/explore/market",
      <MarketHomeView
        session={session()}
        categories={[category()]}
        products={[product()]}
        stores={[store()]}
        search=""
        onSearchChange={noop}
        onSearchSubmit={noop}
      />,
    )
    expect(html).toContain("SHOP LOCAL. DISCOVER MORE.")
    expect(html).toContain("Everything you need, closer than you think.")
    expect(html).toContain("Amara")
    expect(html).toContain("Fashion &amp; Beauty")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("NGN 18500.0000")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain(`/explore/market/products/${PRODUCT_ID}`)
    expect(html).toContain(`/explore/market/browse?categoryId=${CATEGORY_ID}`)
    expect(html).toContain(`/explore/market/browse?storeId=${STORE_ID}`)
    expect(html).toContain("Start selling")
    expect(html).toContain("/activities")
    expect(html).not.toContain("$")
  })

  it("shows explicit loading, empty and denial states", () => {
    const empty = render(
      "/explore/market",
      <MarketHomeView
        session={session()}
        categories={[]}
        products={[]}
        stores={[]}
        denial={DENIALS.FORBIDDEN}
        search=""
        onSearchChange={noop}
        onSearchSubmit={noop}
      />,
    )
    expect(empty).toContain("No active product categories are configured yet")
    expect(empty).toContain("No products listed yet")
    expect(empty).toContain("Storefronts will appear here")
    expect(empty).toContain("Not allowed on this account")

    const loading = render(
      "/explore/market",
      <MarketHomeView
        session={session()}
        categories={[]}
        products={[]}
        stores={[]}
        loading
        search=""
        onSearchChange={noop}
        onSearchSubmit={noop}
      />,
    )
    expect(loading).toContain("Loading product categories")
    expect(loading).toContain("Loading products")
  })
})

describe("Market Browse", () => {
  function browseProps(overrides: Partial<Parameters<typeof MarketBrowseView>[0]> = {}) {
    return {
      products: [product(), product({ id: PRODUCT_ID_2, title: "Ankara Weekend Set" })],
      categories: [category()],
      stores: [store()],
      filters: { q: "", categoryId: "", storeId: "" },
      searchInput: "",
      onSearchInputChange: noop,
      onSearchSubmit: noop,
      onApplyFilters: noop,
      onClearFilters: noop,
      hasMore: false,
      onLoadMore: noop,
      ...overrides,
    }
  }

  it("renders server order and server-supported filter controls without client sort", () => {
    const html = render(
      "/explore/market/browse",
      <MarketBrowseView
        {...browseProps({
          products: [
            product({ id: PRODUCT_ID_2, title: "Zulu item" }),
            product({ id: PRODUCT_ID, title: "Alpha item" }),
          ],
          filters: { q: "tote", categoryId: CATEGORY_ID, storeId: "" },
          hasMore: true,
        })}
      />,
    )
    expect(html).toContain("Browse Local Market")
    expect(html).toContain("Zulu item")
    expect(html).toContain("Alpha item")
    expect(html.indexOf("Zulu item")).toBeLessThan(html.indexOf("Alpha item"))
    expect(html).toContain(">2</strong> products loaded")
    expect(html).toContain("Clear filters")
    expect(html).toContain("Filter")
    expect(html).toContain("Show more products")
    expect(html).not.toContain("Price: Low to high")
    expect(html).not.toContain("Most relevant")
    expect(html).not.toContain("$")
  })

  it("shows empty, loading and query denial states", () => {
    const empty = render(
      "/explore/market/browse",
      <MarketBrowseView {...browseProps({ products: [] })} />,
    )
    expect(empty).toContain("No products match these filters")
    expect(empty).toContain("Reset filters")

    const denied = render(
      "/explore/market/browse",
      <MarketBrowseView
        {...browseProps({ products: [], loading: true, denial: DENIALS.SERVICE_UNAVAILABLE })}
      />,
    )
    expect(denied).toContain("Loading Local Market products")
    expect(denied).toContain("Temporarily unavailable")
  })

  it("renders the filter dialog with accessibility semantics and approved filters only", () => {
    const html = render(
      "/explore/market/browse",
      <MarketFilterDialog
        categories={[category()]}
        stores={[store()]}
        categoryId=""
        storeId=""
        onCategoryChange={noop}
        onStoreChange={noop}
        onApply={noop}
        onReset={noop}
        onClose={noop}
      />,
    )
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-label="Product filters"')
    expect(html).toContain("Filter products")
    expect(html).toContain("All categories")
    expect(html).toContain("Fashion &amp; Beauty")
    expect(html).toContain("All stores")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain("Apply Filters")
    expect(html).toContain("Reset")
    expect(html).toContain("Close filter panel")
    expect(html).toContain("Price, availability")
  })
})

describe("Saved Products", () => {
  it("renders an explicit unavailable state without fabricated saved products", () => {
    const html = render("/explore/market/saved", <MarketSavedView />)
    expect(html).toContain("Saved products")
    expect(html).toContain("Saved products are not available yet")
    expect(html).toContain("no approved saved-products service")
    expect(html).toContain("Browse products")
    expect(html).toContain("/explore/market/browse")
    expect(html).not.toContain("Handwoven Market Tote")
    expect(html).not.toContain("Remove from saved")
  })
})

describe("Product Detail", () => {
  function productProps(overrides: Partial<Parameters<typeof MarketProductView>[0]> = {}) {
    return {
      product: product(),
      store: store(),
      quantity: 1,
      onQuantityChange: noop,
      onAddToCart: noop,
      onBuyNow: noop,
      ...overrides,
    }
  }

  it("renders server product values, store and real cart actions", () => {
    const html = render("/explore/market/products/x", <MarketProductView {...productProps()} />)
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("A durable everyday tote handwoven by local artisans.")
    expect(html).toContain("NGN 18500.0000")
    expect(html).toContain("In stock")
    expect(html).toContain("Material")
    expect(html).toContain("Cotton")
    expect(html).toContain("Zuri Craft House")
    expect(html).toContain("Delivery calculated by the server")
    expect(html).toContain(`/explore/market/browse?storeId=${STORE_ID}`)
    expect(html).toContain("Buy now")
    expect(html).toContain("Add to cart")
    expect(html).toContain("Quantity")
    expect(html).not.toContain("Delivery from")
    expect(html).not.toContain("$")
  })

  it("shows add-cart denial and out-of-stock disabling", () => {
    const denied = render(
      "/explore/market/products/x",
      <MarketProductView
        {...productProps({
          addDenial: DENIALS.ACTIVITY_INACTIVE,
          addSuccess: true,
          onDismissAddDenial: noop,
        })}
      />,
    )
    expect(denied).toContain("That activity is switched off")
    expect(denied).toContain("Added to cart")
    expect(denied).toContain("/explore/market/cart")

    const out = render(
      "/explore/market/products/x",
      <MarketProductView {...productProps({ product: product({ inStock: false }) })} />,
    )
    expect(out).toContain("Out of stock")
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Buy now<\/button>/)
    expect(out).toContain("server rejects cart additions")
  })

  it("shows product not-found loading and denial states", () => {
    const loading = render(
      "/explore/market/products/x",
      <MarketProductView {...productProps({ product: null, loading: true })} />,
    )
    expect(loading).toContain("Loading product details")

    const denied = render(
      "/explore/market/products/x",
      <MarketProductView
        {...productProps({ product: null, store: null, denial: DENIALS.NOT_FOUND })}
      />,
    )
    expect(denied).toContain("Product not available")
    expect(denied).toContain("That could not be found")
  })
})

describe("Cart", () => {
  function cartProps(overrides: Partial<Parameters<typeof MarketCartView>[0]> = {}) {
    return {
      cart: cart(),
      storeName: "Zuri Craft House",
      onUpdateQuantity: noop,
      onRemove: noop,
      ...overrides,
    }
  }

  it("renders server cart lines, line subtotal and item subtotal verbatim", () => {
    const html = render("/explore/market/cart", <MarketCartView {...cartProps()} />)
    expect(html).toContain("Your cart")
    expect(html).toContain("1 item from Zuri Craft House")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("NGN 18500.0000")
    expect(html).toContain("NGN 37000.0000")
    expect(html).toContain("Calculated at checkout")
    expect(html).toContain("Continue to checkout")
    expect(html).toContain("/explore/market/checkout")
    expect(html).toContain("Remove Handwoven Market Tote from cart")
    expect(html).not.toContain("NGN 39500.0000")
    expect(html).not.toContain("$")
  })

  it("shows empty, loading, denial and action-denial states", () => {
    const empty = render("/explore/market/cart", <MarketCartView {...cartProps({ cart: null })} />)
    expect(empty).toContain("Your cart is empty")
    expect(empty).toContain("/explore/market/browse")

    const denied = render(
      "/explore/market/cart",
      <MarketCartView
        {...cartProps({
          cart: cart({ items: [], itemSubtotal: "0.0000" }),
          loading: true,
          denial: DENIALS.ACTIVITY_INACTIVE,
          actionDenial: DENIALS.FORBIDDEN,
          onDismissActionDenial: noop,
        })}
      />,
    )
    expect(denied).toContain("That activity is switched off")
    expect(denied).toContain("Not allowed on this account")
  })
})

describe("Checkout", () => {
  function address(): MarketAddressFormState {
    return {
      ...EMPTY_MARKET_ADDRESS,
      recipientName: "Amara Diallo",
      phone: "+2348000000000",
      addressLine1: "14 Admiralty Way",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
    }
  }

  function checkoutProps(overrides: Partial<Parameters<typeof MarketCheckoutView>[0]> = {}) {
    return {
      cart: cart(),
      storeName: "Zuri Craft House",
      address: address(),
      onAddressChange: noop,
      summary: checkoutSummary(),
      onRequestSummary: noop,
      ...overrides,
    }
  }

  it("renders strict address fields, server totals and order review", () => {
    const html = render("/explore/market/checkout", <MarketCheckoutView {...checkoutProps()} />)
    expect(html).toContain("Checkout")
    expect(html).toContain("Full name *")
    expect(html).toContain("Phone number *")
    expect(html).toContain("Delivery address *")
    expect(html).toContain("Country (2-letter code) *")
    expect(html).toContain("State *")
    expect(html).toContain("Calculate delivery and review order")
    expect(html).toContain("NGN 37000.0000")
    expect(html).toContain("NGN 2500.0000")
    expect(html).toContain("NGN 39500.0000")
    expect(html).toContain("Hivorr Wallet")
    expect(html).toContain("Place order")
    expect(html).toContain("/explore/market/cart")
    expect(html).not.toContain("Delivery note")
    expect(html).not.toContain("NGN 42000.0000")
    expect(html).not.toContain("$")
  })

  it("renders the confirmation dialog with server totals and idempotent-order copy", () => {
    const html = render(
      "/explore/market/checkout",
      <MarketCheckoutView {...checkoutProps({ confirmOpen: true })} />,
    )
    const dialog = html.slice(html.indexOf('role="dialog"'))
    expect(dialog).toContain("Place this order?")
    expect(dialog).toContain("NGN 37000.0000")
    expect(dialog).toContain("NGN 2500.0000")
    expect(dialog).toContain("NGN 39500.0000")
    expect(dialog).toContain("idempotent")
    expect(dialog).toContain("Place order")
    expect(dialog).toContain("Cancel")
  })

  it("shows empty cart, summary refusal and place-order refusal states", () => {
    const empty = render(
      "/explore/market/checkout",
      <MarketCheckoutView
        {...checkoutProps({
          cart: cart({ items: [], itemSubtotal: "0.0000" }),
          summary: null,
        })}
      />,
    )
    expect(empty).toContain("Your cart is empty")

    const refused = render(
      "/explore/market/checkout",
      <MarketCheckoutView
        {...checkoutProps({
          summary: null,
          summaryDenial: DENIALS.CONFIGURATION_MISSING,
          confirmOpen: true,
        })}
      />,
    )
    expect(refused).toContain("Pricing is not configured")
    expect(refused).toContain("Calculate delivery first")

    const placementDenied = render(
      "/explore/market/checkout",
      <MarketCheckoutView
        {...checkoutProps({
          confirmOpen: true,
          placeDenial: DENIALS.INSUFFICIENT_FUNDS,
        })}
      />,
    )
    const dialog = placementDenied.slice(placementDenied.indexOf('role="dialog"'))
    expect(dialog).toContain("Not enough withdrawable money")
    expect(dialog).toContain("Close")
    expect(dialog).not.toContain("Place order")
  })
})

describe("Order confirmation", () => {
  it("renders server order status, reference, payment and next actions", () => {
    const html = render(
      "/explore/market/orders/order-1/confirmation",
      <MarketOrderConfirmationView order={orderDetail()} />,
    )
    expect(html).toContain("ORDER PLACED")
    expect(html).toContain("Your order is awaiting payment.")
    expect(html).toContain("#INV-20481")
    expect(html).toContain("Pending payment")
    expect(html).toContain("NGN 39500.0000")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("Lagos")
    expect(html).toContain("Back to market")
    expect(html).toContain(`/explore/market/orders/${ORDER_ID}`)
    expect(html).toContain("View order &amp; pay")
    expect(html).not.toContain("Estimated delivery")
    expect(html).not.toContain("$")
  })

  it("shows loading and unavailable states", () => {
    const loading = render(
      "/explore/market/orders/order-1/confirmation",
      <MarketOrderConfirmationView order={null} loading />,
    )
    expect(loading).toContain("Loading order confirmation")

    const missing = render(
      "/explore/market/orders/order-1/confirmation",
      <MarketOrderConfirmationView order={null} denial={DENIALS.NOT_FOUND} />,
    )
    expect(missing).toContain("Order confirmation unavailable")
    expect(missing).toContain("That could not be found")
  })
})

describe("My Orders", () => {
  function ordersProps(overrides: Partial<Parameters<typeof MarketOrdersView>[0]> = {}) {
    return {
      orders: [order(), order({ id: ORDER_ID_2, invoiceReference: "INV-20472", status: "PAID" })],
      events: [orderEvent()],
      hasMore: false,
      onLoadMore: noop,
      statusFilter: "",
      onStatusFilterChange: noop,
      ...overrides,
    }
  }

  it("renders server orders, latest delivery timeline and messaging links", () => {
    const html = render("/explore/market/orders", <MarketOrdersView {...ordersProps()} />)
    expect(html).toContain("Orders")
    expect(html).toContain("Order status")
    expect(html).toContain("LATEST ORDER")
    expect(html).toContain("#INV-20481")
    expect(html).toContain("#INV-20472")
    expect(html).toContain("NGN 39500.0000")
    expect(html).toContain("Pending payment")
    expect(html).toContain("Paid")
    expect(html).toContain("Order placed")
    expect(html).toContain("2 orders loaded")
    expect(html).toContain(`/explore/market/orders/${ORDER_ID}`)
    expect(html).toContain(`/messages?contextType=order&amp;contextId=${ORDER_ID}`)
    expect(html).not.toContain("$")
  })

  it("shows empty, loading, denial and pagination states", () => {
    const empty = render(
      "/explore/market/orders",
      <MarketOrdersView
        {...ordersProps({ orders: [], events: [], loading: false, hasMore: false })}
      />,
    )
    expect(empty).toContain("No orders yet")
    expect(empty).toContain("/explore/market/browse")

    const denied = render(
      "/explore/market/orders",
      <MarketOrdersView
        {...ordersProps({
          orders: [],
          events: [],
          loading: true,
          denial: DENIALS.FORBIDDEN,
          eventsLoading: true,
        })}
      />,
    )
    expect(denied).toContain("Loading your orders")
    expect(denied).toContain("Not allowed on this account")

    const more = render(
      "/explore/market/orders",
      <MarketOrdersView
        {...ordersProps({
          events: [],
          eventsDenial: DENIALS.SERVICE_UNAVAILABLE,
          hasMore: true,
          loadingMore: true,
        })}
      />,
    )
    expect(more).toContain("Temporarily unavailable")
    expect(more).toContain("Loading more")
  })
})

describe("Order Detail", () => {
  function detailProps(overrides: Partial<Parameters<typeof MarketOrderDetailView>[0]> = {}) {
    return {
      order: orderDetail(),
      events: [orderEvent()],
      settlement: null,
      dialog: null as MarketOrderDialog,
      cancelReason: "",
      onCancelReasonChange: noop,
      onOpenDialog: noop,
      onCloseDialog: noop,
      onFund: noop,
      onConfirm: noop,
      onCancel: noop,
      ...overrides,
    }
  }

  it("renders items, server totals, delivery address, timeline and settlement values", () => {
    const html = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "PAID", paidAt: AT }),
          settlement: settlement(),
          events: [
            orderEvent(),
            orderEvent({
              id: EVENT_ID_2,
              status: "PAID",
              summary: "Payment held in escrow",
            }),
          ],
        })}
      />,
    )
    expect(html).toContain("Order #INV-20481")
    expect(html).toContain("Handwoven Market Tote")
    expect(html).toContain("SKU ZC-TOTE-01")
    expect(html).toContain("NGN 37000.0000")
    expect(html).toContain("NGN 2500.0000")
    expect(html).toContain("NGN 39500.0000")
    expect(html).toContain("14 Admiralty Way")
    expect(html).toContain("Lagos")
    expect(html).toContain("Order placed")
    expect(html).toContain("Payment held in escrow")
    expect(html).toContain("Escrow and split")
    expect(html).toContain("NGN 36815.0000")
    expect(html).toContain("NGN 185.0000")
    expect(html).toContain("500 bps")
    expect(html).toContain("2000 bps")
    expect(html).toContain("Funded")
    expect(html).toContain("Cancel order")
    expect(html).not.toContain("Fund order")
    expect(html).not.toContain("Confirm receipt")
    expect(html).toContain(`/messages?contextType=order&amp;contextId=${ORDER_ID}`)
    expect(html).not.toContain("$")
  })

  it("offers funding for unpaid orders and confirmation for delivered orders", () => {
    const pending = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView {...detailProps({ order: orderDetail() })} />,
    )
    expect(pending).toContain("Fund order")
    expect(pending).toContain("Cancel order")
    expect(pending).toContain("No settlement exists yet")
    expect(pending).not.toContain("Confirm receipt")

    const delivered = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "DELIVERED", paidAt: AT, deliveredAt: AT }),
          settlement: settlement(),
        })}
      />,
    )
    expect(delivered).toContain("Confirm receipt")
    expect(delivered).not.toContain("Fund order")
    expect(delivered).not.toContain("Cancel order")

    const dispatched = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "DISPATCHED", paidAt: AT, dispatchedAt: AT }),
          settlement: settlement(),
        })}
      />,
    )
    expect(dispatched).toContain("No buyer action is needed for this order status.")
  })

  it("renders accessible funding, confirmation and cancellation dialogs", () => {
    const fund = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail(),
          dialog: "fund",
          fundDenial: DENIALS.INSUFFICIENT_FUNDS,
        })}
      />,
    )
    const fundDialog = fund.slice(fund.indexOf('role="dialog"'))
    expect(fundDialog).toContain('aria-modal="true"')
    expect(fundDialog).toContain("Fund this order with your Hivorr wallet?")
    expect(fundDialog).toContain("Not enough withdrawable money")
    expect(fundDialog).not.toContain("Fund order")

    const confirm = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({ order: orderDetail({ status: "DELIVERED" }), dialog: "confirm" })}
      />,
    )
    const confirmDialog = confirm.slice(confirm.indexOf('role="dialog"'))
    expect(confirmDialog).toContain("Confirm you received this order?")
    expect(confirmDialog).toContain("Confirm receipt")
    expect(confirmDialog).toContain("cannot be undone")

    const cancel = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "PAID", paidAt: AT }),
          dialog: "cancel",
          cancelReason: "Changed my mind",
          cancelDenial: DENIALS.CANCELLATION_NOT_PERMITTED,
        })}
      />,
    )
    const cancelDialog = cancel.slice(cancel.indexOf('role="dialog"'))
    expect(cancelDialog).toContain("Cancel this order?")
    expect(cancelDialog).toContain("Cancellation is closed")
    expect(cancelDialog).toContain("Close")
    expect(cancelDialog).not.toContain("Reason for cancellation")

    const reasonForm = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "PAID", paidAt: AT }),
          dialog: "cancel",
          cancelReason: "Changed my mind",
        })}
      />,
    )
    const reasonDialog = reasonForm.slice(reasonForm.indexOf('role="dialog"'))
    expect(reasonDialog).toContain("Reason for cancellation *")
    expect(reasonDialog).toContain("Changed my mind")
    expect(reasonDialog).toContain("Cancel order")
    expect(reasonDialog).toContain("Cancel</button>")
  })

  it("shows loading, unavailable and settlement refusal states", () => {
    const loading = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView {...detailProps({ order: null, loading: true })} />,
    )
    expect(loading).toContain("Loading order details")

    const missing = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: null,
          denial: DENIALS.NOT_FOUND,
        })}
      />,
    )
    expect(missing).toContain("Order not available")
    expect(missing).toContain("That could not be found")

    const settlementDenied = render(
      "/explore/market/orders/x",
      <MarketOrderDetailView
        {...detailProps({
          order: orderDetail({ status: "PAID", paidAt: AT }),
          settlementDenial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(settlementDenied).toContain("Temporarily unavailable")
  })
})

describe("Payments", () => {
  function paymentsProps(overrides: Partial<Parameters<typeof MarketPaymentsView>[0]> = {}) {
    return {
      kycTier: "tier_1" as const,
      balances: [balance()],
      entries: [statementEntry()],
      accounts: [payoutAccount()],
      hasMore: false,
      onLoadMore: noop,
      ...overrides,
    }
  }

  it("renders shared wallet balances, Buy statement rows and payout accounts", () => {
    const html = render("/explore/market/payments", <MarketPaymentsView {...paymentsProps()} />)
    expect(html).toContain("Payments")
    expect(html).toContain("Local Market records from your shared Hivorr account.")
    expect(html).toContain("UNIFIED HIVORR WALLET")
    expect(html).toContain("NGN 125000.0000")
    expect(html).toContain("NGN 120000.0000")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("NGN 100000.0000")
    expect(html).toContain("Local Market Payment History")
    expect(html).toContain("NGN -21000.0000")
    expect(html).toContain("HSBC-001")
    expect(html).toContain("Escrow hold")
    expect(html).toContain("GTBank")
    expect(html).toContain("******4182")
    expect(html).toContain("/wallet")
    expect(html).toContain("No saved cards")
    expect(html).not.toContain("VISA")
    expect(html).not.toContain("$")
  })

  it("shows tier-0 notice, empty and denial states", () => {
    const html = render(
      "/explore/market/payments",
      <MarketPaymentsView
        {...paymentsProps({
          kycTier: "tier_0",
          balances: [],
          entries: [],
          accounts: [],
          denial: DENIALS.KYC_REQUIRED,
        })}
      />,
    )
    expect(html).toContain("Withdrawals and payout accounts open at tier 1")
    expect(html).toContain("No Local Market payment records yet")
    expect(html).toContain("No payout account yet")
    expect(html).toContain("Raise your tier first")
    expect(html).toContain("/verification")
  })
})

describe("Profile", () => {
  it("renders session, activity, lane and payout state without fake edit controls", () => {
    const html = render(
      "/explore/market/profile",
      <MarketProfileView
        session={session()}
        activities={[
          { id: "market.buy", state: "ACTIVE" },
          { id: "market.sell", state: "INACTIVE" },
        ]}
        lanes={[
          lane(),
          lane({ lane: "kyc", state: "SUBMITTED" }),
          lane({ lane: "business", state: "NOT_STARTED" }),
        ]}
        payoutAccounts={[payoutAccount()]}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Profile &amp; account")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("amara@example.test")
    expect(html).toContain("IDENTITY APPROVED")
    expect(html).toContain("Buy")
    expect(html).toContain("Local Market")
    expect(html).toContain("Active")
    expect(html).toContain("Inactive")
    expect(html).toContain("Submitted")
    expect(html).toContain("GTBank")
    expect(html).toContain("Sign out")
    expect(html).toContain("/verification")
    expect(html).toContain("/activities")
    expect(html).toContain("/wallet")
    expect(html).not.toContain("Save changes")
    expect(html).not.toContain("Preferences")
  })

  it("shows loading, denial and sign-out refusal states", () => {
    const loading = render(
      "/explore/market/profile",
      <MarketProfileView
        session={session()}
        activities={[]}
        lanes={[]}
        payoutAccounts={[]}
        loading
        onSignOut={noop}
      />,
    )
    expect(loading).toContain("Loading activities")
    expect(loading).toContain("Loading verification status")
    expect(loading).toContain("No payout account yet")

    const html = render(
      "/explore/market/profile",
      <MarketProfileView
        session={session()}
        activities={[]}
        lanes={[]}
        payoutAccounts={[]}
        denial={DENIALS.SERVICE_UNAVAILABLE}
        signOutDenial={DENIALS.UNAUTHENTICATED}
        onDismissSignOutDenial={noop}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("No activity activations loaded")
    expect(html).toContain("Temporarily unavailable")
    expect(html).toContain("Your session has ended")
  })
})

describe("Mobile dashboard alignment and text visibility", () => {
  function renderAtMobile(pathname: string, element: ReactNode): string {
    const original = Object.getOwnPropertyDescriptor(globalThis, "window")
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: { innerWidth: 375 },
    })
    try {
      return render(pathname, element)
    } finally {
      if (original) Object.defineProperty(globalThis, "window", original)
      else Reflect.deleteProperty(globalThis, "window")
    }
  }

  it("removes Market Home's duplicate mobile gutter and keeps the hero track shrinkable", () => {
    const html = renderAtMobile(
      "/explore/market",
      <MarketHomeView
        session={session()}
        categories={[category()]}
        products={[product()]}
        stores={[store()]}
        search=""
        onSearchChange={noop}
        onSearchSubmit={noop}
      />,
    )
    expect(html).toMatch(/<main style="[^"]*padding:0[^"]*max-width:1240px/)
    expect(html).toContain("grid-template-columns:minmax(0, 1fr)")
    expect(html).toContain('role="search"')
    expect(html).toContain('aria-label="Search products, stores or categories"')
  })

  it("uses two mobile balance columns and wraps mobile payment figures instead of ellipsizing", () => {
    const html = renderAtMobile(
      "/explore/market/payments",
      <MarketPaymentsView
        kycTier="tier_1"
        balances={[balance()]}
        entries={[statementEntry()]}
        accounts={[payoutAccount()]}
        hasMore={false}
        onLoadMore={noop}
      />,
    )
    expect(html).toContain("grid-template-columns:repeat(2, minmax(0, 1fr))")
    expect(html).toContain("overflow-wrap:anywhere")
  })

  it("stacks Market stat tiles on mobile and wraps status values without ellipsis", () => {
    const marketTile = renderAtMobile(
      "/explore/market/payments",
      <MarketStatTile label="Total" value="NGN 125000.0000" icon={<span>i</span>} />,
    )
    expect(marketTile).toContain("flex-direction:column")
    expect(marketTile).toContain("white-space:normal")

    const sellerTile = renderAtMobile(
      "/earn/sell",
      <SellerStatTile label="Sales" value="Not loaded" icon={<span>i</span>} />,
    )
    expect(sellerTile).toContain("white-space:normal")
    expect(sellerTile).toContain("overflow-wrap:anywhere")
    expect(sellerTile).not.toContain("text-overflow:ellipsis")

    const proTile = renderAtMobile(
      "/earn/services",
      <ProStatCard label="Net earned" value="Not loaded" icon={<span>i</span>} />,
    )
    expect(proTile).toContain("white-space:normal")
    expect(proTile).toContain("overflow-wrap:anywhere")
    expect(proTile).not.toContain("text-overflow:ellipsis")
  })
})
