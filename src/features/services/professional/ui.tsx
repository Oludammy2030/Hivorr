import type { CSSProperties, ReactNode } from "react"

import {
  Button,
  colorTokens,
  fontTokens,
  shadowTokens,
  useBreakpoint,
  type ButtonProps,
} from "@hivorr/design"

/**
 * Professional (Offer services) presentation wrappers (EP-03-051).
 *
 * These wrap the approved design primitives with the green Offer-services
 * accent. Every colour resolves to the approved token layer; no raw colour
 * literals, client financial arithmetic or ranking logic lives here.
 */
export function ProButton({ variant = "primary", style, ...rest }: ButtonProps) {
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

type StatTone = "success" | "brand" | "attention" | "seller"

const STAT_TONES: Readonly<Record<StatTone, { background: string; color: string }>> = {
  success: { background: colorTokens.successTint, color: colorTokens.success },
  brand: { background: colorTokens.brandTint, color: colorTokens.brand },
  attention: { background: colorTokens.attentionTint, color: colorTokens.attention },
  seller: { background: colorTokens.sellerTint, color: colorTokens.seller },
}

export function ProStatCard({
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
  readonly tone?: StatTone
}) {
  const palette = STAT_TONES[tone]
  const { isMobile } = useBreakpoint()
  // Short status labels such as "Not loaded" wrap on mobile instead of being ellipsized.
  const wrapStatus = isMobile && !/\d/.test(value)
  return (
    <div
      style={{
        background: colorTokens.surface,
        borderRadius: 16,
        padding: 16,
        border: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: wrapStatus ? "column" : "row",
          alignItems: wrapStatus ? "flex-start" : "center",
          gap: wrapStatus ? 8 : 10,
        }}
      >
        <span
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            background: palette.background,
            color: palette.color,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
          <p
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 16,
              color: colorTokens.ink,
              marginTop: 2,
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
            <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>{sub}</p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export function ProTabs<T extends string>({
  tabs,
  value,
  onChange,
  label = "Professional sections",
}: {
  readonly tabs: readonly { readonly value: T; readonly label: string }[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly label?: string
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      style={{
        display: "flex",
        gap: 4,
        background: colorTokens.surface,
        borderRadius: 14,
        padding: 4,
        marginBottom: 20,
        boxShadow: shadowTokens.rest,
        width: "fit-content",
        maxWidth: "100%",
        overflowX: "auto",
        boxSizing: "border-box",
      }}
    >
      {tabs.map((tab) => {
        const active = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            aria-pressed={active}
            onClick={() => onChange(tab.value)}
            style={{
              padding: "9px 16px",
              borderRadius: 11,
              border: 0,
              fontSize: 13,
              fontWeight: 700,
              background: active ? colorTokens.success : "transparent",
              color: active ? colorTokens.surface : colorTokens.gray,
              cursor: "pointer",
              whiteSpace: "nowrap",
              fontFamily: fontTokens.body,
            }}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export function ProFieldNote({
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
