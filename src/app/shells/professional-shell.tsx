import { useEffect, useState, type ReactNode } from "react"

import { Link, useLocation } from "react-router"
import {
  BarChart2,
  Briefcase,
  Home,
  Menu,
  MessageCircle,
  RotateCcw,
  Search,
  User,
  Wallet,
  X,
  Zap,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import type { SessionResponse } from "@hivorr/api-client"
import { useSession } from "../session-context"
import { PROFESSIONAL_ROUTES, type ProfessionalRouteId } from "../route-manifest"
import { Pill, colorTokens, fontTokens, shadowTokens } from "@hivorr/design"

import { LinkButton, initialsOf, useBreakpoint } from "@hivorr/design"

/**
 * Professional (Offer services) shell (EP-03-051).
 *
 * Mirrors the prototype's `Sidebar` + `TopBar` + `MobileBottomNav` with the
 * green Offer-services accent: a Professional Dashboard badge, the seven-item
 * Professional navigation set and a five-destination mobile bottom bar. Every
 * control is a real route link or navigation action.
 */
interface ProfessionalNavItem {
  readonly id: ProfessionalRouteId
  readonly label: string
  readonly icon: LucideIcon
}

const PROFESSIONAL_NAV: readonly ProfessionalNavItem[] = [
  { id: "pro-dashboard", label: "Dashboard", icon: Home },
  { id: "pro-discover", label: "Find Work", icon: Search },
  { id: "pro-jobs", label: "My Jobs", icon: Briefcase },
  { id: "pro-messages", label: "Messages", icon: MessageCircle },
  { id: "pro-earnings", label: "Earnings", icon: Wallet },
  { id: "pro-analysis", label: "Earnings Analysis", icon: BarChart2 },
  { id: "pro-profile", label: "Profile", icon: User },
]

const MOBILE_NAV_IDS: readonly ProfessionalRouteId[] = [
  "pro-dashboard",
  "pro-discover",
  "pro-jobs",
  "pro-earnings",
  "pro-profile",
]

function pathFor(id: ProfessionalRouteId): string {
  return PROFESSIONAL_ROUTES.find((route) => route.id === id)?.path ?? "/earn/services"
}

function titleFor(id: ProfessionalRouteId): string {
  return PROFESSIONAL_ROUTES.find((route) => route.id === id)?.title ?? "Professional"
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

function ProfessionalSidebar({
  active,
  session,
  collapsed,
  onNavigate,
}: {
  readonly active: ProfessionalRouteId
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
            background: colorTokens.successTint,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                background: colorTokens.success,
                borderRadius: "50%",
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.success }}>
              Professional Dashboard
            </span>
          </div>
        </div>
      )}

      <nav
        aria-label="Professional navigation"
        style={{
          flex: 1,
          padding: collapsed ? "10px 9px" : "10px 10px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          overflowY: "auto",
        }}
      >
        {PROFESSIONAL_NAV.map((item) => {
          const isActive = active === item.id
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
                background: isActive ? colorTokens.successTint : "transparent",
                color: isActive ? colorTokens.success : colorTokens.gray,
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
                width: "100%",
                justifyContent: collapsed ? "center" : "flex-start",
                whiteSpace: "nowrap",
                boxSizing: "border-box",
              }}
            >
              <Icon size={17} color={isActive ? colorTokens.success : colorTokens.gray} />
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
          to={pathFor("pro-profile")}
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
              background: colorTokens.successTint,
              color: colorTokens.success,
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
                Professional
              </span>
            </span>
          )}
        </Link>
      </div>
    </aside>
  )
}

function ProfessionalTopBar({
  active,
  session,
  onMenu,
  isMobile,
}: {
  readonly active: ProfessionalRouteId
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
          aria-label="Toggle professional navigation"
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
            background: colorTokens.successTint,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            color: colorTokens.success,
            fontSize: 12,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          <RotateCcw size={15} color={colorTokens.success} />
          {isMobile ? null : "Activities"}
        </Link>
        {isMobile ? null : <Pill tone="success">Professional</Pill>}
        <Link
          to={pathFor("pro-profile")}
          aria-label={`${name} — profile`}
          style={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            background: colorTokens.successTint,
            color: colorTokens.success,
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

function ProfessionalMobileNav({ active }: { readonly active: ProfessionalRouteId }) {
  const items = PROFESSIONAL_NAV.filter((item) => MOBILE_NAV_IDS.includes(item.id))
  return (
    <nav
      aria-label="Professional mobile navigation"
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
                  background: colorTokens.success,
                  borderRadius: "0 0 3px 3px",
                }}
              />
            ) : null}
            <Icon size={19} color={isActive ? colorTokens.success : colorTokens.mutedText} />
            <span
              style={{
                maxWidth: "100%",
                padding: "0 2px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: 9,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? colorTokens.success : colorTokens.mutedText,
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

export function ProfessionalShell({
  active,
  session,
  children,
}: {
  readonly active: ProfessionalRouteId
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
        <ProfessionalSidebar active={active} session={session} collapsed={collapsed} />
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
            aria-label="Professional navigation"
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
            <ProfessionalSidebar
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
        <ProfessionalTopBar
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
        {isMobile ? <ProfessionalMobileNav active={active} /> : null}
      </div>
    </div>
  )
}

export function ProfessionalScreen({
  active,
  children,
}: {
  readonly active: ProfessionalRouteId
  readonly children: (session: SessionResponse) => ReactNode
}) {
  const session = useSession()

  if (session.status === "loading") {
    return (
      <ProfessionalShell active={active} session={null}>
        <div style={{ maxWidth: 720, margin: "40px auto" }}>
          <p role="status" style={{ color: colorTokens.gray }}>
            Loading your Professional workspace…
          </p>
        </div>
      </ProfessionalShell>
    )
  }

  if (session.status !== "authenticated" || !session.session) {
    return (
      <ProfessionalShell active={active} session={null}>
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
                ? "The session check did not complete. Retry to load your Professional workspace."
                : "Your Professional workspace uses your Hivorr account session. Sign in to find work, publish services and track your earnings."}
            </p>
            <div style={{ marginTop: 16 }}>
              {session.status === "error" ? (
                <button
                  type="button"
                  onClick={session.refresh}
                  style={{
                    background: colorTokens.success,
                    color: colorTokens.surface,
                    padding: "12px 20px",
                    borderRadius: 12,
                    border: 0,
                    fontFamily: fontTokens.display,
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  Retry session
                </button>
              ) : (
                <LinkButton to="/login" tone="success">
                  Sign in
                </LinkButton>
              )}
            </div>
          </div>
        </div>
      </ProfessionalShell>
    )
  }

  return (
    <ProfessionalShell active={active} session={session.session}>
      {children(session.session)}
    </ProfessionalShell>
  )
}
