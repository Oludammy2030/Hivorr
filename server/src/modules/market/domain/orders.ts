import {
  distanceKmSchema,
  MONEY_MINOR_LIMIT,
  moneyToMinorUnits,
  minorUnitsToMoney,
  postalAddressSchema,
  storePickupAddressSchema,
  weightKgSchema,
  type FulfilmentStatus,
  type OrderStatus,
  type PostalAddress,
  type StorePickupAddress,
} from "@hivorr/shared"

import { decodeCursor, encodeCursor } from "../../../common/pagination"
import { MarketValidationError, containsControlCharacters, isUuid } from "./catalogue"

/**
 * Cart, checkout and order workflow domain rules (EP-04-012).
 *
 * Pure state transitions, server-side money/weight arithmetic, address
 * validation and order-list cursor encoding. No I/O, clocks or client-supplied
 * pricing authority lives here.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING_PAYMENT: ["PAID", "CANCELLED"],
  PAID: ["ACCEPTED", "CANCELLED", "DISPUTED"],
  ACCEPTED: ["READY_FOR_DISPATCH", "CANCELLED", "DISPUTED"],
  READY_FOR_DISPATCH: ["DISPATCHED", "CANCELLED", "DISPUTED"],
  DISPATCHED: ["DELIVERED", "DISPUTED"],
  DELIVERED: ["COMPLETED", "DISPUTED"],
  COMPLETED: [],
  CANCELLED: ["REFUNDED"],
  DISPUTED: ["COMPLETED", "REFUNDED", "CANCELLED"],
  REFUNDED: [],
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return from === to || ORDER_TRANSITIONS[from].includes(to)
}

export const FULFILMENT_TRANSITIONS: Readonly<
  Record<FulfilmentStatus, readonly FulfilmentStatus[]>
> = {
  PENDING: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["READY_FOR_DISPATCH", "CANCELLED"],
  READY_FOR_DISPATCH: ["DISPATCHED", "CANCELLED"],
  DISPATCHED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
}

export function canTransitionFulfilment(from: FulfilmentStatus, to: FulfilmentStatus): boolean {
  return from === to || FULFILMENT_TRANSITIONS[from].includes(to)
}

/**
 * Seller pre-dispatch cancellation statuses (EP-04-024, D-04-06 baseline).
 * Post-dispatch statuses route to dispute only (`EP-04-033`/`034` finalise
 * the G0-10 boundary and refund postings).
 */
export const SELLER_CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
]

export function canSellerCancelOrder(status: OrderStatus): boolean {
  return SELLER_CANCELLABLE_ORDER_STATUSES.includes(status)
}

/** Seller may accept only a paid order (new work; active sell + seller lane). */
export function canSellerAcceptOrder(status: OrderStatus): boolean {
  return status === "PAID"
}

/**
 * Invoice/reference issuance is server-owned after payment. Cancelled,
 * refunded and unpaid orders cannot receive a new invoice; an already-issued
 * invoice is returned idempotently and remains immutable.
 */
export const INVOICE_ISSUABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
  "DISPUTED",
]

export function canIssueOrderInvoice(status: OrderStatus): boolean {
  return INVOICE_ISSUABLE_ORDER_STATUSES.includes(status)
}

/** Deterministic server-generated invoice reference derived from the order id. */
export function orderInvoiceReference(orderId: string): string {
  const normalised = orderId.trim().toLowerCase()
  if (!isUuid(normalised)) {
    throw new MarketValidationError("The order identifier is invalid for invoicing.")
  }
  return `INV-${normalised.replace(/-/g, "").toUpperCase()}`
}

/**
 * D-04-06 buyer cancellation path: only pre-dispatch orders. The precise
 * G0-10 boundary between assigned/picked-up dispatch stages remains open and
 * is not encoded beyond the shared order status vocabulary.
 */
export const BUYER_CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
]

export function canBuyerCancelOrder(status: OrderStatus): boolean {
  return BUYER_CANCELLABLE_ORDER_STATUSES.includes(status)
}

export const CART_ITEM_MAX_QUANTITY = 99
export const CART_MAX_ITEMS = 50

export function lineSubtotalAmount(unitPriceAmount: string, quantity: number): string {
  const minor = moneyToMinorUnits(unitPriceAmount)
  if (minor === null || minor <= 0n) {
    throw new MarketValidationError("The product price is invalid.")
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > CART_ITEM_MAX_QUANTITY) {
    throw new MarketValidationError("The cart item quantity is invalid.")
  }
  const line = minor * BigInt(quantity)
  if (line >= MONEY_MINOR_LIMIT) {
    throw new MarketValidationError("The cart line total exceeds the supported money range.")
  }
  return minorUnitsToMoney(line)
}

export function sumLineSubtotals(
  items: readonly { readonly unitPriceAmount: string; readonly quantity: number }[],
): string {
  let total = 0n
  for (const item of items) {
    const amount = lineSubtotalAmount(item.unitPriceAmount, item.quantity)
    const minor = moneyToMinorUnits(amount)
    if (minor === null) throw new MarketValidationError("The cart total is invalid.")
    total += minor
    if (total >= MONEY_MINOR_LIMIT) {
      throw new MarketValidationError("The item subtotal exceeds the supported money range.")
    }
  }
  return minorUnitsToMoney(total)
}

function parseWeightThousandths(weightKg: string): bigint {
  if (!weightKgSchema.safeParse(weightKg).success) {
    throw new MarketValidationError("A product weight in the cart is invalid.")
  }
  const [whole = "0", fraction = ""] = weightKg.split(".")
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"))
}

