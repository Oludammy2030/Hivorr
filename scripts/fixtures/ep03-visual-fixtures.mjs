/**
 * Deterministic EP-03 visual fixtures (EP-03-053).
 *
 * All identities, timestamps and amounts are synthetic and fixed. The slice
 * harness serves these through the real components and the generated client so
 * every EP-03 screen and state can be captured bit-identically.
 */

export const EP03_IDS = {
  activeEngagement: "01900000-0000-7000-8000-000000000031",
  completedEngagement: "01900000-0000-7000-8000-000000000032",
}

const CLIENT = "11111111-1111-4111-8111-111111111111"
const PRO = "33333333-3333-4333-8333-333333333333"
const USER = "22222222-2222-4222-8222-222222222222"
const JOB_OPEN = "01900000-0000-7000-8000-000000000011"
const JOB_DRAFT = "01900000-0000-7000-8000-000000000012"
const JOB_OPEN_2 = "01900000-0000-7000-8000-000000000013"
const APPLICATION = "01900000-0000-7000-8000-000000000021"
const APPLICATION_2 = "01900000-0000-7000-8000-000000000022"
const ACTIVE = EP03_IDS.activeEngagement
const COMPLETED = EP03_IDS.completedEngagement
const M1 = "01900000-0000-7000-8000-000000000041"
const M2 = "01900000-0000-7000-8000-000000000042"
const M3 = "01900000-0000-7000-8000-000000000043"
const CM1 = "01900000-0000-7000-8000-000000000044"
const APPOINTMENT = "01900000-0000-7000-8000-000000000051"
const LISTING_1 = "01900000-0000-7000-8000-000000000061"
const LISTING_2 = "01900000-0000-7000-8000-000000000062"
const LISTING_PUBLIC_1 = "01900000-0000-7000-8000-000000000063"
const LISTING_PUBLIC_2 = "01900000-0000-7000-8000-000000000064"
const PORTFOLIO_1 = "01900000-0000-7000-8000-000000000071"
const PORTFOLIO_2 = "01900000-0000-7000-8000-000000000072"
const NOTIFICATION = "01900000-0000-7000-8000-000000000081"
const THREAD = "01900000-0000-7000-8000-000000000091"
const MESSAGE = "01900000-0000-7000-8000-000000000092"
const MESSAGE_2 = "01900000-0000-7000-8000-000000000093"
const DISPUTE = "01900000-0000-7000-8000-000000000101"
const PAYOUT_ACCOUNT = "01900000-0000-7000-8000-000000000111"
const REVIEW = "01900000-0000-7000-8000-000000000121"
const PROFESSION = "01900000-0000-7000-8000-000000000131"
const AT = "2026-12-20T10:00:00.000Z"
const EARLIER = "2026-12-15T10:00:00.000Z"

const activities = [
  { id: "market.buy", state: "INACTIVE" },
  { id: "services.hire", state: "ACTIVE" },
  { id: "errands.request", state: "INACTIVE" },
  { id: "market.sell", state: "INACTIVE" },
  { id: "services.offer", state: "ACTIVE" },
  { id: "logistics.provide", state: "INACTIVE" },
]

function sessionFor(mode) {
  if (mode === "professional" || mode === "pro-tier0") {
    return {
      sessionId: "session-pro",
      accountId: PRO,
      userId: USER,
      email: "pro@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: "2026-12-21T10:00:00.000Z",
      idleExpiresAt: "2026-12-20T22:00:00.000Z",
      account: {
        id: PRO,
        email: "pro@example.test",
        displayName: "Amara Diallo",
        status: "active",
      },
      activities: [
        { id: "services.hire", state: "INACTIVE" },
        { id: "services.offer", state: "ACTIVE" },
      ],
      capabilities: [
        "session.read",
        "services.job.apply",
        "services.service.publish",
        "services.engagement.deliver",
        "services.earnings.receive",
        "wallet.read",
        "messaging.thread.read",
        "messaging.message.send",
        "notification.read",
      ],
      kycTier: mode === "pro-tier0" ? "tier_0" : "tier_1",
    }
  }
  return {
    sessionId: "session-client",
    accountId: CLIENT,
    userId: USER,
    email: "client@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-21T10:00:00.000Z",
    idleExpiresAt: "2026-12-20T22:00:00.000Z",
    account: {
      id: CLIENT,
      email: "client@example.test",
      displayName: "TechVentures Africa",
      status: "active",
    },
    activities: [
      { id: "services.hire", state: "ACTIVE" },
      { id: "services.offer", state: "INACTIVE" },
    ],
    capabilities: [
      "session.read",
      "services.job.post",
      "services.application.review",
      "services.engagement.fund",
      "wallet.read",
      "messaging.thread.read",
      "messaging.message.send",
      "notification.read",
    ],
    kycTier: "tier_1",
  }
}

