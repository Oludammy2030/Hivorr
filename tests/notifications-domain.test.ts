import { describe, expect, it } from "vitest"

import {
  COMMERCE_NOTIFICATION_EVENT_TYPES,
  EP03_NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  type CommerceNotificationEventType,
  type NotificationEventType,
} from "@hivorr/shared"

import {
  NOTIFICATION_RECIPIENT_FIELDS,
  NOTIFICATION_TEMPLATE_VARIABLES,
  NotificationDomainError,
  renderNotificationTemplate,
  resolveNotificationRecipients,
  templateVariablesFromPayload,
} from "../server/src/modules/messaging/notifications"

const CLIENT = "11111111-1111-4111-8111-111111111111"
const PROFESSIONAL = "22222222-2222-4222-8222-222222222222"
const REVIEWER = "33333333-3333-4333-8333-333333333333"
const OUTSIDER = "44444444-4444-4444-8444-444444444444"

const commercePayloads: Record<CommerceNotificationEventType, Record<string, unknown>> = {
  "market.order_placed": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_paid": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_accepted": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_ready_for_dispatch": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_dispatched": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_delivered": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_completed": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.order_cancelled": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "market.invoice_issued": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "errand.draft_created": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.draft_updated": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.submitted": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.assigned": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.progressed": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.delivered": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.cancelled": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "errand.completed": {
    requesterAccountId: CLIENT,
    assignedProviderAccountId: REVIEWER,
  },
  "logistics.dispatch_offered": {
    offeredProviderAccountIds: [REVIEWER, OUTSIDER],
    rankedProviderAccountIds: [PROFESSIONAL],
  },
  "logistics.assignment_accepted": {
    requesterAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    providerAccountId: REVIEWER,
  },
  "logistics.assignment_started": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "logistics.assignment_completed": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "logistics.assignment_cancelled": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "logistics.assignment_expired": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "logistics.delivery_progressed": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "logistics.delivery_completed": {
    requesterAccountId: CLIENT,
    providerAccountId: REVIEWER,
  },
  "escrow.split_funded": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_released": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_funding_denied": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_release_denied": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_refund_requested": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_refund_rejected": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_refunded": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "escrow.split_reversed": {
    buyerAccountId: CLIENT,
    sellerAccountId: PROFESSIONAL,
    riderAccountId: REVIEWER,
  },
  "commerce.rating_submitted": {
    raterAccountId: CLIENT,
    targetAccountId: PROFESSIONAL,
  },
  "commerce.rating_revealed": {
    raterAccountId: CLIENT,
    targetAccountId: PROFESSIONAL,
  },
  "commerce.rating_response_posted": {
    raterAccountId: CLIENT,
    targetAccountId: PROFESSIONAL,
    responderAccountId: PROFESSIONAL,
  },
  "commerce.rating_moderated": {
    raterAccountId: CLIENT,
    targetAccountId: PROFESSIONAL,
  },
}

function payloadFor(eventType: NotificationEventType): Record<string, unknown> {
  if (eventType in commercePayloads) {
    return commercePayloads[eventType as CommerceNotificationEventType]
  }
  switch (eventType) {
    case "job.application_submitted":
      return { clientAccountId: CLIENT, professionalAccountId: PROFESSIONAL }
    case "application.decided":
      return { professionalAccountId: PROFESSIONAL, clientAccountId: CLIENT }
    case "engagement.created":
      return { professionalAccountId: PROFESSIONAL, clientAccountId: CLIENT }
    case "milestone.submitted":
      return { clientAccountId: CLIENT, professionalAccountId: PROFESSIONAL }
    case "milestone.decided":
      return { professionalAccountId: PROFESSIONAL, clientAccountId: CLIENT }
    case "escrow.funded":
      return { professionalAccountId: PROFESSIONAL, clientAccountId: CLIENT }
    case "escrow.released":
      return { clientAccountId: CLIENT, professionalAccountId: PROFESSIONAL }
    case "escrow.refunded":
      return { clientAccountId: CLIENT }
    case "review.submitted":
      return { reviewerAccountId: REVIEWER, revieweeAccountId: PROFESSIONAL }
    case "review.revealed":
      return { reviewerAccountId: REVIEWER, revieweeAccountId: PROFESSIONAL }
    case "review.response_posted":
      return { reviewerAccountId: REVIEWER, responderAccountId: PROFESSIONAL }
    case "review.moderated":
      return { reviewerAccountId: REVIEWER, revieweeAccountId: PROFESSIONAL }
    case "dispute.opened":
      return { openedByAccountId: CLIENT, respondentAccountId: PROFESSIONAL }
    case "dispute.updated":
      return { openedByAccountId: CLIENT, respondentAccountId: PROFESSIONAL }
    case "message.received":
      return { recipientAccountId: CLIENT, senderAccountId: PROFESSIONAL }
    case "appointment.reminder":
      return { clientAccountId: CLIENT, professionalAccountId: PROFESSIONAL }
  }
}

