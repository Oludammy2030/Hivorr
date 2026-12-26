import type { ReactNode } from "react"

import { colorTokens, type PillTone } from "@hivorr/design"
import type { CommerceRatingRole } from "@hivorr/shared"

/**
 * Shared commerce presentation helpers (EP-04-054).
 *
 * This module is deliberately presentation-only: it composes approved
 * `@hivorr/design` tokens and primitives for the shared order, errand,
 * delivery, rating, tracking and dispute surfaces. It contains no new design
 * primitive, palette, font, radius or visual language.
 */
export type CommerceTone = "brand" | "success" | "attention" | "seller"

export interface CommercePalette {
  readonly accent: string
  readonly tint: string
  readonly pillTone: PillTone
}

export function commercePalette(tone: CommerceTone): CommercePalette {
  if (tone === "success") {
    return { accent: colorTokens.success, tint: colorTokens.successTint, pillTone: "success" }
  }
  if (tone === "attention") {
    return { accent: colorTokens.attention, tint: colorTokens.attentionTint, pillTone: "attention" }
  }
  if (tone === "seller") {
    return { accent: colorTokens.seller, tint: colorTokens.sellerTint, pillTone: "seller" }
  }
  return { accent: colorTokens.brand, tint: colorTokens.brandTint, pillTone: "brand" }
}

export function ratingRoleLabel(role: CommerceRatingRole): string {
  if (role === "buyer") return "Buyer"
  if (role === "seller") return "Seller"
  if (role === "requester") return "Requester"
  return "Rider"
}

export interface CommerceTab {
  readonly id: string
  readonly label: string
}

export function CommerceTabs({
  tabs,
  value,
  onChange,
  tone = "brand",
  label,
  idPrefix,
  tabRefs,
}: {
  readonly tabs: readonly CommerceTab[]
  readonly value: string
  readonly onChange: (value: string) => void
  readonly tone?: CommerceTone
  readonly label: string
  readonly idPrefix: string
  readonly tabRefs?: (id: string, element: HTMLButtonElement | null) => void
}) {
  const palette = commercePalette(tone)
  function move(currentIndex: number, direction: 1 | -1) {
    const next = tabs[(currentIndex + direction + tabs.length) % tabs.length]
    if (!next) return
    onChange(next.id)
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      style={{
        display: "flex",
        gap: 6,
        flexWrap: "wrap",
        marginBottom: 14,
      }}
    >
      {tabs.map((tab, index) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(element) => tabRefs?.(tab.id, element)}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
              event.preventDefault()
              move(index, event.key === "ArrowRight" ? 1 : -1)
            }}
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              border: `1.5px solid ${active ? palette.accent : colorTokens.border}`,
              background: active ? palette.tint : colorTokens.surface,
              color: active ? palette.accent : colorTokens.gray,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export function CommerceDetailRow({
  label,
  value,
  strong = false,
}: {
  readonly label: string
  readonly value: string
  readonly strong?: boolean
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 8,
        fontSize: 12,
        fontWeight: strong ? 800 : 500,
        color: strong ? colorTokens.ink : colorTokens.gray,
      }}
    >
      <span>{label}</span>
      <span style={{ textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  )
}

export function CommerceBodyText({ children }: { readonly children: ReactNode }) {
  return (
    <p
      style={{
        fontSize: 12,
        color: colorTokens.bodySoft,
        lineHeight: 1.6,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      }}
    >
      {children}
    </p>
  )
}