const balances = [
  {
    currency: "NGN",
    total: "125000.0000",
    available: "120000.0000",
    pending: "5000.0000",
    withdrawable: "100000.0000",
  },
]

const payoutAccounts = [
  {
    id: PAYOUT_ACCOUNT,
    bankCode: "058",
    bankName: "GTBank",
    accountName: "Amara Diallo",
    accountNumberMasked: "******4182",
    state: "verified",
    boundAt: AT,
    createdAt: AT,
  },
]

const clientJobs = [
  {
    id: JOB_OPEN,
    clientAccountId: CLIENT,
    businessId: null,
    title: "React build for a fintech dashboard",
    description: "Build the client dashboard with accessible components.",
    professionId: PROFESSION,
    budgetAmount: "3500.0000",
    currency: "NGN",
    locationText: "Remote",
    status: "OPEN",
    publishedAt: AT,
    createdAt: AT,
    updatedAt: AT,
  },
  {
    id: JOB_DRAFT,
    clientAccountId: CLIENT,
    businessId: null,
    title: "Brand identity draft",
    description: "Draft a brand identity package for a launch.",
    professionId: PROFESSION,
    budgetAmount: "800.0000",
    currency: "NGN",
    locationText: "Lagos",
    status: "DRAFT",
    publishedAt: null,
    createdAt: AT,
    updatedAt: AT,
  },
]

const publicJobs = [
  {
    id: JOB_OPEN,
    title: "React build for a fintech dashboard",
    description: "Build the client dashboard with accessible components.",
    professionId: PROFESSION,
    budgetAmount: "3500.0000",
    currency: "NGN",
    locationText: "Remote",
    status: "OPEN",
    publishedAt: AT,
  },
  {
    id: JOB_OPEN_2,
    title: "API integration project",
    description: "Integrate payment and messaging APIs.",
    professionId: PROFESSION,
    budgetAmount: "4200.0000",
    currency: "NGN",
    locationText: "Lagos",
    status: "OPEN",
    publishedAt: AT,
  },
]

const application = {
  id: APPLICATION,
  jobId: JOB_OPEN,
  professionalAccountId: PRO,
  coverNote: "I have seven years of React experience.",
  proposedAmount: "4500.0000",
  currency: "NGN",
  status: "SUBMITTED",
  submittedAt: AT,
  createdAt: AT,
  updatedAt: AT,
}

const proApplications = [
  application,
  {
    ...application,
    id: APPLICATION_2,
    jobId: JOB_DRAFT,
    status: "DRAFT",
    submittedAt: null,
    proposedAmount: null,
    currency: null,
  },
]

const termsActive = {
  version: 1,
  title: "Fintech dashboard engagement",
  description: "Build the dashboard and hand over the source code.",
  clientAccountId: CLIENT,
  professionalAccountId: PRO,
  jobId: JOB_OPEN,
  applicationId: APPLICATION,
  totalAmount: "9000.0000",
  currency: "NGN",
  releaseArrangement: "milestone",
  milestones: [
    {
      sequence: 1,
      title: "Full build",
      description: "Build the dashboard.",
      amount: "5000.0000",
      currency: "NGN",
      dueAt: null,
    },
    {
      sequence: 2,
      title: "Polish and handover",
      description: "Polish and hand over.",
      amount: "2500.0000",
      currency: "NGN",
      dueAt: null,
    },
    {
      sequence: 3,
      title: "Support retainer",
      description: "Support retainer.",
      amount: "1500.0000",
      currency: "NGN",
      dueAt: null,
    },
  ],
}

