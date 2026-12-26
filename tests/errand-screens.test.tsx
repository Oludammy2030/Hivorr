import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import type { SessionResponse } from "../packages/api-client/src/index"
import { DENIALS } from "../packages/shared/src/index"
import type {
  ErrandEvent,
  ErrandLifecycle,
  ErrandRequest,
  ErrandReview,
  ErrandSummary,
  LaneStatus,
  SplitSettlement,
  TrackingEvent,
  WalletBalanceView,
  WalletStatementEntry,
} from "@hivorr/shared"

import { ErrandShell } from "../src/app/shells/errand-shell"
import {
  EMPTY_ERRAND_FORM,
  ErrandCreateView,
  ErrandHistoryView,
  ErrandHomeView,
  ErrandPaymentsView,
  ErrandProfileView,
  ErrandReviewView,
  ErrandTrackingLandingView,
  ErrandTrackingView,
  appendTrackingEvent,
  buildErrandPayload,
  canOpenErrandTrackingStream,
  errandFormFromRequest,
  isTerminalTrackingEvent,
  trackingResumeRequest,
} from "../src/features/errands"
import type { ErrandPayoutAccount } from "../src/features/errands"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ERRAND_ID = "01900000-0000-7000-8000-00000000e001"
const ERRAND_ID_2 = "01900000-0000-7000-8000-00000000e002"
const EVENT_ID = "01900000-0000-7000-8000-00000000e003"
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e005"
const TRACKING_EVENT_ID = "01900000-0000-7000-8000-00000000e006"
const TRACKING_EVENT_ID_2 = "01900000-0000-7000-8000-00000000e007"
const SETTLEMENT_ID = "01900000-0000-7000-8000-00000000e008"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-00000000e009"
const AT = "2026-12-24T10:00:00.000Z"
const AT_2 = "2026-12-24T10:05:00.000Z"

function session(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    sessionId: "session-errand",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "amara@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-25T10:00:00.000Z",
    idleExpiresAt: "2026-12-24T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "amara@example.test",
      displayName: "Amara Diallo",
      status: "active",
    },
    activities: [{ id: "errands.request", state: "ACTIVE" }],
    capabilities: ["session.read", "errands.request.create", "errands.request.track"],
    kycTier: "tier_1",
    ...overrides,
  }
}

const pickupAddress = {
  recipientName: "MedPlus Pharmacy",
  phone: "+2348000000001",
  addressLine1: "12 Admiralty Way",
  addressLine2: "Lekki Phase 1",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  postalCode: "106104",
}

const dropoffAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "14 Admiralty Way",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

