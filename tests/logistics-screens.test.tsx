import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ComponentProps, ReactNode } from "react"

import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { ApiClientError, type SessionResponse } from "../packages/api-client/src/index"
import {
  DENIALS,
  type Assignment,
  type Delivery,
  type EarningsWithdrawalEligibility,
  type LaneStatus,
  type ProofOfDeliveryView,
  type ProviderProfile,
  type RequestPoolPage,
  type RiderEarningsEntry,
  type RiderEarningsView,
  type RiderPerformanceSummary,
  type TrackingEvent,
} from "@hivorr/shared"
import { gradientTokens } from "../packages/design/src/index"
import { apiClient } from "../src/app/client"
import { expectResult } from "../src/app/expect-result"
import { AppProviders, createQueryClient } from "../src/app/providers"
import { LogisticsScreen, LogisticsShell } from "../src/app/shells/logistics-shell"
import {
  LOGISTICS_PERIODS,
  LogisticsAccessNotice,
  LogisticsActiveView,
  LogisticsAnalysisView,
  LogisticsEarningsView,
  LogisticsHistoryView,
  LogisticsOverviewView,
  LogisticsProfileView,
  LogisticsProviderDetailsView,
  LogisticsRequestsView,
  cleanProofEvidence,
  isConfirmationCodeFormat,
  isHttpsUrl,
  logisticsAccessDenials,
  logisticsAccessFrom,
  logisticsPeriodBounds,
  logisticsQueryKey,
  nextDeliveryAction,
  nextIdempotencyKey,
  openSignedProof,
  riderEarningsNextCursor,
  uploadProofOfDeliveryFile,
  validateProofFiles,
  type LogisticsActivityEntry,
  type LogisticsPayoutAccount,
} from "../src/features/logistics"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a201"
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e201"
const CONTEXT_ID = "01900000-0000-7000-8000-00000000d201"
const STOP_ONE_ID = "01900000-0000-7000-8000-00000000e202"
const STOP_TWO_ID = "01900000-0000-7000-8000-00000000e203"
const LEG_ID = "01900000-0000-7000-8000-00000000e204"
const EVIDENCE_ID = "01900000-0000-7000-8000-00000000f201"
const POOL_ID = "01900000-0000-7000-8000-00000000c201"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000181"
const AT = "2026-12-23T10:00:00.000Z"
const SHA = "a".repeat(64)
const POD_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="

const LOGISTICS_CAPABILITIES: SessionResponse["capabilities"] = [
  "session.read",
  "profile.read.self",
  "logistics.pool.browse",
  "logistics.assignment.accept",
  "logistics.delivery.progress",
  "logistics.delivery.complete",
  "logistics.earnings.receive",
]

function session(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    sessionId: "session-1",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "rider@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-24T10:00:00.000Z",
    idleExpiresAt: "2026-12-23T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "rider@example.test",
      displayName: "Kemi Adisa",
      status: "active",
    },
    activities: [{ id: "logistics.provide", state: "ACTIVE" }],
    capabilities: LOGISTICS_CAPABILITIES,
    kycTier: "tier_1",
    ...overrides,
  }
}

function lane(laneName: LaneStatus["lane"], overrides: Partial<LaneStatus> = {}): LaneStatus {
  return {
    lane: laneName,
    state: "APPROVED",
    reasonCode: null,
    hasActiveSubmission: true,
    updatedAt: AT,
    ...overrides,
  }
}

function payoutAccount(overrides: Partial<LogisticsPayoutAccount> = {}): LogisticsPayoutAccount {
  return {
    id: PAYOUT_ACCOUNT_ID,
    bankCode: "044",
    bankName: "Access Bank",
    accountName: "Kemi Adisa",
    accountNumberMasked: "******4321",
    state: "verified",
    boundAt: AT,
    createdAt: AT,
    ...overrides,
  }
}

