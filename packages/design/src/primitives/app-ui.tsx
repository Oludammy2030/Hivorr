import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react"

import { Link } from "react-router"

import type { DenialCopy } from "@hivorr/shared"

import { colorTokens, fontTokens, radiusTokens, shadowTokens, type PillTone } from "../tokens"
import { Button, type ButtonSize, type ButtonVariant } from "./button"
import { Pill } from "./pill"
import { TextField } from "./text-field"

/**
 * Shared Client (Hire) presentation pieces (EP-03-050).
 *
 * Every colour, font, radius and shadow resolves to the approved token layer;
 * there are no raw colour literals here. These pieces only present values the
 * server returned — no ranking, eligibility or financial calculation lives in
 * the client.
 */

export function useBreakpoint() {
  const [width, setWidth] = useState(() =>
    typeof window === "undefined" ? 1280 : window.innerWidth,
  )
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])
  return { isMobile: width < 768, isTablet: width >= 768 && width < 1024, isDesktop: width >= 1024 }
}

export function initialsOf(
  displayName: string | null | undefined,
  email: string | undefined,
): string {
  const source = (displayName ?? "").trim() || (email ?? "").trim()
  if (!source) return "HV"
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "Not recorded"
  const date = new Date(value)
  if (date.getTime() !== date.getTime()) return value
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date)
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Not recorded"
  const date = new Date(value)
  if (date.getTime() !== date.getTime()) return value
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date)
}

/** Renders the server's money string verbatim; no conversion or arithmetic. */
export function moneyLabel(amount: string, currency: string): string {
  return `${currency} ${amount}`
}

export function Card({
  children,
  padding = 20,
  style,
}: {
  readonly children: ReactNode
  readonly padding?: number
  readonly style?: CSSProperties
}) {
  return (
    <section
      style={{
        background: colorTokens.surface,
        borderRadius: 18,
        padding,
        border: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </section>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  tone = "brand",
}: {
  readonly eyebrow: string
  readonly title: string
  readonly description: string
  readonly action?: ReactNode
  readonly tone?: "brand" | "success"
}) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 16,
        flexWrap: "wrap",
        marginBottom: 22,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <p
          style={{
            color: tone === "success" ? colorTokens.success : colorTokens.brand,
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

export function SectionHeader({
  title,
  description,
  action,
}: {
  readonly title: string
  readonly description?: string
  readonly action?: ReactNode
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 12,
      }}
    >
      <div>
        <h2
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 16,
            color: colorTokens.ink,
          }}
        >
          {title}
        </h2>
        {description ? (
          <p style={{ color: colorTokens.mutedText, fontSize: 12, marginTop: 3 }}>{description}</p>
        ) : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  )
}

const linkButtonVariants: Record<ButtonVariant, { background: string; color: string }> = {
  primary: { background: colorTokens.brand, color: colorTokens.surface },
  secondary: { background: colorTokens.brandTint, color: colorTokens.brand },
  ghost: { background: colorTokens.surfaceSubtle, color: colorTokens.gray },
  danger: { background: colorTokens.dangerTint, color: colorTokens.danger },
}

const linkButtonSizes: Record<ButtonSize, { padding: string; fontSize: number }> = {
  sm: { padding: "7px 14px", fontSize: 12 },
  md: { padding: "12px 20px", fontSize: 14 },
  lg: { padding: "15px 24px", fontSize: 16 },
}

export function LinkButton({
  to,
  children,
  variant = "primary",
  size = "md",
  icon,
  tone = "brand",
}: {
  readonly to: string
  readonly children: ReactNode
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  readonly icon?: ReactNode
  readonly tone?: "brand" | "success"
}) {
  const palette =
    tone === "success"
      ? {
          ...linkButtonVariants[variant],
          ...(variant === "primary"
            ? { background: colorTokens.success, color: colorTokens.surface }
            : variant === "secondary"
              ? { background: colorTokens.successTint, color: colorTokens.success }
              : {}),
        }
      : linkButtonVariants[variant]
  const dimensions = linkButtonSizes[size]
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

export function StatusPill({ label, tone }: { readonly label: string; readonly tone: PillTone }) {
  return <Pill tone={tone}>{label}</Pill>
}

const STATUS_TONES: Readonly<Record<string, PillTone>> = {
  DRAFT: "neutral",
  OPEN: "success",
  PUBLISHED: "success",
  PAUSED: "attention",
  CLOSED: "neutral",
  CANCELLED: "danger",
  ARCHIVED: "neutral",
  SUBMITTED: "attention",
  SHORTLISTED: "brand",
  REJECTED: "danger",
  WITHDRAWN: "neutral",
  ACCEPTED: "success",
  ASSIGNED: "brand",
  IN_PROGRESS: "attention",
  PENDING_FUNDING: "attention",
  PENDING_PAYMENT: "attention",
  PAID: "success",
  READY_FOR_DISPATCH: "brand",
  DISPATCHED: "attention",
  DELIVERED: "brand",
  REFUNDED: "neutral",
  ACTIVE: "success",
  COMPLETED: "success",
  DISPUTED: "danger",
  INACTIVE: "neutral",
  RESTRICTED: "attention",
  SUSPENDED: "danger",
  NOT_STARTED: "neutral",
  UNDER_REVIEW: "attention",
  APPROVED: "success",
  EXPIRED: "neutral",
  verified: "success",
  pending: "attention",
  rejected: "danger",
  disabled: "neutral",
  PENDING: "attention",
  CLEAN: "success",
  INFECTED: "danger",
  FAILED: "danger",
  SENT: "success",
}

export function statusLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase())
}

