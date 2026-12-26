import { useEffect, useRef, useState } from "react"

import {
  Check,
  ChevronRight,
  Heart,
  Info,
  MapPin,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Truck,
  X,
} from "lucide-react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  Pill,
  colorTokens,
  fontTokens,
  formatDate,
  gradientTokens,
  initialsOf,
  moneyLabel,
  shadowTokens,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { DenialCopy, PublicProduct, PublicStore, TaxonomyNode } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { MarketScreen } from "@/app/shells/market-shell"

import {
  MarketAvailabilityPill,
  MarketBackLink,
  MarketCategoryTile,
  MarketMediaSurface,
  MarketProductCard,
  MarketQuantityControl,
} from "./ui"

interface CatalogueProductPage {
  readonly data: readonly PublicProduct[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

interface CatalogueStorePage {
  readonly data: readonly PublicStore[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

interface TaxonomyRegistry {
  readonly nodes: readonly TaxonomyNode[]
}

function storeNameFor(storeId: string, stores: readonly PublicStore[]): string | undefined {
  return stores.find((store) => store.id === storeId)?.name
}

export interface MarketHomeViewProps {
  readonly session: SessionResponse
  readonly categories: readonly TaxonomyNode[]
  readonly products: readonly PublicProduct[]
  readonly stores: readonly PublicStore[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly search: string
  readonly onSearchChange: (value: string) => void
  readonly onSearchSubmit: () => void
}

export function MarketHomeView({
  session,
  categories,
  products,
  stores,
  loading = false,
  denial,
  search,
  onSearchChange,
  onSearchSubmit,
}: MarketHomeViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const firstName =
    session.account.displayName?.trim() || session.account.email.split("@")[0] || "there"
  const featuredStore = stores[0]

  return (
    <main
      style={{
        padding: isMobile ? 0 : "28px 32px 48px",
        maxWidth: 1240,
        margin: "0 auto",
      }}
    >
      <section
        style={{
          background: gradientTokens.buy,
          borderRadius: 24,
          padding: isMobile ? "26px 20px" : "38px 42px",
          color: colorTokens.surface,
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.3fr 0.7fr" : "minmax(0, 1fr)",
          gap: 24,
          alignItems: "center",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div style={{ position: "relative", zIndex: 1, minWidth: 0 }}>
          <p
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: 1.3,
              color: colorTokens.onBrand,
            }}
          >
            SHOP LOCAL. DISCOVER MORE.
          </p>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 28 : 38,
              lineHeight: 1.15,
              maxWidth: 560,
              marginTop: 8,
            }}
          >
            Everything you need, closer than you think.
          </h1>
          <p
            style={{
              fontSize: 14,
              lineHeight: 1.6,
              color: colorTokens.onBrand,
              maxWidth: 520,
              marginTop: 10,
            }}
          >
            Discover trusted sellers, unique products, and convenient local delivery across your
            city, {firstName}.
          </p>
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              onSearchSubmit()
            }}
            style={{
              marginTop: 20,
              background: colorTokens.surface,
              borderRadius: 14,
              padding: "5px 6px 5px 14px",
              display: "flex",
              alignItems: "center",
              gap: 9,
              maxWidth: 570,
            }}
          >
            <Search size={18} color={colorTokens.mutedText} />
            <input
              aria-label="Search products, stores or categories"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search products, stores or categories"
              style={{
                flex: 1,
                minWidth: 0,
                background: "transparent",
                border: 0,
                color: colorTokens.ink,
                fontSize: 13,
              }}
            />
            <Button type="submit" size="sm" style={{ padding: "10px 14px", fontSize: 12 }}>
              Search
            </Button>
          </form>
        </div>
        {isDesktop ? (
          <div
            aria-hidden="true"
            style={{
              position: "relative",
              height: 190,
              borderRadius: 22,
              background: colorTokens.onBrandSurface,
              border: `5px solid ${colorTokens.onBrandBorder}`,
              transform: "rotate(3deg)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Store size={40} color={colorTokens.surface} />
            <span style={{ fontFamily: fontTokens.display, fontSize: 16, fontWeight: 800 }}>
              Local Market
            </span>
            <span style={{ fontSize: 11, color: colorTokens.onBrand }}>
              Products from local sellers
            </span>
          </div>
        ) : null}
      </section>

      {denial ? (
        <div style={{ marginTop: 18 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      <section style={{ marginTop: 28 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "end",
            marginBottom: 14,
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 19,
                color: colorTokens.ink,
              }}
            >
              Browse categories
            </h2>
            <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 3 }}>
              Find the right aisle quickly
            </p>
          </div>
          <Link
            to="/explore/market/browse"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: colorTokens.brand,
              textDecoration: "none",
            }}
          >
            View all
          </Link>
        </div>
        {loading && categories.length === 0 ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
            Loading product categories…
          </p>
        ) : categories.length === 0 ? (
          <Card padding={16}>
            <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55 }}>
              No active product categories are configured yet. Browse all products or check again
              after the catalogue taxonomy is published.
            </p>
          </Card>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "repeat(4, minmax(72px, 1fr))" : "repeat(8, 1fr)",
              gap: 10,
              overflowX: isMobile ? "auto" : "visible",
            }}
          >
            {categories.slice(0, 8).map((category, index) => (
              <MarketCategoryTile key={category.id} category={category} index={index} />
            ))}
          </div>
        )}
      </section>

      <section style={{ marginTop: 30 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 14,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 19,
                color: colorTokens.ink,
              }}
            >
              Featured near you
            </h2>
            <p
              style={{
                fontSize: 12,
                color: colorTokens.mutedText,
                marginTop: 3,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <MapPin size={11} color={colorTokens.mutedText} />
              Server-listed products from local sellers
            </p>
          </div>
          <LinkButton
            to="/explore/market/browse"
            variant="secondary"
            size="sm"
            icon={<SlidersHorizontal size={13} />}
          >
            Filters
          </LinkButton>
        </div>
        {loading && products.length === 0 ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
            Loading products…
          </p>
        ) : products.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Search size={22} color={colorTokens.brand} />}
              title="No products listed yet"
              description="Published products from active storefronts appear here. Check the catalogue again soon."
              action={
                <LinkButton to="/explore/market/browse" size="sm" variant="secondary">
                  Browse catalogue
                </LinkButton>
              }
            />
          </Card>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "repeat(2, minmax(0, 1fr))"
                : "repeat(4, minmax(0, 1fr))",
              gap: isMobile ? 10 : 16,
            }}
          >
            {products.slice(0, 8).map((product) => (
              <MarketProductCard
                key={product.id}
                product={product}
                storeName={storeNameFor(product.storeId, stores)}
              />
            ))}
          </div>
        )}
      </section>

      <section
        style={{
          marginTop: 30,
          display: "grid",
          gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
          gap: 16,
        }}
      >
        {featuredStore ? (
          <Link
            to={`/explore/market/browse?storeId=${featuredStore.id}`}
            style={{
              background: colorTokens.surface,
              borderRadius: 18,
              padding: 20,
              border: `1px solid ${colorTokens.border}`,
              display: "flex",
              gap: 15,
              alignItems: "center",
              textDecoration: "none",
            }}
          >
            <span
              style={{
                width: 50,
                height: 50,
                borderRadius: "50%",
                background: colorTokens.sellerTint,
                color: colorTokens.seller,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 15,
                flexShrink: 0,
              }}
            >
              {initialsOf(featuredStore.name, undefined)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Pill tone="seller">FEATURED STORE</Pill>
              <p style={{ fontSize: 15, fontWeight: 800, color: colorTokens.ink, marginTop: 7 }}>
                {featuredStore.name}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
                {featuredStore.description ?? "Public Local Market storefront"}
              </p>
            </div>
            <ChevronRight size={19} color={colorTokens.mutedText} />
          </Link>
        ) : (
          <div
            style={{
              background: colorTokens.surface,
              borderRadius: 18,
              padding: 20,
              border: `1px solid ${colorTokens.border}`,
              display: "flex",
              gap: 15,
              alignItems: "center",
            }}
          >
            <span
              style={{
                width: 50,
                height: 50,
                borderRadius: 15,
                background: colorTokens.brandTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Store size={23} color={colorTokens.brand} />
            </span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 15, fontWeight: 800, color: colorTokens.ink }}>
                Storefronts will appear here
              </p>
              <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
                Active public stores are listed as sellers publish their catalogues.
              </p>
            </div>
          </div>
        )}

        <div
          style={{
            background: colorTokens.successTint,
            borderRadius: 18,
            padding: 20,
            display: "flex",
            gap: 15,
            alignItems: "center",
          }}
        >
          <span
            style={{
              width: 50,
              height: 50,
              borderRadius: 15,
              background: colorTokens.surface,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Store size={23} color={colorTokens.success} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 15, fontWeight: 800, color: colorTokens.ink }}>
              Have something to sell?
            </p>
            <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
              Open your Hivorr store in a few guided steps.
            </p>
          </div>
          <LinkButton to="/activities" size="sm" tone="success">
            Start selling
          </LinkButton>
        </div>
      </section>
    </main>
  )
}

function MarketHomeContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState("")

  const productsQuery = useQuery({
    queryKey: ["market", "home", "products"],
    queryFn: async () =>
      expectResult(
        await apiClient.browseCatalogueProducts({ limit: "8" }),
      ) as unknown as CatalogueProductPage,
  })
  const categoriesQuery = useQuery({
    queryKey: ["market", "taxonomy", "categories"],
    queryFn: async () =>
      expectResult(
        await apiClient.listActiveTaxonomy({ taxonomy: "product", level: "category" }),
      ) as unknown as TaxonomyRegistry,
  })
  const storesQuery = useQuery({
    queryKey: ["market", "home", "stores"],
    queryFn: async () =>
      expectResult(
        await apiClient.browseCatalogueStores({ limit: "4" }),
      ) as unknown as CatalogueStorePage,
  })

  const error = productsQuery.error ?? categoriesQuery.error ?? storesQuery.error

  return (
    <MarketHomeView
      session={session}
      categories={categoriesQuery.data?.nodes ?? []}
      products={productsQuery.data?.data ?? []}
      stores={storesQuery.data?.data ?? []}
      loading={productsQuery.isPending || categoriesQuery.isPending || storesQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
      search={search}
      onSearchChange={setSearch}
      onSearchSubmit={() => {
        const query = search.trim()
        navigate(
          query
            ? `/explore/market/browse?q=${encodeURIComponent(query)}`
            : "/explore/market/browse",
        )
      }}
    />
  )
}

