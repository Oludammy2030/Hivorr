import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

import { Link, useLocation } from "react-router"
import {
  Heart,
  Home,
  Menu,
  MessageCircle,
  Package,
  RotateCcw,
  Search,
  ShoppingCart,
  User,
  Wallet,
  X,
  Zap,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import type { SessionResponse } from "@hivorr/api-client"
import { Button, Pill, colorTokens, fontTokens, shadowTokens } from "@hivorr/design"
import { useQuery } from "@tanstack/react-query"
import type { Cart } from "@hivorr/shared"

import { LinkButton, initialsOf, useBreakpoint } from "@hivorr/design"
import { apiClient, expectResult } from "../client"
import { MARKET_ROUTES, type MarketRouteId } from "../route-manifest"
import { useSession } from "../session-context"

/**
 * Local Market (Buy) shell (EP-04-050).
 *
 * Mirrors the prototype's blue `MarketShell`: the seven-item Local Market
 * navigation set, Local Market badge, five-destination mobile bottom bar,
 * activities switcher, cart link and profile link. Every control is a real
 * route link or navigation action; no raw colour values live here.
 */
interface MarketNavItem {
  readonly id: MarketRouteId
  readonly label: string
  readonly icon: LucideIcon
}

const MARKET_NAV: readonly MarketNavItem[] = [
  { id: "market-home", label: "Market Home", icon: Home },
  { id: "market-browse", label: "Browse Products", icon: Search },
  { id: "market-saved", label: "Saved Products", icon: Heart },
  { id: "market-cart", label: "Cart", icon: ShoppingCart },
  { id: "market-orders", label: "My Orders", icon: Package },
  { id: "market-payments", label: "Payments", icon: Wallet },
  { id: "market-profile", label: "Profile", icon: User },
]

const MOBILE_NAV: readonly MarketNavItem[] = [
  { id: "market-home", label: "Market", icon: Home },
  { id: "market-browse", label: "Browse", icon: Search },
  { id: "market-saved", label: "Saved", icon: Heart },
  { id: "market-orders", label: "Orders", icon: Package },
  { id: "market-profile", label: "Profile", icon: User },
]

function marketPathFor(id: MarketRouteId): string {
  return MARKET_ROUTES.find((route) => route.id === id)?.path ?? "/explore/market"
}

function marketTitleFor(id: MarketRouteId): string {
  return MARKET_ROUTES.find((route) => route.id === id)?.title ?? "Local Market"
}

function navItemIsActive(active: MarketRouteId, itemId: MarketRouteId): boolean {
  if (active === itemId) return true
  if (itemId === "market-browse" && active === "market-product") return true
  if (
    itemId === "market-orders" &&
    (active === "market-order-detail" || active === "market-order-confirmation")
  ) {
    return true
  }
  return false
}

function BrandMark({ collapsed = false }: { readonly collapsed?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div
        style={{
          width: 32,
          height: 32,
          background: colorTokens.brand,
          borderRadius: 9,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Zap size={17} color={colorTokens.surface} fill={colorTokens.surface} />
      </div>
      {collapsed ? null : (
        <span
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 17,
            color: colorTokens.ink,
            whiteSpace: "nowrap",
          }}
        >
          Hivorr
        </span>
      )}
    </div>
  )
}

function MarketSidebar({
  active,
  session,
  collapsed,
  onNavigate,
  onClose,
}: {
  readonly active: MarketRouteId
  readonly session: SessionResponse | null
  readonly collapsed: boolean
  readonly onNavigate?: () => void
  readonly onClose?: () => void
}) {
  const name = session?.account.displayName?.trim() || session?.account.email || "Your account"
  const initials = initialsOf(session?.account.displayName, session?.account.email)
  return (
    <aside
      style={{
        width: collapsed ? 66 : 224,
        flexShrink: 0,
        background: colorTokens.surface,
        borderRight: `1px solid ${colorTokens.border}`,
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: collapsed ? "20px 14px" : "20px 18px",
          borderBottom: `1px solid ${colorTokens.border}`,
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <BrandMark collapsed={collapsed} />
        {!collapsed && onClose ? (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            style={{
              marginLeft: "auto",
              width: 30,
              height: 30,
              borderRadius: 9,
              background: colorTokens.surfaceSubtle,
              border: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={15} color={colorTokens.gray} />
          </button>
        ) : null}
      </div>

      {collapsed ? null : (
        <div
          style={{
            padding: "12px 14px",
            borderBottom: `1px solid ${colorTokens.border}`,
            background: colorTokens.brandTint,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                background: colorTokens.brand,
                borderRadius: "50%",
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.brand }}>
              Local Market
            </span>
          </div>
        </div>
      )}

      <nav
        aria-label="Local Market navigation"
        style={{
          flex: 1,
          padding: collapsed ? "10px 9px" : "10px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          overflowY: "auto",
        }}
      >
        {MARKET_NAV.map((item) => {
          const isActive = navItemIsActive(active, item.id)
          const Icon = item.icon
          return (
            <Link
              key={item.id}
              to={marketPathFor(item.id)}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              aria-label={collapsed ? item.label : undefined}
              title={item.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: collapsed ? "10px 11px" : "10px 12px",
                borderRadius: 11,
                background: isActive ? colorTokens.brandTint : "transparent",
                color: isActive ? colorTokens.brand : colorTokens.gray,
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
                width: "100%",
                justifyContent: collapsed ? "center" : "flex-start",
                whiteSpace: "nowrap",
                boxSizing: "border-box",
              }}
            >
              <Icon size={17} color={isActive ? colorTokens.brand : colorTokens.gray} />
              {collapsed ? null : item.label}
            </Link>
          )
        })}
      </nav>

      <div
        style={{
          padding: collapsed ? "12px 9px" : "12px",
          borderTop: `1px solid ${colorTokens.border}`,
        }}
      >
        <Link
          to={marketPathFor("market-profile")}
          onClick={onNavigate}
          aria-label={`${name} — profile`}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            textDecoration: "none",
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              background: colorTokens.brandTint,
              color: colorTokens.brand,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 12,
              flexShrink: 0,
            }}
          >
            {initials}
          </span>
          {collapsed ? null : (
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 700,
                  color: colorTokens.ink,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {name}
              </span>
              <span style={{ display: "block", fontSize: 11, color: colorTokens.mutedText }}>
                Local Market
              </span>
            </span>
          )}
        </Link>
      </div>
    </aside>
  )
}

function MarketTopBar({
  active,
  session,
  onMenu,
  menuOpen,
  isMobile,
  cartCount,
}: {
  readonly active: MarketRouteId
  readonly session: SessionResponse | null
  readonly onMenu: () => void
  readonly menuOpen: boolean
  readonly isMobile: boolean
  readonly cartCount: number
}) {
  const name = session?.account.displayName?.trim() || session?.account.email || "Your account"
  const initials = initialsOf(session?.account.displayName, session?.account.email)
  return (
    <header
      style={{
        height: 62,
        background: colorTokens.surface,
        borderBottom: `1px solid ${colorTokens.border}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: isMobile ? "0 12px" : "0 20px",
        flexShrink: 0,
        position: "sticky",
        top: 0,
        zIndex: 30,
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        {isMobile ? (
          <button
            type="button"
            aria-label="Toggle Local Market navigation"
            aria-expanded={menuOpen}
            onClick={onMenu}
            style={{
              width: 36,
              height: 36,
              background: colorTokens.surfaceSubtle,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: 0,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Menu size={17} color={colorTokens.gray} />
          </button>
        ) : null}
        <span
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 700,
            fontSize: isMobile ? 14 : 16,
            color: colorTokens.ink,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {marketTitleFor(active)}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 8, flexShrink: 0 }}>
        <Link
          to="/activities"
          aria-label="Switch activities"
          style={{
            height: 36,
            padding: isMobile ? 0 : "0 11px",
            width: isMobile ? 36 : "auto",
            background: colorTokens.brandTint,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            color: colorTokens.brand,
            fontSize: 12,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          <RotateCcw size={15} color={colorTokens.brand} />
          {isMobile ? null : "Activities"}
        </Link>
        <Link
          to="/messages"
          aria-label="Messages"
          style={{
            width: 36,
            height: 36,
            background: colorTokens.surfaceSubtle,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textDecoration: "none",
          }}
        >
          <MessageCircle size={16} color={colorTokens.gray} />
        </Link>
        <Link
          to={marketPathFor("market-cart")}
          aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: colorTokens.brandTint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            textDecoration: "none",
          }}
        >
          <ShoppingCart size={17} color={colorTokens.brand} />
          {cartCount > 0 ? (
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                top: -4,
                right: -4,
                minWidth: 17,
                height: 17,
                padding: "0 4px",
                borderRadius: 9,
                background: colorTokens.danger,
                color: colorTokens.surface,
                fontSize: 9,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: `2px solid ${colorTokens.surface}`,
                boxSizing: "border-box",
              }}
            >
              {cartCount}
            </span>
          ) : null}
        </Link>
        {!isMobile ? <Pill tone="brand">Local Market</Pill> : null}
        <Link
          to={marketPathFor("market-profile")}
          aria-label={`${name} — profile`}
          style={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            background: colorTokens.brandTint,
            color: colorTokens.brand,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 12,
            textDecoration: "none",
            flexShrink: 0,
          }}
        >
          {initials}
        </Link>
      </div>
    </header>
  )
}

function MarketMobileNav({ active }: { readonly active: MarketRouteId }) {
  return (
    <nav
      aria-label="Local Market mobile navigation"
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        background: colorTokens.surface,
        borderTop: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        display: "flex",
        zIndex: 40,
        paddingBottom: "env(safe-area-inset-bottom, 4px)",
      }}
    >
      {MOBILE_NAV.map((item) => {
        const isActive = navItemIsActive(active, item.id)
        const Icon = item.icon
        return (
          <Link
            key={item.id}
            to={marketPathFor(item.id)}
            aria-label={item.label}
            aria-current={isActive ? "page" : undefined}
            title={item.label}
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              paddingTop: 10,
              paddingBottom: 8,
              gap: 3,
              position: "relative",
              textDecoration: "none",
            }}
          >
            {isActive ? (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 16,
                  height: 3,
                  background: colorTokens.brand,
                  borderRadius: "0 0 3px 3px",
                }}
              />
            ) : null}
            <Icon size={19} color={isActive ? colorTokens.brand : colorTokens.mutedText} />
            <span
              style={{
                maxWidth: "100%",
                padding: "0 2px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: 9,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? colorTokens.brand : colorTokens.mutedText,
              }}
            >
              {item.label}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}

function MarketDrawer({
  active,
  session,
  onClose,
}: {
  readonly active: MarketRouteId
  readonly session: SessionResponse | null
  readonly onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const node = panel.current
    const focusable = node?.querySelector<HTMLElement>("a[href], button:not([disabled])")
    focusable?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== "Tab" || !panel.current) return
      const items = Array.from(
        panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
      )
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [onClose])

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: colorTokens.overlay,
          zIndex: 50,
          border: 0,
          cursor: "pointer",
        }}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Local Market navigation"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          bottom: 0,
          width: 260,
          zIndex: 51,
          boxShadow: shadowTokens.overlay,
        }}
      >
        <MarketSidebar
          active={active}
          session={session}
          collapsed={false}
          onNavigate={onClose}
          onClose={onClose}
        />
      </div>
    </>
  )
}

export function MarketShell({
  active,
  session,
  cartCount = 0,
  children,
}: {
  readonly active: MarketRouteId
  readonly session: SessionResponse | null
  readonly cartCount?: number
  readonly children: ReactNode
}) {
  const { isMobile, isTablet } = useBreakpoint()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const menuButton = useRef<HTMLDivElement>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!drawerOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      if (!isMobile) return
      const button = menuButton.current?.querySelector<HTMLElement>(
        'button[aria-label="Toggle Local Market navigation"]',
      )
      button?.focus()
    }
  }, [drawerOpen, isMobile])

  const collapsed = isTablet
  const showSidebar = !isMobile

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        overflow: "hidden",
        background: "var(--background)",
        fontFamily: fontTokens.body,
        color: colorTokens.ink,
      }}
    >
      {showSidebar ? (
        <MarketSidebar active={active} session={session} collapsed={collapsed} />
      ) : null}

      {drawerOpen ? <MarketDrawer active={active} session={session} onClose={closeDrawer} /> : null}

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          minWidth: 0,
        }}
      >
        <div ref={menuButton}>
          <MarketTopBar
            active={active}
            session={session}
            isMobile={isMobile}
            cartCount={cartCount}
            menuOpen={drawerOpen}
            onMenu={() => setDrawerOpen((open) => !open)}
          />
        </div>
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            overflowX: "hidden",
            background: "var(--background)",
            padding: isMobile ? "16px 16px 88px" : isTablet ? "20px 20px 36px" : "28px 28px 48px",
            boxSizing: "border-box",
          }}
        >
          {children}
        </div>
        {isMobile ? <MarketMobileNav active={active} /> : null}
      </div>
    </div>
  )
}

/**
 * Session gate shared by the Local Market screens. Loading and anonymous states
 * keep the shell visible; authenticated screens receive the server session.
 */
export function MarketScreen({
  active,
  cartCount,
  children,
}: {
  readonly active: MarketRouteId
  readonly cartCount?: number
  readonly children: (session: SessionResponse) => ReactNode
}) {
  const session = useSession()
  const cartQuery = useQuery({
    queryKey: ["market", "cart"],
    queryFn: async () => expectResult(await apiClient.getMyCart()) as unknown as Cart | null,
    enabled: session.status === "authenticated",
  })
  const resolvedCartCount = cartCount ?? cartQuery.data?.items.length ?? 0

  if (session.status === "loading") {
    return (
      <MarketShell active={active} session={null} cartCount={resolvedCartCount}>
        <div style={{ maxWidth: 720, margin: "40px auto" }}>
          <p role="status" style={{ color: colorTokens.gray }}>
            Loading your Local Market workspace…
          </p>
        </div>
      </MarketShell>
    )
  }

  if (session.status !== "authenticated" || !session.session) {
    return (
      <MarketShell active={active} session={null} cartCount={resolvedCartCount}>
        <div style={{ maxWidth: 520, margin: "40px auto" }}>
          <div
            style={{
              background: colorTokens.surface,
              borderRadius: 18,
              padding: 24,
              border: `1px solid ${colorTokens.border}`,
              boxShadow: shadowTokens.rest,
            }}
          >
            <h1
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 22,
                color: colorTokens.ink,
              }}
            >
              {session.status === "error"
                ? "Your session could not be loaded"
                : "Sign in to continue"}
            </h1>
            <p style={{ color: colorTokens.gray, fontSize: 13, lineHeight: 1.6, marginTop: 8 }}>
              {session.status === "error"
                ? "The session check did not complete. Retry to load your Local Market workspace."
                : "Your Local Market workspace uses your Hivorr account session. Sign in to browse products, manage your cart and track orders."}
            </p>
            <div style={{ marginTop: 16 }}>
              {session.status === "error" ? (
                <Button onClick={session.refresh}>Retry session</Button>
              ) : (
                <LinkButton to="/login">Sign in</LinkButton>
              )}
            </div>
          </div>
        </div>
      </MarketShell>
    )
  }

  return (
    <MarketShell active={active} session={session.session} cartCount={resolvedCartCount}>
      {children(session.session)}
    </MarketShell>
  )
}

export { marketPathFor }