function providerProfile(overrides: Partial<ProviderProfile> = {}): ProviderProfile {
  return {
    id: "01900000-0000-7000-8000-000000000901",
    accountId: ACCOUNT_ID,
    displayName: "Kemi Adisa",
    serviceAreaText: "Lagos · 30 km radius",
    transportType: "CAR",
    availability: "AVAILABLE",
    active: true,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    id: ASSIGNMENT_ID,
    contextType: "order",
    contextId: CONTEXT_ID,
    providerAccountId: ACCOUNT_ID,
    status: "ACCEPTED",
    offeredAt: AT,
    acceptedAt: AT,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    expiresAt: AT,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function poolPage(overrides: Partial<RequestPoolPage> = {}): RequestPoolPage {
  return {
    data: [
      {
        id: POOL_ID,
        kind: "delivery",
        pickupArea: "Lekki Phase 1",
        dropoffArea: "Victoria Island",
        itemSummary: "Small fashion parcel",
        weightKg: "1.250",
        distanceKm: "8.4",
        quotedDeliveryFee: "3600.0000",
        quotedRiderPayout: "2800.0000",
        currency: "NGN",
        expiresAt: null,
        createdAt: AT,
      },
    ],
    page: { hasMore: false, nextCursor: null },
    ...overrides,
  }
}

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    id: DELIVERY_ID,
    assignmentId: ASSIGNMENT_ID,
    contextType: "order",
    contextId: CONTEXT_ID,
    status: "ARRIVED",
    stops: [
      {
        id: STOP_ONE_ID,
        deliveryId: DELIVERY_ID,
        sequence: 1,
        label: "Lagos Storefront",
        status: "COMPLETED",
        completedAt: AT,
      },
      {
        id: STOP_TWO_ID,
        deliveryId: DELIVERY_ID,
        sequence: 2,
        label: "Victoria Island",
        status: "COMPLETED",
        completedAt: AT,
      },
    ],
    legs: [
      {
        id: LEG_ID,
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
    id: "01900000-0000-7000-8000-00000000b201",
    contextType: "order",
    contextId: CONTEXT_ID,
    deliveryId: DELIVERY_ID,
    sequence: 1,
    eventType: "DELIVERY_STATUS_CHANGED",
    deliveryStatus: "ASSIGNED",
    stopSequence: null,
    occurredAt: AT,
    ...overrides,
  }
}

function proofView(scanState: ProofOfDeliveryView["evidence"][number]["scanState"] = "CLEAN") {
  return {
    deliveryId: DELIVERY_ID,
    note: null,
    evidence: [
      {
        evidenceId: EVIDENCE_ID,
        contentType: "image/jpeg" as const,
        sizeBytes: 2048,
        sha256: SHA,
        scanState,
      },
    ],
    recordedAt: null,
  } satisfies ProofOfDeliveryView
}

function earningsEntry(overrides: Partial<RiderEarningsEntry> = {}): RiderEarningsEntry {
  return {
    settlementId: "01900000-0000-7000-8000-000000000171",
    activityId: "market.buy",
    activityRef: CONTEXT_ID,
    ledgerEntryId: "01900000-0000-7000-8000-000000000172",
    currency: "NGN",
    deliveryFee: "3600.0000",
    riderShareBps: 8000,
    riderPayout: "2880.0000",
    platformDeliveryMargin: "720.0000",
    releaseTrigger: "CONFIRMED",
    releasedAt: AT,
    ...overrides,
  }
}

function earnings(overrides: Partial<RiderEarningsView> = {}): RiderEarningsView {
  return {
    summary: { currency: "NGN", gross: "3600.0000", fee: "720.0000", net: "2880.0000" },
    entries: [earningsEntry()],
    ...overrides,
  }
}

function eligibility(
  overrides: Partial<EarningsWithdrawalEligibility> = {},
): EarningsWithdrawalEligibility {
  return {
    role: "rider",
    eligible: true,
    tier: "tier_1",
    accountActive: true,
    activityActive: true,
    identityApproved: true,
    laneApproved: true,
    payoutDestinationVerified: true,
    payoutAccountRequired: false,
    financialHold: false,
    withdrawableBalance: "2880.0000",
    withdrawalLimitConfigured: true,
    reasons: [],
    ...overrides,
  }
}

function performance(overrides: Partial<RiderPerformanceSummary> = {}): RiderPerformanceSummary {
  return {
    riderAccountId: ACCOUNT_ID,
    from: "2026-11-23T10:00:00.000Z",
    to: AT,
    currency: "NGN",
    completedDeliveries: 3,
    onTimeDeliveries: 2,
    onTimeRate: 0.6667,
    ratingCount: 4,
    ratingAverage: 4.75,
    totalEarnings: "8640.0000",
    deliveries: [
      {
        deliveryId: DELIVERY_ID,
        contextType: "order",
        contextId: CONTEXT_ID,
        acceptedAt: AT,
        completedAt: AT,
        onTime: true,
      },
    ],
    nextCursor: null,
    ...overrides,
  }
}

function approvedAccess(overrides: Parameters<typeof logisticsAccessFrom>[0] | null = null) {
  return logisticsAccessFrom(
    overrides ?? session(),
    [lane("identity"), lane("logistics")],
    [payoutAccount()],
  )
}

function render(pathname: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={pathname}>{element}</StaticRouter>)
}

function noop() {
  return undefined
}

function fakeFile(type: string, size: number): File {
  return { name: "photo", type, size } as unknown as File
}

function uploadableFile(type: string, bytes: readonly number[]): File {
  const body = new Uint8Array(bytes)
  return {
    name: "photo.jpg",
    type,
    size: body.length,
    arrayBuffer: async () => body.buffer,
  } as unknown as File
}

describe("Logistics token discipline, no client calculation and prototype protection", () => {
  const root = path.resolve("src/features/logistics")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  function readFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) return readFiles(full)
      return /\.(?:ts|tsx)$/.test(entry.name) ? [full] : []
    })
  }
  const files = [
    ...readFiles(root).map((file) => ({
      name: path.relative(root, file),
      source: readFileSync(file, "utf8"),
    })),
    {
      name: "logistics-shell.tsx",
      source: readFileSync(path.resolve("src/app/shells/logistics-shell.tsx"), "utf8"),
    },
  ]

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(12)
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

  it("contains no client financial, distance, payout or ranking calculation", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
      expect(code, file.name).not.toMatch(
        /\.toLocaleString\(|\.toFixed\(|\bMath\.(?:round|floor|ceil|abs|pow)\(|\bBigInt\(/,
      )
    }
    const featureSource = files
      .filter((file) => file.name !== "logistics-shell.tsx")
      .map((file) => file.source)
      .join("\n")
    expect(featureSource).not.toMatch(
      /\+[a-zA-Z]*(Amount|Fee|Net|Payout|Price|Balance|Distance|Weight)\b/,
    )
  })

  it("exposes the prototype Logistics gradient through the additive token only", () => {
    expect(gradientTokens.logistics).toBe("var(--hivorr-gradient-logistics)")
    expect(theme).toContain("--hivorr-gradient-logistics: linear-gradient(")
    expect(theme).toContain("#0f5f5a 0%")
    expect(theme).toContain("#0f766e 52%")
    expect(theme).toContain("#16a34a 100%")
    expect(gradientTokens.offer).toBe("var(--hivorr-gradient-offer)")
    expect(gradientTokens.seller).toBe("var(--hivorr-gradient-seller)")
    expect(gradientTokens.buy).toBe("var(--hivorr-gradient-buy)")
    expect(gradientTokens.errand).toBe("var(--hivorr-gradient-errand)")
  })

  it("treats an API error envelope as a refusal", () => {
    expect(() =>
      expectResult({
        error: { code: "ACTIVITY_INACTIVE", message: "Activate Provide logistics." },
      }),
    ).toThrowError(ApiClientError)
  })
})

