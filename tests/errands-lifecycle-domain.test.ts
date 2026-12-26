import { describe, expect, it } from "vitest"
import {
  ERRAND_RELEASE_REASON_CODES,
  errandReleaseEligibilitySchema,
  errandReleaseReasonCodeSchema,
} from "@hivorr/shared"

import { evaluateErrandReleaseEligibility } from "../server/src/modules/errands"

const DELIVERED_AT = "2026-12-23T10:00:00.000Z"
const AUTO_RELEASE_AT = "2026-12-25T10:00:00.000Z"

describe("errand lifecycle release eligibility domain", () => {
  it("exposes the D-04-06 release reason vocabulary and schema", () => {
    expect(ERRAND_RELEASE_REASON_CODES).toEqual([
      "AWAITING_COMPLETION",
      "AWAITING_WINDOW",
      "AUTO_RELEASE_DUE",
      "CONFIRMED",
      "DISPUTE_OPEN",
      "CANCELLED",
      "INVALID_TIMESTAMP",
    ])
    for (const code of ERRAND_RELEASE_REASON_CODES) {
      expect(errandReleaseReasonCodeSchema.safeParse(code).success).toBe(true)
    }
    expect(
      errandReleaseEligibilitySchema.safeParse({
        eligible: false,
        reasonCode: "AWAITING_WINDOW",
        autoReleaseAt: AUTO_RELEASE_AT,
      }).success,
    ).toBe(true)
    expect(
      errandReleaseEligibilitySchema.safeParse({
        eligible: false,
        reasonCode: "AWAITING_WINDOW",
        autoReleaseAt: AUTO_RELEASE_AT,
        extra: true,
      }).success,
    ).toBe(false)
  })

  it("keeps pre-delivery, cancelled, refunded and disputed errands ineligible", () => {
    for (const status of ["DRAFT", "SUBMITTED", "ASSIGNED", "IN_PROGRESS"] as const) {
      expect(
        evaluateErrandReleaseEligibility({
          status,
          deliveredAt: null,
          confirmedAt: null,
          now: DELIVERED_AT,
        }),
      ).toEqual({
        eligible: false,
        reasonCode: "AWAITING_COMPLETION",
        autoReleaseAt: null,
      })
    }
    for (const status of ["CANCELLED", "REFUNDED"] as const) {
      expect(
        evaluateErrandReleaseEligibility({
          status,
          deliveredAt: null,
          confirmedAt: null,
          now: DELIVERED_AT,
        }),
      ).toEqual({ eligible: false, reasonCode: "CANCELLED", autoReleaseAt: null })
    }
    expect(
      evaluateErrandReleaseEligibility({
        status: "DISPUTED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: null,
        now: "2026-12-30T00:00:00.000Z",
      }),
    ).toEqual({ eligible: false, reasonCode: "DISPUTE_OPEN", autoReleaseAt: null })
  })

  it("opens the 48-hour auto-release window after delivery and becomes due at the boundary", () => {
    expect(
      evaluateErrandReleaseEligibility({
        status: "DELIVERED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: null,
        now: DELIVERED_AT,
      }),
    ).toEqual({
      eligible: false,
      reasonCode: "AWAITING_WINDOW",
      autoReleaseAt: AUTO_RELEASE_AT,
    })
    expect(
      evaluateErrandReleaseEligibility({
        status: "DELIVERED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: null,
        now: "2026-12-25T09:59:59.999Z",
      }),
    ).toEqual({
      eligible: false,
      reasonCode: "AWAITING_WINDOW",
      autoReleaseAt: AUTO_RELEASE_AT,
    })
    expect(
      evaluateErrandReleaseEligibility({
        status: "DELIVERED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: null,
        now: AUTO_RELEASE_AT,
      }),
    ).toEqual({
      eligible: true,
      reasonCode: "AUTO_RELEASE_DUE",
      autoReleaseAt: AUTO_RELEASE_AT,
    })
    expect(
      evaluateErrandReleaseEligibility({
        status: "DELIVERED",
        deliveredAt: null,
        confirmedAt: null,
        now: DELIVERED_AT,
      }),
    ).toEqual({
      eligible: false,
      reasonCode: "AWAITING_COMPLETION",
      autoReleaseAt: null,
    })
    expect(
      evaluateErrandReleaseEligibility({
        status: "DELIVERED",
        deliveredAt: "not-a-timestamp",
        confirmedAt: null,
        now: DELIVERED_AT,
      }),
    ).toEqual({
      eligible: false,
      reasonCode: "INVALID_TIMESTAMP",
      autoReleaseAt: null,
    })
  })

  it("makes requester confirmation immediately eligible and rejects missing/invalid confirmation times", () => {
    expect(
      evaluateErrandReleaseEligibility({
        status: "COMPLETED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: "2026-12-23T11:00:00.000Z",
        now: "2026-12-23T11:00:00.000Z",
      }),
    ).toEqual({ eligible: true, reasonCode: "CONFIRMED", autoReleaseAt: null })
    expect(
      evaluateErrandReleaseEligibility({
        status: "COMPLETED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: null,
        now: DELIVERED_AT,
      }),
    ).toEqual({ eligible: false, reasonCode: "INVALID_TIMESTAMP", autoReleaseAt: null })
    expect(
      evaluateErrandReleaseEligibility({
        status: "COMPLETED",
        deliveredAt: DELIVERED_AT,
        confirmedAt: "invalid",
        now: DELIVERED_AT,
      }),
    ).toEqual({ eligible: false, reasonCode: "INVALID_TIMESTAMP", autoReleaseAt: null })
  })
})