const termsCompleted = {
  version: 1,
  title: "Brand platform engagement",
  description: "Design and ship a brand platform.",
  clientAccountId: CLIENT,
  professionalAccountId: PRO,
  jobId: JOB_OPEN,
  applicationId: APPLICATION,
  totalAmount: "4000.0000",
  currency: "NGN",
  releaseArrangement: "completion",
  milestones: [
    {
      sequence: 1,
      title: "Brand delivery",
      description: "Deliver the brand platform.",
      amount: "4000.0000",
      currency: "NGN",
      dueAt: null,
    },
  ],
}

const activeEngagement = {
  id: ACTIVE,
  jobId: JOB_OPEN,
  applicationId: APPLICATION,
  clientAccountId: CLIENT,
  professionalAccountId: PRO,
  title: "Fintech dashboard engagement",
  totalAmount: "9000.0000",
  currency: "NGN",
  releaseArrangement: "milestone",
  status: "ACTIVE",
  termsReference: "TERMS-001",
  termsVersion: 1,
  termsSnapshot: termsActive,
  completedAt: null,
  createdAt: AT,
  updatedAt: AT,
  milestones: [
    {
      id: M1,
      engagementId: ACTIVE,
      sequence: 1,
      title: "Full build",
      description: "Build the dashboard.",
      amount: "5000.0000",
      currency: "NGN",
      status: "APPROVED",
      dueAt: null,
      submittedAt: AT,
      approvedAt: AT,
      releasedAt: null,
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: M2,
      engagementId: ACTIVE,
      sequence: 2,
      title: "Polish and handover",
      description: "Polish and hand over.",
      amount: "2500.0000",
      currency: "NGN",
      status: "SUBMITTED",
      dueAt: null,
      submittedAt: AT,
      approvedAt: null,
      releasedAt: null,
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: M3,
      engagementId: ACTIVE,
      sequence: 3,
      title: "Support retainer",
      description: "Support retainer.",
      amount: "1500.0000",
      currency: "NGN",
      status: "FUNDED",
      dueAt: null,
      submittedAt: null,
      approvedAt: null,
      releasedAt: null,
      createdAt: AT,
      updatedAt: AT,
    },
  ],
}

const completedEngagement = {
  id: COMPLETED,
  jobId: JOB_OPEN,
  applicationId: APPLICATION,
  clientAccountId: CLIENT,
  professionalAccountId: PRO,
  title: "Brand platform engagement",
  totalAmount: "4000.0000",
  currency: "NGN",
  releaseArrangement: "completion",
  status: "COMPLETED",
  termsReference: "TERMS-002",
  termsVersion: 1,
  termsSnapshot: termsCompleted,
  completedAt: EARLIER,
  createdAt: EARLIER,
  updatedAt: EARLIER,
  milestones: [
    {
      id: CM1,
      engagementId: COMPLETED,
      sequence: 1,
      title: "Brand delivery",
      description: "Deliver the brand platform.",
      amount: "4000.0000",
      currency: "NGN",
      status: "RELEASED",
      dueAt: null,
      submittedAt: EARLIER,
      approvedAt: EARLIER,
      releasedAt: EARLIER,
      createdAt: EARLIER,
      updatedAt: EARLIER,
    },
  ],
}