describe("Logistics shell and routes", () => {
  it("renders the prototype Logistics navigation, badge and session identity", () => {
    const html = render(
      "/earn/logistics",
      <LogisticsShell active="logistics-home" session={session()}>
        <p>Logistics content</p>
      </LogisticsShell>,
    )
    for (const label of [
      "Overview",
      "Available Requests",
      "Active Assignments",
      "Delivery History",
      "Earnings",
      "Analysis",
      "Profile",
      "Provider Details",
    ]) {
      expect(html).toContain(label)
    }
    expect(html).toContain("Logistics Provider")
    expect(html).toContain("Kemi Adisa")
    expect(html).toContain("Logistics content")
    expect(html).toContain("/earn/logistics/requests")
    expect(html).toContain("/earn/logistics/active")
    expect(html).toContain("/earn/logistics/history")
    expect(html).toContain("/earn/logistics/earnings")
    expect(html).toContain("/earn/logistics/analysis")
    expect(html).toContain("/earn/logistics/profile")
    expect(html).toContain("/earn/logistics/provider")
    expect(html).toContain("/activities")
    expect(html).toContain("/messages")
    expect(html).toContain('aria-current="page"')
  })

  it("registers all nine Logistics screens in the route table", () => {
    const source = readFileSync(path.resolve("src/app/routes.tsx"), "utf8")
    for (const name of [
      "LogisticsOverviewScreen",
      "LogisticsRequestsScreen",
      "LogisticsActiveScreen",
      "LogisticsHistoryScreen",
      "LogisticsEarningsScreen",
      "LogisticsAnalysisScreen",
      "LogisticsProfileScreen",
      "LogisticsProviderDetailsScreen",
      "LogisticsDeliveryDetailScreen",
    ]) {
      expect(source).toContain(name)
    }
  })

  it("keeps the shell visible while the session is loading", () => {
    const queryClient = createQueryClient()
    const html = render(
      "/earn/logistics",
      <AppProviders
        client={{ session: () => new Promise<SessionResponse>(() => undefined) }}
        queryClient={queryClient}
      >
        <LogisticsScreen active="logistics-home">
          {() => <p>Private logistics workspace</p>}
        </LogisticsScreen>
      </AppProviders>,
    )
    expect(html).toContain("Loading your Logistics provider workspace")
    expect(html).toContain("Logistics Provider")
    expect(html).not.toContain("Private logistics workspace")
  })
})

describe("Logistics access helpers and denial gates", () => {
  it("allows only approved, active, KYC tier 1+ providers with verified payout for dispatch", () => {
    const approved = approvedAccess()
    expect(approved).toMatchObject({
      activityActive: true,
      identityApproved: true,
      logisticsApproved: true,
      kycEligible: true,
      hasVerifiedPayout: true,
      canAccept: true,
      canProgress: true,
      canComplete: true,
      canEarnings: true,
    })
    expect(logisticsAccessDenials(approved)).toEqual([])

    const unapproved = logisticsAccessFrom(
      session({ activities: [{ id: "logistics.provide", state: "ACTIVE" }], kycTier: "tier_0" }),
      [lane("identity", { state: "SUBMITTED" }), lane("logistics", { state: "SUBMITTED" })],
      [],
    )
    expect(unapproved.canAccept).toBe(false)
    const denials = logisticsAccessDenials(unapproved)
    expect(denials.map((entry) => entry.title)).toEqual(
      expect.arrayContaining([
        "Verification needed first",
        "Raise your tier first",
        "No payout account yet",
      ]),
    )

    const inactive = logisticsAccessFrom(
      session({ activities: [{ id: "logistics.provide", state: "INACTIVE" }] }),
      [lane("identity"), lane("logistics")],
      [payoutAccount()],
    )
    expect(inactive.canAccept).toBe(false)
    expect(inactive.canContinueObligations).toBe(true)
    expect(inactive.canProgress).toBe(true)
    expect(logisticsAccessDenials(inactive)[0]?.title).toContain("not active")
  })

  it("renders explicit denial reasons without dispatch data", () => {
    const unapproved = logisticsAccessFrom(
      session({ kycTier: "tier_0" }),
      [lane("identity", { state: "SUBMITTED" }), lane("logistics")],
      [],
    )
    const html = render(
      "/earn/logistics/requests",
      <LogisticsAccessNotice access={unapproved} purpose="requests" />,
    )
    expect(html).toContain("Provider access")
    expect(html).toContain("Verification needed first")
    expect(html).toContain("Raise your tier first")
    expect(html).toContain("No payout account yet")
    expect(html).toContain("Identity lane")
    expect(html).toContain("Payout destination")
  })
})

describe("Logistics Overview", () => {
  it("renders server values and active delivery for an approved provider", () => {
    const html = render(
      "/earn/logistics",
      <LogisticsOverviewView
        session={session()}
        access={approvedAccess()}
        providerProfile={providerProfile()}
        pool={poolPage()}
        assignments={[assignment()]}
        earnings={earnings()}
        performance={performance()}
        activeDelivery={delivery()}
      />,
    )
    expect(html).toContain("I WANT TO PROVIDE LOGISTICS")
    expect(html).toContain("Kemi Adisa")
    expect(html).toContain("Lagos · 30 km radius")
    expect(html).toContain("NGN 2880.0000")
    expect(html).toContain("4.75")
    expect(html).toContain("NGN 2800.0000")
    expect(html).toContain("Lekki Phase 1")
    expect(html).toContain("Victoria Island")
    expect(html).toContain("Active delivery")
    expect(html).toContain("Delivery Arrived")
    expect(html).toContain("Open active assignments")
  })

  it("hides dispatch details from an unapproved provider and shows explicit reasons", () => {
    const unapproved = logisticsAccessFrom(
      session({ kycTier: "tier_0" }),
      [lane("identity", { state: "SUBMITTED" }), lane("logistics")],
      [],
    )
    const html = render(
      "/earn/logistics",
      <LogisticsOverviewView
        session={session()}
        access={unapproved}
        providerProfile={null}
        pool={poolPage()}
        assignments={[assignment()]}
      />,
    )
    expect(html).toContain("Provider access")
    expect(html).toContain("Raise your tier first")
    expect(html).toContain("Active delivery details stay hidden")
    expect(html).toContain("Request details are hidden")
    expect(html).not.toContain("Lekki Phase 1")
    expect(html).not.toContain("NGN 2800.0000")
    expect(html).not.toContain("Open active assignments")
  })

  it("renders loading and empty states explicitly", () => {
    const html = render(
      "/earn/logistics",
      <LogisticsOverviewView
        session={session()}
        access={approvedAccess()}
        providerProfile={null}
        pool={poolPage({ data: [] })}
        assignments={[]}
        poolLoading={false}
        assignmentsLoading={false}
      />,
    )
    expect(html).toContain("No active delivery")
    expect(html).toContain("No matching requests right now")
  })
})