export function StatusFor({ value }: { readonly value: string }) {
  return <StatusPill label={statusLabel(value)} tone={STATUS_TONES[value] ?? "neutral"} />
}

export function DenialNotice({
  denial,
  onDismiss,
}: {
  readonly denial: DenialCopy
  readonly onDismiss?: () => void
}) {
  return (
    <section
      role="alert"
      style={{
        background: colorTokens.dangerTint,
        border: `1px solid ${colorTokens.danger}`,
        borderRadius: radiusTokens.control,
        padding: 14,
        marginBottom: 16,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
        <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.danger }}>{denial.title}</p>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            style={{
              background: "transparent",
              border: 0,
              color: colorTokens.danger,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              padding: 0,
            }}
          >
            Dismiss
          </button>
        ) : null}
      </div>
      <p style={{ fontSize: 12, color: colorTokens.bodySoft, lineHeight: 1.55, marginTop: 5 }}>
        {denial.explanation}
      </p>
      {denial.action ? (
        <Link
          to={denial.action.to}
          style={{
            display: "inline-block",
            marginTop: 8,
            color: colorTokens.brand,
            fontSize: 12,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          {denial.action.label}
        </Link>
      ) : null}
    </section>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  readonly icon?: ReactNode
  readonly title: string
  readonly description: string
  readonly action?: ReactNode
}) {
  return (
    <div
      style={{
        textAlign: "center",
        padding: "28px 16px",
        color: colorTokens.gray,
      }}
    >
      {icon ? (
        <div
          style={{
            width: 48,
            height: 48,
            margin: "0 auto 10px",
            borderRadius: 14,
            background: colorTokens.brandTint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon}
        </div>
      ) : null}
      <p
        style={{
          fontFamily: fontTokens.display,
          fontWeight: 800,
          fontSize: 15,
          color: colorTokens.ink,
        }}
      >
        {title}
      </p>
      <p
        style={{
          fontSize: 12,
          lineHeight: 1.55,
          marginTop: 5,
          maxWidth: 460,
          marginInline: "auto",
        }}
      >
        {description}
      </p>
      {action ? <div style={{ marginTop: 14 }}>{action}</div> : null}
    </div>
  )
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 5,
  required = false,
  disabled = false,
}: {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder?: string
  readonly rows?: number
  readonly required?: boolean
  readonly disabled?: boolean
}) {
  const id = useId()
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label htmlFor={id} style={{ fontSize: 13, fontWeight: 600, color: colorTokens.body }}>
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        style={{
          width: "100%",
          padding: "13px 14px",
          background: colorTokens.surfaceSubtle,
          borderRadius: radiusTokens.control,
          border: "1.5px solid transparent",
          fontSize: 14,
          fontFamily: fontTokens.body,
          color: colorTokens.ink,
          resize: "vertical",
          boxSizing: "border-box",
        }}
      />
    </div>
  )
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  emptyLabel = "Select an option",
  disabled = false,
}: {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: readonly { readonly value: string; readonly label: string }[]
  readonly emptyLabel?: string
  readonly disabled?: boolean
}) {
  const id = useId()
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label htmlFor={id} style={{ fontSize: 13, fontWeight: 600, color: colorTokens.body }}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        style={{
          width: "100%",
          padding: "13px 14px",
          background: disabled ? colorTokens.disabled : colorTokens.surfaceSubtle,
          borderRadius: radiusTokens.control,
          border: "1.5px solid transparent",
          fontSize: 14,
          fontFamily: fontTokens.body,
          color: disabled ? colorTokens.mutedText : colorTokens.ink,
          cursor: disabled ? "not-allowed" : "pointer",
          boxSizing: "border-box",
        }}
      >
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function InfoNote({
  icon,
  title,
  children,
  tone = "brand",
}: {
  readonly icon?: ReactNode
  readonly title?: string
  readonly children: ReactNode
  readonly tone?: "brand" | "attention" | "success"
}) {
  const palette =
    tone === "attention"
      ? { background: colorTokens.attentionTint, color: colorTokens.attention }
      : tone === "success"
        ? { background: colorTokens.successTint, color: colorTokens.success }
        : { background: colorTokens.brandTint, color: colorTokens.brand }
  return (
    <div
      style={{
        background: palette.background,
        borderRadius: 16,
        padding: 16,
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
      }}
    >
      {icon ? (
        <span style={{ color: palette.color, flexShrink: 0, marginTop: 1 }}>{icon}</span>
      ) : null}
      <div>
        {title ? (
          <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.ink, marginBottom: 3 }}>
            {title}
          </p>
        ) : null}
        <div style={{ fontSize: 12, color: colorTokens.bodySoft, lineHeight: 1.6 }}>{children}</div>
      </div>
    </div>
  )
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  onSubmit,
  submitLabel = "Search",
  busy = false,
}: {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder?: string
  readonly onSubmit: () => void
  readonly submitLabel?: string
  readonly busy?: boolean
}) {
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
      style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}
    >
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <TextField
          label={label}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <Button type="submit" size="md" disabled={busy}>
        {busy ? "Searching…" : submitLabel}
      </Button>
    </form>
  )
}