function summary(overrides: Partial<ErrandSummary> = {}): ErrandSummary {
  return {
    id: ERRAND_ID,
    title: "Prescription collection",
    status: "SUBMITTED",
    pickupArea: "Lagos, Lagos",
    dropoffArea: "Lagos, Lagos",
    weightKg: "1.500",
    quotedFeeAmount: "700.0000",
    currency: "NGN",
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function errandRequest(overrides: Partial<ErrandRequest> = {}): ErrandRequest {
  return {
    id: ERRAND_ID,
    requesterAccountId: ACCOUNT_ID,
    title: "Prescription collection",
    description: "Collect a prepared prescription using reference RX-1844.",
    pickupAddress,
    dropoffAddress,
    weightKg: "1.500",
    status: "DRAFT",
    quotedFeeAmount: null,
    currency: "NGN",
    assignedProviderAccountId: null,
    submittedAt: null,
    completedAt: null,
    createdAt: AT,
    updatedAt: AT,
    distanceKm: null,
    quotedRiderPayout: null,
    refundRoute: null,
    cancelledAt: null,
    ...overrides,
  }
}

function review(overrides: Partial<ErrandReview> = {}): ErrandReview {
  return {
    errandId: ERRAND_ID,
    status: "DRAFT",
    title: "Prescription collection",
    pickupArea: "Lagos, Lagos",
    dropoffArea: "Lagos, Lagos",
    weightKg: "1.500",
    distanceKm: "5.000",
    quotedFeeAmount: "700.0000",
    quotedRiderPayout: "560.0000",
    currency: "NGN",
    ...overrides,
  }
}

function errandEvent(overrides: Partial<ErrandEvent> = {}): ErrandEvent {
  return {
    id: EVENT_ID,
    errandId: ERRAND_ID,
    status: "SUBMITTED",
    summary: "Errand submitted to the shared request pool",
    occurredAt: AT,
    ...overrides,
  }
}

function lifecycle(overrides: Partial<ErrandLifecycle> = {}): ErrandLifecycle {
  return {
    errandId: ERRAND_ID,
    status: "SUBMITTED",
    title: "Prescription collection",
    pickupArea: "Lagos, Lagos",
    dropoffArea: "Lagos, Lagos",
    weightKg: "1.500",
    distanceKm: "5.000",
    quotedFeeAmount: "700.0000",
    quotedRiderPayout: "560.0000",
    currency: "NGN",
    refundRoute: null,
    submittedAt: AT,
    deliveredAt: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: AT,
    updatedAt: AT,
    releaseEligibility: {
      eligible: false,
      reasonCode: "AWAITING_COMPLETION",
      autoReleaseAt: null,
    },
    events: [errandEvent()],
    ...overrides,
  }
}

function settlement(overrides: Partial<SplitSettlement> = {}): SplitSettlement {
  return {
    id: SETTLEMENT_ID,
    activityId: "errands.request",
    activityRef: ERRAND_ID,
    escrowId: "01900000-0000-7000-8000-00000000e010",
    escrowState: "held",
    status: "funded",
    currency: "NGN",
    itemSubtotal: "0.0000",
    deliveryFee: "700.0000",
    buyerPayment: "700.0000",
    escrowIn: "700.0000",
    held: "700.0000",
    released: "0.0000",
    refunded: "0.0000",
    sellerCommissionBps: null,
    sellerCommission: "0.0000",
    sellerPayout: "0.0000",
    riderShareBps: 8000,
    riderPayout: "560.0000",
    platformDeliveryMargin: "140.0000",
    platformFee: "140.0000",
    releaseTrigger: null,
    fundedAt: AT,
    releasedAt: null,
    fundingEntryId: "01900000-0000-7000-8000-00000000e011",
    releaseEntryId: null,
    ...overrides,
  }
}

function trackingEvent(overrides: Partial<TrackingEvent> = {}): TrackingEvent {
  return {
    id: TRACKING_EVENT_ID,
    contextType: "errand",
    contextId: ERRAND_ID,
    deliveryId: DELIVERY_ID,
    sequence: 1,
    eventType: "DELIVERY_STATUS_CHANGED",
    deliveryStatus: "ASSIGNED",
    stopSequence: null,
    occurredAt: AT,
    ...overrides,
  }
}

function balance(overrides: Partial<WalletBalanceView> = {}): WalletBalanceView {
  return {
    currency: "NGN",
    total: "125000.0000",
    available: "120000.0000",
    pending: "5000.0000",
    withdrawable: "100000.0000",
    ...overrides,
  }
}

function statementEntry(overrides: Partial<WalletStatementEntry> = {}): WalletStatementEntry {
  return {
    postingId: "01900000-0000-7000-8000-00000000e021",
    entryId: "01900000-0000-7000-8000-00000000e022",
    reference: "HESC-001",
    entryKind: "escrow_hold",
    currency: "NGN",
    direction: "debit",
    amount: "700.0000",
    signedAmount: "-700.0000",
    activityId: "errands.request",
    occurredAt: AT,
    ...overrides,
  }
}

function payoutAccount(overrides: Partial<ErrandPayoutAccount> = {}): ErrandPayoutAccount {
  return {
    id: PAYOUT_ACCOUNT_ID,
    bankCode: "058",
    bankName: "GTBank",
    accountName: "Amara Diallo",
    accountNumberMasked: "******4182",
    state: "verified",
    boundAt: AT,
    createdAt: AT,
    ...overrides,
  }
}

function lane(overrides: Partial<LaneStatus> = {}): LaneStatus {
  return {
    lane: "identity",
    state: "APPROVED",
    reasonCode: null,
    hasActiveSubmission: true,
    updatedAt: AT,
    ...overrides,
  }
}

function render(pathname: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={pathname}>{element}</StaticRouter>)
}

function noop() {
  return undefined
}

describe("Errand token discipline and no client calculation", () => {
  const errandRoot = path.resolve("src/features/errands")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  const files = [
    ...readdirSync(errandRoot)
      .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
      .map((entry) => ({
        name: entry,
        source: readFileSync(path.join(errandRoot, entry), "utf8"),
      })),
    {
      name: "errand-shell.tsx",
      source: readFileSync(path.resolve("src/app/shells/errand-shell.tsx"), "utf8"),
    },
  ]

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(10)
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

  it("contains no client fee, distance, weight or tracking arithmetic", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
    }
  })
})

