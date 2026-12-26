import { describe, expect, it, vi } from "vitest"

import {
  COMMERCE_NOTIFICATION_EVENT_TYPES,
  COMMERCE_RATING_OUTBOX_EVENT_TYPES,
  EP03_NOTIFICATION_EVENT_TYPES,
  ERRAND_OUTBOX_EVENT_TYPES,
  LOGISTICS_OUTBOX_EVENT_TYPES,
  MARKET_OUTBOX_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES,
} from "@hivorr/shared"

import {
  COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS,
  COMMERCE_NOTIFICATION_RECIPIENT_FIELDS,
  INTERNAL_LOGISTICS_OUTBOX_EVENT_TYPES,
  NOTIFICATION_RECIPIENT_FIELDS,
  resolveNotificationRecipients,
  templateVariablesFromPayload,
} from "../server/src/modules/messaging"
import { createHandlerRegistry } from "../server/src/worker/handler-registry"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"

const BUYER = "11111111-1111-4111-8111-111111111111"
const SELLER = "22222222-2222-4222-8222-222222222222"
const RIDER = "33333333-3333-4333-8333-333333333333"

describe("EP-04-043 commerce notification catalogue", () => {
  it("maps every user-facing EP-04 outbox event exactly once and excludes internal logistics signals", () => {
    const expected = [
      ...MARKET_OUTBOX_EVENT_TYPES,
      ...ERRAND_OUTBOX_EVENT_TYPES,
      ...LOGISTICS_OUTBOX_EVENT_TYPES.filter(
        (eventType) =>
          !(INTERNAL_LOGISTICS_OUTBOX_EVENT_TYPES as readonly string[]).includes(eventType),
      ),
      ...SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES,
      ...COMMERCE_RATING_OUTBOX_EVENT_TYPES,
    ]
    expect(expected).toHaveLength(37)
    expect(new Set(expected).size).toBe(37)
    expect([...COMMERCE_NOTIFICATION_EVENT_TYPES].sort()).toEqual([...expected].sort())
    expect(COMMERCE_NOTIFICATION_EVENT_TYPES).toHaveLength(37)
    expect(NOTIFICATION_EVENT_TYPES).toHaveLength(53)
    expect([...EP03_NOTIFICATION_EVENT_TYPES, ...COMMERCE_NOTIFICATION_EVENT_TYPES]).toEqual(
      NOTIFICATION_EVENT_TYPES,
    )
    for (const eventType of INTERNAL_LOGISTICS_OUTBOX_EVENT_TYPES) {
      expect(NOTIFICATION_EVENT_TYPES).not.toContain(eventType)
      expect(COMMERCE_NOTIFICATION_EVENT_TYPES).not.toContain(eventType)
      expect(COMMERCE_NOTIFICATION_RECIPIENT_FIELDS).not.toHaveProperty(eventType)
    }
    for (const eventType of COMMERCE_NOTIFICATION_EVENT_TYPES) {
      expect(COMMERCE_NOTIFICATION_RECIPIENT_FIELDS[eventType], eventType).toBeDefined()
      expect(NOTIFICATION_RECIPIENT_FIELDS[eventType], eventType).toBeDefined()
      expect(COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS[eventType] ?? []).not.toContain(
        "recipientAccountId",
      )
    }
  })

  it("never derives commerce recipients from PII, arbitrary recipient fields or unknown payload fields", () => {
    const outsider = "44444444-4444-4444-8444-444444444444"
    const payload = {
      buyerAccountId: BUYER,
      sellerAccountId: SELLER,
      riderAccountId: RIDER,
      addressLine1: "12 Marina Road",
      phone: "+2348000000000",
      proofEvidenceIds: ["01900000-0000-7000-8000-00000000a001"],
      accessToken: "secret-token",
      recipientAccountId: outsider,
    }
    // Commerce events never honour an injected recipientAccountId; recipients
    // come only from the fixed fields of the event type.
    const resolved = resolveNotificationRecipients("market.order_dispatched", payload)
    expect(resolved).toEqual([BUYER, SELLER, RIDER])
    expect(resolved).not.toContain(outsider)
    const variables = templateVariablesFromPayload(payload)
    expect(variables).toEqual({})
    expect(JSON.stringify(variables)).not.toContain("Marina")
    expect(JSON.stringify(variables)).not.toContain("secret")
  })

  it("registers every outbox event type across the EP-03 and EP-04 handlers without duplicates", () => {
    const dispatcher = {
      handle: async () => undefined,
    } as unknown as NotificationDispatcher
    const expiry = {
      expireScheduled: vi.fn(async () => ({ expired: 0 })),
    } as unknown as import("../server/src/modules/logistics").LogisticsAssignmentExpiryService
    const handlers = createHandlerRegistry(dispatcher, expiry, "test")

    const expected = [
      ...EP03_NOTIFICATION_EVENT_TYPES,
      ...MARKET_OUTBOX_EVENT_TYPES,
      ...ERRAND_OUTBOX_EVENT_TYPES,
      ...LOGISTICS_OUTBOX_EVENT_TYPES,
      ...SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES,
      ...COMMERCE_RATING_OUTBOX_EVENT_TYPES,
    ]
    expect(new Set(expected).size).toBe(55)
    expect(handlers.types()).toEqual([...expected].sort())
  })
})
