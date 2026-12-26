import type { CSSProperties, ReactNode } from "react"

import { Link } from "react-router"
import {
  ArrowLeft,
  Boxes,
  Cpu,
  Home,
  Image,
  Minus,
  Plus,
  Shirt,
  ShoppingBasket,
  Tag,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import {
  Pill,
  colorTokens,
  fontTokens,
  moneyLabel,
  radiusTokens,
  shadowTokens,
  useBreakpoint,
} from "@hivorr/design"
import type { PublicProduct, TaxonomyNode } from "@hivorr/shared"

/**
 * Shared Local Market (Buy) presentation pieces (EP-04-050).
 *
 * Every colour, font, radius and shadow resolves to the approved token layer.
 * No financial arithmetic, ranking or public media URL construction lives
 * here; product media keys are rendered as an explicit token surface until an
 * approved public-media URL contract is exposed to the app bundle.
 */

export function MarketBackLink({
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
        marginBottom: 18,
      }}
    >
      <ArrowLeft size={16} color={colorTokens.gray} />
      {children}
    </Link>
  )
}

export function MarketMediaSurface({
  title,
  hasMedia,
  height = 168,
  compact = false,
  radius = 17,
  style,
}: {
  readonly title: string
  readonly hasMedia: boolean
  readonly height?: number
  readonly compact?: boolean
  readonly radius?: number
  readonly style?: CSSProperties
}) {
  return (
    <div
      role="img"
      aria-label={
        hasMedia
          ? `Product media attached for ${title}; image URL is served through approved public media delivery`
          : `No product media attached for ${title}`
      }
      style={{
        height,
        width: "100%",
        background: colorTokens.disabled,
        borderRadius: radius,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? 4 : 7,
        color: colorTokens.mutedText,
        ...style,
      }}
    >
      <Image size={compact ? 18 : 26} color={colorTokens.mutedText} />
      <span style={{ fontSize: compact ? 8 : 10, fontWeight: 700 }}>
        {hasMedia ? "Public product media" : "No media attached"}
      </span>
    </div>
  )
}

export function MarketProductCard({
  product,
  storeName,
  compact = false,
}: {
  readonly product: PublicProduct
  readonly storeName?: string
  readonly compact?: boolean
}) {
  const { isMobile } = useBreakpoint()
  const hasMedia = product.mediaKeys.length > 0
  const clampTitle = compact || isMobile
  const wrapStoreName = isMobile && !compact
  return (
    <Link
      to={`/explore/market/products/${product.id}`}
      aria-label={`View ${product.title}`}
      style={{
        background: colorTokens.surface,
        borderRadius: compact ? 14 : 17,
        overflow: "hidden",
        border: `1px solid ${colorTokens.border}`,
        boxShadow: shadowTokens.rest,
        textAlign: "left",
        minWidth: 0,
        textDecoration: "none",
        display: "block",
      }}
    >
      <div
        style={{
          height: compact ? 112 : 168,
          position: "relative",
          background: colorTokens.disabled,
          overflow: "hidden",
        }}
      >
        <MarketMediaSurface
          title={product.title}
          hasMedia={hasMedia}
          height={compact ? 112 : 168}
          compact={compact}
          radius={0}
        />
        <span
          style={{
            position: "absolute",
            top: compact ? 7 : 10,
            left: compact ? 7 : 10,
            background: colorTokens.surface,
            color: colorTokens.ink,
            padding: compact ? "3px 6px" : "4px 8px",
            borderRadius: 8,
            fontSize: compact ? 8 : 10,
            fontWeight: 800,
          }}
        >
          {product.inStock ? "In stock" : "Out of stock"}
        </span>
      </div>
      <div style={{ padding: compact ? 10 : 14 }}>
        <p
          style={{
            fontSize: compact ? 12 : 14,
            fontWeight: 700,
            lineHeight: 1.35,
            minHeight: compact ? 32 : "auto",
            color: colorTokens.ink,
            overflow: "hidden",
            textOverflow: "ellipsis",
            display: clampTitle ? "-webkit-box" : "block",
            WebkitLineClamp: clampTitle ? 2 : undefined,
            WebkitBoxOrient: clampTitle ? "vertical" : undefined,
            whiteSpace: clampTitle ? "normal" : "nowrap",
            margin: 0,
          }}
        >
          {product.title}
        </p>
        <p
          style={{
            fontFamily: fontTokens.display,
            fontSize: compact ? 14 : 16,
            fontWeight: 800,
            color: colorTokens.brand,
            marginTop: compact ? 3 : 5,
          }}
        >
          {moneyLabel(product.priceAmount, product.currency)}
        </p>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 5,
            marginTop: compact ? 6 : 9,
          }}
        >
          <span
            style={{
              minWidth: 0,
              fontSize: compact ? 9 : 11,
              color: colorTokens.mutedText,
              overflow: wrapStoreName ? "visible" : "hidden",
              textOverflow: wrapStoreName ? undefined : "ellipsis",
              whiteSpace: wrapStoreName ? "normal" : "nowrap",
              overflowWrap: wrapStoreName ? "anywhere" : undefined,
            }}
          >
            {storeName ?? "Local Market store"}
          </span>
          <span
            style={{
              flexShrink: 0,
              fontSize: compact ? 9 : 11,
              fontWeight: 700,
              color: product.inStock ? colorTokens.success : colorTokens.danger,
            }}
          >
            {product.inStock ? "Available" : "Unavailable"}
          </span>
        </div>
      </div>
    </Link>
  )
}