const activeMilestones = [
  {
    id: M1,
    engagementId: ACTIVE,
    sequence: 1,
    title: "Full build",
    description: "Build the dashboard.",
    amount: "5000.0000",
    currency: "NGN",
    status: "APPROVED",
    dueAt: null,
    submittedAt: AT,
    approvedAt: AT,
    releasedAt: null,
    createdAt: AT,
    updatedAt: AT,
    deliverables: [
      {
        id: "01900000-0000-7000-8000-000000000141",
        milestoneId: M1,
        submittedByAccountId: PRO,
        description: "Delivered the dashboard and source code.",
        evidenceIds: [],
        status: "ACCEPTED",
        submittedAt: AT,
        reviewedAt: AT,
        evidence: [],
      },
    ],
    releaseEligibility: { eligible: true, reasonCode: "CLIENT_ACCEPTED", autoReleaseAt: null },
  },
  {
    id: M2,
    engagementId: ACTIVE,
    sequence: 2,
    title: "Polish and handover",
    description: "Polish and hand over.",
    amount: "2500.0000",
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
        id: "01900000-0000-7000-8000-000000000142",
        milestoneId: M2,
        submittedByAccountId: PRO,
        description: "Polish and handover submitted.",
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
  },
  {
    id: M3,
    engagementId: ACTIVE,
    sequence: 3,
    title: "Support retainer",
    description: "Support retainer.",
    amount: "1500.0000",
    currency: "NGN",
    status: "FUNDED",
    dueAt: null,
    submittedAt: null,
    approvedAt: null,
    releasedAt: null,
    createdAt: AT,
    updatedAt: AT,
    deliverables: [],
    releaseEligibility: { eligible: false, reasonCode: "NOT_SUBMITTED", autoReleaseAt: null },
  },
]

const completedMilestones = [
  {
    id: CM1,
    engagementId: COMPLETED,
    sequence: 1,
    title: "Brand delivery",
    description: "Deliver the brand platform.",
    amount: "4000.0000",
    currency: "NGN",
    status: "RELEASED",
    dueAt: null,
    submittedAt: EARLIER,
    approvedAt: EARLIER,
    releasedAt: EARLIER,
    createdAt: EARLIER,
    updatedAt: EARLIER,
    deliverables: [
      {
        id: "01900000-0000-7000-8000-000000000143",
        milestoneId: CM1,
        submittedByAccountId: PRO,
        description: "Brand platform delivered.",
        evidenceIds: [],
        status: "ACCEPTED",
        submittedAt: EARLIER,
        reviewedAt: EARLIER,
        evidence: [],
      },
    ],
    releaseEligibility: { eligible: false, reasonCode: "ALREADY_TERMINAL", autoReleaseAt: null },
  },
]

const activeEscrow = {
  engagementId: ACTIVE,
  currency: "NGN",
  escrowIn: "9000.0000",
  held: "4000.0000",
  released: "5000.0000",
  refunded: "0.0000",
  platformFee: "0.0000",
  milestones: [
    {
      milestoneId: M1,
      sequence: 1,
      title: "Full build",
      amount: "5000.0000",
      currency: "NGN",
      milestoneStatus: "APPROVED",
      escrowId: "01900000-0000-7000-8000-000000000151",
      escrowState: "held",
      escrowIn: "5000.0000",
      held: "5000.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: null,
    },
    {
      milestoneId: M2,
      sequence: 2,
      title: "Polish and handover",
      amount: "2500.0000",
      currency: "NGN",
      milestoneStatus: "SUBMITTED",
      escrowId: "01900000-0000-7000-8000-000000000152",
      escrowState: "held",
      escrowIn: "2500.0000",
      held: "2500.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: null,
    },
    {
      milestoneId: M3,
      sequence: 3,
      title: "Support retainer",
      amount: "1500.0000",
      currency: "NGN",
      milestoneStatus: "FUNDED",
      escrowId: "01900000-0000-7000-8000-000000000153",
      escrowState: "held",
      escrowIn: "1500.0000",
      held: "1500.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: null,
    },
  ],
}

const completedEscrow = {
  engagementId: COMPLETED,
  currency: "NGN",
  escrowIn: "4000.0000",
  held: "0.0000",
  released: "4000.0000",
  refunded: "0.0000",
  platformFee: "0.0000",
  milestones: [
    {
      milestoneId: CM1,
      sequence: 1,
      title: "Brand delivery",
      amount: "4000.0000",
      currency: "NGN",
      milestoneStatus: "RELEASED",
      escrowId: "01900000-0000-7000-8000-000000000154",
      escrowState: "released",
      escrowIn: "4000.0000",
      held: "0.0000",
      released: "4000.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: EARLIER,
    },
  ],
}

