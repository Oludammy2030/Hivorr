import type { ReactNode } from "react"

import { Link } from "react-router"
import { ArrowLeft, CheckCircle } from "lucide-react"

import {
  DenialNotice,
  StatusFor,
  TextField,
  colorTokens,
  fontTokens,
  formatDateTime,
  shadowTokens,
  useBreakpoint,
} from "@hivorr/design"
import type {
  CreateErrandRequest,
  DenialCopy,
  ErrandEvent,
  ErrandRequest,
  PostalAddress,
} from "@hivorr/shared"

/**
 * Shared Errand requester presentation pieces (EP-04-052).
 *
 * Every colour, font, radius and shadow resolves to the approved token layer.
 * No fee, distance, weight or status arithmetic lives here.
 */
export interface ErrandAddressFormState {
  readonly recipientName: string
  readonly phone: string
  readonly addressLine1: string
  readonly addressLine2: string
  readonly city: string
  readonly state: string
  readonly country: string
  readonly postalCode: string
}

export interface ErrandFormState {
  readonly title: string
  readonly description: string
  readonly weightKg: string
  readonly pickup: ErrandAddressFormState
  readonly dropoff: ErrandAddressFormState
}

export const EMPTY_ERRAND_ADDRESS: ErrandAddressFormState = {
  recipientName: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  country: "",
  postalCode: "",
}

export const EMPTY_ERRAND_FORM: ErrandFormState = {
  title: "",
  description: "",
  weightKg: "",
  pickup: EMPTY_ERRAND_ADDRESS,
  dropoff: EMPTY_ERRAND_ADDRESS,
}

const WEIGHT_PATTERN = /^(0|[1-9]\d{0,4})(\.\d{1,3})?$/

function buildAddress(form: ErrandAddressFormState): PostalAddress | undefined {
  const recipientName = form.recipientName.trim()
  const phone = form.phone.trim()
  const addressLine1 = form.addressLine1.trim()
  const addressLine2 = form.addressLine2.trim()
  const city = form.city.trim()
  const state = form.state.trim()
  const country = form.country.trim().toUpperCase()
  const postalCode = form.postalCode.trim()
  if (
    recipientName.length < 1 ||
    recipientName.length > 160 ||
    phone.length < 6 ||
    phone.length > 32 ||
    addressLine1.length < 3 ||
    addressLine1.length > 200 ||
    addressLine2.length > 200 ||
    city.length < 1 ||
    city.length > 120 ||
    state.length < 1 ||
    state.length > 120 ||
    !/^[A-Z]{2}$/.test(country) ||
    postalCode.length > 20
  ) {
    return undefined
  }
  return {
    recipientName,
    phone,
    addressLine1,
    ...(addressLine2 ? { addressLine2 } : {}),
    city,
    state,
    country,
    ...(postalCode ? { postalCode } : {}),
  }
}

export function buildErrandPayload(form: ErrandFormState): CreateErrandRequest | undefined {
  const title = form.title.trim()
  const description = form.description.trim()
  const weightKg = form.weightKg.trim()
  const pickupAddress = buildAddress(form.pickup)
  const dropoffAddress = buildAddress(form.dropoff)
  if (
    title.length < 3 ||
    title.length > 160 ||
    description.length < 1 ||
    description.length > 2000 ||
    !WEIGHT_PATTERN.test(weightKg) ||
    !pickupAddress ||
    !dropoffAddress
  ) {
    return undefined
  }
  return { title, description, pickupAddress, dropoffAddress, weightKg }
}

function addressFromPostal(address: PostalAddress): ErrandAddressFormState {
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2 ?? "",
    city: address.city,
    state: address.state,
    country: address.country,
    postalCode: address.postalCode ?? "",
  }
}

export function errandFormFromRequest(errand: ErrandRequest): ErrandFormState {
  return {
    title: errand.title,
    description: errand.description,
    weightKg: errand.weightKg,
    pickup: addressFromPostal(errand.pickupAddress),
    dropoff: addressFromPostal(errand.dropoffAddress),
  }
}

