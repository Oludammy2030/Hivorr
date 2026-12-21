import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import type { SessionResponse } from "../packages/api-client/src/index"
import { CLIENT_ROUTES } from "../src/app/route-manifest"
import { SliceRoutes } from "../src/app/routes"
import type {
  Application,
  Engagement,
  Job,
  LaneStatus,
  Message,
  MessageThread,
  Notification,
  PublicServiceListing,
  PublicServiceListingDetail,
  WalletBalanceView,
  WalletStatementEntry,
} from "@hivorr/shared"

import { ApiClientError } from "../packages/api-client/src/index"
import { DENIALS } from "../packages/shared/src/index"
import { ClientApplicationsView } from "../src/features/services/client/applications-screen"
import {
  ClientDashboardView,
  type DashboardApplication,
} from "../src/features/services/client/dashboard-screen"
import { ClientDiscoverView } from "../src/features/services/client/discover-screen"
import { ClientJobsView } from "../src/features/services/client/jobs-screen"
import { ClientMessagesView } from "../src/features/services/client/messages-screen"
import { ClientPaymentsView } from "../src/features/services/client/payments-screen"
import { ClientPostJobView } from "../src/features/services/client/post-job-screen"
import { expectResult } from "../src/app/expect-result"
import {
  ClientProfileView,
  type ClientActivityEntry,
} from "../src/features/services/client/profile-screen"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const JOB_ID_2 = "01900000-0000-7000-8000-000000000012"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const APPLICATION_ID_2 = "01900000-0000-7000-8000-000000000022"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const THREAD_ID = "01900000-0000-7000-8000-000000000041"
const MESSAGE_ID = "01900000-0000-7000-8000-000000000042"
const MESSAGE_ID_2 = "01900000-0000-7000-8000-000000000043"
const NOTIFICATION_ID = "01900000-0000-7000-8000-000000000051"
const LISTING_ID = "01900000-0000-7000-8000-000000000061"
const LISTING_ID_2 = "01900000-0000-7000-8000-000000000062"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000071"
const AT = "2026-12-20T10:00:00.000Z"