const appointments = [
  {
    id: APPOINTMENT,
    engagementId: ACTIVE,
    startsAt: "2026-12-21T10:00:00.000Z",
    endsAt: "2026-12-21T11:00:00.000Z",
    timezone: "UTC",
    status: "SCHEDULED",
    note: "Kickoff review",
    rescheduleReason: null,
    cancelReason: null,
    createdAt: AT,
    updatedAt: AT,
  },
]

const listings = [
  {
    id: LISTING_1,
    professionalAccountId: PRO,
    title: "Full-stack web application build",
    description: "Build accessible web applications from design to deployment.",
    professionId: PROFESSION,
    skills: ["React", "TypeScript"],
    rateAmount: "25000.0000",
    currency: "NGN",
    status: "DRAFT",
    publishedAt: null,
    createdAt: AT,
    updatedAt: AT,
  },
  {
    id: LISTING_2,
    professionalAccountId: PRO,
    title: "Design system audit",
    description: "Review and improve a product design system.",
    professionId: PROFESSION,
    skills: ["Figma"],
    rateAmount: "15000.0000",
    currency: "NGN",
    status: "PUBLISHED",
    publishedAt: AT,
    createdAt: AT,
    updatedAt: AT,
  },
]

const publicListings = [
  {
    id: LISTING_PUBLIC_1,
    title: "Zulu Design System",
    description: "Accessible interface design for web products.",
    professionId: PROFESSION,
    skills: ["Figma", "Prototyping"],
    rateAmount: "12000.0000",
    currency: "NGN",
    status: "PUBLISHED",
    publishedAt: AT,
  },
  {
    id: LISTING_PUBLIC_2,
    title: "Alpha Dev Studio",
    description: "Full-stack web application delivery.",
    professionId: PROFESSION,
    skills: ["React", "Node.js"],
    rateAmount: "15000.0000",
    currency: "NGN",
    status: "PUBLISHED",
    publishedAt: AT,
  },
]

const portfolio = [
  {
    id: PORTFOLIO_1,
    professionalAccountId: PRO,
    title: "Fintech analytics dashboard",
    description: "A server-rendered analytics dashboard for a fintech client.",
    mediaKey: `public-media/portfolio/${PRO}/image.jpg`,
    professionId: PROFESSION,
    status: "PUBLISHED",
    createdAt: AT,
    updatedAt: AT,
  },
  {
    id: PORTFOLIO_2,
    professionalAccountId: PRO,
    title: "Published case study",
    description: "A public portfolio item.",
    mediaKey: null,
    professionId: PROFESSION,
    status: "DRAFT",
    createdAt: AT,
    updatedAt: AT,
  },
]

const notifications = [
  {
    id: NOTIFICATION,
    recipientAccountId: CLIENT,
    eventType: "milestone.submitted",
    templateKey: "milestone.submitted",
    templateVersion: 1,
    title: "Deliverable submitted",
    body: "A deliverable has been submitted for your review.",
    readAt: null,
    createdAt: AT,
  },
]

const threads = [
  {
    id: THREAD,
    contextType: "engagement",
    contextId: ACTIVE,
    createdAt: AT,
    updatedAt: AT,
  },
]

const messages = [
  {
    id: MESSAGE,
    threadId: THREAD,
    senderAccountId: PRO,
    body: "Can we review the first milestone this week?",
    createdAt: AT,
  },
  {
    id: MESSAGE_2,
    threadId: THREAD,
    senderAccountId: CLIENT,
    body: "Yes, Thursday morning works for me.",
    createdAt: AT,
  },
]

const statement = [
  {
    postingId: "01900000-0000-7000-8000-000000000161",
    entryId: "01900000-0000-7000-8000-000000000162",
    reference: "HSBC-001",
    entryKind: "escrow_hold",
    currency: "NGN",
    direction: "debit",
    amount: "5000.0000",
    signedAmount: "-5000.0000",
    activityId: "services.hire",
    occurredAt: AT,
  },
]