export function MarketHomeScreen() {
  return (
    <MarketScreen active="market-home">
      {(session) => <MarketHomeContainer session={session} />}
    </MarketScreen>
  )
}

export interface MarketBrowseFilters {
  readonly q: string
  readonly categoryId: string
  readonly storeId: string
}

export interface MarketFilterDialogProps {
  readonly categories: readonly TaxonomyNode[]
  readonly stores: readonly PublicStore[]
  readonly categoryId: string
  readonly storeId: string
  readonly onCategoryChange: (categoryId: string) => void
  readonly onStoreChange: (storeId: string) => void
  readonly onApply: () => void
  readonly onReset: () => void
  readonly onClose: () => void
}

export function MarketFilterDialog({
  categories,
  stores,
  categoryId,
  storeId,
  onCategoryChange,
  onStoreChange,
  onApply,
  onReset,
  onClose,
}: MarketFilterDialogProps) {
  const { isMobile } = useBreakpoint()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const node = panel.current
    const first = node?.querySelector<HTMLElement>("button:not([disabled]), a[href]")
    first?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== "Tab" || !panel.current) return
      const focusable = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])",
        ),
      )
      if (focusable.length === 0) return
      const firstItem = focusable[0]
      const lastItem = focusable[focusable.length - 1]
      if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem.focus()
      } else if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [onClose])

  const optionStyle = (selected: boolean) => ({
    minWidth: 0,
    padding: "9px 10px",
    borderRadius: 10,
    border: `1px solid ${selected ? colorTokens.brand : colorTokens.border}`,
    background: selected ? colorTokens.brandTint : colorTokens.surfaceMuted,
    color: selected ? colorTokens.brand : colorTokens.gray,
    fontSize: 11,
    fontWeight: selected ? 800 : 600,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    textAlign: "left" as const,
    cursor: "pointer",
  })

  return (
    <>
      <button
        type="button"
        aria-label="Close filters"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 54,
          background: colorTokens.overlay,
          border: 0,
          cursor: "pointer",
        }}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Product filters"
        style={{
          position: isMobile ? "fixed" : "absolute",
          zIndex: 55,
          left: isMobile ? 10 : "auto",
          right: isMobile ? 10 : 0,
          bottom: isMobile ? 0 : "auto",
          top: isMobile ? "auto" : 44,
          width: isMobile ? "auto" : 430,
          maxHeight: isMobile ? "82vh" : "min(680px, calc(100vh - 150px))",
          overflowY: "auto",
          background: colorTokens.surface,
          border: `1px solid ${colorTokens.border}`,
          borderRadius: isMobile ? "22px 22px 0 0" : 18,
          boxShadow: shadowTokens.overlay,
          padding: isMobile ? "18px 16px calc(18px + env(safe-area-inset-bottom, 0px))" : 20,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 17,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Filter products
            </h2>
            <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
              Filters supported by the Local Market catalogue
            </p>
          </div>
          <button
            type="button"
            aria-label="Close filter panel"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: colorTokens.surfaceSubtle,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              border: 0,
              cursor: "pointer",
            }}
          >
            <X size={16} color={colorTokens.gray} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 18 }}>
          <section>
            <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink, marginBottom: 9 }}>
              Category
            </p>
            {categories.length === 0 ? (
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                No active product categories are available.
              </p>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  aria-pressed={categoryId === ""}
                  onClick={() => onCategoryChange("")}
                  style={optionStyle(categoryId === "")}
                >
                  <span>All categories</span>
                  {categoryId === "" ? <Check size={12} color={colorTokens.brand} /> : null}
                </button>
                {categories.map((category) => {
                  const selected = categoryId === category.id
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onCategoryChange(selected ? "" : category.id)}
                      style={optionStyle(selected)}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {category.name}
                      </span>
                      {selected ? <Check size={12} color={colorTokens.brand} /> : null}
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section>
            <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.ink, marginBottom: 9 }}>
              Store
            </p>
            {stores.length === 0 ? (
              <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                No active public stores are available.
              </p>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  aria-pressed={storeId === ""}
                  onClick={() => onStoreChange("")}
                  style={optionStyle(storeId === "")}
                >
                  <span>All stores</span>
                  {storeId === "" ? <Check size={12} color={colorTokens.brand} /> : null}
                </button>
                {stores.map((store) => {
                  const selected = storeId === store.id
                  return (
                    <button
                      key={store.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onStoreChange(selected ? "" : store.id)}
                      style={optionStyle(selected)}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {store.name}
                      </span>
                      {selected ? <Check size={12} color={colorTokens.brand} /> : null}
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.55 }}>
            Search, category and store filters are sent to the server. Price, availability,
            condition and rating filters are not offered because the API does not accept them as
            client filter authority.
          </p>
        </div>

        <div
          style={{
            position: "sticky",
            bottom: isMobile ? "calc(-18px - env(safe-area-inset-bottom, 0px))" : -20,
            background: colorTokens.surface,
            display: "grid",
            gridTemplateColumns: "1fr 1.35fr",
            gap: 9,
            margin: "20px -4px -4px",
            padding: "12px 4px 4px",
            borderTop: `1px solid ${colorTokens.border}`,
          }}
        >
          <Button variant="ghost" type="button" onClick={onReset}>
            Reset
          </Button>
          <Button
            type="button"
            onClick={onApply}
            icon={<Check size={14} color={colorTokens.surface} />}
          >
            Apply Filters
          </Button>
        </div>
      </div>
    </>
  )
}

export interface MarketBrowseViewProps {
  readonly products: readonly PublicProduct[]
  readonly categories: readonly TaxonomyNode[]
  readonly stores: readonly PublicStore[]
  readonly filters: MarketBrowseFilters
  readonly searchInput: string
  readonly onSearchInputChange: (value: string) => void
  readonly onSearchSubmit: () => void
  readonly onApplyFilters: (filters: { categoryId: string; storeId: string }) => void
  readonly onClearFilters: () => void
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly denial?: DenialCopy
  readonly hasMore: boolean
  readonly onLoadMore: () => void
}

export function MarketBrowseView({
  products,
  categories,
  stores,
  filters,
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  onApplyFilters,
  onClearFilters,
  loading = false,
  loadingMore = false,
  denial,
  hasMore,
  onLoadMore,
}: MarketBrowseViewProps) {
  const { isMobile } = useBreakpoint()
  const [filterOpen, setFilterOpen] = useState(false)
  const [draftCategoryId, setDraftCategoryId] = useState(filters.categoryId)
  const [draftStoreId, setDraftStoreId] = useState(filters.storeId)
  const activeFilterCount = (filters.categoryId ? 1 : 0) + (filters.storeId ? 1 : 0)

  function openFilters() {
    setDraftCategoryId(filters.categoryId)
    setDraftStoreId(filters.storeId)
    setFilterOpen(true)
  }

  return (
    <main
      style={{
        maxWidth: 1220,
        margin: "0 auto",
        padding: isMobile ? "20px 16px 90px" : "30px 32px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Pill tone="brand">LOCAL MARKET CATALOGUE</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 27,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 10,
            }}
          >
            Browse Local Market
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Search and compare products from verified local sellers.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <button
              type="button"
              aria-expanded={filterOpen}
              aria-haspopup="dialog"
              onClick={openFilters}
              style={{
                background: activeFilterCount ? colorTokens.brandTint : colorTokens.surface,
                border: `1px solid ${activeFilterCount ? colorTokens.brand : colorTokens.border}`,
                borderRadius: 11,
                padding: "9px 12px",
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                color: activeFilterCount ? colorTokens.brand : colorTokens.gray,
                cursor: "pointer",
              }}
            >
              <SlidersHorizontal
                size={14}
                color={activeFilterCount ? colorTokens.brand : colorTokens.gray}
              />
              Filter
              {activeFilterCount > 0 ? (
                <span
                  style={{
                    minWidth: 18,
                    height: 18,
                    borderRadius: 9,
                    padding: "0 5px",
                    background: colorTokens.brand,
                    color: colorTokens.surface,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 9,
                  }}
                >
                  {activeFilterCount}
                </span>
              ) : null}
            </button>
            {filterOpen ? (
              <MarketFilterDialog
                categories={categories}
                stores={stores}
                categoryId={draftCategoryId}
                storeId={draftStoreId}
                onCategoryChange={setDraftCategoryId}
                onStoreChange={setDraftStoreId}
                onApply={() => {
                  onApplyFilters({ categoryId: draftCategoryId, storeId: draftStoreId })
                  setFilterOpen(false)
                }}
                onReset={() => {
                  setDraftCategoryId("")
                  setDraftStoreId("")
                  onClearFilters()
                }}
                onClose={() => setFilterOpen(false)}
              />
            ) : null}
          </div>
        </div>
      </div>

      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          onSearchSubmit()
        }}
        style={{
          background: colorTokens.surface,
          borderRadius: 16,
          border: `1px solid ${colorTokens.border}`,
          padding: isMobile ? 10 : 12,
          marginTop: 20,
          display: "flex",
          alignItems: "center",
          gap: 9,
        }}
      >
        <Search size={17} color={colorTokens.mutedText} />
        <input
          aria-label="Search products, stores or categories"
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder="Search products, stores, categories, or attributes"
          style={{
            flex: 1,
            minWidth: 0,
            border: 0,
            background: "transparent",
            fontSize: 13,
            color: colorTokens.ink,
          }}
        />
        <Button type="submit" size="sm">
          Search
        </Button>
      </form>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginTop: 18,
          marginBottom: 12,
        }}
      >
        <p style={{ fontSize: 12, color: colorTokens.gray }}>
          <strong style={{ color: colorTokens.ink }}>{products.length}</strong> products loaded
          {filters.q ? ` for “${filters.q}”` : ""}
        </p>
        {activeFilterCount > 0 || filters.q ? (
          <button
            type="button"
            onClick={onClearFilters}
            style={{
              color: colorTokens.brand,
              fontSize: 11,
              fontWeight: 800,
              background: "transparent",
              border: 0,
              cursor: "pointer",
            }}
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {denial ? <DenialNotice denial={denial} /> : null}

      {loading && products.length === 0 ? (
        <Card>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading Local Market products…
          </p>
        </Card>
      ) : products.length > 0 ? (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "repeat(2, minmax(0, 1fr))"
                : "repeat(3, minmax(0, 1fr))",
              gap: isMobile ? 10 : 14,
            }}
          >
            {products.map((product) => (
              <MarketProductCard
                key={product.id}
                product={product}
                storeName={storeNameFor(product.storeId, stores)}
                compact={isMobile}
              />
            ))}
          </div>
          {hasMore ? (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 18 }}>
              <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? "Loading more…" : "Show more products"}
              </Button>
            </div>
          ) : null}
        </>
      ) : denial ? null : (
        <Card>
          <EmptyState
            icon={<Search size={22} color={colorTokens.brand} />}
            title="No products match these filters"
            description="Reset the filters or try a broader search. Search and filtering are answered by the catalogue server."
            action={
              <Button variant="secondary" size="sm" onClick={onClearFilters}>
                Reset filters
              </Button>
            }
          />
        </Card>
      )}
    </main>
  )
}

