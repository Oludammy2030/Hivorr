import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"

import { Link } from "react-router"
import { AlertCircle, ArrowLeft, Image } from "lucide-react"

import {
  Button,
  InfoNote,
  colorTokens,
  fontTokens,
  radiusTokens,
  shadowTokens,
  useBreakpoint,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
} from "@hivorr/design"

import type { SellerAccess } from "./shared"

/**
 * Shared Seller (Sell) presentation pieces (EP-04-051).
 *
 * Every colour, font, radius and shadow resolves to the approved token layer.
 * No financial, stock or eligibility arithmetic lives here; media is rendered
 * as an explicit token surface because the app bundle has no public-media URL
 * resolver contract.
 */
export function SellerButton({ variant = "primary", style, ...rest }: ButtonProps) {
  const palette =
    variant === "primary"
      ? { background: colorTokens.seller, color: colorTokens.surface }
      : variant === "secondary"
        ? { background: colorTokens.sellerTint, color: colorTokens.seller }
        : variant === "ghost"
          ? { background: colorTokens.surfaceSubtle, color: colorTokens.gray }
          : { background: colorTokens.dangerTint, color: colorTokens.danger }
  return <Button {...rest} variant={variant} style={{ ...palette, ...style }} />
}

const LINK_SIZES: Readonly<
  Record<ButtonSize, { readonly padding: string; readonly fontSize: number }>
> = {
  sm: { padding: "7px 14px", fontSize: 12 },
  md: { padding: "12px 20px", fontSize: 14 },
  lg: { padding: "15px 24px", fontSize: 16 },
}

export function SellerLinkButton({
  to,
  children,
  variant = "primary",
  size = "md",
  icon,
}: {
  readonly to: string
  readonly children: ReactNode
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  readonly icon?: ReactNode
}) {
  const palette =
    variant === "primary"
      ? { background: colorTokens.seller, color: colorTokens.surface }
      : variant === "secondary"
        ? { background: colorTokens.sellerTint, color: colorTokens.seller }
        : variant === "ghost"
          ? { background: colorTokens.surfaceSubtle, color: colorTokens.gray }
          : { background: colorTokens.dangerTint, color: colorTokens.danger }
  const dimensions = LINK_SIZES[size]
  return (
    <Link
      to={to}
      style={{
        background: palette.background,
        color: palette.color,
        padding: dimensions.padding,
        borderRadius: radiusTokens.control,
        fontFamily: fontTokens.display,
        fontWeight: 700,
        fontSize: dimensions.fontSize,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        textDecoration: "none",
        whiteSpace: "nowrap",
      }}
    >
      {icon}
      {children}
    </Link>
  )
}

type SellerStatTone = "seller" | "brand" | "success" | "attention" | "danger"

const STAT_TONES: Readonly<Record<SellerStatTone, { background: string; color: string }>> = {
  seller: { background: colorTokens.sellerTint, color: colorTokens.seller },
  brand: { background: colorTokens.brandTint, color: colorTokens.brand },
  success: { background: colorTokens.successTint, color: colorTokens.success },
  attention: { background: colorTokens.attentionTint, color: colorTokens.attention },
  danger: { background: colorTokens.dangerTint, color: colorTokens.danger },
}

export function SellerStatTile({
  label,
  value,
  sub,
  icon,
  tone = "seller",
}: {
  readonly label: string
  readonly value: string
  readonly sub?: string
  readonly icon: ReactNode
  readonly tone?: SellerStatTone
}) {
  const palette = STAT_TONES[tone]
  const { isMobile } = useBreakpoint()
  // Short status labels such as "Not loaded" wrap on mobile instead of being ellipsized.
  const wrapStatus = isMobile && !/\d/.test(value)
  return (
    <div
      style={{
        background: colorTokens.surface,
        borderRadius: 18,
        padding: 18,
        border: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        display: "flex",
        flexDirection: wrapStatus ? "column" : "row",
        alignItems: wrapStatus ? "flex-start" : "center",
        gap: wrapStatus ? 8 : 12,
        minWidth: 0,
      }}
    >
      <span
        style={{
          width: 44,
          height: 44,
          background: palette.background,
          borderRadius: 13,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          color: palette.color,
        }}
      >
        {icon}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
        <p
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 18,
            color: colorTokens.ink,
            lineHeight: 1.15,
            marginTop: 3,
            overflow: wrapStatus ? "visible" : "hidden",
            textOverflow: wrapStatus ? undefined : "ellipsis",
            whiteSpace: wrapStatus ? "normal" : "nowrap",
            overflowWrap: wrapStatus ? "anywhere" : undefined,
          }}
          title={value}
        >
          {value}
        </p>
        {sub ? (
          <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>{sub}</p>
        ) : null}
      </div>
    </div>
  )
}

export function SellerPageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  readonly eyebrow: string
  readonly title: string
  readonly description: string
  readonly action?: ReactNode
}) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 16,
        flexWrap: "wrap",
        marginBottom: 20,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <p
          style={{
            color: colorTokens.seller,
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: 1.1,
            textTransform: "uppercase",
          }}
        >
          {eyebrow}
        </p>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 26,
            lineHeight: 1.2,
            letterSpacing: -0.5,
            color: colorTokens.ink,
            marginTop: 7,
          }}
        >
          {title}
        </h1>
        <p style={{ color: colorTokens.gray, fontSize: 14, lineHeight: 1.55, marginTop: 5 }}>
          {description}
        </p>
      </div>
      {action ? <div style={{ flexShrink: 0 }}>{action}</div> : null}
    </header>
  )
}

