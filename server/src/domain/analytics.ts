import { ORDER_STATUSES, moneyAmountSchema, type OrderStatus } from "@hivorr/shared"

import { decodeCursor, encodeCursor } from "../common/pagination"

/**
 * Pure analytics rules (EP-04-041).
 *
 * Period bounds and cursor codecs for the server-derived merchant sales and
 * rider performance read models. No I/O, clock, ranking or client-supplied
 * aggregate authority lives here. On-time delivery is defined from recorded
 * assignment-acceptance and delivery-completion timestamps only: a completed
 * delivery is on-time when completion is no later than the server-recorded
 * acceptance timestamp plus the documented 24-hour delivery SLA window. No ETA
 * prediction, routing or AI is involved.
 */
export const ANALYTICS_MAX_RANGE_DAYS = 366
export const DEFAULT_ANALYTICS_PAGE_SIZE = 20
export const MAX_ANALYTICS_PAGE_SIZE = 100
export const RIDER_ON_TIME_SLA_HOURS = 24

export const ANALYTICS_MAX_RANGE_MS = ANALYTICS_MAX_RANGE_DAYS * 24 * 60 * 60 * 1000
export const RIDER_ON_TIME_SLA_MS = RIDER_ON_TIME_SLA_HOURS * 60 * 60 * 1000

export class AnalyticsValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AnalyticsValidationError"
  }
}

export interface NormalisedAnalyticsPeriod {
  readonly from: string
  readonly to: string
  readonly fromMs: number
  readonly toMs: number
}

function parsePeriodTimestamp(value: string, label: string): number {
  if (typeof value !== "string") {
    throw new AnalyticsValidationError(`${label} is not a valid UTC timestamp.`)
  }
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) {
    throw new AnalyticsValidationError(`${label} is not a valid UTC timestamp.`)
  }
  return parsed
}

export function normaliseAnalyticsPeriod(input: {
  readonly from: string
  readonly to: string
}): NormalisedAnalyticsPeriod {
  const fromMs = parsePeriodTimestamp(input.from, "The analytics from time")
  const toMs = parsePeriodTimestamp(input.to, "The analytics to time")
  if (toMs <= fromMs) {
    throw new AnalyticsValidationError("The analytics period end must be later than its start.")
  }
  if (toMs - fromMs > ANALYTICS_MAX_RANGE_MS) {
    throw new AnalyticsValidationError(
      `The analytics period cannot exceed ${ANALYTICS_MAX_RANGE_DAYS} days.`,
    )
  }
  return {
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    fromMs,
    toMs,
  }
}

export function normaliseAnalyticsLimit(value: number | undefined): number {
  if (value === undefined) return DEFAULT_ANALYTICS_PAGE_SIZE
  if (!Number.isInteger(value) || value < 1 || value > MAX_ANALYTICS_PAGE_SIZE) {
    throw new AnalyticsValidationError(
      `The analytics limit must be an integer between 1 and ${MAX_ANALYTICS_PAGE_SIZE}.`,
    )
  }
  return value
}

export interface MerchantBestSellerCursor {
  readonly unitsSold: string
  readonly grossSales: string
  readonly productId: string
}

const DIGITS_PATTERN = /^(?:0|[1-9]\d{0,17})$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function encodeMerchantBestSellerCursor(cursor: MerchantBestSellerCursor): string {
  return encodeCursor(
    JSON.stringify({ u: cursor.unitsSold, g: cursor.grossSales, p: cursor.productId }),
  )
}

export function parseMerchantBestSellerCursor(cursor: string): MerchantBestSellerCursor {
  const invalid = (): never => {
    throw new AnalyticsValidationError("The analytics cursor is invalid.")
  }
  if (typeof cursor !== "string" || cursor.length === 0) return invalid()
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
    Object.keys(record).length !== 3 ||
    typeof record.u !== "string" ||
    !DIGITS_PATTERN.test(record.u) ||
    typeof record.g !== "string" ||
    !moneyAmountSchema.safeParse(record.g).success ||
    typeof record.p !== "string" ||
    !UUID_PATTERN.test(record.p)
  ) {
    return invalid()
  }
  return { unitsSold: record.u, grossSales: record.g, productId: record.p }
}