function MarketBrowseContainer() {
  const location = useLocation()
  const initialParams = new URLSearchParams(location.search)
  const [searchInput, setSearchInput] = useState(initialParams.get("q") ?? "")
  const [q, setQ] = useState(initialParams.get("q") ?? "")
  const [categoryId, setCategoryId] = useState(initialParams.get("categoryId") ?? "")
  const [storeId, setStoreId] = useState(initialParams.get("storeId") ?? "")

  const productsQuery = useInfiniteQuery({
    queryKey: ["market", "browse", "products", { q, categoryId, storeId }],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.browseCatalogueProducts({
          ...(q ? { q } : {}),
          ...(categoryId ? { categoryId } : {}),
          ...(storeId ? { storeId } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: "24",
        }),
      ) as unknown as CatalogueProductPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore && lastPage.page.nextCursor ? lastPage.page.nextCursor : undefined,
  })
  const categoriesQuery = useQuery({
    queryKey: ["market", "taxonomy", "categories"],
    queryFn: async () =>
      expectResult(
        await apiClient.listActiveTaxonomy({ taxonomy: "product", level: "category" }),
      ) as unknown as TaxonomyRegistry,
  })
  const storesQuery = useQuery({
    queryKey: ["market", "browse", "stores"],
    queryFn: async () =>
      expectResult(
        await apiClient.browseCatalogueStores({ limit: "100" }),
      ) as unknown as CatalogueStorePage,
  })

  const products = (productsQuery.data?.pages ?? []).flatMap((page) => page.data)
  const error = productsQuery.error ?? categoriesQuery.error ?? storesQuery.error

  return (
    <MarketBrowseView
      products={products}
      categories={categoriesQuery.data?.nodes ?? []}
      stores={storesQuery.data?.data ?? []}
      filters={{ q, categoryId, storeId }}
      searchInput={searchInput}
      onSearchInputChange={setSearchInput}
      onSearchSubmit={() => setQ(searchInput.trim())}
      onApplyFilters={(next) => {
        setCategoryId(next.categoryId)
        setStoreId(next.storeId)
      }}
      onClearFilters={() => {
        setSearchInput("")
        setQ("")
        setCategoryId("")
        setStoreId("")
      }}
      loading={productsQuery.isPending}
      loadingMore={productsQuery.isFetchingNextPage}
      denial={error ? denialFrom(error) : undefined}
      hasMore={Boolean(productsQuery.hasNextPage)}
      onLoadMore={() => void productsQuery.fetchNextPage()}
    />
  )
}