describe("Errand shell", () => {
  it("renders orange Errand navigation, shared links and session identity", () => {
    const html = render(
      "/explore/errands",
      <ErrandShell active="errand-home" session={session()}>
        <p>Errand content</p>
      </ErrandShell>,
    )
    for (const label of [
      "Errand Home",
      "Create Errand",
      "My Errands",
      "Active Tracking",
      "Payments",
      "Profile",
    ]) {
      expect(html).toContain(label)
    }
    expect(html).toContain("Errand Dashboard")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("Errand content")
    expect(html).toContain("var(--hivorr-orange)")
    expect(html).toContain("/explore/errands/new")
    expect(html).toContain("/explore/errands/history")
    expect(html).toContain("/explore/errands/tracking")
    expect(html).toContain("/explore/errands/payments")
    expect(html).toContain("/explore/errands/profile")
    expect(html).toContain("/activities")
    expect(html).toContain("/messages")
    expect(html).toContain('aria-current="page"')
  })
})

describe("Errand Home", () => {
  it("renders the Errand hero, server errands and active tracking links", () => {
    const html = render(
      "/explore/errands",
      <ErrandHomeView
        session={session()}
        errands={[
          summary(),
          summary({ id: ERRAND_ID_2, title: "Document delivery", status: "COMPLETED" }),
        ]}
      />,
    )
    expect(html).toContain("SEND AN ERRAND")
    expect(html).toContain("Welcome back, Amara Diallo.")
    expect(html).toContain("var(--hivorr-gradient-errand)")
    expect(html).toContain("Create New Errand")
    expect(html).toContain("Awaiting acceptance")
    expect(html).toContain("Active errands")
    expect(html).toContain("Prescription collection")
    expect(html).toContain("NGN 700.0000")
    expect(html).toContain("Lagos, Lagos → Lagos, Lagos")
    expect(html).toContain(`/explore/errands/${ERRAND_ID}/tracking`)
    expect(html).toContain("Messages")
    expect(html).not.toContain("$")
  })

  it("shows inactive activity, loading, empty and denial states", () => {
    const inactive = render(
      "/explore/errands",
      <ErrandHomeView
        session={session({ activities: [{ id: "errands.request", state: "INACTIVE" }] })}
        errands={[]}
      />,
    )
    expect(inactive).toContain("Errand activity is not active")
    expect(inactive).toContain("/activities")
    expect(inactive).toContain("No active errands")

    const loading = render(
      "/explore/errands",
      <ErrandHomeView session={session()} errands={[]} loading />,
    )
    expect(loading).toContain("Loading your errands")

    const denied = render(
      "/explore/errands",
      <ErrandHomeView session={session()} errands={[]} denial={DENIALS.FORBIDDEN} />,
    )
    expect(denied).toContain("Not allowed on this account")
  })
})

