import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { DENIALS } from "../packages/shared/src/index"
import type {
  CommerceDispute,
  CommerceDisputeEvidenceMetadata,
  CommerceRatingsView,
  Delivery,
  SplitSettlement,
  TrackingEvent,
} from "@hivorr/shared"

import { createQueryClient } from "../src/app/providers"
import { LogisticsDeliveryDetailView } from "../src/features/logistics"
import { SellerAnalyticsView } from "../src/features/market/seller"
import type { SessionResponse } from "../packages/api-client/src/index"
import {
  CommerceDeliverySummary,
  CommerceDisputeEvidencePanel,
  CommerceDisputesPanel,
  CommerceRatingsPanel,
  CommerceTrackingPanel,
  CommerceWorkspaceSection,
  RecipientConfirmationCodePanel,
  TRACKING_EVENT_MAX_RETAINED,
  TRACKING_IDENTIFIER_MAX_LENGTH,
  TRACKING_TIMESTAMP_MAX_LENGTH,
  appendTrackingEvent,
  canOpenCommerceDispute,
  deliveryIdFromEvents,
  isTerminalTrackingEvent,
  sanitizeTrackingEvent,
  shouldOpenTrackingStream,
  trackingEventMatchesContext,
  trackingResumeRequest,
} from "../src/components/commerce"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const ORDER_ID = "01900000-0000-7000-8000-000000000141"
const DELIVERY_ID = "01900000-0000-7000-8000-000000000501"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000601"
const CASE_ID = "01900000-0000-7000-8000-000000000602"
const RATING_ID = "01900000-0000-7000-8000-000000000701"
const RECEIVED_RATING_ID = "01900000-0000-7000-8000-000000000702"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000801"
const TRACKING_EVENT_ID = "01900000-0000-7000-8000-000000000901"
const AT = "2026-12-24T10:00:00.000Z"
const LATER = "2026-12-24T10:05:00.000Z"

function render(element: ReactNode, pathname = "/"): string {
  return renderToStaticMarkup(<StaticRouter location={pathname}>{element}</StaticRouter>)
}

function renderWithQuery(element: ReactNode, pathname = "/"): string {
  return render(
    <QueryClientProvider client={createQueryClient()}>{element}</QueryClientProvider>,
    pathname,
  )
}

function ratingDetail(overrides: Record<string, unknown> = {}) {
  return {
    id: RATING_ID,
    contextType: "order" as const,
    contextId: ORDER_ID,
    raterAccountId: ACCOUNT_ID,
    raterRole: "buyer" as const,
    targetAccountId: OTHER_ACCOUNT_ID,
    targetRole: "seller" as const,
    rating: 4,
    comment: "Clear updates and careful packing.",
    status: "SUBMITTED" as const,
    createdAt: AT,
    revealedAt: null,
    moderatedAt: null,
    moderationReason: null,
    response: null,
    ...overrides,
  }
}

function ratingsView(overrides: Partial<CommerceRatingsView> = {}): CommerceRatingsView {
  return {
    contextType: "order",
    contextId: ORDER_ID,
    contextStatus: "COMPLETED",
    completedAt: AT,
    ratingWindowClosesAt: "2027-01-07T10:00:00.000Z",
    windowOpen: true,
    canSubmit: true,
    availableTargetRoles: ["seller", "rider"],
    myRatings: [],
    receivedRatings: [],
    ...overrides,
  }
}

function dispute(overrides: Partial<CommerceDispute> = {}): CommerceDispute {
  return {
    id: DISPUTE_ID,
    reference: "DSP-ABC123456",
    caseId: CASE_ID,
    caseReference: "CASE-XYZ987654",
    caseStatus: "OPEN",
    activityId: "market.buy",
    activityRef: ORDER_ID,
    escrowId: "01900000-0000-7000-8000-000000000611",
    deliveryId: null,
    openedByAccountId: ACCOUNT_ID,
    respondentAccountId: OTHER_ACCOUNT_ID,
    currency: "NGN",
    disputedAmount: "21000.0000",
    status: "OPENED",
    outcome: null,
    releaseAmount: null,
    refundAmount: null,
    createdAt: AT,
    updatedAt: AT,
    resolvedAt: null,
    ...overrides,
  }
}