describe("Logistics Available Requests", () => {
  it("renders pool items verbatim and accepts only an addressed dispatch offer", () => {
    const html = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={poolPage().data}
        offeredAssignments={[assignment({ status: "OFFERED", contextId: POOL_ID })]}
        kind=""
        hasMore={false}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(html).toContain("Available requests")
    expect(html).toContain("PRODUCT DELIVERY")
    expect(html).toContain("Small fashion parcel")
    expect(html).toContain("Lekki Phase 1")
    expect(html).toContain("Victoria Island")
    expect(html).toContain("NGN 2800.0000")
    expect(html).toContain("8.4 km")
    expect(html).toContain("1.250 kg")
    expect(html).toContain("Accept request")
    expect(html).toContain("All requests")
    expect(html).toContain("Errands")
    expect(html).toContain("Deliveries")
  })

  it("shows no accept control without an offer or for an offer addressed to another request", () => {
    const mismatched = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={poolPage().data}
        offeredAssignments={[
          assignment({
            status: "OFFERED",
            contextId: "01900000-0000-7000-8000-00000000d999",
          }),
        ]}
        kind=""
        hasMore={false}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(mismatched).toContain("Small fashion parcel")
    expect(mismatched).toContain("Awaiting a dispatch offer for this request")
    expect(mismatched).not.toContain("Accept request")

    const noOffer = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={poolPage().data}
        offeredAssignments={[]}
        kind=""
        hasMore={false}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(noOffer).toContain("Awaiting a dispatch offer for this request")
    expect(noOffer).not.toContain("Accept request")

    const deniedAccess = logisticsAccessFrom(session(), [lane("identity"), lane("logistics")], [])
    const denied = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={deniedAccess}
        poolItems={poolPage().data}
        offeredAssignments={[assignment({ status: "OFFERED" })]}
        kind=""
        hasMore={false}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(denied).toContain("Dispatch details are hidden")
    expect(denied).toContain("No payout account yet")
    expect(denied).not.toContain("Small fashion parcel")
    expect(denied).not.toContain("Accept request")
  })

  it("renders empty state, load more and accept refusal copy", () => {
    const html = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={[]}
        offeredAssignments={[]}
        kind="errand"
        hasMore={false}
        acceptDenial={DENIALS.ASSIGNMENT_ALREADY_ACCEPTED}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(html).toContain("No matching requests right now")
    expect(html).toContain("Someone accepted it first")
  })
})