export function ErrandBackLink({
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

export function ErrandStatTile({
  label,
  value,
  icon,
  color = colorTokens.attention,
  background = colorTokens.attentionTint,
}: {
  readonly label: string
  readonly value: string
  readonly icon: ReactNode
  readonly color?: string
  readonly background?: string
}) {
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
          background,
          borderRadius: 13,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          color,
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
            fontSize: 20,
            color: colorTokens.ink,
            lineHeight: 1.1,
            marginTop: 3,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={value}
        >
          {value}
        </p>
      </div>
    </div>
  )
}

export function ErrandPostalAddressFields({
  legend,
  value,
  onChange,
  disabled = false,
}: {
  readonly legend: string
  readonly value: ErrandAddressFormState
  readonly onChange: (field: keyof ErrandAddressFormState, value: string) => void
  readonly disabled?: boolean
}) {
  const { isMobile } = useBreakpoint()
  return (
    <fieldset
      style={{
        border: `1px solid ${colorTokens.border}`,
        borderRadius: 14,
        padding: 14,
        margin: 0,
        minWidth: 0,
      }}
    >
      <legend
        style={{
          fontSize: 12,
          fontWeight: 800,
          color: colorTokens.ink,
          padding: "0 6px",
        }}
      >
        {legend}
      </legend>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
          gap: 12,
        }}
      >
        <TextField
          label="Contact name *"
          autoComplete="name"
          value={value.recipientName}
          disabled={disabled}
          onChange={(event) => onChange("recipientName", event.target.value)}
        />
        <TextField
          label="Contact phone *"
          type="tel"
          autoComplete="tel"
          value={value.phone}
          disabled={disabled}
          onChange={(event) => onChange("phone", event.target.value)}
        />
        <div style={{ gridColumn: isMobile ? "auto" : "1 / -1" }}>
          <TextField
            label="Address line 1 *"
            autoComplete="address-line1"
            placeholder="Street address"
            value={value.addressLine1}
            disabled={disabled}
            onChange={(event) => onChange("addressLine1", event.target.value)}
          />
        </div>
        <div style={{ gridColumn: isMobile ? "auto" : "1 / -1" }}>
          <TextField
            label="Address line 2"
            autoComplete="address-line2"
            placeholder="Apartment, landmark or note (optional)"
            value={value.addressLine2}
            disabled={disabled}
            onChange={(event) => onChange("addressLine2", event.target.value)}
          />
        </div>
        <TextField
          label="City *"
          autoComplete="address-level2"
          value={value.city}
          disabled={disabled}
          onChange={(event) => onChange("city", event.target.value)}
        />
        <TextField
          label="State *"
          autoComplete="address-level1"
          value={value.state}
          disabled={disabled}
          onChange={(event) => onChange("state", event.target.value)}
        />
        <TextField
          label="Country (2-letter code) *"
          autoComplete="country"
          placeholder="NG"
          value={value.country}
          disabled={disabled}
          onChange={(event) => onChange("country", event.target.value)}
        />
        <TextField
          label="Postal code"
          autoComplete="postal-code"
          placeholder="Optional"
          value={value.postalCode}
          disabled={disabled}
          onChange={(event) => onChange("postalCode", event.target.value)}
        />
      </div>
    </fieldset>
  )
}

export function ErrandEventTimeline({
  events,
  loading = false,
  denial,
}: {
  readonly events: readonly ErrandEvent[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}) {
  if (loading && events.length === 0) {
    return (
      <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
        Loading errand updates…
      </p>
    )
  }
  if (denial) return <DenialNotice denial={denial} />
  if (events.length === 0) {
    return (
      <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.55 }}>
        No status events have been recorded yet. Server updates will appear here as the errand moves
        from draft to submission, assignment and delivery.
      </p>
    )
  }
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {events.map((event, index) => (
        <div
          key={event.id}
          style={{
            display: "flex",
            gap: 12,
            paddingTop: index === 0 ? 0 : 12,
            marginTop: index === 0 ? 0 : 12,
            borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: colorTokens.attentionTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <CheckCircle size={13} color={colorTokens.attention} />
            </span>
            {index < events.length - 1 ? (
              <span
                style={{
                  width: 2,
                  flex: 1,
                  background: colorTokens.border,
                  marginTop: 4,
                }}
              />
            ) : null}
          </div>
          <div style={{ minWidth: 0, paddingBottom: 4 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <StatusFor value={event.status} />
              <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                {formatDateTime(event.occurredAt)}
              </span>
            </div>
            <p style={{ fontSize: 13, color: colorTokens.ink, marginTop: 5, lineHeight: 1.45 }}>
              {event.summary}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}
