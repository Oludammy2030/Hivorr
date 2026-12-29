import { useState } from "react"

import { ArrowDownToLine, BarChart2, Boxes, Package, Plus, Store, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useQueries, useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDate,
  gradientTokens,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type {
  DenialCopy,
  Inventory,
  LaneStatus,
  MerchantSalesSummary,
  Order,
  Product,
  Store as StoreModel,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import {
  OPEN_ORDER_STATUSES,
  analyticsPeriodBounds,
  sellerAccessFrom,
  type SellerAccess,
} from "./shared"
import { SellerAccessNotice, SellerLinkButton, SellerMediaSurface, SellerStatTile } from "./ui"

export interface SellerOverviewViewProps {
  readonly session: SessionResponse
  readonly store: StoreModel | null
  readonly products: readonly Product[]
  readonly inventories?: readonly Inventory[]
  readonly orders: readonly Order[]
  readonly analytics?: MerchantSalesSummary
  readonly sellerLane?: LaneStatus
  readonly businessLane?: LaneStatus
  readonly storeLoading?: boolean
  readonly productsLoading?: boolean
  readonly ordersLoading?: boolean
  readonly analyticsLoading?: boolean
  readonly denial?: DenialCopy
  readonly ordersDenial?: DenialCopy
  readonly analyticsDenial?: DenialCopy
}

function storeCheckLabel(access: SellerAccess, sellerLane?: LaneStatus): string {
  if (!access.activityActive) {
    return access.activityState === "INACTIVE"
      ? "Sell activity is not active"
      : `Sell activity is ${access.activityState.toLowerCase()}`
  }
  if (sellerLane?.state === "APPROVED") return "Seller lane approved"
  if (sellerLane) return `Seller lane ${statusLabel(sellerLane.state).toLowerCase()}`
  return "Seller lane status not loaded"
}

export function SellerOverviewView({
  session,
  store,
  products,
  inventories = [],
  orders,
  analytics,
  sellerLane,
  businessLane,
  storeLoading = false,
  productsLoading = false,
  ordersLoading = false,
  analyticsLoading = false,
  denial,
  ordersDenial,
  analyticsDenial,
}: SellerOverviewViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const access = sellerAccessFrom(session, sellerLane)
  const publishedCount = products.filter((product) => product.status === "PUBLISHED").length
  const openOrdersCount = orders.filter((order) =>
    OPEN_ORDER_STATUSES.includes(order.status),
  ).length
  const awaitingAcceptanceCount = orders.filter((order) => order.status === "PAID").length
  const readyForDispatchCount = orders.filter(
    (order) => order.status === "READY_FOR_DISPATCH",
  ).length
  const topListings = products.slice(0, 3)
  const storeName = store?.name ?? "Open your seller store"

  return (
    <main style={{ maxWidth: 1140, margin: "0 auto" }}>
      <section
        style={{
          background: gradientTokens.seller,
          borderRadius: 24,
          padding: isMobile ? 20 : 28,
          color: colorTokens.surface,
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1.3fr) minmax(240px, 0.7fr)" : "1fr",
          gap: 22,
          alignItems: "center",
          overflow: "hidden",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              padding: "5px 10px",
              borderRadius: 20,
              background: colorTokens.onBrandSurface,
              border: `1px solid ${colorTokens.onBrandBorder}`,
              color: colorTokens.onBrandStrong,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: 0.8,
            }}
          >
            I WANT TO SELL
          </span>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 25 : 31,
              lineHeight: 1.18,
              letterSpacing: -0.5,
              marginTop: 11,
              overflowWrap: "anywhere",
            }}
          >
            {storeName}
          </h1>
          <p
            style={{
              color: colorTokens.onBrand,
              fontSize: 13,
              lineHeight: 1.6,
              marginTop: 8,
              maxWidth: 620,
            }}
          >
            {store
              ? store.description?.trim() ||
                "Review sales, fulfil orders, and keep your best products visible to local buyers."
              : "Create your store and start drafting products. Publishing and selling open after seller verification."}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
            <SellerLinkButton
              to="/earn/sell/products/new"
              icon={<Plus size={14} color={colorTokens.surface} />}
            >
              New listing
            </SellerLinkButton>
            {!store ? (
              <SellerLinkButton to="/earn/sell/profile" variant="secondary">
                Create store
              </SellerLinkButton>
            ) : null}
          </div>
        </div>

        <div
          aria-hidden="true"
          style={{
            minWidth: 0,
            borderRadius: 20,
            border: `1px solid ${colorTokens.onBrandBorder}`,
            background: colorTokens.onBrandSurface,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            alignItems: "flex-start",
          }}
        >
          <Store size={34} color={colorTokens.surface} />
          <span style={{ fontFamily: fontTokens.display, fontWeight: 800, fontSize: 15 }}>
            Seller Dashboard
          </span>
          <span style={{ fontSize: 11, color: colorTokens.onBrand }}>
            Draft · publish · fulfil · earn
          </span>
          <span style={{ fontSize: 11, color: colorTokens.onBrandSoft }}>
            {store ? `Store status: ${statusLabel(store.status)}` : "Store setup pending"}
          </span>
        </div>
      </section>

      <div style={{ marginTop: 16 }}>
        <SellerAccessNotice
          access={access}
          purpose="overview"
          laneLoading={sellerLane === undefined && !denial}
        />
      </div>

      {denial ? <DenialNotice denial={denial} /> : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
          marginTop: 18,
        }}
      >
        <SellerStatTile
          label="Sales (last 30 days)"
          value={
            analytics
              ? moneyLabel(analytics.grossSales, analytics.currency)
              : analyticsLoading
                ? "Loading…"
                : "Not loaded"
          }
          sub={
            analytics
              ? `${formatDate(analytics.from)} – ${formatDate(analytics.to)}`
              : "Server analytics summary"
          }
          icon={<Wallet size={18} />}
          tone="success"
        />
        <SellerStatTile
          label="Open orders"
          value={
            ordersLoading ? "Loading…" : ordersDenial ? "Unavailable" : String(openOrdersCount)
          }
          sub={ordersDenial ? "Order access denied" : "From up to 100 loaded server orders"}
          icon={<Package size={18} />}
          tone="brand"
        />
        <SellerStatTile
          label="Published products"
          value={productsLoading ? "Loading…" : String(publishedCount)}
          sub={`${products.length} listings loaded`}
          icon={<Store size={18} />}
          tone="seller"
        />
        <SellerStatTile
          label="Net payout (last 30 days)"
          value={
            analytics
              ? moneyLabel(analytics.netPayout, analytics.currency)
              : analyticsLoading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server-returned ledger-reconciled realized total"
          icon={<ArrowDownToLine size={18} />}
          tone="attention"
        />
      </div>

      {analyticsDenial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={analyticsDenial} />
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.35fr 0.65fr" : "1fr",
          gap: 18,
          marginTop: 20,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Your listings"
            description="Latest server-returned products from your store"
            action={
              <Link
                to="/earn/sell/products"
                style={{
                  color: colorTokens.seller,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Manage all
              </Link>
            }
          />
          {productsLoading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading your listings…
            </p>
          ) : topListings.length === 0 ? (
            <EmptyState
              icon={<Store size={22} color={colorTokens.seller} />}
              title="No product listings yet"
              description={
                storeLoading
                  ? "Loading your store details."
                  : store
                    ? "Create a draft product listing. Drafts remain private until the server accepts publishing."
                    : "Create your seller store in Profile, then add your first draft product listing."
              }
              action={
                store ? (
                  <SellerLinkButton
                    to="/earn/sell/products/new"
                    size="sm"
                    icon={<Plus size={14} color={colorTokens.surface} />}
                  >
                    New listing
                  </SellerLinkButton>
                ) : (
                  <SellerLinkButton to="/earn/sell/profile" size="sm" variant="secondary">
                    Open seller profile
                  </SellerLinkButton>
                )
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {topListings.map((product, index) => {
                const inventory = inventories.find((entry) => entry.productId === product.id)
                return (
                  <div
                    key={product.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 0",
                      borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                      flexWrap: isMobile ? "wrap" : "nowrap",
                    }}
                  >
                    <SellerMediaSurface
                      title={product.title}
                      hasMedia={product.media.length > 0}
                      height={52}
                      radius={10}
                    />
                    <div style={{ flex: 1, minWidth: isMobile ? 140 : 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                        {product.title}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                        {product.sku ? `SKU ${product.sku} · ` : ""}
                        {moneyLabel(product.priceAmount, product.currency)}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 2 }}>
                        {inventory
                          ? `Available ${inventory.availableQuantity} · Reserved ${inventory.reservedQuantity}`
                          : "Stock not loaded on overview"}
                      </p>
                    </div>
                    <StatusFor value={product.status} />
                    <Link
                      to="/earn/sell/products"
                      style={{
                        color: colorTokens.seller,
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: "none",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Manage
                    </Link>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Store readiness" />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Sell activity</span>
                <StatusFor value={access.activityState} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Seller verification</span>
                {sellerLane ? (
                  <StatusFor value={sellerLane.state} />
                ) : (
                  <Pill tone="neutral">Not loaded</Pill>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Store profile</span>
                {store ? (
                  <StatusFor value={store.status} />
                ) : (
                  <Pill tone="attention">Not created</Pill>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Store type</span>
                {store?.businessId ? (
                  <Pill tone="seller">Business-backed</Pill>
                ) : (
                  <Pill tone="neutral">Personal store</Pill>
                )}
              </div>
              {store?.businessId ? (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>
                    Business verification
                  </span>
                  {businessLane ? (
                    <StatusFor value={businessLane.state} />
                  ) : (
                    <Pill tone="neutral">Not loaded</Pill>
                  )}
                </div>
              ) : null}
            </div>
            <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5, marginTop: 10 }}>
              {storeCheckLabel(access, sellerLane)}. Public storefront views show the store name and
              description only; business registration details stay private.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <SellerLinkButton to="/earn/sell/profile" size="sm" variant="secondary">
                Seller profile
              </SellerLinkButton>
              <SellerLinkButton to="/verification" size="sm" variant="ghost">
                Verification
              </SellerLinkButton>
            </div>
          </Card>

          <Card>
            <SectionHeader
              title="Orders needing attention"
              action={
                <Link
                  to="/earn/sell/orders"
                  style={{
                    color: colorTokens.seller,
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Open orders
                </Link>
              }
            />
            {ordersDenial ? (
              <DenialNotice denial={ordersDenial} />
            ) : ordersLoading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                Loading seller orders…
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Awaiting acceptance</span>
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {awaitingAcceptanceCount}
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Ready for dispatch</span>
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {readyForDispatchCount}
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Open orders</span>
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {openOrdersCount}
                  </strong>
                </div>
              </div>
            )}
            <p
              style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 10 }}
            >
              Counts reflect up to the 100 most recent seller orders loaded from the server, not a
              lifetime total. Stock reservation and fulfilment states are applied by the server when
              an order is accepted or marked ready.
            </p>
          </Card>

          <Card>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: colorTokens.sellerTint,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <BarChart2 size={18} color={colorTokens.seller} />
              </span>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.ink }}>
                  Sales analysis
                </p>
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                  Server-returned revenue, fees, payout and best sellers
                </p>
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <SellerLinkButton to="/earn/sell/analysis" size="sm" variant="secondary">
                Open Sales Analysis
              </SellerLinkButton>
            </div>
          </Card>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16 }}>
        <Boxes size={15} color={colorTokens.mutedText} />
        <p style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5 }}>
          Inventory quantities and financial figures are rendered verbatim from server responses. No
          stock, fee, earnings or payout calculation runs in this browser.
        </p>
      </div>
    </main>
  )
}

function SellerOverviewContainer({ session }: { readonly session: SessionResponse }) {
  const [anchor] = useState(() => new Date())
  const bounds = analyticsPeriodBounds("30d", anchor)
  const storeQuery = useQuery({
    queryKey: ["seller", "store"],
    queryFn: async () => expectResult(await apiClient.getMyStore()) as unknown as StoreModel | null,
  })
  const sellerLaneQuery = useQuery({
    queryKey: ["seller", "lane", "seller"],
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "seller" }),
      ) as unknown as LaneStatus,
  })
  const businessLaneQuery = useQuery({
    queryKey: ["seller", "lane", "business"],
    enabled: Boolean(storeQuery.data?.businessId),
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "business" }),
      ) as unknown as LaneStatus,
  })
  const productsQuery = useQuery({
    queryKey: ["seller", "products"],
    queryFn: async () =>
      expectResult(await apiClient.listMyProducts()) as unknown as readonly Product[],
  })
  const ordersQuery = useQuery({
    queryKey: ["seller", "orders", "overview"],
    queryFn: async () =>
      expectResult(await apiClient.listSellerOrders({ limit: "100" })) as unknown as {
        readonly data: readonly Order[]
      },
  })
  const analyticsQuery = useQuery({
    queryKey: ["seller", "analytics", "30d"],
    enabled: Boolean(storeQuery.data),
    queryFn: async () =>
      expectResult(
        await apiClient.getMerchantSalesAnalytics({
          from: bounds.from,
          to: bounds.to,
          limit: "20",
        }),
      ) as unknown as MerchantSalesSummary,
  })

  const products = productsQuery.data ?? []
  const topProducts = products.slice(0, 3)
  const inventoryResults = useQueries({
    queries: topProducts.map((product) => ({
      queryKey: ["seller", "inventory", product.id],
      queryFn: async () =>
        expectResult(
          await apiClient.getProductInventory({ id: product.id }),
        ) as unknown as Inventory,
    })),
  })
  const inventories = inventoryResults
    .map((result) => result.data)
    .filter((entry): entry is Inventory => Boolean(entry))

  const mainError = storeQuery.error ?? sellerLaneQuery.error ?? productsQuery.error
  return (
    <SellerOverviewView
      session={session}
      store={storeQuery.data ?? null}
      products={products}
      inventories={inventories}
      orders={ordersQuery.data?.data ?? []}
      analytics={analyticsQuery.data}
      sellerLane={sellerLaneQuery.data}
      businessLane={businessLaneQuery.data}
      storeLoading={storeQuery.isPending}
      productsLoading={productsQuery.isPending}
      ordersLoading={ordersQuery.isPending}
      analyticsLoading={analyticsQuery.isPending && Boolean(storeQuery.data)}
      denial={mainError ? denialFrom(mainError) : undefined}
      ordersDenial={ordersQuery.error ? denialFrom(ordersQuery.error) : undefined}
      analyticsDenial={analyticsQuery.error ? denialFrom(analyticsQuery.error) : undefined}
    />
  )
}

export function SellerOverviewScreen() {
  return (
    <SellerScreen active="seller-home">
      {(session) => <SellerOverviewContainer session={session} />}
    </SellerScreen>
  )
}