export function MarketBrowseScreen() {
  return <MarketScreen active="market-browse">{() => <MarketBrowseContainer />}</MarketScreen>
}

export function MarketSavedView() {
  return (
    <main
      style={{
        maxWidth: 1080,
        margin: "0 auto",
        padding: "22px 16px 90px",
      }}
    >
      <div>
        <Pill tone="brand">LOCAL MARKET</Pill>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontSize: 27,
            fontWeight: 800,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Saved products
        </h1>
        <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
          Products you want to revisit later.
        </p>
      </div>
      <div style={{ marginTop: 20 }}>
        <Card>
          <EmptyState
            icon={<Heart size={22} color={colorTokens.brand} />}
            title="Saved products are not available yet"
            description="There is no approved saved-products service in this release, and Hivorr does not store a browser-only saved list as marketplace authority. Browse Local Market products and add them to your cart while you shop."
            action={
              <LinkButton to="/explore/market/browse" size="sm">
                Browse products
              </LinkButton>
            }
          />
        </Card>
      </div>
      <div style={{ marginTop: 14 }}>
        <InfoNote tone="brand" icon={<Info size={16} />} title="No client-side favourites">
          Saving a product requires a server-owned account record with explicit consent and
          retention rules. That contract is not part of this release, so no saved-product controls
          are shown.
        </InfoNote>
      </div>
    </main>
  )
}

