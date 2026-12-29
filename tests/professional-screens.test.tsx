import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { ReactNode } from "react"

import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import type { SessionResponse } from "../packages/api-client/src/index"
import type {
  Application,
  Engagement,
  LaneStatus,
  PortfolioItem,
  PublicJob,
  ServiceListing,
  ServicesEarningsView,
  ServicesWithdrawalEligibility,
  WalletBalanceView,
} from "@hivorr/shared"

import { DENIALS } from "../packages/shared/src/index"
import { ProAnalysisView } from "../src/features/services/professional/analysis-screen"
import { ProDashboardView } from "../src/features/services/professional/dashboard-screen"
import { ProDiscoverView } from "../src/features/services/professional/discover-screen"
import { ProEarningsView } from "../src/features/services/professional/earnings-screen"
import { ProJobsView } from "../src/features/services/professional/jobs-screen"
import { ProListingsPanel } from "../src/features/services/professional/listings-panel"
import { ProPortfolioPanel } from "../src/features/services/professional/portfolio-panel"
import {
  ProProfileOverview,
  type ProActivityEntry,
  type ProPayoutAccount,
} from "../src/features/services/professional/profile-overview"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const CLIENT_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const LISTING_ID = "01900000-0000-7000-8000-000000000051"
const LISTING_ID_2 = "01900000-0000-7000-8000-000000000052"
const PORTFOLIO_ID = "01900000-0000-7000-8000-000000000061"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000071"
const PROFESSION_ID = "01900000-0000-7000-8000-000000000091"
const MEDIA_KEY = `public-media/portfolio/${ACCOUNT_ID}/01900000-0000-7000-8000-000000000062.jpg`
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
    activities: [{ id: "services.offer", state: "ACTIVE" }],
    capabilities: [
      "session.read",
      "services.job.apply",
      "services.service.publish",
      "services.earnings.receive",
      "wallet.read",
      "messaging.thread.read",
    ],
    kycTier: "tier_1",
    ...overrides,
  }
}