interface CategoryTone {
  readonly icon: LucideIcon
  readonly color: string
  readonly background: string
}

const CATEGORY_TONES: readonly CategoryTone[] = [
  { icon: Shirt, color: colorTokens.info, background: colorTokens.infoTint },
  { icon: ShoppingBasket, color: colorTokens.success, background: colorTokens.successTint },
  { icon: Cpu, color: colorTokens.seller, background: colorTokens.sellerTint },
  { icon: Home, color: colorTokens.attention, background: colorTokens.attentionTint },
  { icon: Boxes, color: colorTokens.brand, background: colorTokens.brandTint },
  { icon: Tag, color: colorTokens.gray, background: colorTokens.surfaceSubtle },
]

export function MarketCategoryTile({
  category,
  index,
}: {
  readonly category: TaxonomyNode
  readonly index: number
}) {
  const tone = CATEGORY_TONES[index % CATEGORY_TONES.length] ?? CATEGORY_TONES[0]!
  const Icon = tone.icon
  return (
    <Link
      to={`/explore/market/browse?categoryId=${category.id}`}
      style={{
        background: colorTokens.surface,
        border: `1px solid ${colorTokens.border}`,
        borderRadius: 15,
        padding: "14px 8px",
        minWidth: 78,
        display: "flex",
        alignItems: "center",
        flexDirection: "column",
        gap: 8,
        textDecoration: "none",
      }}
    >
      <span
        style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          background: tone.background,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon size={18} color={tone.color} />
      </span>
      <span
        style={{
          fontSize: 10,
          fontWeight: 700,
          lineHeight: 1.25,
          color: colorTokens.ink,
          textAlign: "center",
        }}
      >
        {category.name}
      </span>
    </Link>
  )
}

export function MarketStatTile({
  label,
  value,
  icon,
  color = colorTokens.brand,
  background = colorTokens.brandTint,
}: {
  readonly label: string
  readonly value: string
  readonly icon: ReactNode
  readonly color?: string
  readonly background?: string
}) {
  const { isMobile } = useBreakpoint()
  return (
    <div
      style={{
        background: colorTokens.surface,
        border: `1px solid ${colorTokens.border}`,
        borderRadius: 16,
        padding: isMobile ? 14 : 16,
        boxShadow: shadowTokens.rest,
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        alignItems: isMobile ? "flex-start" : "center",
        gap: isMobile ? 10 : 12,
        minWidth: 0,
      }}
    >
      <span
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          background,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          color,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, width: isMobile ? "100%" : undefined }}>
        <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
        <p
          style={{
            fontFamily: fontTokens.display,
            fontSize: isMobile ? 15 : 17,
            fontWeight: 800,
            color: colorTokens.ink,
            marginTop: 2,
            overflow: isMobile ? "visible" : "hidden",
            textOverflow: isMobile ? undefined : "ellipsis",
            whiteSpace: isMobile ? "normal" : "nowrap",
            overflowWrap: isMobile ? "anywhere" : undefined,
          }}
          title={value}
        >
          {value}
        </p>
      </div>
    </div>
  )
}

export function MarketAvailabilityPill({ inStock }: { readonly inStock: boolean }) {
  return <Pill tone={inStock ? "success" : "danger"}>{inStock ? "In stock" : "Out of stock"}</Pill>
}

export function MarketQuantityControl({
  quantity,
  label,
  disabled = false,
  max = 99,
  onChange,
}: {
  readonly quantity: number
  readonly label: string
  readonly disabled?: boolean
  readonly max?: number
  readonly onChange: (quantity: number) => void
}) {
  const canDecrease = !disabled && quantity > 1
  const canIncrease = !disabled && quantity < max
  const buttonStyle: CSSProperties = {
    width: 28,
    height: 28,
    borderRadius: 8,
    background: colorTokens.surfaceSubtle,
    border: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  }
  return (
    <div
      role="group"
      aria-label={label}
      style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
    >
      <button
        type="button"
        aria-label={`Decrease quantity for ${label}`}
        disabled={!canDecrease}
        onClick={() => onChange(Math.max(1, quantity - 1))}
        style={{ ...buttonStyle, opacity: canDecrease ? 1 : 0.45 }}
      >
        <Minus size={13} color={colorTokens.gray} />
      </button>
      <span
        aria-live="polite"
        style={{
          minWidth: 20,
          textAlign: "center",
          fontSize: 13,
          fontWeight: 700,
          color: colorTokens.ink,
        }}
      >
        {quantity}
      </span>
      <button
        type="button"
        aria-label={`Increase quantity for ${label}`}
        disabled={!canIncrease}
        onClick={() => onChange(Math.min(max, quantity + 1))}
        style={{ ...buttonStyle, opacity: canIncrease ? 1 : 0.45 }}
      >
        <Plus size={13} color={colorTokens.gray} />
      </button>
    </div>
  )
}

export function MarketNoticeCard({
  children,
  tone = "brand",
}: {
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
        borderRadius: radiusTokens.control,
        padding: 15,
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        color: palette.color,
      }}
    >
      {children}
    </div>
  )
}