export function MarketSavedScreen() {
  return <MarketScreen active="market-saved">{() => <MarketSavedView />}</MarketScreen>
}

export interface MarketProductViewProps {
  readonly product: PublicProduct | null
  readonly store: PublicStore | null
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly quantity: number
  readonly onQuantityChange: (quantity: number) => void
  readonly onAddToCart: () => void
  readonly onBuyNow: () => void
  readonly adding?: boolean
  readonly addMode?: "cart" | "buy" | null
  readonly addDenial?: DenialCopy
  readonly addSuccess?: boolean
  readonly onDismissAddDenial?: () => void
}

export function MarketProductView({
  product,
  store,
  loading = false,
  denial,
  quantity,
  onQuantityChange,
  onAddToCart,
  onBuyNow,
  adding = false,
  addMode = null,
  addDenial,
  addSuccess = false,
  onDismissAddDenial,
}: MarketProductViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()

  if (loading && !product) {
    return (
      <main
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          padding: isMobile ? "16px 16px 90px" : "28px 32px 50px",
        }}
      >
        <MarketBackLink to="/explore/market">Back to market</MarketBackLink>
        <Card>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading product details…
          </p>
        </Card>
      </main>
    )
  }

  if (!product) {
    return (
      <main
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          padding: isMobile ? "16px 16px 90px" : "28px 32px 50px",
        }}
      >
        <MarketBackLink to="/explore/market">Back to market</MarketBackLink>
        {denial ? <DenialNotice denial={denial} /> : null}
        <Card>
          <EmptyState
            icon={<Store size={22} color={colorTokens.brand} />}
            title="Product not available"
            description="This product is not published in an active Local Market storefront, or it could not be loaded. Browse the catalogue for available products."
            action={
              <LinkButton to="/explore/market/browse" size="sm">
                Browse products
              </LinkButton>
            }
          />
        </Card>
      </main>
    )
  }

  const attributeEntries = Object.entries(product.attributes)
  const hasMedia = product.mediaKeys.length > 0

  return (
    <main
      style={{
        maxWidth: 1120,
        margin: "0 auto",
        padding: isMobile ? "16px 16px 90px" : "28px 32px 50px",
      }}
    >
      <MarketBackLink to="/explore/market">Back to market</MarketBackLink>

      {addDenial ? <DenialNotice denial={addDenial} onDismiss={onDismissAddDenial} /> : null}
      {addSuccess ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote tone="success" title="Added to cart" icon={<ShoppingCart size={16} />}>
            The server updated your cart.{" "}
            <Link to="/explore/market/cart" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              View cart
            </Link>
          </InfoNote>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
          gap: 28,
        }}
      >
        <div>
          <MarketMediaSurface
            title={product.title}
            hasMedia={hasMedia}
            height={isMobile ? 340 : 510}
            radius={22}
          />
          {hasMedia ? (
            <div style={{ display: "flex", gap: 9, marginTop: 10 }}>
              {product.mediaKeys.slice(0, 3).map((key, index) => (
                <div
                  key={key}
                  style={{
                    width: 66,
                    height: 66,
                    borderRadius: 12,
                    overflow: "hidden",
                    border: `2px solid ${index === 0 ? colorTokens.brand : colorTokens.surface}`,
                    boxSizing: "border-box",
                  }}
                >
                  <MarketMediaSurface
                    title={`${product.title} image ${index + 1}`}
                    hasMedia
                    height={62}
                    compact
                    radius={0}
                  />
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <div
            style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}
          >
            <MarketAvailabilityPill inStock={product.inStock} />
          </div>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: isMobile ? 27 : 34,
              lineHeight: 1.2,
              color: colorTokens.ink,
              marginTop: 14,
            }}
          >
            {product.title}
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
            <span style={{ fontSize: 12, color: colorTokens.mutedText }}>
              {statusLabel(product.status)}
              {product.publishedAt ? ` · Published ${formatDate(product.publishedAt)}` : ""}
            </span>
          </div>
          <p
            style={{
              fontFamily: fontTokens.display,
              fontSize: 28,
              fontWeight: 800,
              color: colorTokens.brand,
              marginTop: 22,
            }}
          >
            {moneyLabel(product.priceAmount, product.currency)}
          </p>
          <p style={{ fontSize: 14, color: colorTokens.gray, lineHeight: 1.75, marginTop: 15 }}>
            {product.description}
          </p>

          {attributeEntries.length > 0 ? (
            <div
              style={{
                borderTop: `1px solid ${colorTokens.border}`,
                marginTop: 20,
                paddingTop: 18,
              }}
            >
              <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginBottom: 9 }}>
                Product attributes
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {attributeEntries.map(([key, value]) => (
                  <div
                    key={key}
                    style={{
                      background: colorTokens.surfaceMuted,
                      borderRadius: 10,
                      padding: "9px 11px",
                    }}
                  >
                    <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{key}</p>
                    <p
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: colorTokens.ink,
                        marginTop: 2,
                      }}
                    >
                      {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div
            style={{
              background: colorTokens.surface,
              borderRadius: 16,
              padding: 16,
              marginTop: 20,
              border: `1px solid ${colorTokens.border}`,
              display: "flex",
              gap: 12,
              alignItems: "center",
            }}
          >
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: colorTokens.sellerTint,
                color: colorTokens.seller,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              {initialsOf(store?.name, undefined)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.ink }}>
                {store?.name ?? "Local seller storefront"}
              </p>
              <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                {store?.description ?? "Public storefront"}
              </p>
            </div>
            <LinkButton
              to={`/explore/market/browse?storeId=${product.storeId}`}
              size="sm"
              variant="ghost"
            >
              View store
            </LinkButton>
          </div>

          <div
            style={{
              background: colorTokens.brandTint,
              borderRadius: 15,
              padding: 15,
              marginTop: 14,
              display: "flex",
              gap: 10,
            }}
          >
            <Truck size={19} color={colorTokens.brand} />
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                Delivery calculated by the server
              </p>
              <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 3, lineHeight: 1.55 }}>
                Delivery fee and arrival timing are confirmed at checkout from your delivery address
                and the effective-dated fee configuration. No delivery estimate is calculated in the
                browser.
              </p>
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink, marginBottom: 8 }}>
              Quantity
            </p>
            <MarketQuantityControl
              quantity={quantity}
              label={product.title}
              disabled={!product.inStock || adding}
              onChange={onQuantityChange}
            />
          </div>

          {!product.inStock ? (
            <div style={{ marginTop: 14 }}>
              <InfoNote tone="attention" icon={<Info size={16} />} title="Out of stock">
                This product is currently unavailable. The server rejects cart additions until the
                seller restocks it.
              </InfoNote>
            </div>
          ) : null}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 2fr",
              gap: 10,
              marginTop: 20,
            }}
          >
            <Button variant="secondary" disabled={!product.inStock || adding} onClick={onBuyNow}>
              {addMode === "buy" ? "Adding…" : "Buy now"}
            </Button>
            <Button
              disabled={!product.inStock || adding}
              onClick={onAddToCart}
              icon={<ShoppingCart size={16} color={colorTokens.surface} />}
            >
              {addMode === "cart" ? "Adding…" : "Add to cart"}
            </Button>
          </div>
          <p
            style={{
              textAlign: "center",
              fontSize: 10,
              color: colorTokens.mutedText,
              marginTop: 10,
              lineHeight: 1.5,
            }}
          >
            Prices and stock are returned by the server. Cart and checkout totals are recalculated
            by Hivorr when you checkout.
          </p>
        </div>
      </div>
    </main>
  )
}

