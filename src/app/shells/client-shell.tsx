import { useEffect, useState, type ReactNode } from "react"

import { Link, useLocation } from "react-router"
import {
  Briefcase,
  Home,
  Menu,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  User,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import type { SessionResponse } from "@hivorr/api-client"
import { useSession } from "../session-context"
import { CLIENT_ROUTES, type ClientRouteId } from "../route-manifest"
import { Button, Pill, colorTokens, fontTokens, shadowTokens } from "@hivorr/design"

import { LinkButton, initialsOf, useBreakpoint } from "@hivorr/design"

/**
 * Client (Hire) shell (EP-03-050).
 *
 * Mirrors the prototype's `Sidebar` + `TopBar` + `MobileBottomNav`: a blue
 * Client Dashboard badge, the authoritative eight-item navigation set, the
 * primary Post a Job action, and a five-destination mobile bottom bar. Every
 * control is a real route link or navigation action.
 */
interface ClientNavItem {
  readonly id: ClientRouteId
  readonly label: string
  readonly icon: LucideIcon
}

const CLIENT_NAV: readonly ClientNavItem[] = [
  { id: "client-dashboard", label: "Dashboard", icon: Home },
  { id: "client-discover", label: "Find Services", icon: Search },
  { id: "client-post-job", label: "Post a Job", icon: Plus },
  { id: "client-jobs", label: "My Jobs", icon: Briefcase },
  { id: "client-applications", label: "Applications", icon: Users },
  { id: "client-messages", label: "Messages", icon: MessageCircle },
  { id: "client-payments", label: "Payments", icon: Wallet },
  { id: "client-profile", label: "Profile", icon: User },
]

const MOBILE_NAV_IDS: readonly ClientRouteId[] = [
  "client-dashboard",
  "client-discover",
  "client-post-job",
  "client-payments",
  "client-profile",
]

function pathFor(id: ClientRouteId): string {
  return CLIENT_ROUTES.find((route) => route.id === id)?.path ?? "/explore/hire"
}

function titleFor(id: ClientRouteId): string {
  return CLIENT_ROUTES.find((route) => route.id === id)?.title ?? "Client"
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

function ClientSidebar({
  active,
  session,
  collapsed,
  onNavigate,
}: {
  readonly active: ClientRouteId
  readonly session: SessionResponse | null
  readonly collapsed: boolean
  readonly onNavigate?: () => void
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
        position: "sticky",
        top: 0,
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
              Client Dashboard
            </span>
          </div>
        </div>
      )}

      <nav
        aria-label="Client navigation"
        style={{
          flex: 1,
          padding: collapsed ? "10px 9px" : "10px 10px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          overflowY: "auto",
        }}
      >
        {CLIENT_NAV.map((item) => {
          const isActive = active === item.id
          const isPost = item.id === "client-post-job"
          const Icon = item.icon
          return (
            <Link
              key={item.id}
              to={pathFor(item.id)}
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
                background: isPost
                  ? colorTokens.brand
                  : isActive
                    ? colorTokens.brandTint
                    : "transparent",
                color: isPost
                  ? colorTokens.surface
                  : isActive
                    ? colorTokens.brand
                    : colorTokens.gray,
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
                width: "100%",
                justifyContent: collapsed ? "center" : "flex-start",
                whiteSpace: "nowrap",
                boxSizing: "border-box",
              }}
            >
              <Icon
                size={17}
                color={
                  isPost ? colorTokens.surface : isActive ? colorTokens.brand : colorTokens.gray
                }
              />
              {collapsed ? null : item.label}
            </Link>
          )
        })}
      </nav>

      <div
        style={{
          padding: collapsed ? "12px 9px" : "12px 12px",
          borderTop: `1px solid ${colorTokens.border}`,
        }}
      >
        <Link
          to={pathFor("client-profile")}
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
                Client
              </span>
            </span>
          )}
        </Link>
      </div>
    </aside>
  )
}