export function totalOrderWeightKg(
  items: readonly { readonly weightKg: string; readonly quantity: number }[],
): string {
  let total = 0n
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new MarketValidationError("A cart item quantity is invalid.")
    }
    total += parseWeightThousandths(item.weightKg) * BigInt(item.quantity)
  }
  if (total > 99_999_999n) {
    throw new MarketValidationError("The order weight exceeds the supported delivery range.")
  }
  const whole = total / 1000n
  const fraction = total % 1000n
  return `${whole}.${fraction.toString().padStart(3, "0")}`
}

export function normaliseDeliveryAddress(input: unknown): PostalAddress {
  const parsed = postalAddressSchema.safeParse(input)
  if (!parsed.success) {
    throw new MarketValidationError("The delivery address is invalid.")
  }
  const value = parsed.data
  const normalise = (text: string): string => text.trim()
  const addressLine2 = value.addressLine2?.trim()
  const postalCode = value.postalCode?.trim()
  const result: PostalAddress = {
    recipientName: normalise(value.recipientName),
    phone: normalise(value.phone),
    addressLine1: normalise(value.addressLine1),
    ...(addressLine2 ? { addressLine2 } : {}),
    city: normalise(value.city),
    state: normalise(value.state),
    country: value.country,
    ...(postalCode ? { postalCode } : {}),
  }
  for (const field of [
    result.recipientName,
    result.phone,
    result.addressLine1,
    result.addressLine2 ?? "",
    result.city,
    result.state,
    result.postalCode ?? "",
  ]) {
    if (containsControlCharacters(field) || /private-documents/i.test(field)) {
      throw new MarketValidationError("The delivery address contains unsupported text.")
    }
  }
  return result
}

export function normaliseOrderCancelReason(reason: string): string {
  const trimmed = reason.trim()
  if (trimmed.length < 3 || trimmed.length > 1000 || containsControlCharacters(trimmed)) {
    throw new MarketValidationError("The cancellation reason is invalid.")
  }
  return trimmed
}

export function normaliseStorePickupAddress(value: unknown): StorePickupAddress {
  const parsed = storePickupAddressSchema.safeParse(value)
  if (!parsed.success) {
    throw new MarketValidationError("The store pickup address is invalid.")
  }
  const address = parsed.data
  const normalise = (text: string): string => text.trim()
  const addressLine2 = address.addressLine2?.trim()
  const postalCode = address.postalCode?.trim()
  const result: StorePickupAddress = {
    addressLine1: normalise(address.addressLine1),
    ...(addressLine2 ? { addressLine2 } : {}),
    city: normalise(address.city),
    state: normalise(address.state),
    country: address.country,
    ...(postalCode ? { postalCode } : {}),
  }
  if (result.addressLine1.length < 3 || result.city.length < 1 || result.state.length < 1) {
    throw new MarketValidationError("The store pickup address is invalid.")
  }
  for (const field of [
    result.addressLine1,
    result.addressLine2 ?? "",
    result.city,
    result.state,
    result.postalCode ?? "",
  ]) {
    if (containsControlCharacters(field) || /private-documents/i.test(field)) {
      throw new MarketValidationError("The store pickup address contains unsupported text.")
    }
  }
  return result
}

export function minimalPickupGeocodingQuery(address: StorePickupAddress): string {
  const query = [address.addressLine1, address.city, address.state, address.country]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(", ")
  if (query.length < 3) {
    throw new MarketValidationError("The store pickup address cannot be geocoded.")
  }
  return query.length > 400 ? query.slice(0, 400).trimEnd() : query
}

export function minimalDeliveryGeocodingQuery(address: PostalAddress): string {
  const query = [address.addressLine1, address.city, address.state, address.country]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(", ")
  if (query.length < 3) {
    throw new MarketValidationError("The delivery address cannot be geocoded.")
  }
  return query.length > 400 ? query.slice(0, 400).trimEnd() : query
}

export function distanceKmFromMetres(metres: number): string {
  if (!Number.isInteger(metres) || metres < 0 || metres > 99_999_999) {
    throw new MarketValidationError("The delivery distance is outside the supported range.")
  }
  const whole = Math.trunc(metres / 1000)
  const fraction = metres % 1000
  const formatted = `${whole}.${String(fraction).padStart(3, "0")}`
  if (!distanceKmSchema.safeParse(formatted).success) {
    throw new MarketValidationError("The delivery distance is outside the supported range.")
  }
  return formatted
}

export interface OrderListCursor {
  readonly placedAtKey: string
  readonly id: string
}

const CURSOR_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

export function encodeOrderListCursor(cursor: OrderListCursor): string {
  return encodeCursor(JSON.stringify({ p: cursor.placedAtKey, id: cursor.id }))
}

export function parseOrderListCursor(cursor: string): OrderListCursor {
  const invalid = (): never => {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  let decoded: string
  try {
    decoded = decodeCursor(cursor)
  } catch {
    return invalid()
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    return invalid()
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid()
  const record = parsed as Record<string, unknown>
  if (
    Object.keys(record).length !== 2 ||
    typeof record.p !== "string" ||
    !CURSOR_TIMESTAMP_PATTERN.test(record.p) ||
    Number.isNaN(Date.parse(record.p)) ||
    typeof record.id !== "string" ||
    !isUuid(record.id)
  ) {
    return invalid()
  }
  return { placedAtKey: record.p, id: record.id }
}