describe("Logistics Active Assignments and proof of delivery", () => {
  function activeProps(
    overrides: Partial<ComponentProps<typeof LogisticsActiveView>> = {},
  ): ComponentProps<typeof LogisticsActiveView> {
    return {
      session: session(),
      access: approvedAccess(),
      assignments: [assignment()],
      selectedAssignmentId: ASSIGNMENT_ID,
      onSelectAssignment: noop,
      delivery: delivery(),
      events: [trackingEvent()],
      proofView: proofView("CLEAN"),
      completionOpen: false,
      confirmationCode: "",
      proofNote: "",
      onDismissActionDenial: noop,
      onDismissUploadDenial: noop,
      onNextAction: noop,
      onRefreshProof: noop,
      onUploadFiles: noop,
      onOpenSignedProof: noop,
      onOpenCompletion: noop,
      onCloseCompletion: noop,
      onConfirmationCodeChange: noop,
      onProofNoteChange: noop,
      onConfirmComplete: noop,
      ...overrides,
    }
  }

  it("renders progression, stops, events and CLEAN proof controls", () => {
    const html = render("/earn/logistics/active", <LogisticsActiveView {...activeProps()} />)
    expect(html).toContain("Order · 01900000-0000-7000-8000-00000000d201")
    expect(html).toContain("Delivery progression")
    expect(html).toContain("Ordered stops and legs")
    expect(html).toContain("Lagos Storefront")
    expect(html).toContain("Victoria Island")
    expect(html).toContain("Status-event tracking")
    expect(html).toContain("no GPS, coordinates")
    expect(html).toContain("Proof of delivery")
    expect(html).toContain("CLEAN")
    expect(html).toContain("Open signed proof")
    expect(html).toContain("Complete delivery")
    expect(html).toContain("Review completion")
  })

  it("shows pending/infected proof states explicitly and blocks completion without CLEAN photos", () => {
    const pending = render(
      "/earn/logistics/active",
      <LogisticsActiveView {...activeProps({ proofView: proofView("PENDING") })} />,
    )
    expect(pending).toContain("Pending")
    expect(pending).toContain("Awaiting malware scan")
    expect(pending).not.toContain("Open signed proof")

    const infected = render(
      "/earn/logistics/active",
      <LogisticsActiveView {...activeProps({ proofView: proofView("INFECTED") })} />,
    )
    expect(infected).toContain("Infected")
    expect(infected).toContain("not available for completion")
    expect(infected).toContain("At least one CLEAN JPEG or PNG proof photo is required")
  })

  it("renders failed uploads without consuming a photo slot", () => {
    const failedEvidence = Array.from({ length: 5 }, (_, index) => ({
      evidenceId: `01900000-0000-7000-8000-00000000f3${String(index).padStart(2, "0")}`,
      contentType: "image/jpeg" as const,
      sizeBytes: 2048,
      sha256: SHA,
      scanState: "FAILED" as const,
    }))
    const html = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          proofView: {
            deliveryId: DELIVERY_ID,
            note: null,
            evidence: failedEvidence,
            recordedAt: null,
          },
        })}
      />,
    )
    const input =
      html.match(/<input[^>]*aria-label="Upload proof-of-delivery photos"[^>]*>/)?.[0] ?? ""
    expect(input).not.toContain("disabled")
    expect(html).toContain(
      "Failed or infected uploads stay recorded but do not consume a photo slot",
    )

    const exhaustedEvidence = Array.from({ length: 15 }, (_, index) => ({
      evidenceId: `01900000-0000-7000-8000-00000000f4${String(index).padStart(2, "0")}`,
      contentType: "image/jpeg" as const,
      sizeBytes: 2048,
      sha256: SHA,
      scanState: "FAILED" as const,
    }))
    const exhausted = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          proofView: {
            deliveryId: DELIVERY_ID,
            note: null,
            evidence: exhaustedEvidence,
            recordedAt: null,
          },
        })}
      />,
    )
    const exhaustedInput =
      exhausted.match(/<input[^>]*aria-label="Upload proof-of-delivery photos"[^>]*>/)?.[0] ?? ""
    expect(exhaustedInput).toContain("disabled")
    expect(exhausted).toContain("lifetime limit of 15 upload attempts")

    const retryEvidence = [
      ...Array.from({ length: 5 }, (_, index) => ({
        evidenceId: `01900000-0000-7000-8000-00000000f5${String(index).padStart(2, "0")}`,
        contentType: "image/jpeg" as const,
        sizeBytes: 2048,
        sha256: SHA,
        scanState: "FAILED" as const,
      })),
      {
        evidenceId: "01900000-0000-7000-8000-00000000f5ff",
        contentType: "image/png" as const,
        sizeBytes: 2048,
        sha256: SHA,
        scanState: "CLEAN" as const,
      },
    ]
    const retryView = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          proofView: {
            deliveryId: DELIVERY_ID,
            note: null,
            evidence: retryEvidence,
            recordedAt: null,
          },
        })}
      />,
    )
    expect(retryView).toContain("Open signed proof")
    expect(retryView).toContain("Review completion")
    const retryInput =
      retryView.match(/<input[^>]*aria-label="Upload proof-of-delivery photos"[^>]*>/)?.[0] ?? ""
    expect(retryInput).not.toContain("disabled")
  })

  it("renders accessible completion dialog with confirmation code and refusal", () => {
    const html = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          completionOpen: true,
          confirmationCode: "123456",
          proofNote: "Handed over",
          completionDenial: DENIALS.VALIDATION_FAILED,
        })}
      />,
    )
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain("Recipient confirmation code *")
    expect(html).toContain("123456")
    expect(html).toContain("Proof note (optional)")
    expect(html).toContain("Complete delivery")
    expect(html).toContain("Check the details")
  })

  it("shows G0-09 continuation for inactive activity and hides details for unapproved lanes", () => {
    const inactive = logisticsAccessFrom(
      session({ activities: [{ id: "logistics.provide", state: "INACTIVE" }] }),
      [lane("identity"), lane("logistics")],
      [payoutAccount()],
    )
    const continued = render(
      "/earn/logistics/active",
      <LogisticsActiveView {...activeProps({ access: inactive })} />,
    )
    expect(continued).toContain("existing obligations stay available")
    expect(continued).toContain("Order · 01900000-0000-7000-8000-00000000d201")
    expect(continued).toContain("Complete delivery")

    const unverified = logisticsAccessFrom(
      session(),
      [lane("identity", { state: "SUBMITTED" }), lane("logistics", { state: "SUBMITTED" })],
      [payoutAccount()],
    )
    const hidden = render(
      "/earn/logistics/active",
      <LogisticsActiveView {...activeProps({ access: unverified })} />,
    )
    expect(hidden).toContain("Active assignments are hidden")
    expect(hidden).not.toContain("Lagos Storefront")
    expect(hidden).not.toContain("Open signed proof")
  })

  it("maps server delivery states to the next rider action", () => {
    expect(nextDeliveryAction(delivery({ status: "ASSIGNED", stops: [] as never }))).toMatchObject({
      kind: "progress",
      action: "PICK_UP",
    })
    expect(
      nextDeliveryAction(
        delivery({
          status: "PICKED_UP",
          stops: [
            { ...delivery().stops[0]!, status: "ARRIVED", completedAt: null },
            { ...delivery().stops[1]!, status: "PENDING", completedAt: null },
          ],
        }),
      ),
    ).toMatchObject({ kind: "complete_stop", stopId: STOP_ONE_ID })
    expect(
      nextDeliveryAction(
        delivery({
          status: "PICKED_UP",
          stops: [
            { ...delivery().stops[0]!, status: "COMPLETED", completedAt: AT },
            { ...delivery().stops[1]!, status: "PENDING", completedAt: null },
          ],
        }),
      ),
    ).toMatchObject({ kind: "progress", action: "START_TRANSIT" })
    expect(
      nextDeliveryAction(
        delivery({
          status: "IN_TRANSIT",
          stops: [
            { ...delivery().stops[0]!, status: "COMPLETED", completedAt: AT },
            { ...delivery().stops[1]!, status: "PENDING", completedAt: null },
          ],
        }),
      ),
    ).toMatchObject({
      kind: "progress",
      action: "ARRIVE",
      stopId: STOP_TWO_ID,
    })
    expect(nextDeliveryAction(delivery({ status: "ARRIVED" }))).toMatchObject({
      kind: "complete_delivery",
    })
    expect(nextDeliveryAction(delivery({ status: "DELIVERED" }))).toMatchObject({ kind: "none" })
  })
  it("renders explicit server error states for requests, active delivery and earnings", () => {
    const requestsPoolError = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={[]}
        offeredAssignments={[]}
        kind=""
        hasMore={false}
        poolDenial={DENIALS.PROVIDER_ERROR}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(requestsPoolError).toContain(DENIALS.PROVIDER_ERROR.title)

    const requestsAssignmentsError = render(
      "/earn/logistics/requests",
      <LogisticsRequestsView
        session={session()}
        access={approvedAccess()}
        poolItems={[]}
        offeredAssignments={[]}
        kind=""
        hasMore={false}
        assignmentsDenial={DENIALS.CONFLICT}
        onKindChange={noop}
        onLoadMore={noop}
        onAccept={noop}
        onDismissDenial={noop}
      />,
    )
    expect(requestsAssignmentsError).toContain(DENIALS.CONFLICT.title)

    const activeAssignmentsError = render(
      "/earn/logistics/active",
      <LogisticsActiveView {...activeProps({ assignmentsDenial: DENIALS.PROVIDER_ERROR })} />,
    )
    expect(activeAssignmentsError).toContain(DENIALS.PROVIDER_ERROR.title)

    const activeDeliveryError = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          deliveryDenial: DENIALS.CONFLICT,
          proofDenial: DENIALS.RATE_LIMITED,
          eventsDenial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(activeDeliveryError).toContain(DENIALS.CONFLICT.title)

    const activeProofAndEventsError = render(
      "/earn/logistics/active",
      <LogisticsActiveView
        {...activeProps({
          proofDenial: DENIALS.RATE_LIMITED,
          eventsDenial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(activeProofAndEventsError).toContain(DENIALS.RATE_LIMITED.title)
    expect(activeProofAndEventsError).toContain(DENIALS.SERVICE_UNAVAILABLE.title)
  })
})

describe("Logistics Delivery History", () => {
  it("renders completed/cancelled history with released server payout and explicit empty state", () => {
    const html = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={approvedAccess()}
        assignments={[
          assignment({ status: "COMPLETED", completedAt: AT }),
          assignment({
            id: "01900000-0000-7000-8000-00000000a202",
            contextId: "01900000-0000-7000-8000-00000000d202",
            status: "CANCELLED",
            cancelledAt: AT,
          }),
        ]}
        earningsEntries={[earningsEntry()]}
      />,
    )
    expect(html).toContain("Delivery history")
    expect(html).toContain("COMPLETED")
    expect(html).toContain("CANCELLED")
    expect(html).toContain("NGN 2880.0000")
    expect(html).toContain("No payout")
    expect(html).toContain(`/earn/logistics/history/${ASSIGNMENT_ID}`)
    expect(html).toContain("View details")

    const expired = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={approvedAccess()}
        assignments={[
          assignment({
            id: "01900000-0000-7000-8000-00000000a203",
            status: "EXPIRED",
            acceptedAt: null,
            startedAt: null,
            completedAt: null,
            cancelledAt: null,
          }),
        ]}
        earningsEntries={[]}
      />,
    )
    expect(expired).toContain("EXPIRED")
    expect(expired).not.toContain("/earn/logistics/history/")

    const empty = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={approvedAccess()}
        assignments={[]}
        earningsEntries={[]}
      />,
    )
    expect(empty).toContain("No completed or cancelled assignments yet")

    const hidden = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={logisticsAccessFrom(
          session(),
          [lane("identity", { state: "SUBMITTED" }), lane("logistics", { state: "SUBMITTED" })],
          [],
        )}
        assignments={[assignment({ status: "COMPLETED", completedAt: AT })]}
        earningsEntries={[]}
      />,
    )
    expect(hidden).toContain("History is hidden")
    expect(hidden).not.toContain("COMPLETED")

    const inactive = logisticsAccessFrom(
      session({ activities: [{ id: "logistics.provide", state: "INACTIVE" }] }),
      [lane("identity"), lane("logistics")],
      [payoutAccount()],
    )
    expect(inactive.canAccept).toBe(false)
    expect(inactive.canContinueObligations).toBe(true)
    const continued = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={inactive}
        assignments={[assignment({ status: "COMPLETED", completedAt: AT })]}
        earningsEntries={[earningsEntry()]}
        assignmentsHasMore
        onLoadMoreAssignments={noop}
        earningsHasMore
        onLoadMoreEarnings={noop}
      />,
    )
    expect(continued).not.toContain("History is hidden")
    expect(continued).toContain("COMPLETED")
    expect(continued).toContain("NGN 2880.0000")
    expect(continued).toContain("Load more history")
    expect(continued).toContain("Load more released payouts")

    const pendingPayout = render(
      "/earn/logistics/history",
      <LogisticsHistoryView
        session={session()}
        access={inactive}
        assignments={[
          assignment({
            status: "COMPLETED",
            contextId: "01900000-0000-7000-8000-00000000d999",
            completedAt: AT,
          }),
        ]}
        earningsEntries={[]}
        earningsHasMore
        onLoadMoreEarnings={noop}
      />,
    )
    expect(pendingPayout).toContain("Payout not loaded yet — load more payouts")
    expect(pendingPayout).not.toContain("No released payout yet")
  })
})

