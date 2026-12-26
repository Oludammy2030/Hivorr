import { describe, expect, it } from "vitest"

import { ORDER_STATUSES } from "@hivorr/shared"

import {
  ANALYTICS_MAX_RANGE_DAYS,
  AnalyticsValidationError,
  DEFAULT_ANALYTICS_PAGE_SIZE,
  MAX_ANALYTICS_PAGE_SIZE,
  buildOrderStatusCounts,
  encodeMerchantBestSellerCursor,
  normaliseAnalyticsLimit,
  normaliseAnalyticsPeriod,
  parseMerchantBestSellerCursor,
} from "../server/src/domain/analytics"

const ID = "01900000-0000-7000-8000-000000001001"
const FROM = "2026-12-01T00:00:00.000Z"
const TO = "2026-12-25T00:00:00.000Z"

describe("EP-04-041 merchant analytics domain rules", () => {
  it("normalises UTC periods and rejects inverted or unbounded ranges", () => {
    const period = normaliseAnalyticsPeriod({ from: FROM, to: TO })
    expect(period).toMatchObject({
      from: FROM,
      to: TO,
      fromMs: Date.parse(FROM),
      toMs: Date.parse(TO),
    })
    expect(
      normaliseAnalyticsPeriod({
        from: "2026-12-01T00:00:00+01:00",
        to: "2026-12-02T00:00:00+01:00",
      }),
    ).toMatchObject({
      from: "2026-11-30T23:00:00.000Z",
      to: "2026-12-01T23:00:00.000Z",
    })
    expect(() => normaliseAnalyticsPeriod({ from: TO, to: FROM })).toThrow(AnalyticsValidationError)
    expect(() => normaliseAnalyticsPeriod({ from: FROM, to: FROM })).toThrow(/later than its start/)
    expect(() =>
      normaliseAnalyticsPeriod({
        from: "2026-01-01T00:00:00.000Z",
        to: new Date(
          Date.parse("2026-01-01T00:00:00.000Z") +
            (ANALYTICS_MAX_RANGE_DAYS + 1) * 24 * 60 * 60 * 1000,
        ).toISOString(),
      }),
    ).toThrow(/cannot exceed/)
    expect(
      normaliseAnalyticsPeriod({
        from: "2026-01-01T00:00:00.000Z",
        to: new Date(
          Date.parse("2026-01-01T00:00:00.000Z") + ANALYTICS_MAX_RANGE_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString(),
      }).fromMs,
    ).toBe(Date.parse("2026-01-01T00:00:00.000Z"))
    expect(() => normaliseAnalyticsPeriod({ from: "not-a-date", to: TO })).toThrow(
      /valid UTC timestamp/,
    )
  })

  it("bounds the analytics page limit strictly", () => {
    expect(normaliseAnalyticsLimit(undefined)).toBe(DEFAULT_ANALYTICS_PAGE_SIZE)
    expect(normaliseAnalyticsLimit(1)).toBe(1)
    expect(normaliseAnalyticsLimit(MAX_ANALYTICS_PAGE_SIZE)).toBe(MAX_ANALYTICS_PAGE_SIZE)
    for (const invalid of [0, -1, 2.5, MAX_ANALYTICS_PAGE_SIZE + 1]) {
      expect(() => normaliseAnalyticsLimit(invalid)).toThrow(AnalyticsValidationError)
    }
  })

  it("round-trips opaque merchant best-seller cursors and rejects tampering", () => {
    const cursor = {
      unitsSold: "12",
      grossSales: "50000.0000",
      productId: ID,
    }
    const encoded = encodeMerchantBestSellerCursor(cursor)
    expect(parseMerchantBestSellerCursor(encoded)).toEqual(cursor)
    for (const invalid of [
      "",
      "not-a-cursor",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ u: "-1", g: "1.0000", p: ID })).toString("base64url"),
      Buffer.from(JSON.stringify({ u: "1", g: "not-money", p: ID })).toString("base64url"),
      Buffer.from(JSON.stringify({ u: "1", g: "1.0000", p: "not-uuid" })).toString("base64url"),
      Buffer.from(JSON.stringify({ u: "1", g: "1.0000", p: ID, extra: 1 })).toString("base64url"),
    ]) {
      expect(() => parseMerchantBestSellerCursor(invalid), invalid).toThrow(
        AnalyticsValidationError,
      )
    }
  })

  it("fills every order status count deterministically and rejects unknown aggregates", () => {
    const counts = buildOrderStatusCounts([
      { status: "COMPLETED", count: "2" },
      { status: "PAID", count: 1 },
    ])
    expect(Object.keys(counts).sort()).toEqual([...ORDER_STATUSES].sort())
    expect(counts.COMPLETED).toBe(2)
    expect(counts.PAID).toBe(1)
    expect(counts.CANCELLED).toBe(0)
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(3)
    expect(() => buildOrderStatusCounts([{ status: "UNKNOWN", count: 1 }])).toThrow(
      AnalyticsValidationError,
    )
    expect(() => buildOrderStatusCounts([{ status: "PAID", count: -1 }])).toThrow(
      AnalyticsValidationError,
    )
  })
})