function session(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    sessionId: "session-1",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "amara@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-21T10:00:00.000Z",
    idleExpiresAt: "2026-12-20T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "amara@example.test",
      displayName: "Amara Diallo",
      status: "active",
    },
    activities: [{ id: "services.hire", state: "ACTIVE" }],
    capabilities: [
      "session.read",
      "services.job.post",
      "services.application.review",
      "wallet.read",
      "messaging.thread.read",
      "messaging.message.send",
      "notification.read",
    ],
    kycTier: "tier_1",
    ...overrides,
  }
}

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: JOB_ID,
    clientAccountId: ACCOUNT_ID,
    businessId: null,
    title: "React build for a fintech dashboard",
    description: "Build the client dashboard with accessible components.",
    professionId: null,
    budgetAmount: "3500.0000",
    currency: "NGN",
    locationText: "Remote",
    status: "OPEN",
    publishedAt: AT,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function application(overrides: Partial<Application> = {}): Application {
  return {
    id: APPLICATION_ID,
    jobId: JOB_ID,
    professionalAccountId: OTHER_ACCOUNT_ID,
    coverNote: "I have seven years of React experience.",
    proposedAmount: "4500.0000",
    currency: "NGN",
    status: "SUBMITTED",
    submittedAt: AT,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function engagement(overrides: Partial<Engagement> = {}): Engagement {
  return {
    id: ENGAGEMENT_ID,
    jobId: JOB_ID,
    applicationId: APPLICATION_ID,
    clientAccountId: ACCOUNT_ID,
    professionalAccountId: OTHER_ACCOUNT_ID,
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
      description: "Full engagement terms.",
      clientAccountId: ACCOUNT_ID,
      professionalAccountId: OTHER_ACCOUNT_ID,
      jobId: JOB_ID,
      applicationId: APPLICATION_ID,
      totalAmount: "5000.0000",
      currency: "NGN",
      releaseArrangement: "milestone",
      milestones: [
        {
          sequence: 1,
          title: "Full build",
          description: null,
          amount: "5000.0000",
          currency: "NGN",
          dueAt: null,
        },
      ],
    },
    completedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function listing(overrides: Partial<PublicServiceListing> = {}): PublicServiceListing {
  return {
    id: LISTING_ID,
    title: "Zulu Design System",
    description: "Accessible interface design for web products.",
    professionId: null,
    skills: ["Figma", "Prototyping"],
    rateAmount: "12000.0000",
    currency: "NGN",
    status: "PUBLISHED",
    publishedAt: AT,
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
    postingId: "01900000-0000-7000-8000-000000000081",
    entryId: "01900000-0000-7000-8000-000000000082",
    reference: "HSBC-001",
    entryKind: "escrow_hold",
    currency: "NGN",
    direction: "debit",
    amount: "5000.0000",
    signedAmount: "-5000.0000",
    activityId: "services.hire",
    occurredAt: AT,
    ...overrides,
  }
}

function thread(overrides: Partial<MessageThread> = {}): MessageThread {
  return {
    id: THREAD_ID,
    contextType: "job",
    contextId: JOB_ID,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function message(overrides: Partial<Message> = {}): Message {
  return {
    id: MESSAGE_ID,
    threadId: THREAD_ID,
    senderAccountId: OTHER_ACCOUNT_ID,
    body: "I have pushed the first sprint to the repository.",
    createdAt: AT,
    ...overrides,
  }
}

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: NOTIFICATION_ID,
    recipientAccountId: ACCOUNT_ID,
    eventType: "milestone.submitted",
    templateKey: "milestone.submitted",
    templateVersion: 1,
    title: "Deliverable submitted",
    body: "A deliverable has been submitted for your review.",
    readAt: null,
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

function render(path: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={path}>{element}</StaticRouter>)
}

function noop() {
  return undefined
}

describe("Client API response guard", () => {
  it("returns successful bodies unchanged", () => {
    const data = { id: "job-1", status: "DRAFT" }
    expect(expectResult(data)).toBe(data)
    expect(expectResult(null)).toBeNull()
    expect(expectResult([])).toEqual([])
  })

  it("turns a returned error envelope into an ApiClientError", () => {
    expect(() =>
      expectResult({
        error: { code: "ACTIVITY_INACTIVE", message: "Activate Hire before publishing." },
      }),
    ).toThrowError(ApiClientError)
    try {
      expectResult({
        error: { code: "ACTIVITY_INACTIVE", message: "Activate Hire before publishing." },
      })
    } catch (error) {
      expect(error).toBeInstanceOf(ApiClientError)
      expect((error as ApiClientError).code).toBe("ACTIVITY_INACTIVE")
      expect((error as ApiClientError).message).toBe("Activate Hire before publishing.")
    }
  })
})

describe("Client (Hire) route manifest", () => {
  it("exposes every Client screen at its registered path", () => {
    expect(CLIENT_ROUTES.map((route) => route.path)).toEqual([
      "/explore/hire",
      "/explore/hire/services",
      "/explore/hire/post-job",
      "/explore/hire/jobs",
      "/explore/hire/applications",
      "/messages",
      "/explore/hire/payments",
      "/profile",
      "/explore/hire/contracts",
    ])
    const screens = Object.fromEntries(
      CLIENT_ROUTES.map((route) => [route.id, <p key={route.id}>{route.title} screen</p>]),
    )
    for (const route of CLIENT_ROUTES) {
      const html = renderToStaticMarkup(
        <StaticRouter location={route.path}>
          <SliceRoutes screens={screens} />
        </StaticRouter>,
      )
      expect(html, route.path).toContain(`${route.title.replaceAll("&", "&amp;")} screen`)
    }
    expect(
      renderToStaticMarkup(
        <StaticRouter location="/explore/market">
          <SliceRoutes screens={screens} />
        </StaticRouter>,
      ),
    ).toContain("Page not found")
  })
})

describe("Client screen token discipline and no client calculation", () => {
  const hireRoot = path.resolve("src/features/services/client")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  const files = readdirSync(hireRoot)
    .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
    .map((entry) => ({ name: entry, source: readFileSync(path.join(hireRoot, entry), "utf8") }))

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

describe("Client dashboard", () => {
  it("renders server-returned workspace values and links", () => {
    const html = render(
      "/explore/hire",
      <ClientDashboardView
        session={session()}
        jobs={[job()]}
        engagements={[engagement()]}
        balances={[balance()]}
        notifications={[notification()]}
        applications={[{ job: job(), application: application() } as DashboardApplication]}
        onMarkRead={noop}
      />,
    )
    expect(html).toContain("I WANT TO HIRE")
    expect(html).toContain("Welcome back, Amara Diallo.")
    expect(html).toContain("React build for a fintech dashboard")
    expect(html).toContain("NGN 3500.0000")
    expect(html).toContain("NGN 120000.0000")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("Deliverable submitted")
    expect(html).toContain("Mark read")
    expect(html).toContain("/explore/hire/post-job")
    expect(html).toContain("/explore/hire/applications?jobId=")
    expect(html).toContain("/messages?contextType=job&amp;contextId=")
    expect(html).not.toContain("$")
  })

  it("shows explicit empty and denial states", () => {
    const html = render(
      "/explore/hire",
      <ClientDashboardView
        session={session()}
        jobs={[]}
        engagements={[]}
        balances={[]}
        notifications={[]}
        applications={[]}
        denial={DENIALS.ACTIVITY_INACTIVE}
      />,
    )
    expect(html).toContain("No jobs yet")
    expect(html).toContain("No notifications yet.")
    expect(html).toContain("That activity is switched off")
    expect(html).toContain("/activities")
  })

  it("warns when Hire is not active from the session state", () => {
    const html = render(
      "/explore/hire",
      <ClientDashboardView
        session={session({ activities: [{ id: "services.hire", state: "RESTRICTED" }] })}
        jobs={[]}
        engagements={[]}
        balances={[]}
        notifications={[]}
        applications={[]}
      />,
    )
    expect(html).toContain("Hire activity is not active")
    expect(html).toContain("RESTRICTED")
  })
})

describe("Client Find Services", () => {
  function discoverProps() {
    return {
      listings: [listing(), listing({ id: LISTING_ID_2, title: "Alpha Dev Studio" })],
      hasMore: false,
      searchInput: "",
      onSearchInputChange: noop,
      onSearchSubmit: noop,
      professionId: "",
      professionOptions: [{ value: "01900000-0000-7000-8000-000000000091", label: "Development" }],
      onProfessionChange: noop,
      onClearFilters: noop,
      onSelectListing: noop,
      onCloseDetail: noop,
    }
  }

  it("preserves the server-returned order and values without client sorting", () => {
    const html = render("/explore/hire/services", <ClientDiscoverView {...discoverProps()} />)
    expect(html.indexOf("Zulu Design System")).toBeGreaterThan(-1)
    expect(html.indexOf("Zulu Design System")).toBeLessThan(html.indexOf("Alpha Dev Studio"))
    expect(html).toContain("NGN 12000.0000")
    expect(html).toContain("Figma")
    expect(html).toContain("Development")
    expect(html).not.toContain("$")
  })

  it("renders empty, denial and detail portfolio states", () => {
    const detail: PublicServiceListingDetail = {
      ...listing(),
      portfolio: [
        {
          id: "01900000-0000-7000-8000-000000000063",
          title: "Published case study",
          description: "A public portfolio item.",
          mediaKey: "public-media/portfolio/example.png",
          professionId: null,
          status: "PUBLISHED",
        },
      ],
    }
    const html = render(
      "/explore/hire/services",
      <ClientDiscoverView
        {...discoverProps()}
        listings={[]}
        searchInput="architect"
        denial={DENIALS.ACTIVITY_INACTIVE}
        selectedListingId={LISTING_ID}
        detail={detail}
      />,
    )
    expect(html).toContain("No professionals found")
    expect(html).toContain("That activity is switched off")
    expect(html).toContain("Published case study")
    expect(html).toContain("A public portfolio item.")
    expect(html).not.toContain("public-media/portfolio/example.png")
  })
})

describe("Client Post a Job", () => {
  function postJobProps() {
    return {
      title: "Senior React Developer",
      onTitleChange: noop,
      description: "Build the dashboard.",
      onDescriptionChange: noop,
      budgetAmount: "3500",
      onBudgetAmountChange: noop,
      locationText: "Remote",
      onLocationTextChange: noop,
      professionId: "",
      professionOptions: [],
      onProfessionChange: noop,
      onSubmit: noop,
      onReset: noop,
      confirmPublish: false,
      onPublishRequest: noop,
      onConfirmPublish: noop,
      onClosePublish: noop,
    }
  }

  it("renders the job form and saves a draft before publish is available", () => {
    const form = render("/explore/hire/post-job", <ClientPostJobView {...postJobProps()} />)
    expect(form).toContain("Post a New Job")
    expect(form).toContain("Job Title *")
    expect(form).toContain("Description *")
    expect(form).toContain("Budget (NGN) *")
    expect(form).toContain("Save job draft")
    expect(form).not.toContain("Service Type")
    expect(form).not.toContain("Deadline")

    const draft = render(
      "/explore/hire/post-job",
      <ClientPostJobView
        {...postJobProps()}
        draftJob={job({ status: "DRAFT", publishedAt: null })}
      />,
    )
    expect(draft).toContain("Draft saved")
    expect(draft).toContain("Publish job")
    expect(draft).toContain("View My Jobs")
    expect(draft).toContain("NGN 3500.0000")

    const published = render(
      "/explore/hire/post-job",
      <ClientPostJobView {...postJobProps()} draftJob={job({ status: "OPEN" })} />,
    )
    expect(published).toContain("Job posted!")
  })

  it("shows server denials on draft creation and publish", () => {
    const createDenied = render(
      "/explore/hire/post-job",
      <ClientPostJobView {...postJobProps()} createDenial={DENIALS.ACTIVITY_INACTIVE} />,
    )
    expect(createDenied).toContain("That activity is switched off")
    expect(createDenied).toContain("/activities")

    const publishDenied = render(
      "/explore/hire/post-job",
      <ClientPostJobView
        {...postJobProps()}
        draftJob={job({ status: "DRAFT", publishedAt: null })}
        confirmPublish
        publishDenial={DENIALS.ACTIVITY_INACTIVE}
      />,
    )
    const dialog = publishDenied.slice(publishDenied.indexOf('role="dialog"'))
    expect(dialog).toContain("That activity is switched off")
    expect(dialog).toContain("Close")
    expect(dialog).not.toContain(">Publish job</button>")
  })
})

describe("Client My Jobs", () => {
  it("renders status-specific server actions and exact amounts", () => {
    const jobs = [
      job({ id: JOB_ID, status: "DRAFT", publishedAt: null }),
      job({ id: JOB_ID_2, title: "Open role", status: "OPEN" }),
      job({
        id: "01900000-0000-7000-8000-000000000013",
        title: "Paused role",
        status: "PAUSED",
      }),
      job({
        id: "01900000-0000-7000-8000-000000000014",
        title: "Closed role",
        status: "CLOSED",
      }),
    ]
    const html = render(
      "/explore/hire/jobs",
      <ClientJobsView
        jobs={jobs}
        filter="ALL"
        onFilterChange={noop}
        onActionRequest={noop}
        onConfirmAction={noop}
        onCloseAction={noop}
      />,
    )
    expect(html).toContain("My Posted Jobs")
    expect(html).toContain("NGN 3500.0000")
    expect(html).toContain("Publish job")
    expect(html).toContain("Pause job")
    expect(html).toContain("Resume job")
    expect(html).toContain("Close job")
    expect(html).toContain("Cancel job")
    expect(html).toContain("/explore/hire/applications?jobId=")
    expect(html).toContain("/messages?contextType=job&amp;contextId=")
    expect(html).not.toContain("$")
  })

  it("shows empty, filtered-empty and action denial states", () => {
    const empty = render(
      "/explore/hire/jobs",
      <ClientJobsView
        jobs={[]}
        filter="ALL"
        onFilterChange={noop}
        onActionRequest={noop}
        onConfirmAction={noop}
        onCloseAction={noop}
      />,
    )
    expect(empty).toContain("No jobs yet")

    const filtered = render(
      "/explore/hire/jobs",
      <ClientJobsView
        jobs={[job({ status: "OPEN" })]}
        filter="DRAFT"
        onFilterChange={noop}
        onActionRequest={noop}
        onConfirmAction={noop}
        onCloseAction={noop}
      />,
    )
    expect(filtered).toContain("No jobs match this filter")

    const denied = render(
      "/explore/hire/jobs",
      <ClientJobsView
        jobs={[job({ status: "DRAFT" })]}
        filter="ALL"
        onFilterChange={noop}
        onActionRequest={noop}
        pendingAction={{ job: job({ status: "DRAFT" }), action: "publish" }}
        actionDenial={DENIALS.ACTIVITY_INACTIVE}
        onConfirmAction={noop}
        onCloseAction={noop}
      />,
    )
    const dialog = denied.slice(denied.indexOf('role="dialog"'))
    expect(dialog).toContain("That activity is switched off")
    expect(dialog).toContain("Close")
  })
})

describe("Client Applications", () => {
  it("renders applications with server statuses, amounts and permitted decisions", () => {
    const html = render(
      "/explore/hire/applications",
      <ClientApplicationsView
        jobs={[job()]}
        selectedJobId={JOB_ID}
        onSelectJob={noop}
        applications={[
          application(),
          application({
            id: APPLICATION_ID_2,
            professionalAccountId: "44444444-4444-4444-8444-444444444444",
            status: "SHORTLISTED",
            coverNote: "Shortlisted applicant note.",
          }),
        ]}
        onDecisionRequest={noop}
        onConfirmDecision={noop}
        onCloseDecision={noop}
      />,
    )
    expect(html).toContain("Applications")
    expect(html).toContain("I have seven years of React experience.")
    expect(html).toContain("Shortlisted applicant note.")
    expect(html).toContain("NGN 4500.0000")
    expect(html).toContain("Shortlist")
    expect(html).toContain("Accept")
    expect(html).toContain("Reject")
    expect(html).toContain(OTHER_ACCOUNT_ID)
    expect(html).not.toContain("$")
  })

  it("shows empty and denial states", () => {
    const noJobs = render(
      "/explore/hire/applications",
      <ClientApplicationsView
        jobs={[]}
        selectedJobId=""
        onSelectJob={noop}
        applications={[]}
        onDecisionRequest={noop}
        onConfirmDecision={noop}
        onCloseDecision={noop}
      />,
    )
    expect(noJobs).toContain("Post a job to receive applications")

    const noApps = render(
      "/explore/hire/applications",
      <ClientApplicationsView
        jobs={[job()]}
        selectedJobId={JOB_ID}
        onSelectJob={noop}
        applications={[]}
        denial={DENIALS.FORBIDDEN}
        onDecisionRequest={noop}
        onConfirmDecision={noop}
        onCloseDecision={noop}
      />,
    )
    expect(noApps).toContain("No applications yet for this job")
    expect(noApps).toContain("Not allowed on this account")
  })
})

describe("Client Messages", () => {
  function messagesProps() {
    return {
      session: session(),
      threads: [thread()],
      selectedThreadId: THREAD_ID,
      onSelectThread: noop,
      messages: [
        message(),
        message({
          id: MESSAGE_ID_2,
          senderAccountId: ACCOUNT_ID,
          body: "Thanks, I will review it now.",
        }),
      ],
      threadSearch: "",
      onThreadSearchChange: noop,
      newThreadOpen: false,
      onToggleNewThread: noop,
      newContextType: "job" as const,
      onNewContextTypeChange: noop,
      newContextId: "",
      onNewContextIdChange: noop,
      onCreateThread: noop,
      messageBody: "Looks good",
      onMessageBodyChange: noop,
      onSendMessage: noop,
      onMarkRead: noop,
      mobileShowChat: true,
      onBackToList: noop,
    }
  }

  it("renders thread context, message bodies and real messaging controls", () => {
    const html = render("/messages", <ClientMessagesView {...messagesProps()} />)
    expect(html).toContain("Messages")
    expect(html).toContain("Job")
    expect(html).toContain(JOB_ID)
    expect(html).toContain("I have pushed the first sprint to the repository.")
    expect(html).toContain("Thanks, I will review it now.")
    expect(html).toContain("Send")
    expect(html).toContain("Mark read")
    expect(html).toContain("New thread")
    expect(html).not.toContain("Phone")
    expect(html).not.toContain("Video")
    expect(html).not.toContain("Paperclip")
  })

  it("renders empty, new-thread and denial states", () => {
    const html = render(
      "/messages",
      <ClientMessagesView
        {...messagesProps()}
        threads={[]}
        selectedThreadId=""
        messages={[]}
        newThreadOpen
        newThreadDenial={DENIALS.NOT_FOUND}
        denial={DENIALS.ACTIVITY_INACTIVE}
      />,
    )
    expect(html).toContain("No conversations yet")
    expect(html).toContain("Open thread")
    expect(html).toContain("That could not be found")
    expect(html).toContain("That activity is switched off")

    const chatDenied = render(
      "/messages",
      <ClientMessagesView
        {...messagesProps()}
        messages={[]}
        actionDenial={DENIALS.FORBIDDEN}
        onDismissActionDenial={noop}
      />,
    )
    expect(chatDenied).toContain("Not allowed on this account")
  })
})

describe("Client Payments", () => {
  function paymentsProps() {
    return {
      kycTier: "tier_1" as const,
      balances: [balance()],
      entries: [statementEntry()],
      accounts: [
        {
          id: PAYOUT_ACCOUNT_ID,
          bankCode: "058",
          bankName: "GTBank",
          accountName: "Amara Diallo",
          accountNumberMasked: "******4182",
          state: "verified" as const,
          boundAt: AT,
          createdAt: AT,
        },
      ],
      hasMore: false,
      onLoadMore: noop,
    }
  }

  it("renders server wallet values, statement rows and payout accounts", () => {
    const html = render("/explore/hire/payments", <ClientPaymentsView {...paymentsProps()} />)
    expect(html).toContain("Payments")
    expect(html).toContain("NGN 125000.0000")
    expect(html).toContain("NGN 120000.0000")
    expect(html).toContain("NGN -5000.0000")
    expect(html).toContain("HSBC-001")
    expect(html).toContain("GTBank")
    expect(html).toContain("/wallet")
    expect(html).not.toContain("VISA")
    expect(html).not.toContain("$")
  })

  it("shows tier-0 notice, empty and denial states", () => {
    const html = render(
      "/explore/hire/payments",
      <ClientPaymentsView
        {...paymentsProps()}
        kycTier="tier_0"
        balances={[]}
        entries={[]}
        accounts={[]}
        denial={DENIALS.KYC_REQUIRED}
      />,
    )
    expect(html).toContain("Withdrawals and payout accounts open at tier 1")
    expect(html).toContain("No payment records yet")
    expect(html).toContain("No payout account yet")
    expect(html).toContain("Raise your tier first")
    expect(html).toContain("/verification")
  })
})

describe("Client Profile", () => {
  it("renders session, activity, lane and payout state from the server", () => {
    const activities: readonly ClientActivityEntry[] = [
      { id: "services.hire", state: "ACTIVE" },
      { id: "services.offer", state: "INACTIVE" },
    ]
    const html = render(
      "/profile",
      <ClientProfileView
        session={session()}
        activities={activities}
        lanes={[lane(), lane({ lane: "kyc", state: "SUBMITTED" })]}
        payoutAccounts={[
          {
            id: PAYOUT_ACCOUNT_ID,
            bankCode: "058",
            bankName: "GTBank",
            accountName: "Amara Diallo",
            accountNumberMasked: "******4182",
            state: "verified",
            boundAt: AT,
            createdAt: AT,
          },
        ]}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Profile &amp; Settings")
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("amara@example.test")
    expect(html).toContain("Active")
    expect(html).toContain("Inactive")
    expect(html).toContain("Approved")
    expect(html).toContain("Submitted")
    expect(html).toContain("GTBank")
    expect(html).toContain("Sign out")
    expect(html).toContain("/verification")
    expect(html).toContain("/activities")
    expect(html).not.toContain("Save changes")
    expect(html).not.toContain("Preferences")
  })

  it("shows an explicit denial state", () => {
    const html = render(
      "/profile",
      <ClientProfileView
        session={session()}
        activities={[]}
        lanes={[]}
        payoutAccounts={[]}
        denial={DENIALS.SERVICE_UNAVAILABLE}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Temporarily unavailable")
    expect(html).toContain("No payout account yet")
  })
})