function MarketProductContainer() {
  const params = useParams<{ productId: string }>()
  const productId = params.productId ?? ""
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [quantity, setQuantity] = useState(1)
  const [addMode, setAddMode] = useState<"cart" | "buy" | null>(null)
  const [addDenial, setAddDenial] = useState<DenialCopy | undefined>()
  const [addSuccess, setAddSuccess] = useState(false)

  const productQuery = useQuery({
    queryKey: ["market", "product", productId],
    enabled: Boolean(productId),
    queryFn: async () =>
      expectResult(await apiClient.getPublicProduct({ id: productId })) as unknown as PublicProduct,
  })
  const product = productQuery.data ?? null
  const storeQuery = useQuery({
    queryKey: ["market", "store", product?.storeId ?? ""],
    enabled: Boolean(product?.storeId),
    queryFn: async () =>
      expectResult(
        await apiClient.getPublicStore({ id: product?.storeId ?? "" }),
      ) as unknown as PublicStore,
  })

  async function add(mode: "cart" | "buy") {
    if (!product) return
    setAddMode(mode)
    setAddDenial(undefined)
    setAddSuccess(false)
    try {
      const cart = expectResult(await apiClient.addCartItem({ productId: product.id, quantity }))
      queryClient.setQueryData(["market", "cart"], cart)
      void queryClient.invalidateQueries({ queryKey: ["market", "cart"] })
      if (mode === "buy") {
        navigate("/explore/market/cart")
      } else {
        setAddSuccess(true)
      }
    } catch (error) {
      setAddDenial(denialFrom(error))
    } finally {
      setAddMode(null)
    }
  }

  return (
    <MarketProductView
      product={product}
      store={storeQuery.data ?? null}
      loading={productQuery.isPending || productQuery.isFetching}
      denial={productQuery.error ? denialFrom(productQuery.error) : undefined}
      quantity={quantity}
      onQuantityChange={setQuantity}
      onAddToCart={() => void add("cart")}
      onBuyNow={() => void add("buy")}
      adding={addMode !== null}
      addMode={addMode}
      addDenial={addDenial}
      addSuccess={addSuccess}
      onDismissAddDenial={() => setAddDenial(undefined)}
    />
  )
}

export function MarketProductScreen() {
  return <MarketScreen active="market-product">{() => <MarketProductContainer />}</MarketScreen>
}