export function SellerBackLink({
  to,
  children,
}: {
  readonly to: string
  readonly children: ReactNode
}) {
  return (
    <Link
      to={to}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        color: colorTokens.gray,
        fontSize: 13,
        fontWeight: 600,
        textDecoration: "none",
        marginBottom: 16,
      }}
    >
      <ArrowLeft size={16} color={colorTokens.gray} />
      {children}
    </Link>
  )
}

export function SellerFieldNote({
  children,
  style,
}: {
  readonly children: ReactNode
  readonly style?: CSSProperties
}) {
  return (
    <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5, ...style }}>
      {children}
    </p>
  )
}

export function SellerMediaSurface({
  title,
  hasMedia,
  height = 56,
  compact = true,
  radius = 10,
}: {
  readonly title: string
  readonly hasMedia: boolean
  readonly height?: number
  readonly compact?: boolean
  readonly radius?: number
}) {
  return (
    <div
      role="img"
      aria-label={
        hasMedia ? `Product media attached for ${title}` : `No product media attached for ${title}`
      }
      style={{
        height,
        width: compact ? height : "100%",
        minWidth: compact ? height : 0,
        background: colorTokens.disabled,
        borderRadius: radius,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? 3 : 6,
        color: colorTokens.mutedText,
        flexShrink: 0,
      }}
    >
      <Image size={compact ? 18 : 26} color={colorTokens.mutedText} />
      {compact ? null : (
        <span style={{ fontSize: 10, fontWeight: 700 }}>
          {hasMedia ? "Public product media" : "No media attached"}
        </span>
      )}
    </div>
  )
}

export function SellerDialog({
  eyebrow,
  title,
  children,
  footer,
  onClose,
  busy = false,
  maxWidth = 520,
}: {
  readonly eyebrow: string
  readonly title: string
  readonly children: ReactNode
  readonly footer: ReactNode
  readonly onClose: () => void
  readonly busy?: boolean
  readonly maxWidth?: number
}) {
  const panel = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const node = panel.current
    const focusable = node?.querySelector<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    if (focusable) focusable.focus()
    else node?.focus()
    return () => previouslyFocused?.focus?.()
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (busy) return
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== "Tab" || !panel.current) return
      const items = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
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
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [busy, onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        background: colorTokens.overlayDialog,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 50,
      }}
    >
      <section
        ref={panel}
        tabIndex={-1}
        style={{
          width: "100%",
          maxWidth,
          maxHeight: "90vh",
          overflowY: "auto",
          background: colorTokens.surface,
          borderRadius: radiusTokens.control,
          boxShadow: shadowTokens.rest,
          padding: 22,
          fontFamily: fontTokens.body,
          color: colorTokens.ink,
          boxSizing: "border-box",
        }}
      >
        <p style={{ fontSize: 11, letterSpacing: 1, color: colorTokens.mutedText }}>
          {eyebrow.toUpperCase()}
        </p>
        <h2 style={{ fontSize: 19, fontWeight: 800, marginTop: 6 }}>{title}</h2>
        <div style={{ marginTop: 14 }}>{children}</div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            flexWrap: "wrap",
            marginTop: 18,
          }}
        >
          {footer}
        </div>
      </section>
    </div>
  )
}

export function SellerAccessNotice({
  access,
  purpose,
  laneLoading = false,
}: {
  readonly access: SellerAccess
  readonly purpose: "overview" | "products" | "inventory" | "orders" | "invoices" | "earnings"
  readonly laneLoading?: boolean
}) {
  if (access.activityActive && (laneLoading || access.sellerLaneApproved)) return null

  const activityDescriptor =
    access.activityState === "RESTRICTED"
      ? "restricted"
      : access.activityState === "SUSPENDED"
        ? "suspended"
        : "not active"
  const activityTitle =
    access.activityState === "RESTRICTED"
      ? "Sell activity is restricted"
      : access.activityState === "SUSPENDED"
        ? "Sell activity is suspended"
        : "Sell activity is not active"
  const activityAction =
    access.activityState === "INACTIVE" ? (
      <>
        Activate Sell in{" "}
        <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
          Activities
        </Link>{" "}
        before creating drafts, publishing products, changing stock, accepting orders or withdrawing
        seller earnings.
      </>
    ) : (
      <>
        Review the current status in{" "}
        <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
          Activities
        </Link>
        . New drafts, publishing, stock changes, accepting orders and withdrawals remain blocked
        while the activity is {activityDescriptor}.
      </>
    )

  if (!access.activityActive && access.sellerLaneApproved) {
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote
          tone="attention"
          title={`${activityTitle} — existing obligations stay available`}
          icon={<AlertCircle size={17} />}
        >
          Open orders can still be marked ready, cancelled before dispatch or invoiced where the
          server permits continuation. {activityAction} The server checks the capability on every
          write.
        </InfoNote>
      </div>
    )
  }

  if (!access.activityActive) {
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote tone="attention" title={activityTitle} icon={<AlertCircle size={17} />}>
          {activityAction} The server checks the capability on every write.
        </InfoNote>
      </div>
    )
  }

  if (laneLoading) return null

  return (
    <div style={{ marginBottom: 16 }}>
      <InfoNote
        tone="attention"
        title="Seller verification is not approved"
        icon={<AlertCircle size={17} />}
      >
        Drafts remain available before approval.{" "}
        {purpose === "earnings"
          ? "Withdrawing seller earnings opens after the seller lane is approved."
          : "Publishing products, changing stock, fulfilling orders and issuing invoices open after the seller lane is approved."}{" "}
        <Link to="/verification" style={{ color: colorTokens.brand, fontWeight: 700 }}>
          Open verification
        </Link>
      </InfoNote>
    </div>
  )
}
