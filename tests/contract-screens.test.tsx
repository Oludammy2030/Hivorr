import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import type { SessionResponse } from "../packages/api-client/src/index"
import { createQueryClient } from "../packages/app-shell/src/index"
import type {
  Appointment,
  Engagement,
  EngagementReviews,
  EscrowStatement,
  MilestoneWorkflow,
  ServiceDispute,
} from "@hivorr/shared"

import { FinancialActionDialog } from "../packages/design/src/index"
import { DENIALS } from "../packages/shared/src/index"
import { ContractOverviewPanel } from "../src/features/services/contracts/overview-panel"
import { MilestonesPanel } from "../src/features/services/contracts/milestones-panel"
import { EscrowPanel } from "../src/features/services/contracts/escrow-panel"
import { SchedulingPanel } from "../src/features/services/contracts/scheduling-panel"
import { ReviewsPanel } from "../src/features/services/contracts/reviews-panel"
import { DisputesPanel } from "../src/features/services/contracts/disputes-panel"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const DELIVERABLE_ID = "01900000-0000-7000-8000-000000000042"
const APPOINTMENT_ID = "01900000-0000-7000-8000-000000000051"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000061"
const REVIEW_ID = "01900000-0000-7000-8000-000000000071"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const AT = "2026-12-20T10:00:00.000Z"

function session(
  role: "client" | "professional",
  overrides: Partial<SessionResponse> = {},
): SessionResponse {
  const isClient = role === "client"
  return {
    sessionId: "session-1",
    accountId: isClient ? CLIENT_ACCOUNT_ID : PRO_ACCOUNT_ID,
    userId: USER_ID,
    email: isClient ? "client@example.test" : "pro@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-21T10:00:00.000Z",
    idleExpiresAt: "2026-12-20T22:00:00.000Z",
    account: {
      id: isClient ? CLIENT_ACCOUNT_ID : PRO_ACCOUNT_ID,
      email: isClient ? "client@example.test" : "pro@example.test",
      displayName: isClient ? "Client Person" : "Pro Person",
      status: "active",
    },
    activities: [
      isClient
        ? { id: "services.hire", state: "ACTIVE" }
        : { id: "services.offer", state: "ACTIVE" },
    ],
    capabilities: isClient
      ? ["session.read", "services.engagement.fund", "wallet.read"]
      : ["session.read", "services.engagement.deliver", "services.earnings.receive"],
    kycTier: "tier_1",
    ...overrides,
  }
}