function evidence(
  overrides: Partial<CommerceDisputeEvidenceMetadata> = {},
): CommerceDisputeEvidenceMetadata {
  return {
    evidenceId: EVIDENCE_ID,
    contentType: "image/png",
    sizeBytes: 2048,
    sha256: "a".repeat(64),
    scanState: "CLEAN",
    uploadedAt: AT,
    ...overrides,
  }
}

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    id: DELIVERY_ID,
    assignmentId: "01900000-0000-7000-8000-000000000511",
    contextType: "order",
    contextId: ORDER_ID,
    status: "IN_TRANSIT",
    stops: [
      {
        id: "01900000-0000-7000-8000-000000000521",
        deliveryId: DELIVERY_ID,
        sequence: 1,
        label: "Yaba pickup",
        status: "COMPLETED",
        completedAt: AT,
      },
      {
        id: "01900000-0000-7000-8000-000000000522",
        deliveryId: DELIVERY_ID,
        sequence: 2,
        label: "Lekki dropoff",
        status: "PENDING",
        completedAt: null,
      },
    ],
    legs: [
      {
        id: "01900000-0000-7000-8000-000000000531",
        deliveryId: DELIVERY_ID,
        sequence: 1,
        status: "IN_PROGRESS",
        startedAt: AT,
        completedAt: null,
      },
    ],
    completedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function trackingEvent(overrides: Partial<TrackingEvent> = {}): TrackingEvent {
  return {
    id: TRACKING_EVENT_ID,
    contextType: "order",
    contextId: ORDER_ID,
    deliveryId: DELIVERY_ID,
    sequence: 1,
    eventType: "DELIVERY_PROGRESS",
    deliveryStatus: "IN_TRANSIT",
    stopSequence: null,
    occurredAt: LATER,
    ...overrides,
  }
}

function noop() {
  return undefined
}

async function noDenial() {
  return undefined
}