describe("notification recipient resolution", () => {
  it("maps every notification event type to at least one recipient", () => {
    expect(EP03_NOTIFICATION_EVENT_TYPES).toHaveLength(16)
    expect(COMMERCE_NOTIFICATION_EVENT_TYPES).toHaveLength(37)
    expect(NOTIFICATION_EVENT_TYPES).toHaveLength(53)
    expect(NOTIFICATION_EVENT_TYPES).toEqual([
      ...EP03_NOTIFICATION_EVENT_TYPES,
      ...COMMERCE_NOTIFICATION_EVENT_TYPES,
    ])
    for (const eventType of NOTIFICATION_EVENT_TYPES) {
      expect(NOTIFICATION_RECIPIENT_FIELDS[eventType], eventType).toBeDefined()
      expect(
        resolveNotificationRecipients(eventType, payloadFor(eventType)),
        eventType,
      ).not.toEqual([])
    }
  })

  it("derives commerce recipients per event and preserves D-04-09 double-blind rating rules", () => {
    expect(
      resolveNotificationRecipients("market.order_placed", commercePayloads["market.order_placed"]),
    ).toEqual([CLIENT, PROFESSIONAL])
    expect(
      resolveNotificationRecipients(
        "market.order_dispatched",
        commercePayloads["market.order_dispatched"],
      ),
    ).toEqual([CLIENT, PROFESSIONAL, REVIEWER])
    expect(
      resolveNotificationRecipients(
        "errand.draft_created",
        commercePayloads["errand.draft_created"],
      ),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients("errand.assigned", commercePayloads["errand.assigned"]),
    ).toEqual([CLIENT, REVIEWER])
    expect(
      resolveNotificationRecipients(
        "logistics.dispatch_offered",
        commercePayloads["logistics.dispatch_offered"],
      ),
    ).toEqual([REVIEWER, OUTSIDER])
    expect(
      resolveNotificationRecipients(
        "logistics.assignment_accepted",
        commercePayloads["logistics.assignment_accepted"],
      ),
    ).toEqual([CLIENT, PROFESSIONAL, REVIEWER])
    expect(
      resolveNotificationRecipients(
        "logistics.assignment_cancelled",
        commercePayloads["logistics.assignment_cancelled"],
      ),
    ).toEqual([REVIEWER])
    expect(
      resolveNotificationRecipients(
        "escrow.split_released",
        commercePayloads["escrow.split_released"],
      ),
    ).toEqual([CLIENT, PROFESSIONAL, REVIEWER])

    // D-04-09: submission confirms only to the rater; reveal and moderation
    // address both parties; a response addresses the rating author.
    expect(
      resolveNotificationRecipients(
        "commerce.rating_submitted",
        commercePayloads["commerce.rating_submitted"],
      ),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients(
        "commerce.rating_revealed",
        commercePayloads["commerce.rating_revealed"],
      ),
    ).toEqual([CLIENT, PROFESSIONAL])
    expect(
      resolveNotificationRecipients(
        "commerce.rating_response_posted",
        commercePayloads["commerce.rating_response_posted"],
      ),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients(
        "commerce.rating_moderated",
        commercePayloads["commerce.rating_moderated"],
      ),
    ).toEqual([CLIENT, PROFESSIONAL])
  })

  it("fails closed on malformed broadcast recipient arrays", () => {
    for (const payload of [
      { offeredProviderAccountIds: "not-an-array" },
      { offeredProviderAccountIds: [CLIENT, "not-a-uuid"] },
      { offeredProviderAccountIds: [CLIENT, null] },
      { offeredProviderAccountIds: Array.from({ length: 501 }, () => CLIENT) },
      { rankedProviderAccountIds: [CLIENT] },
    ]) {
      expect(() => resolveNotificationRecipients("logistics.dispatch_offered", payload)).toThrow(
        NotificationDomainError,
      )
    }
  })

  it("addresses single-party events to the counterparty and preserves review double-blind", () => {
    expect(
      resolveNotificationRecipients("milestone.submitted", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients("milestone.decided", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
    ).toEqual([PROFESSIONAL])
    expect(
      resolveNotificationRecipients("escrow.funded", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
    ).toEqual([PROFESSIONAL])
    expect(
      resolveNotificationRecipients("escrow.refunded", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients("review.submitted", {
        reviewerAccountId: REVIEWER,
        revieweeAccountId: PROFESSIONAL,
      }),
    ).toEqual([REVIEWER])
    expect(
      resolveNotificationRecipients("review.response_posted", {
        reviewerAccountId: REVIEWER,
        responderAccountId: PROFESSIONAL,
      }),
    ).toEqual([REVIEWER])
  })

  it("addresses both parties for shared events and deduplicates repeated ids", () => {
    expect(
      resolveNotificationRecipients("appointment.reminder", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
    ).toEqual([CLIENT, PROFESSIONAL])
    expect(
      resolveNotificationRecipients("dispute.opened", {
        openedByAccountId: CLIENT,
        respondentAccountId: PROFESSIONAL,
      }),
    ).toEqual([CLIENT, PROFESSIONAL])
    expect(
      resolveNotificationRecipients("dispute.updated", {
        openedByAccountId: CLIENT,
        respondentAccountId: CLIENT,
        clientAccountId: CLIENT,
      }),
    ).toEqual([CLIENT])
    expect(
      resolveNotificationRecipients("review.revealed", {
        reviewerAccountId: REVIEWER,
        revieweeAccountId: PROFESSIONAL,
      }),
    ).toEqual([REVIEWER, PROFESSIONAL])
  })

  it("honours an explicit recipientAccountId first and ignores invalid ids", () => {
    expect(
      resolveNotificationRecipients("milestone.submitted", {
        recipientAccountId: OUTSIDER,
        clientAccountId: CLIENT,
      }),
    ).toEqual([OUTSIDER, CLIENT])
    expect(
      resolveNotificationRecipients("message.received", {
        recipientAccountId: ` ${CLIENT.toUpperCase()} `,
        senderAccountId: PROFESSIONAL,
      }),
    ).toEqual([CLIENT])
  })

  it("fails closed for invalid payloads and missing recipients", () => {
    for (const payload of [
      null,
      undefined,
      "payload",
      [],
      {},
      { clientAccountId: "not-a-uuid" },
      { clientAccountId: 42 },
    ]) {
      expect(() => resolveNotificationRecipients("milestone.submitted", payload)).toThrow(
        NotificationDomainError,
      )
    }
  })
})

describe("notification template rendering", () => {
  it("extracts only allowlisted variables and sanitises control characters", () => {
    expect(NOTIFICATION_TEMPLATE_VARIABLES).toContain("decision")
    const variables = templateVariablesFromPayload({
      decision: "  approve\n\tnow  ",
      status: "APPROVED",
      startsAt: "2026-12-21T10:00:00.000Z",
      email: "client@example.test",
      title: "Private job title",
    })
    expect(variables).toEqual({
      decision: "approve now",
      status: "APPROVED",
      startsAt: "2026-12-21T10:00:00.000Z",
    })
    expect(variables).not.toHaveProperty("email")
    expect(variables).not.toHaveProperty("title")
    expect(templateVariablesFromPayload(null)).toEqual({})
    expect(templateVariablesFromPayload({ decision: "   " })).toEqual({})
  })

  it("renders static copy and allowlisted variables server-side", () => {
    expect(renderNotificationTemplate("  Hello there.  ", {})).toBe("Hello there.")
    expect(
      renderNotificationTemplate("Decision {{ decision }}: {{status}}", {
        decision: "approve",
        status: "APPROVED",
      }),
    ).toBe("Decision approve: APPROVED")
    expect(
      renderNotificationTemplate("{{startsAt}}", {
        startsAt: "x".repeat(300),
      }).length,
    ).toBe(120)
  })

  it("rejects unknown, missing or malformed placeholders and empty templates", () => {
    for (const [template, variables] of [
      ["", {}],
      ["   ", {}],
      ["Hello {{email}}", { email: "client@example.test" }],
      ["Hello {{decision}}", {}],
      ["Hello {{decision}}", { decision: "  " }],
      ["Hello {{decision", { decision: "approve" }],
      ["Hello decision}}", { decision: "approve" }],
      ["Hello {{decision}}{{unknown}}", { decision: "approve", unknown: "x" }],
    ] as const) {
      expect(() => renderNotificationTemplate(template, variables), template).toThrow(
        NotificationDomainError,
      )
    }
  })
})