describe("Logistics Earnings and Analysis", () => {
  function earningsProps(
    overrides: Partial<ComponentProps<typeof LogisticsEarningsView>> = {},
  ): ComponentProps<typeof LogisticsEarningsView> {
    return {
      session: session(),
      access: approvedAccess(),
      earnings: earnings(),
      eligibility: eligibility(),
      balances: [
        {
          currency: "NGN",
          total: "2880.0000",
          available: "2880.0000",
          pending: "0.0000",
          withdrawable: "2880.0000",
        },
      ],
      accounts: [payoutAccount()],
      hasMore: false,
      withdrawOpen: false,
      payoutAccountId: PAYOUT_ACCOUNT_ID,
      amount: "",
      onLoadMore: noop,
      onPayoutAccountChange: noop,
      onAmountChange: noop,
      onOpenWithdraw: noop,
      onCloseWithdraw: noop,
      onConfirmWithdraw: noop,
      ...overrides,
    }
  }

  it("renders rider earnings verbatim and a server-reasoned tier_0 denial state", () => {
    const html = render("/earn/logistics/earnings", <LogisticsEarningsView {...earningsProps()} />)
    expect(html).toContain("Earnings &amp; payouts")
    expect(html).toContain("Gross earnings (latest page)")
    expect(html).toContain("Platform fee (latest page)")
    expect(html).toContain("Net ledger-reconciled payout (latest page)")
    expect(html.match(/Server summary for newest earnings page/g) ?? []).toHaveLength(3)
    expect(html).not.toContain("Server-released split gross")
    expect(html).not.toContain("Server-returned delivery margin")
    expect(html).not.toContain("Server-returned rider payout")
    expect(html).toContain("NGN 3600.0000")
    expect(html).toContain("NGN 720.0000")
    expect(html).toContain("NGN 2880.0000")
    expect(html).toContain("Withdraw rider earnings")
    expect(html).toContain("ELIGIBLE TO WITHDRAW")

    const tierZero = render(
      "/earn/logistics/earnings",
      <LogisticsEarningsView
        {...earningsProps({
          access: logisticsAccessFrom(
            session({ kycTier: "tier_0" }),
            [lane("identity"), lane("logistics")],
            [payoutAccount()],
          ),
          eligibility: eligibility({
            eligible: false,
            tier: "tier_0",
            payoutDestinationVerified: false,
            payoutAccountRequired: true,
            reasons: ["KYC_REQUIRED", "PAYOUT_ACCOUNT_REQUIRED"],
          }),
        })}
      />,
    )
    expect(tierZero).toContain("WITHDRAWAL NOT AVAILABLE")
    expect(tierZero).toContain("Raise your identity tier first")
    expect(tierZero).toContain("Add a verified payout account")
    expect(tierZero).toContain("Tier 0 cannot withdraw rider earnings")
  })

  it("renders a partial-refund outcome entry without a rider share rate", () => {
    const html = render(
      "/earn/logistics/earnings",
      <LogisticsEarningsView
        {...earningsProps({
          earnings: earnings({
            summary: {
              currency: "NGN",
              gross: "5000.0000",
              fee: "1000.0000",
              net: "4000.0000",
            },
            entries: [
              earningsEntry({
                deliveryFee: "5000.0000",
                riderShareBps: null,
                riderPayout: "4000.0000",
                platformDeliveryMargin: "1000.0000",
                releaseTrigger: "DUAL_CONTROL_OUTCOME",
              }),
            ],
          }),
        })}
      />,
    )
    expect(html).toContain("partial refund outcome (no rate applied)")
    expect(html).not.toContain("null bps")
  })

  it("renders the withdrawal dialog with idempotent server-authority copy", () => {
    const html = render(
      "/earn/logistics/earnings",
      <LogisticsEarningsView
        {...earningsProps({
          withdrawOpen: true,
          amount: "2880.0000",
        })}
      />,
    )
    expect(html).toContain("Withdraw rider earnings?")
    expect(html).toContain("Amount (NGN) *")
    expect(html).toContain("Payout account *")
    expect(html).toContain("Idempotency-Key")

    const denied = render(
      "/earn/logistics/earnings",
      <LogisticsEarningsView
        {...earningsProps({
          withdrawOpen: true,
          amount: "2880.0000",
          withdrawDenial: DENIALS.INSUFFICIENT_FUNDS,
        })}
      />,
    )
    expect(denied).toContain("Not enough withdrawable money")
  })

  it("renders server performance values, period tabs and breakdown verbatim", () => {
    const summary = performance({
      deliveries: [
        ...performance().deliveries,
        {
          deliveryId: "01900000-0000-7000-8000-00000000e299",
          contextType: "errand",
          contextId: "01900000-0000-7000-8000-00000000d299",
          acceptedAt: AT,
          completedAt: AT,
          onTime: false,
        },
      ],
    })
    const html = render(
      "/earn/logistics/analysis",
      <LogisticsAnalysisView
        session={session()}
        access={approvedAccess()}
        performance={summary}
        deliveries={summary.deliveries}
        period="30d"
        onPeriodChange={noop}
        hasMore={false}
        onLoadMore={noop}
      />,
    )
    expect(html).toContain("Analysis")
    expect(html).toContain("NGN 8640.0000")
    expect(html).toContain("0.6667")
    expect(html).toContain("4.75")
    expect(html).toContain("4 revealed ratings")
    expect(html).toContain("Completed delivery breakdown")
    expect(html).toContain("On time")
    expect(html).toContain("Late")
    expect(html).not.toContain(">Clean<")
    expect(html).not.toContain(">Pending<")
    expect(html).toContain("No client trend chart")
    for (const period of LOGISTICS_PERIODS) expect(html).toContain(period.label)
  })
})