function listing(overrides: Partial<ServiceListing> = {}): ServiceListing {
  return {
    id: LISTING_ID,
    professionalAccountId: ACCOUNT_ID,
    title: "Full-stack web application build",
    description: "Build accessible web applications from design to deployment.",
    professionId: PROFESSION_ID,
    skills: ["React", "TypeScript"],
    rateAmount: "25000.0000",
    currency: "NGN",
    status: "DRAFT",
    publishedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function portfolioItem(overrides: Partial<PortfolioItem> = {}): PortfolioItem {
  return {
    id: PORTFOLIO_ID,
    professionalAccountId: ACCOUNT_ID,
    title: "Fintech analytics dashboard",
    description: "A server-rendered analytics dashboard for a fintech client.",
    mediaKey: MEDIA_KEY,
    professionId: PROFESSION_ID,
    status: "PUBLISHED",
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
    clientAccountId: CLIENT_ACCOUNT_ID,
    professionalAccountId: ACCOUNT_ID,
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
      clientAccountId: CLIENT_ACCOUNT_ID,
      professionalAccountId: ACCOUNT_ID,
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

function job(overrides: Partial<PublicJob> = {}): PublicJob {
  return {
    id: JOB_ID,
    title: "React build for a fintech dashboard",
    description: "Build the client dashboard with accessible components.",
    professionId: null,
    budgetAmount: "3500.0000",
    currency: "NGN",
    locationText: "Remote",
    status: "OPEN",
    publishedAt: AT,
    ...overrides,
  }
}

function application(overrides: Partial<Application> = {}): Application {
  return {
    id: APPLICATION_ID,
    jobId: JOB_ID,
    professionalAccountId: ACCOUNT_ID,
    coverNote: "I have seven years of React experience.",
    proposedAmount: "4500.0000",
    currency: "NGN",
    status: "DRAFT",
    submittedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

function earnings(overrides: Partial<ServicesEarningsView> = {}): ServicesEarningsView {
  return {
    summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
    entries: [
      {
        id: "01900000-0000-7000-8000-000000000081",
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        ledgerEntryId: "01900000-0000-7000-8000-000000000082",
        currency: "NGN",
        gross: "5000.0000",
        fee: "250.0000",
        net: "4750.0000",
        activityId: "services.offer",
        occurredAt: AT,
      },
    ],
    ...overrides,
  }
}

function eligibility(
  overrides: Partial<ServicesWithdrawalEligibility> = {},
): ServicesWithdrawalEligibility {
  return {
    eligible: true,
    tier: "tier_1",
    payoutAccountRequired: false,
    reasonCode: null,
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

function payoutAccount(overrides: Partial<ProPayoutAccount> = {}): ProPayoutAccount {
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

function render(path: string, element: ReactNode): string {
  return renderToStaticMarkup(<StaticRouter location={path}>{element}</StaticRouter>)
}

function noop() {
  return undefined
}

describe("Professional screen token discipline and no client calculation", () => {
  const proRoot = path.resolve("src/features/services/professional")
  const theme = readFileSync(path.resolve("src/styles/theme.css"), "utf8")
  const declaredTokens = new Set(
    [...theme.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)].map((match) => match[1] as string),
  )
  const files = readdirSync(proRoot)
    .filter((entry) => /\.(?:ts|tsx)$/.test(entry))
    .map((entry) => ({ name: entry, source: readFileSync(path.join(proRoot, entry), "utf8") }))
  const combined = files.map((file) => file.source).join("\n")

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

  it("contains no client financial arithmetic or ranking sort", () => {
    for (const file of files) {
      const code = file.source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      expect(code, file.name).not.toMatch(/\bparseFloat\b|\bparseInt\b|\bNumber\(/)
      expect(code, file.name).not.toMatch(/\.reduce\(/)
      expect(code, file.name).not.toMatch(/\.sort\(/)
    }
  })

  it("uses only the public-media portfolio upload and never private evidence", () => {
    expect(combined).toContain("beginPortfolioMediaUpload")
    expect(combined).not.toContain("private-documents")
    expect(combined).not.toContain("createVerificationEvidence")
    expect(combined).not.toContain("evidenceId")
    expect(combined).not.toContain("submitDeliverable")
  })
})

describe("Professional Dashboard", () => {
  it("renders server-returned earnings, engagements, listings and jobs", () => {
    const html = render(
      "/earn/services",
      <ProDashboardView
        session={session()}
        earnings={earnings()}
        engagements={[engagement()]}
        listings={[listing(), listing({ id: LISTING_ID_2, status: "PUBLISHED", publishedAt: AT })]}
        portfolio={[portfolioItem()]}
        jobs={[job()]}
        lanes={[
          lane(),
          lane({ lane: "trade", state: "APPROVED" }),
          lane({ lane: "kyc", state: "APPROVED" }),
        ]}
      />,
    )
    expect(html).toContain("I WANT TO OFFER MY SERVICES")
    expect(html).toContain("Welcome back, Amara Diallo.")
    expect(html).toContain("NGN 4750.0000")
    expect(html).toContain("Fintech dashboard engagement")
    expect(html).toContain("React build for a fintech dashboard")
    expect(html).toContain("NGN 3500.0000")
    expect(html).toContain("/earn/services/find-work")
    expect(html).toContain("/earn/services/messages?contextType=engagement&amp;contextId=")
    expect(html).not.toContain("$")
  })

  it("shows verification and offer-activity notices and explicit empty states", () => {
    const html = render(
      "/earn/services",
      <ProDashboardView
        session={session({ activities: [{ id: "services.offer", state: "RESTRICTED" }] })}
        earnings={earnings()}
        engagements={[]}
        listings={[]}
        portfolio={[]}
        jobs={[]}
        lanes={[lane({ state: "SUBMITTED" }), lane({ lane: "trade", state: "NOT_STARTED" })]}
        denial={DENIALS.VERIFICATION_REQUIRED}
      />,
    )
    expect(html).toContain("Offer services is not active")
    expect(html).toContain("Verification needed before publishing or applying")
    expect(html).toContain("No active jobs yet")
    expect(html).toContain("No recommended jobs yet")
    expect(html).toContain("Verification needed first")
    expect(html).toContain("/verification")
  })
})

describe("Professional Find Work", () => {
  function discoverProps(overrides: Partial<Parameters<typeof ProDiscoverView>[0]> = {}) {
    return {
      session: session(),
      jobs: [job()],
      applications: [],
      hasMore: false,
      searchInput: "",
      onSearchInputChange: noop,
      onSearchSubmit: noop,
      professionId: "",
      professionOptions: [{ value: PROFESSION_ID, label: "Development" }],
      onProfessionChange: noop,
      locationInput: "",
      onLocationInputChange: noop,
      onApplyLocation: noop,
      onClearFilters: noop,
      onStartApply: noop,
      onCancelApply: noop,
      coverNote: "",
      onCoverNoteChange: noop,
      proposedAmount: "",
      onProposedAmountChange: noop,
      onSaveDraft: noop,
      onSubmitApplication: noop,
      ...overrides,
    }
  }

  it("renders server-ordered jobs, amounts and application status", () => {
    const html = render(
      "/earn/services/find-work",
      <ProDiscoverView
        {...discoverProps({
          jobs: [
            job({ title: "Zulu role" }),
            job({ id: "01900000-0000-7000-8000-000000000012", title: "Alpha role" }),
          ],
          applications: [application({ status: "SUBMITTED", submittedAt: AT })],
        })}
      />,
    )
    expect(html).toContain("Find Work")
    expect(html.indexOf("Zulu role")).toBeLessThan(html.indexOf("Alpha role"))
    expect(html).toContain("NGN 3500.0000")
    expect(html).toContain("Submitted")
    expect(html).not.toContain("$")
  })

  it("shows the draft form and verification denial for an unverified professional", () => {
    const html = render(
      "/earn/services/find-work",
      <ProDiscoverView
        {...discoverProps({
          session: session({ capabilities: ["session.read"] }),
          applyingJob: job(),
          coverNote: "I can deliver this.",
          proposedAmount: "4500",
          formDenial: DENIALS.VERIFICATION_REQUIRED,
        })}
      />,
    )
    expect(html).toContain("Verification needed before submitting")
    expect(html).toContain("Apply for React build for a fintech dashboard")
    expect(html).toContain("Cover note *")
    expect(html).toContain("Save draft")
    expect(html).toContain("Submit application")
    expect(html).toContain("Verification needed first")
    expect(html).toContain("/verification")
  })

  it("shows an explicit empty state and query denial", () => {
    const html = render(
      "/earn/services/find-work",
      <ProDiscoverView
        {...discoverProps({
          jobs: [],
          searchInput: "architect",
          denial: DENIALS.ACTIVITY_INACTIVE,
        })}
      />,
    )
    expect(html).toContain("No open jobs found")
    expect(html).toContain("That activity is switched off")
  })
})

describe("Professional My Jobs", () => {
  function jobsProps(overrides: Partial<Parameters<typeof ProJobsView>[0]> = {}) {
    return {
      session: session(),
      engagements: [engagement()],
      applications: [],
      tab: "active" as const,
      onTabChange: noop,
      onActionRequest: noop,
      onConfirmAction: noop,
      onCloseAction: noop,
      ...overrides,
    }
  }

  it("renders active engagements with server amounts and messages links", () => {
    const html = render("/earn/services/jobs", <ProJobsView {...jobsProps()} />)
    expect(html).toContain("My Jobs")
    expect(html).toContain("Fintech dashboard engagement")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("/earn/services/messages?contextType=engagement&amp;contextId=")
    expect(html).not.toContain("$")
  })

  it("shows draft submit, withdrawal, empty and denial states", () => {
    const applied = render(
      "/earn/services/jobs",
      <ProJobsView
        {...jobsProps({
          tab: "applied",
          applications: [
            application(),
            application({
              id: "01900000-0000-7000-8000-000000000022",
              jobId: "01900000-0000-7000-8000-000000000012",
              status: "SUBMITTED",
              submittedAt: AT,
            }),
          ],
        })}
      />,
    )
    expect(applied).toContain("Submit application")
    expect(applied).toContain("Withdraw")
    expect(applied).toContain("NGN 4500.0000")

    const denied = render(
      "/earn/services/jobs",
      <ProJobsView
        {...jobsProps({
          tab: "applied",
          applications: [application()],
          pendingAction: { application: application(), action: "submit" },
          actionDenial: DENIALS.VERIFICATION_REQUIRED,
        })}
      />,
    )
    const dialog = denied.slice(denied.indexOf('role="dialog"'))
    expect(dialog).toContain("Submit this application?")
    expect(dialog).toContain("Verification needed first")
    expect(dialog).toContain("Close")

    const empty = render(
      "/earn/services/jobs",
      <ProJobsView
        {...jobsProps({ tab: "completed", engagements: [], denial: DENIALS.NOT_FOUND })}
      />,
    )
    expect(empty).toContain("No completed jobs yet")
    expect(empty).toContain("That could not be found")
  })
})

describe("Professional Earnings", () => {
  function earningsProps(overrides: Partial<Parameters<typeof ProEarningsView>[0]> = {}) {
    return {
      session: session(),
      earnings: earnings(),
      eligibility: eligibility(),
      balances: [balance()],
      ...overrides,
    }
  }

  it("renders server gross, fee, net and wallet values without calculation", () => {
    const html = render("/earn/services/earnings", <ProEarningsView {...earningsProps()} />)
    expect(html).toContain("Earnings")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("NGN 250.0000")
    expect(html).toContain("NGN 4750.0000")
    expect(html).toContain("NGN 125000.0000")
    expect(html).toContain("NGN 120000.0000")
    expect(html).toContain("Eligible to withdraw")
    expect(html).toContain("No client calculation")
    expect(html).not.toContain("$")
  })

  it("shows the tier-0 block, ineligibility reason and denial states", () => {
    const html = render(
      "/earn/services/earnings",
      <ProEarningsView
        {...earningsProps({
          session: session({ kycTier: "tier_0" }),
          eligibility: eligibility({
            eligible: false,
            tier: "tier_0",
            payoutAccountRequired: true,
            reasonCode: "KYC_REQUIRED",
          }),
          denial: DENIALS.SERVICE_UNAVAILABLE,
        })}
      />,
    )
    expect(html).toContain("Withdrawals and payout accounts open at tier 1")
    expect(html).toContain("Your account is at tier 0")
    expect(html).toContain("/verification")
    expect(html).toContain("Temporarily unavailable")

    const held = render(
      "/earn/services/earnings",
      <ProEarningsView
        {...earningsProps({
          eligibility: eligibility({
            eligible: false,
            tier: "tier_1",
            payoutAccountRequired: false,
            reasonCode: "FINANCIAL_HOLD",
          }),
        })}
      />,
    )
    expect(held).toContain("Account financial hold")
    expect(held).toContain("Reason: Financial hold")
    expect(held).not.toContain("Reason: FINANCIAL_HOLD")
    expect(held).not.toContain("/verification")
  })
})

describe("Professional Earnings Analysis", () => {
  it("renders server breakdown and work status without period averages", () => {
    const html = render(
      "/earn/services/analysis",
      <ProAnalysisView
        session={session()}
        earnings={earnings()}
        engagements={[
          engagement(),
          engagement({
            id: "01900000-0000-7000-8000-000000000032",
            status: "COMPLETED",
            completedAt: AT,
          }),
        ]}
        eligibility={eligibility()}
      />,
    )
    expect(html).toContain("Earnings Analysis")
    expect(html).toContain("NGN 5000.0000")
    expect(html).toContain("NGN 250.0000")
    expect(html).toContain("NGN 4750.0000")
    expect(html).toContain("Recognised job breakdown")
    expect(html).toContain("Eligible")
    expect(html).toContain("No client calculation")
    expect(html).not.toContain("Average per job")
    expect(html).not.toContain("Selected period")
    expect(html).not.toContain("$")
  })
})

describe("Professional Profile and portfolio", () => {
  const activities: readonly ProActivityEntry[] = [
    { id: "services.offer", state: "ACTIVE" },
    { id: "services.hire", state: "INACTIVE" },
  ]

  it("renders profile overview with server lanes, activities and payout accounts", () => {
    const html = render(
      "/earn/services/profile",
      <ProProfileOverview
        session={session()}
        activities={activities}
        lanes={[
          lane(),
          lane({ lane: "trade", state: "SUBMITTED" }),
          lane({ lane: "kyc", state: "NOT_STARTED" }),
        ]}
        payoutAccounts={[payoutAccount()]}
        onSignOut={noop}
      />,
    )
    expect(html).toContain("Amara Diallo")
    expect(html).toContain("amara@example.test")
    expect(html).toContain("Identity")
    expect(html).toContain("Trade")
    expect(html).toContain("Approved")
    expect(html).toContain("Submitted")
    expect(html).toContain("GTBank")
    expect(html).toContain("******4182")
    expect(html).toContain("Sign out")
    expect(html).toContain("/verification")
    expect(html).not.toContain("Save Profile")
  })

  function listingsProps(overrides: Partial<Parameters<typeof ProListingsPanel>[0]> = {}) {
    return {
      listings: [listing()],
      professionOptions: [{ value: PROFESSION_ID, label: "Development" }],
      formOpen: false,
      title: "",
      onTitleChange: noop,
      description: "",
      onDescriptionChange: noop,
      professionId: "",
      onProfessionChange: noop,
      skills: "",
      onSkillsChange: noop,
      rateAmount: "",
      onRateAmountChange: noop,
      onNewListing: noop,
      onEditListing: noop,
      onCancelForm: noop,
      onSaveListing: noop,
      onActionRequest: noop,
      onConfirmAction: noop,
      onCloseAction: noop,
      ...overrides,
    }
  }

  it("renders service listing drafts and publish denial in the dialog", () => {
    const html = render(
      "/earn/services/profile",
      <ProListingsPanel
        {...listingsProps({
          listings: [
            listing(),
            listing({ id: LISTING_ID_2, status: "ARCHIVED", title: "Old listing" }),
          ],
          pendingAction: { listing: listing(), action: "publish" },
          actionDenial: DENIALS.VERIFICATION_REQUIRED,
        })}
      />,
    )
    expect(html).toContain("Service listings")
    expect(html).toContain("Full-stack web application build")
    expect(html).toContain("NGN 25000.0000")
    expect(html).toContain("Publish listing")
    expect(html).toContain("Old listing")
    expect(html).toContain("Archived listings cannot be edited or republished.")
    const dialog = html.slice(html.indexOf('role="dialog"'))
    expect(dialog).toContain("Verification needed first")
    expect(dialog).toContain("Close")
  })

  it("renders the listing form with approved fields only", () => {
    const html = render(
      "/earn/services/profile",
      <ProListingsPanel
        {...listingsProps({
          listings: [],
          formOpen: true,
          title: "New service",
          description: "Service description",
          rateAmount: "25000",
          skills: "React, TypeScript",
        })}
      />,
    )
    expect(html).toContain("Create a service listing")
    expect(html).toContain("Service title *")
    expect(html).toContain("Skills (comma separated)")
    expect(html).toContain("Rate (NGN) *")
    expect(html).toContain("Save draft")
    expect(html).not.toContain("Save Profile")
  })

  function portfolioProps(overrides: Partial<Parameters<typeof ProPortfolioPanel>[0]> = {}) {
    return {
      portfolio: [portfolioItem()],
      professionOptions: [{ value: PROFESSION_ID, label: "Development" }],
      formOpen: false,
      title: "",
      onTitleChange: noop,
      description: "",
      onDescriptionChange: noop,
      professionId: "",
      onProfessionChange: noop,
      mediaAttached: false,
      onFileSelect: noop,
      onRemoveMedia: noop,
      onNewItem: noop,
      onEditItem: noop,
      onCancelForm: noop,
      onSaveItem: noop,
      onActionRequest: noop,
      onConfirmAction: noop,
      onCloseAction: noop,
      ...overrides,
    }
  }

  it("renders only public portfolio metadata and public-media labels", () => {
    const html = render("/earn/services/profile", <ProPortfolioPanel {...portfolioProps()} />)
    expect(html).toContain("Fintech analytics dashboard")
    expect(html).toContain("Public media attached")
    expect(html).toContain("Public media only")
    expect(html).toContain("Unpublish")
    expect(html).not.toContain(MEDIA_KEY)
    expect(html).not.toContain("private-documents")
  })

  it("shows portfolio publish denial and the public media upload form", () => {
    const denied = render(
      "/earn/services/profile",
      <ProPortfolioPanel
        {...portfolioProps({
          portfolio: [portfolioItem({ status: "DRAFT" })],
          pendingAction: { item: portfolioItem({ status: "DRAFT" }), action: "publish" },
          actionDenial: DENIALS.VERIFICATION_REQUIRED,
        })}
      />,
    )
    const dialog = denied.slice(denied.indexOf('role="dialog"'))
    expect(dialog).toContain("Publish this portfolio item?")
    expect(dialog).toContain("Verification needed first")
    expect(dialog).toContain("Close")

    const form = render(
      "/earn/services/profile",
      <ProPortfolioPanel
        {...portfolioProps({
          portfolio: [],
          formOpen: true,
          title: "New project",
          mediaAttached: true,
          selectedFileName: "project.png",
        })}
      />,
    )
    expect(form).toContain("Add a portfolio project")
    expect(form).toContain("Project title *")
    expect(form).toContain("Public media image (optional)")
    expect(form).toContain("JPEG, PNG or WebP")
    expect(form).toContain("Selected file:")
    expect(form).toContain("Public media attached")
  })
})
