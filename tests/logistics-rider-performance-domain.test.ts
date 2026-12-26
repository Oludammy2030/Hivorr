import { describe, expect, it } from "vitest"

import {
  AnalyticsValidationError,
  RIDER_ON_TIME_SLA_HOURS,
  combineRatingStats,
  computeOnTimeRate,
  encodeRiderDeliveryCursor,
  isDeliveryOnTime,
  parseRiderDeliveryCursor,
} from "../server/src/domain/analytics"

const DELIVERY_ID = "01900000-0000-7000-8000-000000002001"
const ACCEPTED = "2026-12-24T08:00:00.000Z"
const ON_TIME = "2026-12-25T08:00:00.000Z"

describe("EP-04-041 rider performance domain rules", () => {
  it("defines on-time from recorded timestamps with the documented SLA boundary", () => {
    expect(RIDER_ON_TIME_SLA_HOURS).toBe(24)
    expect(isDeliveryOnTime({ acceptedAt: ACCEPTED, completedAt: ON_TIME })).toBe(true)
    expect(
      isDeliveryOnTime({ acceptedAt: ACCEPTED, completedAt: "2026-12-25T08:00:00.001Z" }),
    ).toBe(false)
    expect(
      isDeliveryOnTime({ acceptedAt: ACCEPTED, completedAt: "2026-12-25T07:59:59.999Z" }),
    ).toBe(true)
    expect(
      isDeliveryOnTime({ acceptedAt: ACCEPTED, completedAt: "2026-12-24T07:59:59.999Z" }),
    ).toBe(false)
    expect(isDeliveryOnTime({ acceptedAt: null, completedAt: ON_TIME })).toBe(false)
    expect(isDeliveryOnTime({ acceptedAt: ACCEPTED, completedAt: null })).toBe(false)
    expect(
      isDeliveryOnTime({
        acceptedAt: ACCEPTED,
        completedAt: "2026-12-24T10:00:00.000Z",
        slaHours: 1,
      }),
    ).toBe(false)
  })

  it("computes a deterministic rounded on-time rate and rejects invalid counts", () => {
    expect(computeOnTimeRate(0, 0)).toBeNull()
    expect(computeOnTimeRate(3, 3)).toBe(1)
    expect(computeOnTimeRate(2, 3)).toBe(0.6667)
    expect(computeOnTimeRate(1, 3)).toBe(0.3333)
    expect(computeOnTimeRate(0, 2)).toBe(0)
    for (const [onTime, completed] of [
      [3, 2],
      [-1, 2],
      [1, -2],
      [1.5, 2],
    ]) {
      expect(() => computeOnTimeRate(onTime, completed)).toThrow(AnalyticsValidationError)
    }
  })

  it("round-trips opaque rider delivery cursors and rejects invalid shapes", () => {
    const cursor = { completedAtKey: "2026-12-25T08:00:00.123456Z", deliveryId: DELIVERY_ID }
    const encoded = encodeRiderDeliveryCursor(cursor)
    expect(parseRiderDeliveryCursor(encoded)).toEqual(cursor)
    for (const invalid of [
      "",
      "not-a-cursor",
      Buffer.from("[]").toString("base64url"),
      Buffer.from(JSON.stringify({ c: "not-a-time", id: DELIVERY_ID })).toString("base64url"),
      Buffer.from(JSON.stringify({ c: "2026-12-25T08:00:00.000Z", id: "bad" })).toString(
        "base64url",
      ),
      Buffer.from(
        JSON.stringify({ c: "2026-12-25T08:00:00.000Z", id: DELIVERY_ID, extra: true }),
      ).toString("base64url"),
    ]) {
      expect(() => parseRiderDeliveryCursor(invalid), invalid).toThrow(AnalyticsValidationError)
    }
  })

  it("combines exact revealed rating counts and sums across order and errand sources", () => {
    expect(combineRatingStats([])).toEqual({ ratingCount: 0, ratingAverage: null })
    expect(
      combineRatingStats([
        { ratingCount: 2, ratingSum: 9 },
        { ratingCount: 1, ratingSum: 3 },
      ]),
    ).toEqual({ ratingCount: 3, ratingAverage: 4 })
    expect(
      combineRatingStats([
        { ratingCount: 2, ratingSum: 9 },
        { ratingCount: 2, ratingSum: 10 },
      ]),
    ).toEqual({ ratingCount: 4, ratingAverage: 4.75 })
    expect(
      combineRatingStats([
        { ratingCount: 2, ratingSum: 9 },
        { ratingCount: 1, ratingSum: 4 },
      ]),
    ).toEqual({ ratingCount: 3, ratingAverage: 4.33 })
    for (const invalid of [
      [{ ratingCount: 0, ratingSum: 1 }],
      [{ ratingCount: 1, ratingSum: 6 }],
      [{ ratingCount: -1, ratingSum: 0 }],
      [{ ratingCount: 1, ratingSum: -1 }],
    ]) {
      expect(() => combineRatingStats(invalid)).toThrow(AnalyticsValidationError)
    }
  })
})