describe("shared commerce token discipline and OWASP UI controls", () => {
  function collectSources(root: string, collected: { name: string; source: string }[] = []) {
    for (const entry of readdirSync(root)) {
      const full = path.join(root, entry)
      if (statSync(full).isDirectory()) {
        collectSources(full, collected)
      } else if (/\.(ts|tsx)$/.test(entry)) {
        collected.push({ name: full, source: readFileSync(full, "utf8") })
      }
    }
    return collected
  }
  const files = collectSources(path.resolve("src/components/commerce"))
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(6)
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/#[0-9a-f]{3,8}\b/i)
      expect(code, file.name).not.toMatch(/\brgba?\(/i)
      expect(code, file.name).not.toMatch(/\bhsla?\(/i)
      for (const match of code.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
        expect(declaredTokens.has(match[1] as string), `${file.name}: ${match[1]}`).toBe(true)
      }
    }
  })

  it("never uses unsafe HTML or client-side financial/rating/eligibility arithmetic", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toContain("dangerouslySetInnerHTML")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\btoFixed\b|\btoLocaleString\b|\bMath\.|\bBigInt\b/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
      expect(code, file.name).not.toMatch(/localStorage|sessionStorage|document\.cookie/)
    }
  })

  it("keeps shared commerce separate from feature internals and the dormant shadcn kit", () => {
    for (const file of files) {
      expect(file.source, file.name).not.toMatch(/from\s+["']@\/features\//)
      expect(file.source, file.name).not.toMatch(/from\s+["'][^"']*\/components\/ui\//)
    }
  })
})

describe("CommerceRatingsPanel (D-04-09)", () => {
  it("renders server-driven submission controls for permitted target roles only", () => {
    const html = render(
      <CommerceRatingsPanel view={ratingsView()} onSubmit={noDenial} onRespond={noDenial} />,
    )
    expect(html).toContain("Submit a rating")
    expect(html).toContain("Rate which party?")
    expect(html).toContain("Seller")
    expect(html).toContain("Rider")
    expect(html).toContain("Rating *")
    expect(html).toContain("1 star")
    expect(html).toContain("5 stars")
    expect(html).toContain("Comment (optional)")
    expect(html).toContain("Submit rating")
    expect(html).toContain("Completed transactions only")
    expect(html).toContain("14-day window")
    expect(html).toContain("Window")
    expect(html).toContain("Open")
    expect(html).toContain("No revealed ratings have been returned for this transaction yet.")
    expect(html).not.toContain("Rating average")
  })

  it("renders my hidden rating with double-blind copy and no counterparty content", () => {
    const html = render(
      <CommerceRatingsPanel
        view={ratingsView({
          availableTargetRoles: ["rider"],
          myRatings: [ratingDetail({ comment: "<script>alert('x')</script>" })],
        })}
        onSubmit={noDenial}
        onRespond={noDenial}
      />,
    )
    expect(html).toContain("Your rating of the seller")
    expect(html).toContain("4 / 5")
    expect(html).toContain("Submitted")
    expect(html).toContain("Double-blind")
    expect(html).toContain("&lt;script&gt;alert(&#x27;x&#x27;)&lt;/script&gt;")
    expect(html).not.toContain("<script>alert")
    expect(html).toContain("The other party&#x27;s rating is not visible yet")
  })

  it("shows revealed received ratings with one immutable response form or existing response", () => {
    const html = render(
      <CommerceRatingsPanel
        view={ratingsView({
          canSubmit: false,
          availableTargetRoles: [],
          myRatings: [ratingDetail({ status: "REVEALED", revealedAt: AT })],
          receivedRatings: [
            ratingDetail({
              id: RECEIVED_RATING_ID,
              raterAccountId: OTHER_ACCOUNT_ID,
              raterRole: "seller",
              targetAccountId: ACCOUNT_ID,
              targetRole: "buyer",
              rating: 5,
              status: "REVEALED",
              revealedAt: AT,
              comment: "Great buyer.",
              response: null,
            }),
          ],
        })}
        onSubmit={noDenial}
        onRespond={noDenial}
      />,
    )
    expect(html).toContain("No rating can be submitted")
    expect(html).toContain("Rating from the seller")
    expect(html).toContain("Great buyer.")
    expect(html).toContain("Post one response")
    expect(html).toContain("Post response")
    expect(html).toContain("One immutable response")

    const responded = render(
      <CommerceRatingsPanel
        view={ratingsView({
          canSubmit: false,
          availableTargetRoles: [],
          receivedRatings: [
            ratingDetail({
              id: RECEIVED_RATING_ID,
              raterAccountId: OTHER_ACCOUNT_ID,
              raterRole: "seller",
              targetAccountId: ACCOUNT_ID,
              targetRole: "buyer",
              rating: 5,
              status: "REVEALED",
              revealedAt: AT,
              response: {
                id: "01900000-0000-7000-8000-000000000703",
                ratingId: RECEIVED_RATING_ID,
                responderAccountId: ACCOUNT_ID,
                body: "Thank you for the smooth handoff.",
                createdAt: AT,
              },
            }),
          ],
        })}
        onSubmit={noDenial}
        onRespond={noDenial}
      />,
    )
    expect(responded).toContain("YOUR RESPONSE")
    expect(responded).toContain("Thank you for the smooth handoff.")
    expect(responded).not.toContain("Post one response")
  })

  it("gates the submit form on the server window flag and hides non-revealed received ratings", () => {
    const html = render(
      <CommerceRatingsPanel
        view={ratingsView({
          windowOpen: false,
          canSubmit: true,
          receivedRatings: [
            ratingDetail({
              id: RECEIVED_RATING_ID,
              raterAccountId: OTHER_ACCOUNT_ID,
              raterRole: "seller",
              targetAccountId: ACCOUNT_ID,
              targetRole: "buyer",
              rating: 1,
              status: "SUBMITTED",
              revealedAt: null,
              comment: "Should not be visible.",
            }),
          ],
        })}
        onSubmit={noDenial}
        onRespond={noDenial}
      />,
    )
    expect(html).not.toContain("Submit a rating")
    expect(html).not.toContain("Should not be visible.")
    expect(html).toContain("No revealed ratings have been returned")
    expect(html).toContain("The review window for this transaction is closed")
  })

  it("renders panel-level confirmation-code denial copy", () => {
    const html = render(
      <RecipientConfirmationCodePanel
        denial={DENIALS.SERVICE_UNAVAILABLE}
        onReveal={noop}
        onHide={noop}
      />,
    )
    expect(html).toContain("Temporarily unavailable")
    expect(html).toContain('role="alert"')
    expect(html).not.toContain("CONFIRMATION CODE")
  })

  it("handles loading, denial, non-completed and closed-window states explicitly", () => {
    expect(
      render(<CommerceRatingsPanel loading onSubmit={noDenial} onRespond={noDenial} />),
    ).toContain("Loading ratings…")
    expect(
      render(
        <CommerceRatingsPanel
          denial={DENIALS.NOT_FOUND}
          onSubmit={noDenial}
          onRespond={noDenial}
        />,
      ),
    ).toContain("That could not be found")
    expect(
      render(
        <CommerceRatingsPanel
          view={ratingsView({
            contextStatus: "IN_TRANSIT",
            completedAt: null,
            ratingWindowClosesAt: null,
            windowOpen: false,
            canSubmit: false,
            availableTargetRoles: [],
          })}
          onSubmit={noDenial}
          onRespond={noDenial}
        />,
      ),
    ).toContain("Ratings open only after the order or errand is completed")
    expect(
      render(
        <CommerceRatingsPanel
          view={ratingsView({
            windowOpen: false,
            canSubmit: false,
            availableTargetRoles: [],
            myRatings: [
              ratingDetail({
                status: "MODERATED",
                moderationReason: "Contains personal contact details.",
              }),
            ],
          })}
          onSubmit={noDenial}
          onRespond={noDenial}
        />,
      ),
    ).toContain("Moderated: Contains personal contact details.")
  })
})

describe("CommerceDisputesPanel and evidence (party-only)", () => {
  it("renders a generic not-found state for non-parties and denial without evidence", () => {
    const html = render(
      <CommerceDisputesPanel
        viewerAccountId={ACCOUNT_ID}
        denial={DENIALS.NOT_FOUND}
        onOpenDispute={noDenial}
      />,
    )
    expect(html).toContain("That could not be found")
    expect(html).toContain("Dispute details are not available")
    expect(html).toContain(
      "Non-party or unavailable dispute requests return the same not-found response.",
    )
    expect(html).not.toContain("Submit dispute")
    expect(html).not.toContain("Open dispute")
  })

  it("renders party disputes with server status/outcome amounts and no account UUIDs or admin controls", () => {
    const html = render(
      <CommerceDisputesPanel
        viewerAccountId={ACCOUNT_ID}
        disputes={[
          dispute({
            status: "UNDER_REVIEW",
            outcome: "PARTIAL_REFUND",
            releaseAmount: "10000.0000",
            refundAmount: "11000.0000",
            resolvedAt: AT,
          }),
        ]}
        onOpenDispute={noDenial}
        renderEvidence={(item) => (
          <CommerceDisputeEvidencePanel
            dispute={item}
            evidence={[evidence()]}
            onUpload={noop}
            onOpenEvidence={noop}
          />
        )}
      />,
    )
    expect(html).toContain("DSP-ABC123456")
    expect(html).toContain("CASE-XYZ987654")
    expect(html).toContain("NGN 21000.0000")
    expect(html).toContain("Partial refund")
    expect(html).toContain("NGN 10000.0000")
    expect(html).toContain("NGN 11000.0000")
    expect(html).toContain("Opened by You")
    expect(html).toContain("Respondent Another party")
    expect(html).not.toContain(ACCOUNT_ID)
    expect(html).not.toContain(OTHER_ACCOUNT_ID)
    expect(html).not.toContain(DISPUTE_ID)
    expect(html).toContain("Private dispute evidence")
    expect(html).toContain("image/png")
    expect(html).toContain("2048 bytes")
    expect(html).toContain("Open evidence")
    expect(html).toContain("No operator or resolution controls are exposed")
    expect(html).not.toContain("a".repeat(64))
    expect(html).not.toContain("https://")
    expect(html).toContain("DISPUTE RESOLVED")
    expect(html).not.toContain("Upload private evidence")
  })

  it("offers an open dispute form only when no unresolved dispute exists and server state permits", () => {
    const empty = render(
      <CommerceDisputesPanel
        viewerAccountId={ACCOUNT_ID}
        disputes={[]}
        canOpenDispute
        onOpenDispute={noDenial}
      />,
    )
    expect(empty).toContain("Open dispute")
    expect(empty).toContain("No disputes recorded")
    expect(empty).not.toContain("Dispute opening is unavailable")

    const ineligible = render(
      <CommerceDisputesPanel
        viewerAccountId={ACCOUNT_ID}
        disputes={[]}
        canOpenDispute={false}
        onOpenDispute={noDenial}
      />,
    )
    expect(ineligible).not.toContain("Open dispute")
    expect(ineligible).toContain("Dispute opening is unavailable")
    expect(ineligible).toContain("Existing disputes and evidence remain visible")

    const open = render(
      <CommerceDisputesPanel
        viewerAccountId={ACCOUNT_ID}
        disputes={[dispute()]}
        canOpenDispute
        onOpenDispute={noDenial}
      />,
    )
    expect(open).toContain("A dispute is already open")
    expect(open).not.toContain("Submit dispute")
  })

  it("mirrors server dispute-open eligibility from returned activity and settlement state", () => {
    const heldSettlement = {
      status: "funded",
      escrowState: "held",
      currency: "NGN",
      held: "39500.0000",
      buyerPayment: "39500.0000",
    } as unknown as SplitSettlement
    const releasedSettlement = {
      ...heldSettlement,
      status: "released",
      escrowState: "released",
      held: "0.0000",
    } as unknown as SplitSettlement
    expect(
      canOpenCommerceDispute({
        contextType: "order",
        status: "DELIVERED",
        settlement: heldSettlement,
      }),
    ).toBe(true)
    expect(
      canOpenCommerceDispute({
        contextType: "order",
        status: "PENDING_PAYMENT",
        settlement: heldSettlement,
      }),
    ).toBe(false)
    expect(
      canOpenCommerceDispute({
        contextType: "order",
        status: "COMPLETED",
        settlement: heldSettlement,
      }),
    ).toBe(false)
    expect(
      canOpenCommerceDispute({
        contextType: "order",
        status: "DELIVERED",
        settlement: releasedSettlement,
      }),
    ).toBe(false)
    expect(
      canOpenCommerceDispute({
        contextType: "order",
        status: "DELIVERED",
        settlement: null,
      }),
    ).toBe(false)
    expect(
      canOpenCommerceDispute({
        contextType: "errand",
        status: "IN_PROGRESS",
        settlement: {
          ...heldSettlement,
          held: "700.0000",
          buyerPayment: "700.0000",
        } as unknown as SplitSettlement,
      }),
    ).toBe(true)
    expect(
      canOpenCommerceDispute({
        contextType: "errand",
        status: "DRAFT",
        settlement: {
          ...heldSettlement,
          held: "700.0000",
          buyerPayment: "700.0000",
        } as unknown as SplitSettlement,
      }),
    ).toBe(false)
  })

  it("lists evidence metadata and gates open-evidence on CLEAN only", () => {
    const html = render(
      <CommerceDisputeEvidencePanel
        dispute={dispute()}
        evidence={[
          evidence({ scanState: "PENDING", contentType: "application/pdf" }),
          evidence({ evidenceId: "01900000-0000-7000-8000-000000000802", scanState: "CLEAN" }),
        ]}
        onUpload={noop}
        onOpenEvidence={noop}
      />,
    )
    expect(html).toContain("Upload private evidence")
    expect(html).toMatch(
      /<button[^>]*type="button"[^>]*>[\s\S]*?Upload private evidence[\s\S]*?<\/button>/,
    )
    expect(html).toMatch(
      /<input[^>]*type="file"[^>]*aria-label="Choose private dispute evidence file"/,
    )
    expect(html).not.toMatch(/<label[^>]*>[\s\S]*?Upload private evidence/)
    expect(html).toContain("Pending")
    expect((html.match(/Open evidence/g) ?? []).length).toBe(1)
    expect(html).not.toContain("sha256")
    expect(html).not.toContain("objectKey")
    expect(html).not.toContain("signed URL")
  })

  it("shows upload/read refusals and notices without exposing signed URLs", () => {
    const html = render(
      <CommerceDisputeEvidencePanel
        dispute={dispute()}
        evidence={[]}
        uploadDenial={{ title: "Storage refused", explanation: "The upload was refused." }}
        readNotice="Signed read link issued by the server for this evidence."
        readDenial={DENIALS.NOT_FOUND}
        onUpload={noop}
        onOpenEvidence={noop}
      />,
    )
    expect(html).toContain("Storage refused")
    expect(html).toContain("Signed read link issued by the server for this evidence.")
    expect(html).toContain("That could not be found")
    expect(html).not.toContain("storage.example")
    expect(html).not.toContain("signed.example")
  })
})

describe("shared tracking and recipient confirmation code (D-04-11/D-04-12)", () => {
  it("de-duplicates events, detects terminal states and validates cursor/context", () => {
    const event = trackingEvent()
    expect(appendTrackingEvent([event], event)).toHaveLength(1)
    expect(
      appendTrackingEvent([event], trackingEvent({ id: "01900000-0000-7000-8000-000000000902" })),
    ).toHaveLength(2)
    expect(isTerminalTrackingEvent(event)).toBe(false)
    expect(
      isTerminalTrackingEvent(
        trackingEvent({ eventType: "DELIVERY_COMPLETED", deliveryStatus: "DELIVERED" }),
      ),
    ).toBe(true)
    expect(trackingResumeRequest(null)).toEqual({})
    expect(trackingResumeRequest("evt-1")).toEqual({
      query: { cursor: "evt-1" },
      headers: { "Last-Event-ID": "evt-1" },
    })
    expect(trackingEventMatchesContext(event, "order", ORDER_ID)).toBe(true)
    expect(trackingEventMatchesContext(event, "errand", ORDER_ID)).toBe(false)
    expect(
      trackingEventMatchesContext(event, "order", "01900000-0000-7000-8000-000000000999"),
    ).toBe(false)
    expect(deliveryIdFromEvents([event])).toBe(DELIVERY_ID)
    expect(deliveryIdFromEvents([])).toBeUndefined()
    expect(
      shouldOpenTrackingStream({
        viewer: "recipient",
        contextId: ORDER_ID,
        hasExternalStream: false,
      }),
    ).toBe(true)
    expect(
      shouldOpenTrackingStream({ viewer: "rider", contextId: ORDER_ID, hasExternalStream: false }),
    ).toBe(true)
    expect(
      shouldOpenTrackingStream({
        viewer: "recipient",
        contextId: ORDER_ID,
        hasExternalStream: true,
      }),
    ).toBe(false)
    expect(
      shouldOpenTrackingStream({ viewer: "seller", contextId: ORDER_ID, hasExternalStream: false }),
    ).toBe(false)
    expect(
      shouldOpenTrackingStream({ viewer: "rider", contextId: "", hasExternalStream: false }),
    ).toBe(false)
  })

  it("sanitises tracking events to allowlisted fields and bounds retained history", () => {
    const event = trackingEvent()
    const dirty = {
      ...event,
      addressLine1: "14 Admiralty Way",
      latitude: 6.45,
      coordinates: { lat: 6.45, lng: 3.39 },
    } as unknown as TrackingEvent
    const sanitized = sanitizeTrackingEvent(dirty)
    expect(sanitized).toEqual(event)
    expect(sanitized).not.toHaveProperty("addressLine1")
    expect(sanitized).not.toHaveProperty("latitude")
    expect(sanitized).not.toHaveProperty("coordinates")
    expect(
      sanitizeTrackingEvent({ ...event, eventType: "UNKNOWN_EVENT" } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({ ...event, deliveryStatus: "TELEPORTED" } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({ ...event, occurredAt: "" } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        id: "x".repeat(TRACKING_IDENTIFIER_MAX_LENGTH + 1),
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        contextId: "x".repeat(TRACKING_IDENTIFIER_MAX_LENGTH + 1),
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        deliveryId: "x".repeat(TRACKING_IDENTIFIER_MAX_LENGTH + 1),
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({ ...event, occurredAt: "not-a-date" } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        occurredAt: "2026-12-24T10:00:00.000Z".padEnd(TRACKING_TIMESTAMP_MAX_LENGTH + 1, " "),
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        sequence: Number.MAX_SAFE_INTEGER + 1,
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    expect(
      sanitizeTrackingEvent({
        ...event,
        stopSequence: Number.MAX_SAFE_INTEGER + 1,
      } as unknown as TrackingEvent),
    ).toBeUndefined()
    const full = Array.from({ length: TRACKING_EVENT_MAX_RETAINED }, (_, index) =>
      trackingEvent({
        id: `01900000-0000-7000-8000-00000001${String(index).padStart(4, "0")}`,
      }),
    )
    const overflow = appendTrackingEvent(
      full,
      trackingEvent({ id: "01900000-0000-7000-8000-000000099999" }),
    )
    expect(overflow).toHaveLength(TRACKING_EVENT_MAX_RETAINED)
  })

  it("renders status-event-only tracking without GPS, ETA or coordinates", () => {
    const html = render(
      <CommerceTrackingPanel
        events={[trackingEvent()]}
        phase="live"
        onReconnect={noop}
        delivery={delivery()}
        tone="brand"
      />,
    )
    expect(html).toContain("Delivery tracking")
    expect(html).toContain("Status-event tracking only")
    expect(html).toContain("No GPS")
    expect(html).toContain("LIVE STATUS UPDATES")
    expect(html).toContain("Sequence 1")
    expect(html).toContain("Delivery progress")
    expect(html).toContain("In transit")
    expect(html).toContain("Yaba pickup")
    expect(html).toContain("Lekki dropoff")
    expect(html).not.toMatch(/ETA\s+\d/)
    expect(html).not.toContain("latitude")
    expect(html).not.toContain("longitude")
  })

  it("shows explicit connecting, ended, error and reconnect states", () => {
    expect(
      render(<CommerceTrackingPanel events={[]} phase="connecting" onReconnect={noop} />),
    ).toContain("Connecting to participant-only tracking stream")
    const ended = render(
      <CommerceTrackingPanel
        events={[trackingEvent({ eventType: "DELIVERY_COMPLETED", deliveryStatus: "DELIVERED" })]}
        phase="ended"
        onReconnect={noop}
      />,
    )
    expect(ended).toContain("Tracking stream ended")
    expect(ended).toContain("Reconnect stream")
    const error = render(
      <CommerceTrackingPanel
        events={[]}
        phase="error"
        streamDenial={DENIALS.SERVICE_UNAVAILABLE}
        onReconnect={noop}
      />,
    )
    expect(error).toContain("Temporarily unavailable")
    expect(error).toContain("Reconnect stream")
  })

  it("shows explicit unavailable state when the host disables the external tracking stream", () => {
    const panel = render(
      <CommerceTrackingPanel events={[]} phase="idle" streamUnavailable onReconnect={noop} />,
    )
    expect(panel).toContain("Live delivery tracking is not active")
    expect(panel).not.toContain("Connecting to participant-only tracking stream")
    expect(panel).not.toContain("Reconnect stream")

    const workspace = renderWithQuery(
      <CommerceWorkspaceSection
        contextType="errand"
        contextId={ORDER_ID}
        viewer="recipient"
        accountId={ACCOUNT_ID}
        trackingStream={{ events: [], phase: "idle", reconnect: noop }}
        trackingAvailable={false}
      />,
      "/explore/errands/tracking",
    )
    expect(workspace).toContain("Live delivery tracking is not active")
    expect(workspace).toContain("Recipient confirmation code unavailable")
    expect(workspace).not.toContain("reconnect the tracking stream above")
    expect(workspace).not.toContain("Connecting to participant-only tracking stream")
  })

  it("renders delivery summary refusals and empty states", () => {
    expect(render(<CommerceDeliverySummary loading />)).toContain("Loading delivery details")
    expect(render(<CommerceDeliverySummary denial={DENIALS.NOT_FOUND} />)).toContain(
      "That could not be found",
    )
    const html = render(<CommerceDeliverySummary delivery={delivery()} tone="success" />)
    expect(html).toContain("Lekki dropoff")
    expect(html).toContain("1: In progress")
    const summaryHidden = render(
      <CommerceTrackingPanel
        events={[]}
        phase="connecting"
        onReconnect={noop}
        delivery={delivery()}
        showDeliverySummary={false}
      />,
    )
    expect(summaryHidden).toContain("Delivery tracking")
    expect(summaryHidden).not.toContain("Ordered stops")
  })

  it("reveals the recipient confirmation code only on explicit action and hides it again", () => {
    const hidden = render(<RecipientConfirmationCodePanel onReveal={noop} onHide={noop} />)
    expect(hidden).toContain("Recipient confirmation code")
    expect(hidden).toContain("Show confirmation code")
    expect(hidden).not.toContain("482913")
    expect(hidden).not.toContain("CONFIRMATION CODE")

    const shown = render(
      <RecipientConfirmationCodePanel
        revealed={{ deliveryId: DELIVERY_ID, code: "482913" }}
        onReveal={noop}
        onHide={noop}
      />,
    )
    expect(shown).toContain("482913")
    expect(shown).toContain("RECIPIENT VIEW")
    expect(shown).toContain("Hide code")
    expect(shown).toContain("rider API never returns it")

    const unavailable = render(
      <RecipientConfirmationCodePanel
        revealed={{ deliveryId: DELIVERY_ID, code: null }}
        onReveal={noop}
        onHide={noop}
      />,
    )
    expect(unavailable).toContain("No active confirmation code")
  })

  it("never opens tracking or confirmation-code UI for a seller viewer", () => {
    const html = renderWithQuery(
      <CommerceWorkspaceSection
        contextType="order"
        contextId={ORDER_ID}
        viewer="seller"
        accountId={ACCOUNT_ID}
        tone="seller"
      />,
      `/earn/sell/orders`,
    )
    expect(html).toContain("Order workspace")
    expect(html).toContain("Tracking is participant-only")
    expect(html).toContain("Open messages")
    expect(html).toContain(`/messages?contextType=order&amp;contextId=${ORDER_ID}`)
    expect(html).not.toContain("Show confirmation code")
    expect(html).not.toContain("Recipient confirmation code")
  })

  it("renders workspace tabs and explicit loading states for ratings and disputes", () => {
    const ratings = renderWithQuery(
      <CommerceWorkspaceSection
        contextType="order"
        contextId={ORDER_ID}
        viewer="recipient"
        accountId={ACCOUNT_ID}
        defaultTab="ratings"
      />,
      "/explore/market/orders",
    )
    expect(ratings).toContain("Tracking &amp; delivery")
    expect(ratings).toContain("Ratings &amp; reviews")
    expect(ratings).toContain("Disputes")
    expect(ratings).toContain("Loading ratings")

    const disputes = renderWithQuery(
      <CommerceWorkspaceSection
        contextType="errand"
        contextId={ORDER_ID}
        viewer="recipient"
        accountId={ACCOUNT_ID}
        tone="attention"
        defaultTab="disputes"
      />,
      "/explore/errands/tracking",
    )
    expect(disputes).toContain("Errand workspace")
    expect(disputes).toContain("Loading disputes")
  })

  it("renders the rider delivery detail workspace without recipient confirmation-code UI", () => {
    const session: SessionResponse = {
      sessionId: "session-rider",
      accountId: ACCOUNT_ID,
      userId: "22222222-2222-4222-8222-222222222222",
      email: "rider@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: AT,
      idleExpiresAt: AT,
      account: {
        id: ACCOUNT_ID,
        email: "rider@example.test",
        displayName: "Kemi Adisa",
        status: "active",
      },
      activities: [{ id: "logistics.provide", state: "ACTIVE" }],
      capabilities: ["session.read", "logistics.delivery.progress"],
      kycTier: "tier_1",
    }
    const html = renderWithQuery(
      <LogisticsDeliveryDetailView session={session} delivery={delivery()} />,
      "/earn/logistics/history/assignment-1",
    )
    expect(html).toContain("Delivery details")
    expect(html).toContain("Order workspace")
    expect(html).toContain("Tracking &amp; delivery")
    expect(html).toContain("Lekki dropoff")
    expect(html).not.toContain("Recipient confirmation code")
    expect(html).not.toContain("Show confirmation code")

    expect(
      render(
        <LogisticsDeliveryDetailView session={session} loading />,
        "/earn/logistics/history/a",
      ),
    ).toContain("Loading delivery details")
    expect(
      render(
        <LogisticsDeliveryDetailView session={session} denial={DENIALS.NOT_FOUND} />,
        "/earn/logistics/history/a",
      ),
    ).toContain("That could not be found")
  })

  it("renders the server-returned seller rating summary in analytics", () => {
    const base = {
      period: "30d" as const,
      onPeriodChange: noop,
      bestSellers: [],
      loading: false,
      loadingMore: false,
      hasMore: false,
      onLoadMore: noop,
    }
    const loadingHtml = render(
      <SellerAnalyticsView {...base} ratingLoading />,
      "/earn/sell/analysis",
    )
    expect(loadingHtml).toContain("Loading seller rating summary")
    const html = render(
      <SellerAnalyticsView
        {...base}
        ratingSummary={{
          accountId: ACCOUNT_ID,
          asSeller: { ratingCount: 4, ratingAverage: 4.75 },
          asRider: { ratingCount: 0, ratingAverage: null },
          asBuyer: { ratingCount: 0, ratingAverage: null },
        }}
      />,
      "/earn/sell/analysis",
    )
    expect(html).toContain("Seller rating summary")
    expect(html).toContain("4.75")
    expect(html).toContain("Revealed ratings")
    expect(html).toContain("browser performs no average, count or ranking calculation")
    const denied = render(
      <SellerAnalyticsView {...base} ratingDenial={DENIALS.SERVICE_UNAVAILABLE} />,
      "/earn/sell/analysis",
    )
    expect(denied).toContain("Temporarily unavailable")
  })
})