const earnings = {
  summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
  entries: [
    {
      id: "01900000-0000-7000-8000-000000000171",
      engagementId: COMPLETED,
      milestoneId: CM1,
      ledgerEntryId: "01900000-0000-7000-8000-000000000172",
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      activityId: "services.offer",
      occurredAt: AT,
    },
  ],
}

const disputes = [
  {
    id: DISPUTE,
    engagementId: ACTIVE,
    milestoneId: M2,
    escrowId: "01900000-0000-7000-8000-000000000152",
    openedByAccountId: CLIENT,
    respondentAccountId: PRO,
    status: "OPENED",
    outcome: null,
    releaseAmount: null,
    refundAmount: null,
    currency: "NGN",
    disputedAmount: "2500.0000",
    createdAt: AT,
    updatedAt: AT,
    resolvedAt: null,
  },
]

function reviewsFor(engagementId, mode) {
  if (engagementId !== COMPLETED) {
    return {
      engagementId: ACTIVE,
      engagementStatus: "ACTIVE",
      completedAt: null,
      reviewWindowClosesAt: null,
      windowOpen: false,
      canSubmit: false,
      myReview: null,
      counterpartyReview: null,
    }
  }
  const counterpartyReviewer = mode === "professional" || mode === "pro-tier0" ? CLIENT : PRO
  const reviewee = counterpartyReviewer === CLIENT ? PRO : CLIENT
  return {
    engagementId: COMPLETED,
    engagementStatus: "COMPLETED",
    completedAt: EARLIER,
    reviewWindowClosesAt: "2026-12-29T10:00:00.000Z",
    windowOpen: true,
    canSubmit: true,
    myReview: null,
    counterpartyReview: {
      id: REVIEW,
      engagementId: COMPLETED,
      reviewerAccountId: counterpartyReviewer,
      revieweeAccountId: reviewee,
      rating: 4,
      comment: "Strong delivery and clear communication.",
      status: "REVEALED",
      createdAt: EARLIER,
      revealedAt: EARLIER,
      moderatedAt: null,
      moderationReason: null,
      response: null,
    },
  }
}