function engagement(overrides: Partial<Engagement> = {}): Engagement {
  return {
    id: ENGAGEMENT_ID,
    jobId: JOB_ID,
    applicationId: APPLICATION_ID,
    clientAccountId: CLIENT_ACCOUNT_ID,
    professionalAccountId: PRO_ACCOUNT_ID,
    title: "Fintech dashboard engagement",
    totalAmount: "5000.0000",
    currency: "NGN",
    releaseArrangement: "milestone",
    status: "ACTIVE",
    termsReference: "TERMS-001",
    termsVersion: 1,
    termsSnapshot: {
      version: 1,
      title: "Fintech dashboard engagement",
      description: "Build the dashboard and hand over the source code.",
      clientAccountId: CLIENT_ACCOUNT_ID,
      professionalAccountId: PRO_ACCOUNT_ID,
      jobId: JOB_ID,
      applicationId: APPLICATION_ID,
      totalAmount: "5000.0000",
      currency: "NGN",
      releaseArrangement: "milestone",
      milestones: [
        {
          sequence: 1,
          title: "Full build",
          description: "Build and deliver the dashboard.",
          amount: "5000.0000",
          currency: "NGN",
          dueAt: null,
        },
      ],
    },
    completedAt: null,
    createdAt: AT,
    updatedAt: AT,
    milestones: [
      {
        id: MILESTONE_ID,
        engagementId: ENGAGEMENT_ID,
        sequence: 1,
        title: "Full build",
        description: "Build and deliver the dashboard.",
        amount: "5000.0000",
        currency: "NGN",
        status: "SUBMITTED",
        dueAt: null,
        submittedAt: AT,
        approvedAt: null,
        releasedAt: null,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    ...overrides,
  }
}

function milestone(overrides: Partial<MilestoneWorkflow> = {}): MilestoneWorkflow {
  return {
    id: MILESTONE_ID,
    engagementId: ENGAGEMENT_ID,
    sequence: 1,
    title: "Full build",
    description: "Build and deliver the dashboard.",
    amount: "5000.0000",
    currency: "NGN",
    status: "SUBMITTED",
    dueAt: null,
    submittedAt: AT,
    approvedAt: null,
    releasedAt: null,
    createdAt: AT,
    updatedAt: AT,
    deliverables: [
      {
        id: DELIVERABLE_ID,
        milestoneId: MILESTONE_ID,
        submittedByAccountId: PRO_ACCOUNT_ID,
        description: "Delivered the dashboard and source code.",
        evidenceIds: [],
        status: "SUBMITTED",
        submittedAt: AT,
        reviewedAt: null,
        evidence: [],
      },
    ],
    releaseEligibility: {
      eligible: false,
      reasonCode: "AWAITING_CLIENT_DECISION",
      autoReleaseAt: "2026-12-27T10:00:00.000Z",
    },
    ...overrides,
  }
}

function escrow(overrides: Partial<EscrowStatement> = {}): EscrowStatement {
  return {
    engagementId: ENGAGEMENT_ID,
    currency: "NGN",
    escrowIn: "5000.0000",
    held: "5000.0000",
    released: "0.0000",
    refunded: "0.0000",
    platformFee: "0.0000",
    milestones: [
      {
        milestoneId: MILESTONE_ID,
        sequence: 1,
        title: "Full build",
        amount: "5000.0000",
        currency: "NGN",
        milestoneStatus: "SUBMITTED",
        escrowId: "01900000-0000-7000-8000-000000000081",
        escrowState: "held",
        escrowIn: "5000.0000",
        held: "5000.0000",
        released: "0.0000",
        refunded: "0.0000",
        platformFee: "0.0000",
        releasedAt: null,
      },
    ],
    ...overrides,
  }
}

function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: APPOINTMENT_ID,
    engagementId: ENGAGEMENT_ID,
    startsAt: "2026-12-21T10:00:00.000Z",
    endsAt: "2026-12-21T11:00:00.000Z",
    timezone: "UTC",
    status: "SCHEDULED",
    note: "Kickoff review",
    rescheduleReason: null,
    cancelReason: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function reviews(overrides: Partial<EngagementReviews> = {}): EngagementReviews {
  return {
    engagementId: ENGAGEMENT_ID,
    engagementStatus: "COMPLETED",
    completedAt: AT,
    reviewWindowClosesAt: "2027-01-03T10:00:00.000Z",
    windowOpen: true,
    canSubmit: true,
    myReview: null,
    counterpartyReview: null,
    ...overrides,
  }
}

function dispute(overrides: Partial<ServiceDispute> = {}): ServiceDispute {
  return {
    id: DISPUTE_ID,
    engagementId: ENGAGEMENT_ID,
    milestoneId: MILESTONE_ID,
    escrowId: "01900000-0000-7000-8000-000000000081",
    openedByAccountId: CLIENT_ACCOUNT_ID,
    respondentAccountId: PRO_ACCOUNT_ID,
    status: "OPENED",
    outcome: null,
    releaseAmount: null,
    refundAmount: null,
    currency: "NGN",
    disputedAmount: "5000.0000",
    createdAt: AT,
    updatedAt: AT,
    resolvedAt: null,
    ...overrides,
  }
}

function render(path: string, element: ReactNode): string {
  return renderToStaticMarkup(
    <StaticRouter location={path}>
      <QueryClientProvider client={createQueryClient()}>{element}</QueryClientProvider>
    </StaticRouter>,
  )
}

function noop() {
  return undefined
}

describe("Contract screen token discipline and no client calculation", () => {
  const contractRoot = path.resolve("src/features/services/contracts")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  const files = readdirSync(contractRoot)
    .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
    .map((entry) => ({ name: entry, source: readFileSync(path.join(contractRoot, entry), "utf8") }))

  it("uses only approved token references and no raw colour values", () => {
    expect(files.length).toBeGreaterThanOrEqual(8)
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

  it("contains no client financial arithmetic or ranking sort", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
    }
  })
})

describe("Contract overview", () => {
  it("shows server terms and only offers cancel before funding", () => {
    const pending = render(
      "/explore/hire/contracts",
      <ContractOverviewPanel
        role="client"
        session={session("client")}
        engagement={engagement({ status: "PENDING_FUNDING" })}
        onRefresh={noop}
      />,
    )
    expect(pending).toContain("Contract terms")
    expect(pending).toContain("NGN 5000.0000")
    expect(pending).toContain("TERMS-001")
    expect(pending).toContain("Cancel engagement")
    expect(pending).toContain("/messages?contextType=engagement&amp;contextId=")
    expect(pending).not.toContain("$")

    const active = render(
      "/explore/hire/contracts",
      <ContractOverviewPanel
        role="client"
        session={session("client")}
        engagement={engagement({ status: "ACTIVE" })}
        onRefresh={noop}
      />,
    )
    expect(active).not.toContain("Cancel engagement")
    expect(active).toContain("Cancellation is only available before a milestone is funded")
  })
})

describe("Milestone and deliverable actions", () => {
  it("lets only the client decide a submitted milestone", () => {
    const clientHtml = render(
      "/explore/hire/contracts",
      <MilestonesPanel
        role="client"
        session={session("client")}
        engagement={engagement()}
        milestones={[milestone()]}
        onRefresh={noop}
      />,
    )
    expect(clientHtml).toContain("Approve")
    expect(clientHtml).toContain("Request revision")
    expect(clientHtml).toContain("Reject")
    expect(clientHtml).toContain("Delivered the dashboard and source code.")
    expect(clientHtml).not.toContain("Submit deliverable")

    const proHtml = render(
      "/earn/services/contracts",
      <MilestonesPanel
        role="professional"
        session={session("professional")}
        engagement={engagement()}
        milestones={[milestone({ status: "FUNDED", submittedAt: null })]}
        onRefresh={noop}
      />,
    )
    expect(proHtml).toContain("Submit deliverable")
    expect(proHtml).not.toContain("Approve")
    expect(proHtml).not.toContain("Request revision")
  })

  it("hides deliverable action when the server capability is absent and shows the reason", () => {
    const html = render(
      "/earn/services/contracts",
      <MilestonesPanel
        role="professional"
        session={session("professional", { capabilities: ["session.read"] })}
        engagement={engagement()}
        milestones={[milestone({ status: "FUNDED", submittedAt: null })]}
        onRefresh={noop}
      />,
    )
    expect(html).toContain("Verification needed to submit deliverables")
    expect(html).not.toContain("Submit deliverable")
  })

  it("hides client decisions outside the active engagement state", () => {
    const html = render(
      "/explore/hire/contracts",
      <MilestonesPanel
        role="client"
        session={session("client")}
        engagement={engagement({ status: "DISPUTED" })}
        milestones={[
          milestone({
            status: "DISPUTED",
            releaseEligibility: { eligible: false, reasonCode: "DISPUTED", autoReleaseAt: null },
          }),
        ]}
        onRefresh={noop}
      />,
    )
    expect(html).not.toContain("Approve")
    expect(html).not.toContain("Request revision")
    expect(html).toContain("A dispute is open")
  })
})

describe("Escrow funding and release", () => {
  it("shows server escrow values and release only when eligible", () => {
    const eligible = render(
      "/explore/hire/contracts",
      <EscrowPanel
        role="client"
        session={session("client")}
        engagement={engagement()}
        milestones={[
          milestone({
            status: "APPROVED",
            releaseEligibility: {
              eligible: true,
              reasonCode: "CLIENT_ACCEPTED",
              autoReleaseAt: null,
            },
          }),
        ]}
        escrow={escrow()}
        onRefresh={noop}
      />,
    )
    expect(eligible).toContain("NGN 5000.0000")
    expect(eligible).toContain("Release milestone")
    expect(eligible).toContain("Client accepted the milestone")
    expect(eligible).not.toContain("$")

    const ineligible = render(
      "/explore/hire/contracts",
      <EscrowPanel
        role="client"
        session={session("client")}
        engagement={engagement()}
        milestones={[milestone()]}
        escrow={escrow()}
        onRefresh={noop}
      />,
    )
    expect(ineligible).not.toContain("Release milestone")
    expect(ineligible).toContain("Awaiting the client&#x27;s decision")
  })

  it("shows fund only for a permitted client milestone and hides money actions from the professional", () => {
    const fundable = render(
      "/explore/hire/contracts",
      <EscrowPanel
        role="client"
        session={session("client")}
        engagement={engagement({ status: "PENDING_FUNDING" })}
        milestones={[
          milestone({
            status: "PENDING_FUNDING",
            releaseEligibility: { eligible: false, reasonCode: "NOT_FUNDED", autoReleaseAt: null },
          }),
        ]}
        escrow={escrow()}
        onRefresh={noop}
      />,
    )
    expect(fundable).toContain("Fund milestone")

    const noCapability = render(
      "/explore/hire/contracts",
      <EscrowPanel
        role="client"
        session={session("client", { capabilities: ["session.read"] })}
        engagement={engagement({ status: "PENDING_FUNDING" })}
        milestones={[milestone({ status: "PENDING_FUNDING" })]}
        escrow={escrow()}
        onRefresh={noop}
      />,
    )
    expect(noCapability).not.toContain("Fund milestone")
    expect(noCapability).toContain("Funding is not available on this account")

    const pro = render(
      "/earn/services/contracts",
      <EscrowPanel
        role="professional"
        session={session("professional")}
        engagement={engagement()}
        milestones={[
          milestone({
            status: "APPROVED",
            releaseEligibility: {
              eligible: true,
              reasonCode: "CLIENT_ACCEPTED",
              autoReleaseAt: null,
            },
          }),
        ]}
        escrow={escrow()}
        onRefresh={noop}
      />,
    )
    expect(pro).not.toContain("Fund milestone")
    expect(pro).not.toContain("Release milestone")
    expect(pro).toContain("Only the engagement client can fund or release milestones.")
  })

  it("uses the approved financial dialog for refusals", () => {
    const html = render(
      "/explore/hire/contracts",
      <FinancialActionDialog
        eyebrow="Escrow"
        title='Release "Full build"?'
        summary={<p>Release milestone.</p>}
        confirmLabel="Release milestone"
        denial={DENIALS.RELEASE_NOT_PERMITTED}
        onConfirm={noop}
        onClose={noop}
      />,
    )
    expect(html).toContain("Release is not allowed yet")
    expect(html).toContain("Close")
    expect(html).not.toContain(">Release milestone</button>")
  })
})

describe("Scheduling", () => {
  it("shows reschedule and cancel only for active appointments", () => {
    const active = render(
      "/explore/hire/contracts",
      <SchedulingPanel
        role="client"
        engagement={engagement()}
        appointments={[appointment()]}
        onRefresh={noop}
      />,
    )
    expect(active).toContain("Kickoff review")
    expect(active).toContain("Reschedule")
    expect(active).toContain("Cancel")
    expect(active).toContain("New appointment")

    const cancelled = render(
      "/explore/hire/contracts",
      <SchedulingPanel
        role="client"
        engagement={engagement()}
        appointments={[appointment({ status: "CANCELLED", cancelReason: "Schedule changed" })]}
        onRefresh={noop}
      />,
    )
    expect(cancelled).toContain("Cancel reason: Schedule changed")
    expect(cancelled).not.toContain(">Reschedule</button>")
  })
})

describe("Reviews", () => {
  it("shows review submission only when the server allows it and preserves double-blind state", () => {
    const submittable = render(
      "/explore/hire/contracts",
      <ReviewsPanel
        role="client"
        engagement={engagement({ status: "COMPLETED", completedAt: AT })}
        reviews={reviews()}
        onRefresh={noop}
      />,
    )
    expect(submittable).toContain("Submit your review")
    expect(submittable).toContain("Rating *")
    expect(submittable).toContain("Review window")

    const closed = render(
      "/explore/hire/contracts",
      <ReviewsPanel
        role="client"
        engagement={engagement({ status: "COMPLETED", completedAt: AT })}
        reviews={reviews({ windowOpen: false, canSubmit: false })}
        onRefresh={noop}
      />,
    )
    expect(closed).not.toContain("Submit your review")
    expect(closed).toContain("Review window is closed")
  })

  it("shows a revealed counterparty review and allows one response", () => {
    const html = render(
      "/explore/hire/contracts",
      <ReviewsPanel
        role="professional"
        engagement={engagement({ status: "COMPLETED", completedAt: AT })}
        reviews={reviews({
          canSubmit: false,
          myReview: {
            id: "01900000-0000-7000-8000-000000000072",
            engagementId: ENGAGEMENT_ID,
            reviewerAccountId: PRO_ACCOUNT_ID,
            revieweeAccountId: CLIENT_ACCOUNT_ID,
            rating: 5,
            comment: "Great client.",
            status: "REVEALED",
            createdAt: AT,
            revealedAt: AT,
            moderatedAt: null,
            moderationReason: null,
            response: null,
          },
          counterpartyReview: {
            id: REVIEW_ID,
            engagementId: ENGAGEMENT_ID,
            reviewerAccountId: CLIENT_ACCOUNT_ID,
            revieweeAccountId: PRO_ACCOUNT_ID,
            rating: 4,
            comment: "Strong delivery.",
            status: "REVEALED",
            createdAt: AT,
            revealedAt: AT,
            moderatedAt: null,
            moderationReason: null,
            response: null,
          },
        })}
        onRefresh={noop}
      />,
    )
    expect(html).toContain("Review from the other party")
    expect(html).toContain("Strong delivery.")
    expect(html).toContain("Post response")
    expect(html).toContain("4 / 5")
  })

  it("shows an explicit empty state before completion", () => {
    const html = render(
      "/explore/hire/contracts",
      <ReviewsPanel
        role="client"
        engagement={engagement({ status: "ACTIVE" })}
        reviews={reviews({ engagementStatus: "ACTIVE", canSubmit: false })}
        onRefresh={noop}
      />,
    )
    expect(html).toContain("Reviews open after completion")
  })
})

describe("Disputes", () => {
  it("shows open-dispute only on an active engagement with a disputable milestone", () => {
    const openable = render(
      "/explore/hire/contracts",
      <DisputesPanel
        role="client"
        engagement={engagement()}
        milestones={[milestone()]}
        disputes={[]}
        onRefresh={noop}
      />,
    )
    expect(openable).toContain("Open dispute")
    expect(openable).toContain("No disputes on this contract")

    const inactive = render(
      "/explore/hire/contracts",
      <DisputesPanel
        role="client"
        engagement={engagement({ status: "COMPLETED" })}
        milestones={[milestone({ status: "RELEASED" })]}
        disputes={[]}
        onRefresh={noop}
      />,
    )
    expect(inactive).not.toContain("Open dispute")
    expect(inactive).toContain("Disputes are unavailable")
  })

  it("renders server dispute amounts and status without calculation", () => {
    const html = render(
      "/explore/hire/contracts",
      <DisputesPanel
        role="professional"
        engagement={engagement({ status: "DISPUTED" })}
        milestones={[milestone({ status: "DISPUTED" })]}
        disputes={[dispute({ status: "UNDER_REVIEW" })]}
        onRefresh={noop}
      />,
    )
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("Under review")
    expect(html).toContain("Dispute evidence")
    expect(html).not.toContain("$")
  })
})
