import {
  ERRAND_OUTBOX_EVENT_TYPES,
  ERRAND_REFUND_ROUTES,
  errandEventSchema,
  errandOutboxEventTypeSchema,
  errandPageSchema,
  errandRefundRouteSchema,
  errandRequestSchema,
  errandReviewSchema,
  errandStatusSchema,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  ERRAND_TRANSITIONS,
  ErrandValidationError,
  PRE_ASSIGNMENT_CANCELLABLE_STATUSES,
  canRequesterCancelErrand,
  canTransitionErrand,
  containsControlCharacters,
  containsPrivateReference,
  deriveErrandArea,
  distanceKmFromMetres,
  encodeErrandListCursor,
  isUuid,
  minimalErrandGeocodingQuery,
  normaliseErrandAddress,
  normaliseErrandCancelReason,
  normaliseErrandDescription,
  normaliseErrandTitle,
  normaliseErrandWeight,
  parseErrandListCursor,
  refundRouteForCancellation,
} from "../server/src/modules/errands"
import { ERAND_ID, dropoffAddress, pickupAddress } from "./helpers/errands-harness"

const NOW = "2026-12-21T00:00:00.000Z"

describe("errands domain", () => {
  it("mirrors the database state machine and D-04-06 pre-assignment cancellation boundary", () => {
    expect(ERRAND_TRANSITIONS).toEqual({
      DRAFT: ["SUBMITTED", "CANCELLED"],
      SUBMITTED: ["ASSIGNED", "CANCELLED"],
      ASSIGNED: ["IN_PROGRESS", "DISPUTED"],
      IN_PROGRESS: ["DELIVERED", "DISPUTED"],
      DELIVERED: ["COMPLETED", "DISPUTED"],
      COMPLETED: ["DISPUTED"],
      CANCELLED: ["REFUNDED"],
      DISPUTED: ["COMPLETED", "CANCELLED", "REFUNDED"],
      REFUNDED: [],
    })
    expect(canTransitionErrand("DRAFT", "SUBMITTED")).toBe(true)
    expect(canTransitionErrand("DRAFT", "COMPLETED")).toBe(false)
    expect(canTransitionErrand("SUBMITTED", "ASSIGNED")).toBe(true)
    expect(canTransitionErrand("ASSIGNED", "CANCELLED")).toBe(false)
    expect(PRE_ASSIGNMENT_CANCELLABLE_STATUSES).toEqual(["DRAFT", "SUBMITTED"])
    expect(canRequesterCancelErrand("DRAFT")).toBe(true)
    expect(canRequesterCancelErrand("SUBMITTED")).toBe(true)
    for (const status of [
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
      "REFUNDED",
    ] as const) {
      expect(canRequesterCancelErrand(status), status).toBe(false)
    }
    expect(refundRouteForCancellation("DRAFT")).toBe("NOT_REQUIRED")
    expect(refundRouteForCancellation("SUBMITTED")).toBe("FULL_REFUND")
    expect(() => refundRouteForCancellation("ASSIGNED")).toThrow(ErrandValidationError)
    expect(ERRAND_REFUND_ROUTES).toEqual(["NOT_REQUIRED", "FULL_REFUND", "DISPUTE_ONLY"])
    expect(errandRefundRouteSchema.safeParse("FULL_REFUND").success).toBe(true)
    expect(errandRefundRouteSchema.safeParse("CLIENT_ROUTE").success).toBe(false)
  })

  it("normalises safe errand text, addresses, weight, reason and derived pool areas", () => {
    expect(normaliseErrandTitle("  Pick up sealed documents  ")).toBe("Pick up sealed documents")
    expect(normaliseErrandDescription("  Collect the envelope.  ")).toBe("Collect the envelope.")
    expect(normaliseErrandWeight("1.500")).toBe("1.500")
    expect(() => normaliseErrandWeight("not-a-weight")).toThrow(ErrandValidationError)

    expect(
      normaliseErrandAddress({
        ...pickupAddress,
        recipientName: "  Amara Diallo ",
        phone: " +2348000000000 ",
        addressLine1: " 12 Marina Road ",
        addressLine2: "  ",
        city: " Lagos ",
        state: " Lagos ",
        postalCode: "  ",
      }),
    ).toEqual({
      recipientName: "Amara Diallo",
      phone: "+2348000000000",
      addressLine1: "12 Marina Road",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
    })
    for (const bad of [
      {},
      { ...pickupAddress, country: "Nigeria" },
      { ...pickupAddress, extra: "field" },
      { ...pickupAddress, addressLine1: "bad\u0000street" },
      { ...pickupAddress, city: "private-documents/kyc/1.pdf" },
      { ...pickupAddress, recipientName: "" },
    ]) {
      expect(() => normaliseErrandAddress(bad)).toThrow(ErrandValidationError)
    }

    expect(deriveErrandArea(pickupAddress)).toBe("Lagos, Lagos")
    const longArea = deriveErrandArea({
      ...pickupAddress,
      city: "A".repeat(120),
      state: "B".repeat(120),
    })
    expect(longArea.length).toBeLessThanOrEqual(160)
    expect(longArea.length).toBeGreaterThan(0)

    const query = minimalErrandGeocodingQuery({
      ...pickupAddress,
      addressLine2: "Flat 9, Private Wing",
    })
    expect(query).toBe("12 Marina Road, Lagos, Lagos, NG")
    expect(query).not.toContain("Amara")
    expect(query).not.toContain("+2348000000000")
    expect(query).not.toContain("Flat 9")
    expect(minimalErrandGeocodingQuery(pickupAddress).length).toBeLessThanOrEqual(400)
    expect(
      minimalErrandGeocodingQuery({ ...pickupAddress, addressLine1: "A".repeat(200) }).length,
    ).toBeLessThanOrEqual(400)

    expect(normaliseErrandCancelReason("  Changed my mind  ")).toBe("Changed my mind")
    for (const bad of ["", "no", "x".repeat(1001), "bad\u0000reason", "private-documents/x"]) {
      expect(() => normaliseErrandCancelReason(bad)).toThrow(ErrandValidationError)
    }
    for (const bad of ["ab", "x".repeat(161), "bad\u0000title", "signed X-Amz-Signature=abc"]) {
      expect(() => normaliseErrandTitle(bad)).toThrow(ErrandValidationError)
    }
    for (const bad of ["", "x".repeat(2001), "bad\u0001description"]) {
      expect(() => normaliseErrandDescription(bad)).toThrow(ErrandValidationError)
    }
  })

  it("formats whole geodesic metres as canonical kilometre strings", () => {
    expect(distanceKmFromMetres(0)).toBe("0.000")
    expect(distanceKmFromMetres(1_000)).toBe("1.000")
    expect(distanceKmFromMetres(5_000)).toBe("5.000")
    expect(distanceKmFromMetres(111_195)).toBe("111.195")
    expect(distanceKmFromMetres(99_999_999)).toBe("99999.999")
    for (const bad of [-1, 1.5, Number.NaN, 100_000_000]) {
      expect(() => distanceKmFromMetres(bad)).toThrow(ErrandValidationError)
    }
  })

  it("validates shared helpers and round-trips opaque errand cursors", () => {
    expect(isUuid(ERAND_ID)).toBe(true)
    expect(isUuid("not-a-uuid")).toBe(false)
    expect(containsControlCharacters("bad\u0000text")).toBe(true)
    expect(containsPrivateReference("see private-documents/kyc/1.pdf")).toBe(true)
    expect(containsPrivateReference("normal errand note")).toBe(false)

    const cursor = encodeErrandListCursor({
      createdAtKey: "2026-12-21T10:11:12.123456Z",
      id: ERAND_ID,
    })
    expect(parseErrandListCursor(cursor)).toEqual({
      createdAtKey: "2026-12-21T10:11:12.123456Z",
      id: ERAND_ID,
    })
    for (const bad of [
      "not-a-cursor",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ c: "yesterday", id: ERAND_ID })).toString("base64url"),
      Buffer.from(JSON.stringify({ c: "2026-12-21T10:11:12Z", id: "bad" })).toString("base64url"),
      Buffer.from(
        JSON.stringify({ c: "2026-12-21T10:11:12Z", id: ERAND_ID, extra: true }),
      ).toString("base64url"),
    ]) {
      expect(() => parseErrandListCursor(bad), bad).toThrow(ErrandValidationError)
    }
  })

  it("declares additive errand review, page, event, outbox and refund-route contracts", () => {
    expect(ERRAND_OUTBOX_EVENT_TYPES).toEqual([
      "errand.draft_created",
      "errand.draft_updated",
      "errand.submitted",
      "errand.assigned",
      "errand.progressed",
      "errand.delivered",
      "errand.cancelled",
      "errand.completed",
    ])
    for (const type of ERRAND_OUTBOX_EVENT_TYPES) {
      expect(errandOutboxEventTypeSchema.safeParse(type).success).toBe(true)
    }
    expect(errandOutboxEventTypeSchema.safeParse("errand.unknown").success).toBe(false)
    expect(errandStatusSchema.safeParse("SUBMITTED").success).toBe(true)

    const request = {
      id: ERAND_ID,
      requesterAccountId: "11111111-1111-4111-8111-111111111111",
      title: "Pick up sealed documents",
      description: "Collect the sealed envelope from reception.",
      pickupAddress,
      dropoffAddress,
      weightKg: "1.500",
      status: "SUBMITTED",
      quotedFeeAmount: "700.0000",
      currency: "NGN",
      assignedProviderAccountId: null,
      submittedAt: NOW,
      completedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      distanceKm: "5.000",
      quotedRiderPayout: "560.0000",
      refundRoute: null,
      cancelledAt: null,
    }
    expect(errandRequestSchema.safeParse(request).success).toBe(true)
    // Optional additive fields do not break the original EP-04-002 fixture shape.
    const { distanceKm, quotedRiderPayout, refundRoute, cancelledAt, ...legacy } = request
    void distanceKm
    void quotedRiderPayout
    void refundRoute
    void cancelledAt
    expect(errandRequestSchema.safeParse(legacy).success).toBe(true)
    expect(errandRequestSchema.safeParse({ ...request, quoteAuthority: "client" }).success).toBe(
      false,
    )

    const page = {
      data: [
        {
          id: ERAND_ID,
          title: "Pick up sealed documents",
          status: "SUBMITTED",
          pickupArea: "Lagos, Lagos",
          dropoffArea: "Lagos, Lagos",
          weightKg: "1.500",
          quotedFeeAmount: "700.0000",
          currency: "NGN",
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      page: { hasMore: false, nextCursor: null },
    }
    expect(errandPageSchema.safeParse(page).success).toBe(true)
    expect(
      errandEventSchema.safeParse({
        id: "01900000-0000-7000-8000-00000000e003",
        errandId: ERAND_ID,
        status: "SUBMITTED",
        summary: "Errand submitted to the shared request pool",
        occurredAt: NOW,
      }).success,
    ).toBe(true)
    expect(
      errandReviewSchema.safeParse({
        errandId: ERAND_ID,
        status: "DRAFT",
        title: "Pick up sealed documents",
        pickupArea: "Lagos, Lagos",
        dropoffArea: "Lagos, Lagos",
        weightKg: "1.500",
        distanceKm: "5.000",
        quotedFeeAmount: "700.0000",
        quotedRiderPayout: "560.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
  })
})