describe("Logistics Profile and Provider Details", () => {
  it("renders profile lanes, payout accounts and sign out", () => {
    const activities: readonly LogisticsActivityEntry[] = [
      { id: "logistics.provide", state: "ACTIVE" },
      { id: "market.buy", state: "INACTIVE" },
    ]
    const html = render(
      "/earn/logistics/profile",
      <LogisticsProfileView
        session={session()}
        access={approvedAccess()}
        activities={activities}
        lanes={[lane("identity"), lane("logistics"), lane("kyc")]}
        payoutAccounts={[payoutAccount()]}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Profile &amp; account")
    expect(html).toContain("Logistics Provider")
    expect(html).toContain("Identity")
    expect(html).toContain("Logistics lane")
    expect(html).toContain("Access Bank · ******4321")
    expect(html).toContain("Sign out")
    expect(html).toContain("Provider details")
  })

  it("renders provider details form, verification pills and disabled state when inactive", () => {
    const html = render(
      "/earn/logistics/provider",
      <LogisticsProviderDetailsView
        session={session()}
        access={approvedAccess()}
        profile={providerProfile()}
        displayName="Kemi Adisa"
        serviceAreaText="Lagos · 30 km radius"
        transportType="CAR"
        availability="AVAILABLE"
        onDisplayNameChange={noop}
        onServiceAreaChange={noop}
        onTransportChange={noop}
        onAvailabilityChange={noop}
        onSave={noop}
      />,
    )
    expect(html).toContain("Provider profile")
    expect(html).toContain("Provider settings")
    expect(html).toContain("Kemi Adisa")
    expect(html).toContain("Lagos · 30 km radius")
    expect(html).toContain("Car")
    expect(html).toContain("Available")
    expect(html).toContain("Save settings")
    expect(html).toContain("If-Match")
    expect(html).toContain("Contact details are intentionally")
    expect(html).toContain("PAYOUT DESTINATION VERIFIED")

    const inactive = logisticsAccessFrom(
      session({ activities: [{ id: "logistics.provide", state: "INACTIVE" }] }),
      [lane("identity"), lane("logistics")],
      [payoutAccount()],
    )
    const disabled = render(
      "/earn/logistics/provider",
      <LogisticsProviderDetailsView
        session={session()}
        access={inactive}
        profile={null}
        displayName=""
        serviceAreaText=""
        transportType="MOTORCYCLE"
        availability="OFFLINE"
        onDisplayNameChange={noop}
        onServiceAreaChange={noop}
        onTransportChange={noop}
        onAvailabilityChange={noop}
        onSave={noop}
      />,
    )
    expect(disabled).toContain("Create provider profile")
    expect(disabled).toContain("Provide logistics must be active")
    expect(disabled).toContain("disabled")
  })
})

describe("Logistics helpers", () => {
  it("validates proof photo types, counts and size limits", () => {
    expect(validateProofFiles([fakeFile("image/jpeg", 100)])).toBeUndefined()
    expect(validateProofFiles([fakeFile("image/png", 100)])).toBeUndefined()
    expect(validateProofFiles([fakeFile("application/pdf", 100)])).toContain("JPEG or PNG")
    expect(validateProofFiles([fakeFile("image/jpeg", 25 * 1024 * 1024 + 1)])).toContain("25 MiB")
    expect(
      validateProofFiles(
        Array.from({ length: 5 }, () => fakeFile("image/jpeg", 100)),
        1,
      ),
    ).toContain("At most 5")
    expect(validateProofFiles([], 5)).toBeUndefined()
  })

  it("uploads a proof photo through the server-issued private-documents flow only", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const begin = vi.spyOn(apiClient, "uploadProofOfDelivery").mockResolvedValue({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload/private-key",
      headers: { "content-type": "image/jpeg" },
      expiresAt: AT,
      scanState: "PENDING",
    })
    try {
      const outcome = await uploadProofOfDeliveryFile(
        DELIVERY_ID,
        uploadableFile("image/jpeg", [1, 2, 3]),
      )
      expect(outcome).toEqual({ evidenceId: EVIDENCE_ID })
      expect(begin).toHaveBeenCalledWith(
        { id: DELIVERY_ID },
        expect.objectContaining({
          contentType: "image/jpeg",
          sizeBytes: 3,
          sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        }),
      )
      expect(fetchMock).toHaveBeenCalledWith(
        "https://storage.test/upload/private-key",
        expect.objectContaining({ method: "PUT" }),
      )

      const refusedFile = await uploadProofOfDeliveryFile(
        DELIVERY_ID,
        fakeFile("application/pdf", 100),
      )
      expect(refusedFile.denial?.title).toBe("Check the details")
      expect(begin).toHaveBeenCalledTimes(1)

      fetchMock.mockResolvedValueOnce({ ok: false, status: 403 })
      const refusedStorage = await uploadProofOfDeliveryFile(
        DELIVERY_ID,
        uploadableFile("image/jpeg", [1, 2, 3]),
      )
      expect(refusedStorage.denial?.explanation).toContain("403")

      begin.mockResolvedValueOnce({
        evidenceId: EVIDENCE_ID,
        uploadUrl: "http://storage.test/upload/insecure",
        headers: { "content-type": "image/jpeg" },
        expiresAt: AT,
        scanState: "PENDING",
      })
      const insecure = await uploadProofOfDeliveryFile(
        DELIVERY_ID,
        uploadableFile("image/jpeg", [1, 2, 3]),
      )
      expect(insecure.denial?.explanation).toContain("invalid upload URL")
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      begin.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("issues a signed CLEAN proof read without storing the URL in the DOM", async () => {
    const open = vi.fn()
    vi.stubGlobal("window", { open })
    const read = vi.spyOn(apiClient, "readProofOfDelivery").mockResolvedValue({
      url: "https://storage.test/read/private-key",
      expiresAt: AT,
    })
    try {
      const outcome = await openSignedProof(DELIVERY_ID, EVIDENCE_ID)
      expect(outcome).toEqual({ expiresAt: AT })
      expect(open).toHaveBeenCalledWith(
        "https://storage.test/read/private-key",
        "_blank",
        "noopener,noreferrer",
      )
      read.mockResolvedValueOnce({
        url: "javascript:alert(1)",
        expiresAt: AT,
      })
      const insecure = await openSignedProof(DELIVERY_ID, EVIDENCE_ID)
      expect(insecure.denial?.explanation).toContain("invalid read URL")
      expect(open).toHaveBeenCalledTimes(1)
      read.mockRejectedValueOnce(new Error("network"))
      const denied = await openSignedProof(DELIVERY_ID, EVIDENCE_ID)
      expect(denied.denial?.title).toBe("That did not go through")
    } finally {
      read.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("formats only presentation helpers and never computes money or distance", () => {
    expect(isConfirmationCodeFormat("012345")).toBe(true)
    expect(isConfirmationCodeFormat("12345")).toBe(false)
    expect(isConfirmationCodeFormat("12345a")).toBe(false)
    expect(nextIdempotencyKey(null, () => "key-1")).toBe("key-1")
    expect(nextIdempotencyKey("key-1", () => "key-2")).toBe("key-1")
    expect(
      cleanProofEvidence(proofView("CLEAN").evidence).map((entry) => entry.evidenceId),
    ).toEqual([EVIDENCE_ID])
    expect(cleanProofEvidence(proofView("PENDING").evidence)).toEqual([])
    expect(riderEarningsNextCursor([earningsEntry()], 1)).toEqual({
      before: AT,
      beforeId: "01900000-0000-7000-8000-000000000171",
    })
    expect(riderEarningsNextCursor([earningsEntry()], 2)).toBeUndefined()
    const bounds = logisticsPeriodBounds("7d", new Date(AT))
    expect(bounds.to).toBe(AT)
    expect(bounds.from).toBe("2026-12-16T10:00:00.000Z")
    expect(POD_KEY).toHaveLength(44)
    expect(isHttpsUrl("https://storage.test/read/key")).toBe(true)
    expect(isHttpsUrl("http://storage.test/read/key")).toBe(false)
    expect(isHttpsUrl("javascript:alert(1)")).toBe(false)
    expect(logisticsQueryKey(ACCOUNT_ID, "payout-accounts")).toEqual([
      "logistics",
      ACCOUNT_ID,
      "payout-accounts",
    ])
    expect(logisticsQueryKey("other-account", "payout-accounts")).not.toEqual(
      logisticsQueryKey(ACCOUNT_ID, "payout-accounts"),
    )
  })
})