function ClientTopBar({
  active,
  session,
  onMenu,
  isMobile,
}: {
  readonly active: ClientRouteId
  readonly session: SessionResponse | null
  readonly onMenu: () => void
  readonly isMobile: boolean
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
        <button
          type="button"
          aria-label="Toggle client navigation"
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
          {titleFor(active)}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10, flexShrink: 0 }}>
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
        {isMobile ? null : <Pill tone="brand">Client</Pill>}
        <Link
          to={pathFor("client-profile")}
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

function ClientMobileNav({ active }: { readonly active: ClientRouteId }) {
  const items = CLIENT_NAV.filter((item) => MOBILE_NAV_IDS.includes(item.id))
  return (
    <nav
      aria-label="Client mobile navigation"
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
      {items.map((item) => {
        const isActive = active === item.id
        const isPrimary = item.id === "client-post-job"
        const Icon = item.icon
        return (
          <Link
            key={item.id}
            to={pathFor(item.id)}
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
            {isPrimary ? (
              <span
                style={{
                  width: 40,
                  height: 40,
                  background: colorTokens.brand,
                  borderRadius: 13,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginTop: -8,
                  boxShadow: shadowTokens.hover,
                }}
              >
                <Icon size={19} color={colorTokens.surface} />
              </span>
            ) : (
              <>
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
              </>
            )}
          </Link>
        )
      })}
    </nav>
  )
}

export function ClientShell({
  active,
  session,
  children,
}: {
  readonly active: ClientRouteId
  readonly session: SessionResponse | null
  readonly children: ReactNode
}) {
  const { isMobile, isTablet } = useBreakpoint()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!drawerOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [drawerOpen])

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
        <ClientSidebar active={active} session={session} collapsed={collapsed} />
      ) : null}

      {drawerOpen ? (
        <>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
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
            role="dialog"
            aria-modal="true"
            aria-label="Client navigation"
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
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setDrawerOpen(false)}
              style={{
                position: "absolute",
                right: 10,
                top: 16,
                width: 32,
                height: 32,
                borderRadius: 9,
                background: colorTokens.surfaceSubtle,
                border: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                zIndex: 1,
              }}
            >
              <X size={16} color={colorTokens.gray} />
            </button>
            <ClientSidebar
              active={active}
              session={session}
              collapsed={false}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </>
      ) : null}

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          minWidth: 0,
        }}
      >
        <ClientTopBar
          active={active}
          session={session}
          isMobile={isMobile}
          onMenu={() => setDrawerOpen((open) => !open)}
        />
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            background: "var(--background)",
            padding: isMobile ? "16px 16px 88px" : isTablet ? "20px 20px 36px" : "28px 28px 48px",
            boxSizing: "border-box",
          }}
        >
          {children}
        </div>
        {isMobile ? <ClientMobileNav active={active} /> : null}
      </div>
    </div>
  )
}

/**
 * Session gate shared by the Client screens. Loading and anonymous states keep
 * the shell visible; an authenticated screen receives the server session and
 * never treats presented capabilities as authority.
 */
export function ClientScreen({
  active,
  children,
}: {
  readonly active: ClientRouteId
  readonly children: (session: SessionResponse) => ReactNode
}) {
  const session = useSession()

  if (session.status === "loading") {
    return (
      <ClientShell active={active} session={null}>
        <div style={{ maxWidth: 720, margin: "40px auto" }}>
          <p role="status" style={{ color: colorTokens.gray }}>
            Loading your Hire workspace…
          </p>
        </div>
      </ClientShell>
    )
  }

  if (session.status !== "authenticated" || !session.session) {
    return (
      <ClientShell active={active} session={null}>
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
                ? "The session check did not complete. Retry to load your Hire workspace."
                : "Your Hire workspace uses your Hivorr account session. Sign in to find professionals, post jobs and review applications."}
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
      </ClientShell>
    )
  }

  return (
    <ClientShell active={active} session={session.session}>
      {children(session.session)}
    </ClientShell>
  )
}

export { pathFor as clientPathFor }