describe("Errand My Errands", () => {
  function historyProps(overrides: Partial<Parameters<typeof ErrandHistoryView>[0]> = {}) {
    return {
      errands: [
        summary(),
        summary({
          id: ERRAND_ID_2,
          title: "Document delivery",
          status: "DRAFT",
          quotedFeeAmount: null,
        }),
      ],
      statusFilter: "",
      onStatusFilterChange: noop,
      hasMore: false,
      onLoadMore: noop,
      ...overrides,
    }
  }

  it("renders server statuses, areas, quote presence and detail links", () => {
    const html = render("/explore/errands/history", <ErrandHistoryView {...historyProps()} />)
    expect(html).toContain("My errands")
    expect(html).toContain("Errand status")
    expect(html).toContain("Prescription collection")
    expect(html).toContain("Document delivery")
    expect(html).toContain("NGN 700.0000")
    expect(html).toContain("Quote pending")
    expect(html).toContain("1.500 kg")
    expect(html).toContain(`/explore/errands/${ERRAND_ID}/tracking`)
    expect(html).toContain(`/explore/errands/${ERRAND_ID_2}/review`)
    expect(html).not.toContain("$")
  })

  it("shows empty, loading, denial and pagination states", () => {
    const empty = render(
      "/explore/errands/history",
      <ErrandHistoryView {...historyProps({ errands: [] })} />,
    )
    expect(empty).toContain("No errands found")
    expect(empty).toContain("Create New Errand")

    const state = render(
      "/explore/errands/history",
      <ErrandHistoryView
        {...historyProps({
          errands: [],
          loading: true,
          denial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(state).toContain("Loading your errands")
    expect(state).toContain("Temporarily unavailable")

    const more = render(
      "/explore/errands/history",
      <ErrandHistoryView {...historyProps({ hasMore: true, loadingMore: true })} />,
    )
    expect(more).toContain("Loading more")
  })
})

describe("Create Errand", () => {
  function createProps(overrides: Partial<Parameters<typeof ErrandCreateView>[0]> = {}) {
    return {
      session: session(),
      form: EMPTY_ERRAND_FORM,
      onFieldChange: noop,
      onPickupChange: noop,
      onDropoffChange: noop,
      onSubmit: noop,
      ...overrides,
    }
  }

  it("renders strict request and address fields, draft editing and submit control", () => {
    const html = render(
      "/explore/errands/new",
      <ErrandCreateView
        {...createProps({
          draftId: ERRAND_ID,
          form: errandFormFromRequest(errandRequest()),
        })}
      />,
    )
    expect(html).toContain("EDITING DRAFT")
    expect(html).toContain("Send an Errand")
    expect(html).toContain("Errand title *")
    expect(html).toContain("Detailed instructions *")
    expect(html).toContain("Weight (kg) *")
    expect(html).toContain("Pickup address")
    expect(html).toContain("Drop-off address")
    expect(html).toContain("Contact name *")
    expect(html).toContain("Contact phone *")
    expect(html).toContain("Country (2-letter code) *")
    expect(html).toContain("Update &amp; Review Request")
    expect(html).toContain("How matching works")
    expect(html).toContain("No fee, distance or weight is calculated in the browser")
  })

  it("validates payload helpers and shows loading, locked, inactivity and denial states", () => {
    const valid = errandFormFromRequest(errandRequest())
    expect(buildErrandPayload(valid)?.weightKg).toBe("1.500")
    expect(buildErrandPayload({ ...valid, weightKg: "heavy" })).toBeUndefined()
    expect(buildErrandPayload({ ...valid, title: "" })).toBeUndefined()
    expect(
      buildErrandPayload({ ...valid, pickup: { ...valid.pickup, country: "Nigeria" } }),
    ).toBeUndefined()

    const locked = render(
      "/explore/errands/new?draftId=x",
      <ErrandCreateView
        {...createProps({
          draftId: ERRAND_ID,
          draftStatus: "SUBMITTED",
          form: valid,
        })}
      />,
    )
    expect(locked).toContain("no longer a draft")
    expect(locked).toContain("Open tracking")

    const denied = render(
      "/explore/errands/new",
      <ErrandCreateView
        {...createProps({
          form: valid,
          submitDenial: DENIALS.ACTIVITY_INACTIVE,
          saving: true,
        })}
      />,
    )
    expect(denied).toContain("That activity is switched off")
    expect(denied).toContain("Saving draft")

    const loading = render(
      "/explore/errands/new",
      <ErrandCreateView
        {...createProps({
          draftId: ERRAND_ID,
          draftLoading: true,
        })}
      />,
    )
    expect(loading).toContain("Loading errand draft")

    const draftDenied = render(
      "/explore/errands/new",
      <ErrandCreateView
        {...createProps({
          draftId: ERRAND_ID,
          draftDenial: DENIALS.NOT_FOUND,
        })}
      />,
    )
    expect(draftDenied).toContain("That could not be found")
  })
})

describe("Review Errand", () => {
  function reviewProps(overrides: Partial<Parameters<typeof ErrandReviewView>[0]> = {}) {
    return {
      errand: errandRequest(),
      review: review(),
      onRetryReview: noop,
      onOpenConfirm: noop,
      onCloseConfirm: noop,
      onConfirmSubmit: noop,
      ...overrides,
    }
  }

  it("renders server-quoted charges, addresses and submit confirmation", () => {
    const html = render("/explore/errands/x/review", <ErrandReviewView {...reviewProps()} />)
    expect(html).toContain("REVIEW BEFORE SUBMISSION")
    expect(html).toContain("Review your errand")
    expect(html).toContain("Prescription collection")
    expect(html).toContain("Collect a prepared prescription")
    expect(html).toContain("12 Admiralty Way")
    expect(html).toContain("14 Admiralty Way")
    expect(html).toContain("1.500 kg")
    expect(html).toContain("Quoted errand fee")
    expect(html).toContain("NGN 700.0000")
    expect(html).toContain("Quoted provider payout")
    expect(html).toContain("NGN 560.0000")
    expect(html).toContain("5.000 km")
    expect(html).toContain("Submit Request")
    expect(html).toContain("/explore/errands/new?draftId=")
    expect(html).not.toContain("$")

    const dialog = render(
      "/explore/errands/x/review",
      <ErrandReviewView {...reviewProps({ confirmOpen: true })} />,
    )
    const dialogHtml = dialog.slice(dialog.indexOf('role="dialog"'))
    expect(dialogHtml).toContain("Submit this errand?")
    expect(dialogHtml).toContain("NGN 700.0000")
    expect(dialogHtml).toContain("NGN 560.0000")
    expect(dialogHtml).toContain("Submit request")
    expect(dialogHtml).toContain("Cancel")
  })

  it("shows quote refusal, submit refusal, non-draft and unavailable states", () => {
    const refused = render(
      "/explore/errands/x/review",
      <ErrandReviewView
        {...reviewProps({
          review: null,
          reviewDenial: DENIALS.CONFIGURATION_MISSING,
        })}
      />,
    )
    expect(refused).toContain("Pricing is not configured")
    expect(refused).toContain("Retry quote")
    expect(refused).not.toContain("Submit Request")

    const submitDenied = render(
      "/explore/errands/x/review",
      <ErrandReviewView
        {...reviewProps({
          confirmOpen: true,
          submitDenial: DENIALS.ACTIVITY_INACTIVE,
        })}
      />,
    )
    const dialog = submitDenied.slice(submitDenied.indexOf('role="dialog"'))
    expect(dialog).toContain("That activity is switched off")
    expect(dialog).toContain("Close")

    const submitted = render(
      "/explore/errands/x/review",
      <ErrandReviewView
        {...reviewProps({
          errand: errandRequest({ status: "SUBMITTED", submittedAt: AT }),
          review: null,
        })}
      />,
    )
    expect(submitted).toContain("already been submitted")
    expect(submitted).toContain("Open tracking")

    const missing = render(
      "/explore/errands/x/review",
      <ErrandReviewView
        {...reviewProps({
          errand: null,
          review: null,
          denial: DENIALS.NOT_FOUND,
        })}
      />,
    )
    expect(missing).toContain("Errand review unavailable")
    expect(missing).toContain("That could not be found")
  })
})

describe("Tracking helpers", () => {
  it("de-duplicates events, detects terminal delivery states and shapes cursor resume", () => {
    const first = trackingEvent()
    const second = trackingEvent({
      id: TRACKING_EVENT_ID_2,
      sequence: 2,
      eventType: "DELIVERY_COMPLETED",
      deliveryStatus: "DELIVERED",
    })
    const appended = appendTrackingEvent([first], first)
    expect(appended).toHaveLength(1)
    const both = appendTrackingEvent(appended, second)
    expect(both).toHaveLength(2)
    expect(both[0]?.id).toBe(TRACKING_EVENT_ID)
    expect(isTerminalTrackingEvent(first)).toBe(false)
    expect(isTerminalTrackingEvent(second)).toBe(true)
    expect(
      isTerminalTrackingEvent(
        trackingEvent({ eventType: "ASSIGNMENT_CANCELLED", deliveryStatus: "CANCELLED" }),
      ),
    ).toBe(true)
    expect(trackingResumeRequest(null)).toEqual({})
    expect(trackingResumeRequest("cursor-event-1")).toEqual({
      query: { cursor: "cursor-event-1" },
      headers: { "Last-Event-ID": "cursor-event-1" },
    })
    expect(canOpenErrandTrackingStream("DRAFT")).toBe(false)
    expect(canOpenErrandTrackingStream("CANCELLED")).toBe(false)
    expect(canOpenErrandTrackingStream("SUBMITTED")).toBe(true)
    expect(canOpenErrandTrackingStream("ASSIGNED")).toBe(true)
    expect(canOpenErrandTrackingStream("IN_PROGRESS")).toBe(true)
    expect(canOpenErrandTrackingStream("DELIVERED")).toBe(true)
  })
})

describe("Active Tracking", () => {
  function trackingProps(overrides: Partial<Parameters<typeof ErrandTrackingView>[0]> = {}) {
    return {
      lifecycle: lifecycle(),
      settlement: null,
      trackingEvents: [],
      streamPhase: "connecting" as const,
      dialog: null,
      cancelReason: "",
      onCancelReasonChange: noop,
      onOpenDialog: noop,
      onCloseDialog: noop,
      onFund: noop,
      onConfirm: noop,
      onCancel: noop,
      ...overrides,
    }
  }

  it("renders tracking landing and empty/denial states", () => {
    const html = render(
      "/explore/errands/tracking",
      <ErrandTrackingLandingView
        errands={[summary(), summary({ id: ERRAND_ID_2, title: "Draft task", status: "DRAFT" })]}
      />,
    )
    expect(html).toContain("ACTIVE TRACKING")
    expect(html).toContain("Track an errand")
    expect(html).toContain("Prescription collection")
    expect(html).toContain(`/explore/errands/${ERRAND_ID}/tracking`)
    expect(html).toContain(`/explore/errands/${ERRAND_ID_2}/review`)

    const empty = render(
      "/explore/errands/tracking",
      <ErrandTrackingLandingView errands={[]} denial={DENIALS.NOT_FOUND} />,
    )
    expect(empty).toContain("No errands to track")
    expect(empty).toContain("That could not be found")
  })

  it("renders server lifecycle, release eligibility, areas and quoted fee without addresses", () => {
    const html = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView {...trackingProps()} />,
    )
    expect(html).toContain("Track your errand")
    expect(html).toContain(`Request ${ERRAND_ID}`)
    expect(html).toContain("Prescription collection")
    expect(html).toContain("Lagos, Lagos")
    expect(html).toContain("1.500 kg")
    expect(html).toContain("5.000 km")
    expect(html).toContain("NGN 700.0000")
    expect(html).toContain("NGN 560.0000")
    expect(html).toContain("Errand submitted to the shared request pool")
    expect(html).toContain("Awaiting completion")
    expect(html).toContain("Connecting to participant-only tracking stream")
    expect(html).toContain("No delivery events have been recorded yet")
    expect(html).toContain("Fund errand")
    expect(html).toContain("Cancel errand")
    expect(html).not.toContain("12 Admiralty Way")
    expect(html).not.toContain("+2348000000001")
    expect(html).not.toContain("$")
  })

  it("renders live tracking events, terminal stream and reconnect states", () => {
    const events = [
      trackingEvent(),
      trackingEvent({
        id: TRACKING_EVENT_ID_2,
        sequence: 2,
        eventType: "STOP_COMPLETED",
        deliveryStatus: "PICKED_UP",
        stopSequence: 1,
      }),
    ]
    const live = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({ status: "IN_PROGRESS" }),
          settlement: settlement(),
          trackingEvents: events,
          streamPhase: "live",
        })}
      />,
    )
    expect(live).toContain("Live updates")
    expect(live).toContain("Connected to the participant-only tracking stream")
    expect(live).toContain("Sequence 1")
    expect(live).toContain("Sequence 2 · Stop 1")
    expect(live).toContain("Delivery status changed")
    expect(live).toContain("Stop completed")
    expect(live).toContain("Assigned")
    expect(live).toContain("Picked up")
    expect(live).toContain("Escrow Held")
    expect(live).toContain("700.0000")
    expect(live).not.toContain("Fund errand")
    expect(live).not.toContain("Confirm completion")
    expect(live).toContain("Cancellation is closed")
    expect(live).not.toContain("Cancel errand")

    const ended = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({
            status: "DELIVERED",
            deliveredAt: AT,
            releaseEligibility: {
              eligible: false,
              reasonCode: "AWAITING_WINDOW",
              autoReleaseAt: AT_2,
            },
          }),
          settlement: settlement(),
          trackingEvents: events,
          streamPhase: "ended",
        })}
      />,
    )
    expect(ended).toContain("Tracking stream ended")
    expect(ended).toContain("Reconnect stream")
    expect(ended).toContain("Awaiting window")
    expect(ended).toContain("Confirm completion")
    expect(ended).toContain("Cancellation is closed")
    expect(ended).not.toContain("Fund errand")

    const errored = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({ status: "ASSIGNED" }),
          trackingEvents: events,
          streamPhase: "error",
          streamDenial: DENIALS.NOT_FOUND,
          onReconnect: noop,
        })}
      />,
    )
    expect(errored).toContain("That could not be found")
    expect(errored).toContain("Tracking stream unavailable")
    expect(errored).toContain("Reconnect stream")
    expect(errored).toContain("Sequence 2 · Stop 1")
  })

  it("shows draft, settlement loading and terminal state presentations", () => {
    const draft = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({
            status: "DRAFT",
            submittedAt: null,
            distanceKm: null,
            quotedFeeAmount: null,
            quotedRiderPayout: null,
            events: [errandEvent({ status: "DRAFT", summary: "Errand draft created" })],
          }),
          streamPhase: "idle",
        })}
      />,
    )
    expect(draft).toContain("Live delivery tracking is not active")
    expect(draft).toContain("Submit the errand to make it available")
    expect(draft).toContain("Review draft")
    expect(draft).toContain("Quote pending")
    expect(draft).toContain("Cancel errand")
    expect(draft).not.toContain("Fund errand")

    const loadingSettlement = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView {...trackingProps({ settlementLoading: true })} />,
    )
    expect(loadingSettlement).toContain("Loading errand settlement")

    const completed = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({
            status: "COMPLETED",
            deliveredAt: AT,
            confirmedAt: AT,
            completedAt: AT,
            releaseEligibility: {
              eligible: true,
              reasonCode: "CONFIRMED",
              autoReleaseAt: null,
            },
          }),
          settlement: settlement({
            escrowState: "released",
            status: "released",
            released: "700.0000",
            held: "0.0000",
            releaseTrigger: "CONFIRMED",
            releasedAt: AT,
          }),
          streamPhase: "idle",
        })}
      />,
    )
    expect(completed).toContain("No requester action is needed for this errand status.")
    expect(completed).toContain("Released")
    expect(completed).not.toContain("Cancel errand")
    expect(completed).not.toContain("Fund errand")
  })

  it("renders accessible fund, confirm and cancel dialogs with server refusal", () => {
    const fund = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          dialog: "fund",
          funding: true,
          fundDenial: DENIALS.INSUFFICIENT_FUNDS,
        })}
      />,
    )
    const fundDialog = fund.slice(fund.indexOf('role="dialog"'))
    expect(fundDialog).toContain('aria-modal="true"')
    expect(fundDialog).toContain("Fund this errand with your Hivorr wallet?")
    expect(fundDialog).toContain("Not enough withdrawable money")
    expect(fundDialog).toContain("Close")

    const confirm = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: lifecycle({ status: "DELIVERED", deliveredAt: AT }),
          settlement: settlement(),
          dialog: "confirm",
        })}
      />,
    )
    const confirmDialog = confirm.slice(confirm.indexOf('role="dialog"'))
    expect(confirmDialog).toContain("Confirm this errand is complete?")
    expect(confirmDialog).toContain("Confirm completion")
    expect(confirmDialog).toContain("cannot be undone")

    const cancel = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          dialog: "cancel",
          cancelReason: "Found another option",
        })}
      />,
    )
    const cancelDialog = cancel.slice(cancel.indexOf('role="dialog"'))
    expect(cancelDialog).toContain("Cancel this errand?")
    expect(cancelDialog).toContain("Reason for cancellation *")
    expect(cancelDialog).toContain("Found another option")
    expect(cancelDialog).toContain("Cancel errand")

    const refused = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          dialog: "cancel",
          cancelDenial: DENIALS.CANCELLATION_NOT_PERMITTED,
        })}
      />,
    )
    const refusedDialog = refused.slice(refused.indexOf('role="dialog"'))
    expect(refusedDialog).toContain("Cancellation is closed")
    expect(refusedDialog).toContain("Close")
    expect(refusedDialog).not.toContain("Reason for cancellation")
  })

  it("shows loading and unavailable tracking states", () => {
    const loading = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: null,
          loading: true,
        })}
      />,
    )
    expect(loading).toContain("Loading errand tracking")

    const missing = render(
      `/explore/errands/${ERRAND_ID}/tracking`,
      <ErrandTrackingView
        {...trackingProps({
          lifecycle: null,
          denial: DENIALS.NOT_FOUND,
        })}
      />,
    )
    expect(missing).toContain("Errand not available")
    expect(missing).toContain("That could not be found")
  })
})

