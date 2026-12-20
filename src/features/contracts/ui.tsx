import type { ReactNode } from "react"

import { Button, colorTokens, fontTokens, shadowTokens, type ButtonProps } from "@hivorr/design"

export type ContractRole = "client" | "professional"

export interface ContractAccent {
  readonly accent: string
  readonly tint: string
}

export function accentFor(role: ContractRole): ContractAccent {
  return role === "professional"
    ? { accent: colorTokens.success, tint: colorTokens.successTint }
    : { accent: colorTokens.brand, tint: colorTokens.brandTint }
}

export function contractsPath(role: ContractRole): string {
  return role === "professional" ? "/earn/services/contracts" : "/explore/hire/contracts"
}

export function jobsPath(role: ContractRole): string {
  return role === "professional" ? "/earn/services/jobs" : "/explore/hire/jobs"
}

export function messagesPath(role: ContractRole, engagementId: string): string {
  const base = role === "professional" ? "/earn/services/messages" : "/messages"
  return `${base}?contextType=engagement&contextId=${engagementId}`
}

export function AccentButton({
  role,
  variant = "primary",
  style,
  ...rest
}: ButtonProps & { readonly role: ContractRole }) {
  const { accent, tint } = accentFor(role)
  const palette =
    variant === "primary"
      ? { background: accent, color: colorTokens.surface }
      : variant === "secondary"
        ? { background: tint, color: accent }
        : variant === "ghost"
          ? { background: colorTokens.surfaceSubtle, color: colorTokens.gray }
          : { background: colorTokens.dangerTint, color: colorTokens.danger }
  return <Button {...rest} variant={variant} style={{ ...palette, ...style }} />
}

export function AccentTabs<T extends string>({
  tabs,
  value,
  onChange,
  role,
  label = "Contract sections",
}: {
  readonly tabs: readonly { readonly value: T; readonly label: string }[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly role: ContractRole
  readonly label?: string
}) {
  const { accent } = accentFor(role)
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
              background: active ? accent : "transparent",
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

export function releaseReasonLabel(reasonCode: string): string {
  switch (reasonCode) {
    case "CLIENT_ACCEPTED":
      return "Client accepted the milestone"
    case "AUTO_RELEASE_WINDOW_ELAPSED":
      return "Auto-release window elapsed"
    case "AWAITING_CLIENT_DECISION":
      return "Awaiting the client's decision"
    case "AUTO_RELEASE_WINDOW_OPEN":
      return "Auto-release window is open"
    case "DISPUTED":
      return "A dispute is open"
    case "ENGAGEMENT_NOT_ACTIVE":
      return "The engagement is not active"
    case "REVISION_REQUESTED":
      return "A revision was requested"
    case "REJECTED":
      return "The deliverable was rejected"
    case "NOT_FUNDED":
      return "The milestone is not funded"
    case "NOT_SUBMITTED":
      return "No deliverable has been submitted"
    case "ALREADY_TERMINAL":
      return "The milestone is already final"
    case "CANCELLED":
      return "The milestone or engagement was cancelled"
    default:
      return reasonCode
  }
}

export function toIsoUtc(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 16) return `${trimmed}:00.000Z`
  return trimmed
}

export function isoToLocalInput(value: string): string {
  return value.length >= 16 ? value.slice(0, 16) : value
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

export function RolePill({
  role,
  children,
}: {
  readonly role: ContractRole
  readonly children?: ReactNode
}) {
  const { accent, tint } = accentFor(role)
  return (
    <span
      style={{
        display: "inline-block",
        padding: "3px 9px",
        borderRadius: 20,
        background: tint,
        color: accent,
        fontSize: 11,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {children ?? (role === "client" ? "Client" : "Professional")}
    </span>
  )
}