export interface RiderDeliveryCursor {
  readonly completedAtKey: string
  readonly deliveryId: string
}

const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

export function encodeRiderDeliveryCursor(cursor: RiderDeliveryCursor): string {
  return encodeCursor(JSON.stringify({ c: cursor.completedAtKey, id: cursor.deliveryId }))
}

export function parseRiderDeliveryCursor(cursor: string): RiderDeliveryCursor {
  const invalid = (): never => {
    throw new AnalyticsValidationError("The analytics cursor is invalid.")
  }
  if (typeof cursor !== "string" || cursor.length === 0) return invalid()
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
    typeof record.c !== "string" ||
    !TIMESTAMP_PATTERN.test(record.c) ||
    Number.isNaN(Date.parse(record.c)) ||
    typeof record.id !== "string" ||
    !UUID_PATTERN.test(record.id)
  ) {
    return invalid()
  }
  return { completedAtKey: record.c, deliveryId: record.id }
}

/**
 * On-time rate rounded to four decimal places (0..1), or null when there are no
 * completed deliveries in the period.
 */
export function computeOnTimeRate(
  onTimeDeliveries: number,
  completedDeliveries: number,
): number | null {
  if (
    !Number.isInteger(onTimeDeliveries) ||
    !Number.isInteger(completedDeliveries) ||
    onTimeDeliveries < 0 ||
    completedDeliveries < 0 ||
    onTimeDeliveries > completedDeliveries
  ) {
    throw new AnalyticsValidationError("The on-time delivery counts are invalid.")
  }
  if (completedDeliveries === 0) return null
  return Math.round((onTimeDeliveries / completedDeliveries) * 10000) / 10000
}

export function isDeliveryOnTime(input: {
  readonly acceptedAt: string | null
  readonly completedAt: string | null
  readonly slaHours?: number
}): boolean {
  if (input.acceptedAt === null || input.completedAt === null) return false
  const accepted = Date.parse(input.acceptedAt)
  const completed = Date.parse(input.completedAt)
  if (!Number.isFinite(accepted) || !Number.isFinite(completed)) return false
  if (completed < accepted) return false
  const slaHours = input.slaHours ?? RIDER_ON_TIME_SLA_HOURS
  return completed - accepted <= slaHours * 60 * 60 * 1000
}

export interface RatingStatsPart {
  readonly ratingCount: number
  readonly ratingSum: number
}

export function combineRatingStats(parts: readonly RatingStatsPart[]): {
  readonly ratingCount: number
  readonly ratingAverage: number | null
} {
  let count = 0
  let sum = 0
  for (const part of parts) {
    if (
      !Number.isInteger(part.ratingCount) ||
      !Number.isInteger(part.ratingSum) ||
      part.ratingCount < 0 ||
      part.ratingSum < 0 ||
      part.ratingSum > part.ratingCount * 5 ||
      (part.ratingCount === 0 && part.ratingSum !== 0)
    ) {
      throw new AnalyticsValidationError("The rating aggregate is invalid.")
    }
    count += part.ratingCount
    sum += part.ratingSum
  }
  if (count === 0) return { ratingCount: 0, ratingAverage: null }
  return { ratingCount: count, ratingAverage: Number((sum / count).toFixed(2)) }
}

export function buildOrderStatusCounts(
  rows: readonly { readonly status: string; readonly count: number | string }[],
): Record<OrderStatus, number> {
  const counts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])) as Record<
    OrderStatus,
    number
  >
  for (const row of rows) {
    if (!(ORDER_STATUSES as readonly string[]).includes(row.status)) {
      throw new AnalyticsValidationError("The order status aggregate is invalid.")
    }
    const count = Number(row.count)
    if (!Number.isInteger(count) || count < 0) {
      throw new AnalyticsValidationError("The order status aggregate is invalid.")
    }
    counts[row.status as OrderStatus] = count
  }
  return counts
}