describe("Errand Payments", () => {
  function paymentsProps(overrides: Partial<Parameters<typeof ErrandPaymentsView>[0]> = {}) {
    return {
      kycTier: "tier_1" as const,
      balances: [balance()],
      entries: [statementEntry()],
      accounts: [payoutAccount()],
      hasMore: false,
      onLoadMore: noop,
      ...overrides,
    }
  }

  it("renders orange wallet summary, Errand statement rows and payout accounts", () => {
    const html = render("/explore/errands/payments", <ErrandPaymentsView {...paymentsProps()} />)
    expect(html).toContain("Payments")
    expect(html).toContain("Errand records from your shared Hivorr account.")
    expect(html).toContain("var(--hivorr-gradient-errand)")
    expect(html).toContain("NGN 125000.0000")
    expect(html).toContain("NGN 120000.0000")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("NGN 100000.0000")
    expect(html).toContain("Errand Payment History")
    expect(html).toContain("NGN -700.0000")
    expect(html).toContain("HESC-001")
    expect(html).toContain("GTBank")
    expect(html).toContain("******4182")
    expect(html).toContain("/wallet")
    expect(html).toContain("No saved cards")
    expect(html).not.toContain("VISA")
    expect(html).not.toContain("$")
  })

  it("shows tier-0 notice, empty and denial states", () => {
    const html = render(
      "/explore/errands/payments",
      <ErrandPaymentsView
        {...paymentsProps({
          kycTier: "tier_0",
          balances: [],
          entries: [],
          accounts: [],
          denial: DENIALS.KYC_REQUIRED,
        })}
      />,
    )
    expect(html).toContain("Withdrawals and payout accounts open at tier 1")
    expect(html).toContain("No Errand payment records yet")
    expect(html).toContain("No payout account yet")
    expect(html).toContain("Raise your tier first")
    expect(html).toContain("/verification")
  })
})