export function createEp03Fixtures() {
  let mode = "client"

  function handle({ pathname, method }) {
    if (method === "GET" && pathname === "/v1/session") {
      return { status: 200, body: sessionFor(mode) }
    }
    if (method === "GET" && pathname === "/v1/wallet/balance") {
      return { status: 200, body: balances }
    }
    if (method === "GET" && pathname === "/v1/wallet/payout-accounts") {
      return { status: 200, body: payoutAccounts }
    }
    if (method === "GET" && pathname === "/v1/wallet/statement") {
      return { status: 200, body: statement }
    }
    if (method === "GET" && pathname === "/v1/notifications") {
      return {
        status: 200,
        body: { data: notifications, page: { hasMore: false, nextCursor: null } },
      }
    }
    if (method === "GET" && pathname === "/v1/activities") {
      return { status: 200, body: activities }
    }
    if (method === "GET" && /^\/v1\/verification\/[^/]+\/status$/.test(pathname)) {
      const lane = pathname.split("/")[3]
      return {
        status: 200,
        body: {
          lane,
          state: "APPROVED",
          reasonCode: null,
          hasActiveSubmission: true,
          updatedAt: AT,
        },
      }
    }
    if (method === "GET" && pathname === "/v1/taxonomy") {
      return {
        status: 200,
        body: {
          nodes: [
            {
              id: PROFESSION,
              taxonomy: "profession",
              level: "profession",
              parentId: null,
              slug: "development",
              name: "Development",
              description: null,
              version: 1,
              effectiveFrom: AT,
              effectiveTo: null,
              isActive: true,
              createdAt: AT,
              updatedAt: AT,
            },
          ],
          attributes: [],
        },
      }
    }
    if (method === "GET" && pathname === "/v1/services/jobs/mine") {
      return { status: 200, body: clientJobs }
    }
    if (method === "GET" && pathname === "/v1/services/jobs") {
      return { status: 200, body: { data: publicJobs, page: { hasMore: false, nextCursor: null } } }
    }
    if (method === "GET" && pathname === "/v1/services/applications/mine") {
      return { status: 200, body: proApplications }
    }
    if (method === "GET" && /^\/v1\/services\/jobs\/[^/]+\/applications$/.test(pathname)) {
      const jobId = pathname.split("/")[4]
      return { status: 200, body: jobId === JOB_OPEN ? [application] : [] }
    }
    if (method === "GET" && pathname === "/v1/services/listings/mine") {
      return { status: 200, body: listings }
    }
    if (method === "GET" && pathname === "/v1/services/listings") {
      return {
        status: 200,
        body: { data: publicListings, page: { hasMore: false, nextCursor: null } },
      }
    }
    if (method === "GET" && pathname === "/v1/services/portfolio") {
      return { status: 200, body: portfolio }
    }
    if (method === "GET" && pathname === "/v1/services/engagements") {
      return { status: 200, body: [activeEngagement, completedEngagement] }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+$/.test(pathname)) {
      const id = pathname.split("/")[4]
      if (id === ACTIVE) return { status: 200, body: activeEngagement }
      if (id === COMPLETED) return { status: 200, body: completedEngagement }
      return {
        status: 404,
        body: { error: { code: "NOT_FOUND", message: "Engagement not found." } },
      }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+\/milestones$/.test(pathname)) {
      const id = pathname.split("/")[4]
      return { status: 200, body: id === COMPLETED ? completedMilestones : activeMilestones }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+\/escrow$/.test(pathname)) {
      const id = pathname.split("/")[4]
      return { status: 200, body: id === COMPLETED ? completedEscrow : activeEscrow }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+\/appointments$/.test(pathname)) {
      const id = pathname.split("/")[4]
      return { status: 200, body: id === ACTIVE ? appointments : [] }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+\/reviews$/.test(pathname)) {
      const id = pathname.split("/")[4]
      return { status: 200, body: reviewsFor(id, mode) }
    }
    if (method === "GET" && /^\/v1\/services\/engagements\/[^/]+\/disputes$/.test(pathname)) {
      const id = pathname.split("/")[4]
      return { status: 200, body: id === ACTIVE ? disputes : [] }
    }
    if (method === "GET" && /^\/v1\/services\/disputes\/[^/]+\/evidence$/.test(pathname)) {
      return { status: 200, body: [] }
    }
    if (
      method === "POST" &&
      /^\/v1\/services\/engagements\/[^/]+\/milestones\/[^/]+\/release$/.test(pathname)
    ) {
      return {
        status: 409,
        body: {
          error: {
            code: "RELEASE_NOT_PERMITTED",
            message: "Release is not permitted for this milestone.",
          },
        },
      }
    }
    if (method === "GET" && pathname === "/v1/services/earnings") {
      return { status: 200, body: earnings }
    }
    if (method === "GET" && pathname === "/v1/services/earnings/withdrawal-eligibility") {
      return {
        status: 200,
        body:
          mode === "pro-tier0"
            ? {
                eligible: false,
                tier: "tier_0",
                payoutAccountRequired: true,
                reasonCode: "KYC_REQUIRED",
              }
            : {
                eligible: true,
                tier: "tier_1",
                payoutAccountRequired: false,
                reasonCode: null,
              },
      }
    }
    if (method === "GET" && pathname === "/v1/messaging/threads") {
      return { status: 200, body: threads }
    }
    if (method === "GET" && /^\/v1\/messaging\/threads\/[^/]+\/messages$/.test(pathname)) {
      return { status: 200, body: messages }
    }
    if (method === "POST" && /^\/v1\/messaging\/threads\/[^/]+\/read$/.test(pathname)) {
      return {
        status: 200,
        body: { threadId: THREAD, accountId: CLIENT, lastReadMessageId: MESSAGE_2, lastReadAt: AT },
      }
    }
    return null
  }

  return {
    handle,
    sessionFor,
    setMode(nextMode) {
      mode = nextMode
    },
    getMode() {
      return mode
    },
  }
}
