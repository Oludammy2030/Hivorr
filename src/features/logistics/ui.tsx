import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"

import { Link } from "react-router"
import { AlertCircle, ArrowLeft, ShieldCheck } from "lucide-react"

import {
  Button,
  Card,
  InfoNote,
  Pill,
  SectionHeader,
  colorTokens,
  fontTokens,
  radiusTokens,
  shadowTokens,
  statusLabel,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
} from "@hivorr/design"

import { logisticsAccessDenials, logisticsActivityTitle, type LogisticsAccess } from "./shared"

/**
 * Shared Logistics provider presentation pieces (EP-04-053).
 *
 * Every colour, font, radius and shadow resolves to the approved token layer.
 * No distance, fee, payout or earnings arithmetic lives here.
 */
export function LogisticsButton({ variant = "primary", style, ...rest }: ButtonProps) {
  const palette =
    variant === "primary"
      ? { background: colorTokens.success, color: colorTokens.surface }
      : variant === "secondary"
        ? { background: colorTokens.successTint, color: colorTokens.success }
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

export function LogisticsLinkButton({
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
      ? { background: colorTokens.success, color: colorTokens.surface }
      : variant === "secondary"
        ? { background: colorTokens.successTint, color: colorTokens.success }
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

type LogisticsStatTone = "success" | "brand" | "attention" | "seller" | "danger"

const STAT_TONES: Readonly<Record<LogisticsStatTone, { background: string; color: string }>> = {
  success: { background: colorTokens.successTint, color: colorTokens.success },
  brand: { background: colorTokens.brandTint, color: colorTokens.brand },
  attention: { background: colorTokens.attentionTint, color: colorTokens.attention },
  seller: { background: colorTokens.sellerTint, color: colorTokens.seller },
  danger: { background: colorTokens.dangerTint, color: colorTokens.danger },
}

export function LogisticsStatTile({
  label,
  value,
  sub,
  icon,
  tone = "success",
}: {
  readonly label: string
  readonly value: string
  readonly sub?: string
  readonly icon: ReactNode
  readonly tone?: LogisticsStatTone
}) {
  const palette = STAT_TONES[tone]
  return (
    <div
      style={{
        background: colorTokens.surface,
        borderRadius: 18,
        padding: 18,
        border: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        display: "flex",
        alignItems: "center",
        gap: 12,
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
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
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

export function LogisticsPageHeader({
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
            color: colorTokens.success,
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

export function LogisticsBackLink({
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

export function LogisticsFieldNote({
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

export function LogisticsDialog({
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

function LaneStateRow({ label, state }: { readonly label: string; readonly state?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
      <span style={{ fontSize: 11, color: colorTokens.gray }}>{label}</span>
      <Pill tone={state === "APPROVED" ? "success" : state ? "attention" : "neutral"}>
        {state ? statusLabel(state) : "Not loaded"}
      </Pill>
    </div>
  )
}

export function LogisticsAccessNotice({
  access,
  purpose,
  laneLoading = false,
  payoutLoading = false,
}: {
  readonly access: LogisticsAccess
  readonly purpose: "overview" | "requests" | "active" | "earnings" | "profile" | "provider"
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
}) {
  if (laneLoading || payoutLoading) {
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote tone="brand" icon={<ShieldCheck size={17} />} title="Checking provider access">
          Loading your verification lanes and payout destination. Dispatch details and accept
          controls stay hidden until the server-backed gates are confirmed.
        </InfoNote>
      </div>
    )
  }

  if (!access.activityActive && access.canContinueObligations && purpose === "active") {
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote
          tone="attention"
          title={`${logisticsActivityTitle(access)} — existing obligations stay available`}
          icon={<AlertCircle size={17} />}
        >
          Active deliveries can still be progressed and completed where the server permits
          continuation. New dispatch details and accept controls stay blocked while Provide
          logistics is not active.
        </InfoNote>
      </div>
    )
  }

  if (purpose === "provider") {
    if (access.activityActive) return null
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote
          tone="attention"
          title={logisticsActivityTitle(access)}
          icon={<AlertCircle size={17} />}
        >
          Activate Provide logistics in{" "}
          <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
            Activities
          </Link>{" "}
          before creating or editing your provider profile. The server checks the activity on every
          write.
        </InfoNote>
      </div>
    )
  }

  if (purpose === "profile") {
    if (access.activityActive) return null
    return (
      <div style={{ marginBottom: 16 }}>
        <InfoNote
          tone="attention"
          title={logisticsActivityTitle(access)}
          icon={<AlertCircle size={17} />}
        >
          Activate Provide logistics in{" "}
          <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
            Activities
          </Link>{" "}
          before managing provider availability or withdrawing rider earnings.
        </InfoNote>
      </div>
    )
  }

  const denials = logisticsAccessDenials(access)
  if (denials.length === 0) return null

  return (
    <div style={{ marginBottom: 16 }}>
      <Card>
        <SectionHeader
          title="Provider access"
          description="Dispatch details and accept controls require every server-backed gate below."
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {denials.map((denial) => (
            <div
              key={denial.title}
              style={{
                background: colorTokens.dangerTint,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <p style={{ fontSize: 12, fontWeight: 800, color: colorTokens.danger }}>
                {denial.title}
              </p>
              <p
                style={{ fontSize: 11, color: colorTokens.bodySoft, lineHeight: 1.5, marginTop: 3 }}
              >
                {denial.explanation}
              </p>
              {denial.action ? (
                <Link
                  to={denial.action.to}
                  style={{
                    display: "inline-block",
                    marginTop: 6,
                    color: colorTokens.brand,
                    fontSize: 11,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  {denial.action.label}
                </Link>
              ) : null}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: 10,
            marginTop: 14,
          }}
        >
          <LaneStateRow label="Provide logistics" state={access.activityState} />
          <LaneStateRow label="Identity lane" state={access.identityLaneState} />
          <LaneStateRow label="Logistics lane" state={access.logisticsLaneState} />
          <LaneStateRow
            label="Payout destination"
            state={access.hasVerifiedPayout ? "APPROVED" : "PENDING"}
          />
        </div>
      </Card>
    </div>
  )
}