describe("Errand Profile", () => {
  it("renders session, activity, lane and payout state without fake edits", () => {
    const html = render(
      "/explore/errands/profile",
      <ErrandProfileView
        session={session()}
        activities={[
          { id: "errands.request", state: "ACTIVE" },
          { id: "market.buy", state: "INACTIVE" },
        ]}
        lanes={[
          lane(),
          lane({ lane: "kyc", state: "SUBMITTED" }),
          lane({ lane: "business", state: "NOT_STARTED" }),
        ]}
        payoutAccounts={[payoutAccount()]}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Profile")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("amara@example.test")
    expect(html).toContain("IDENTITY APPROVED")
    expect(html).toContain("Errand requester")
    expect(html).toContain("Active")
    expect(html).toContain("Inactive")
    expect(html).toContain("Submitted")
    expect(html).toContain("GTBank")
    expect(html).toContain("Sign out")
    expect(html).toContain("/verification")
    expect(html).toContain("/activities")
    expect(html).toContain("/wallet")
    expect(html).not.toContain("Save changes")
    expect(html).not.toContain("Preferences")
  })

  it("shows loading, denial and sign-out refusal states", () => {
    const loading = render(
      "/explore/errands/profile",
      <ErrandProfileView
        session={session()}
        activities={[]}
        lanes={[]}
        payoutAccounts={[]}
        loading
        onSignOut={noop}
      />,
    )
    expect(loading).toContain("Loading activities")
    expect(loading).toContain("Loading verification status")
    expect(loading).toContain("No payout account yet")

    const denied = render(
      "/explore/errands/profile",
      <ErrandProfileView
        session={session()}
        activities={[]}
        lanes={[]}
        payoutAccounts={[]}
        denial={DENIALS.SERVICE_UNAVAILABLE}
        signOutDenial={DENIALS.UNAUTHENTICATED}
        onDismissSignOutDenial={noop}
        onSignOut={noop}
      />,
    )
    expect(denied).toContain("No activity activations loaded")
    expect(denied).toContain("Temporarily unavailable")
    expect(denied).toContain("Your session has ended")
  })
})
