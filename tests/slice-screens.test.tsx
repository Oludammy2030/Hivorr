import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { StaticRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { AppProviders, createQueryClient } from "../src/app/providers"
import {
  ForgotPasswordScreen,
  RegisterScreen,
  ResetPasswordScreen,
  SignInScreen,
  VerifyEmailScreen,
} from "../src/features/identity/screens"
import {
  ACTIVITY_DESTINATIONS,
  ActivitySwitcher,
  AI_CONCIERGE_NAME,
  activityActionForState,
  greetingFor,
  timeOfDayGreeting,
} from "../src/features/profile/activity-switcher"

const client = {
  session: async () => {
    throw new Error("not called in a server render")
  },
}

function render(path: string, element: ReactNode): string {
  return renderToStaticMarkup(
    <StaticRouter location={path}>
      <AppProviders client={client} queryClient={createQueryClient()}>
        {element}
      </AppProviders>
    </StaticRouter>,
  )
}

describe("sign-in screen", () => {
  it("renders the prototype's sign-in anatomy", () => {
    const html = render("/login", <SignInScreen />)
    expect(html).toContain("Welcome back")
    expect(html).toContain("Sign In")
    expect(html).toContain("Forgot password?")
    expect(html).toContain("Create account")
    expect(html).toContain('placeholder="you@example.com"')
    expect(html).toContain('autoComplete="current-password"')
  })
})

describe("registration screen", () => {
  it("uses only the fields the API accepts", () => {
    const html = render("/signup", <RegisterScreen />)
    expect(html).toContain("Full name")
    expect(html).toContain("Email")
    expect(html).toContain("Password")
    expect(html).not.toContain("Phone")
    expect(html).not.toContain("Country")
  })
})

describe("recovery screens", () => {
  it("renders the reset request without revealing whether the account exists", () => {
    const html = render("/forgot-password", <ForgotPasswordScreen />)
    expect(html).toContain("Reset your password")
    expect(html).toContain("if the address belongs to an account")
  })

  it("refuses a reset link without a token", () => {
    const html = render("/reset-password", <ResetPasswordScreen />)
    expect(html).toContain("missing its token")
  })

  it("refuses a verification link without a token", () => {
    const html = render("/verify-email", <VerifyEmailScreen />)
    expect(html).toContain("missing its token")
  })
})

describe("activity switcher", () => {
  it("greets the user with a time-based greeting and no invented name", () => {
    expect(timeOfDayGreeting(new Date(2026, 0, 1, 8, 0))).toBe("Good morning")
    expect(timeOfDayGreeting(new Date(2026, 0, 1, 12, 0))).toBe("Good afternoon")
    expect(timeOfDayGreeting(new Date(2026, 0, 1, 16, 59))).toBe("Good afternoon")
    expect(timeOfDayGreeting(new Date(2026, 0, 1, 17, 0))).toBe("Good evening")
    expect(greetingFor(new Date(2026, 0, 1, 9, 0), "Prince")).toBe("Good morning, Prince! 👋")
    expect(greetingFor(new Date(2026, 0, 1, 9, 0), "Prince Adeyemi")).toBe(
      "Good morning, Prince! 👋",
    )
    expect(greetingFor(new Date(2026, 0, 1, 9, 0), "  Dammy   Ola  ")).toBe(
      "Good morning, Dammy! 👋",
    )
    expect(greetingFor(new Date(2026, 0, 1, 9, 0), null)).toBe("Good morning! 👋")
    expect(greetingFor(new Date(2026, 0, 1, 9, 0), "   ")).toBe("Good morning! 👋")
  })

  it("renders exactly the six approved activities and their destinations", () => {
    const html = render("/activities", <ActivitySwitcher />)
    expect(html).not.toContain("What would you like to do today?")
    expect(html).toContain("How can I help you today?")
    expect(html).not.toContain("One account · Many activities")
    expect(html).not.toContain("One account")
    expect(html).toContain('href="/profile"')
    expect(html).toContain('href="/explore/hire#notifications"')
    expect(html).toContain('aria-label="Notifications"')
    expect(html).not.toContain('aria-label="Verification"')
    expect(html).not.toContain('aria-label="Wallet"')
    expect(html).toContain("Loading your activities")
    const titles = [
      "I Want to Buy",
      "I Want to Hire",
      "Send an Errand",
      "I Want to Sell",
      "I Want to Offer My Services",
      "I Want to Provide Logistics",
    ]
    const cards = html.match(
      /aria-label="(?:I Want to Buy|I Want to Hire|Send an Errand|I Want to Sell|I Want to Offer My Services|I Want to Provide Logistics)"/g,
    )
    expect(cards).toHaveLength(6)
    for (const title of titles) expect(html).toContain(title)
    expect(html).not.toContain("Start earning")
    expect(ACTIVITY_DESTINATIONS).toEqual({
      "market.buy": "/explore/market",
      "services.hire": "/explore/hire",
      "errands.request": "/explore/errands",
      "market.sell": "/earn/sell",
      "services.offer": "/earn/services",
      "logistics.provide": "/earn/logistics",
    })
  })

  it("renders one consolidated Ìmọ̀ card before the activity cards with no standalone greeting card", () => {
    const html = render("/activities", <ActivitySwitcher />)
    const aiHeading = html.indexOf("How can I help you today?")
    const firstCard = html.indexOf("I Want to Buy")
    expect(aiHeading).toBeGreaterThan(-1)
    expect(firstCard).toBeGreaterThan(aiHeading)
    expect(html).toContain("Ìmọ̀")
    expect(html).toContain("Your personal AI assistant on Hivorr")
    expect(html).toContain("! 👋")
    expect(html).toContain(
      "here to help you explore opportunities, discover products and services, connect with the right people, and accomplish more across Hivorr.",
    )
    expect(html).toContain('placeholder="Tell Ìmọ̀ what you need..."')
    expect(html).not.toContain("What would you like to do today?")
    expect(html).not.toContain("One account. Many activities. Choose where you want to start.")
    expect(html).not.toContain("navigate the Hivorr ecosystem.")
    expect(html).not.toContain("Discover opportunities, explore products and services")
    expect(html).not.toContain("What can we help you accomplish?")
    expect(html).not.toContain("Hivorr AI")
    expect(html).not.toContain("Your intelligent companion across the ecosystem.")
    expect(html).toContain("Coming soon")
    expect(html).not.toContain("Not sure what to do?")
    expect(html).not.toContain("Talk to AI Concierge")
    expect(html).not.toContain("Describe what you need")
    expect(html).not.toContain("Ivoria")
    expect(html).toContain(`aria-label="Voice input with ${AI_CONCIERGE_NAME} — coming soon"`)
    expect(html).toContain(`aria-label="Send message to ${AI_CONCIERGE_NAME}"`)
  })

  it("uses only the authenticated account name and shows each activity state", () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(["session"], {
      sessionId: "session-1",
      accountId: "account-1",
      userId: "user-1",
      email: "prince@example.com",
      audience: "app",
      environment: "staging",
      expiresAt: "2027-01-01T00:00:00.000Z",
      idleExpiresAt: "2027-01-01T00:00:00.000Z",
      account: {
        id: "account-1",
        email: "prince@example.com",
        displayName: "Prince Adeyemi",
        status: "ACTIVE",
      },
      activities: [],
      capabilities: ["notification.read"],
    })
    queryClient.setQueryData(["notifications", "header"], {
      data: [
        { id: "n1", readAt: null },
        { id: "n2", readAt: null },
        { id: "n3", readAt: "2027-01-01T00:00:00.000Z" },
      ],
      page: { hasMore: false, nextCursor: null },
    })
    queryClient.setQueryData(
      ["activities"],
      [
        { id: "market.buy", state: "ACTIVE" },
        { id: "services.hire", state: "RESTRICTED" },
        { id: "errands.request", state: "SUSPENDED" },
        { id: "market.sell", state: "ACTIVE" },
        { id: "services.offer", state: "ACTIVE" },
        { id: "logistics.provide", state: "ACTIVE" },
      ],
    )
    const html = renderToStaticMarkup(
      <StaticRouter location="/activities">
        <AppProviders client={client} queryClient={queryClient}>
          <ActivitySwitcher />
        </AppProviders>
      </StaticRouter>,
    )
    expect(html).toMatch(/Good (morning|afternoon|evening), Prince! 👋/)
    expect(html).not.toMatch(/Good (morning|afternoon|evening), Prince Adeyemi/)
    expect(html).toContain('aria-label="Prince Adeyemi — profile"')
    expect(html).toContain(">PA</a>")
    expect(html).toContain('aria-label="Notifications — 2 unread"')
    expect(html).toContain(">2</span>")
    expect(html).toContain("I Want to Buy — active")
    expect(html).toContain("I Want to Hire — restricted")
    expect(html).toContain("Send an Errand — suspended")
  })

  it("routes active activities directly and sends other states through activation", () => {
    expect(activityActionForState("ACTIVE")).toBe("navigate")
    expect(activityActionForState("RESTRICTED")).toBe("activate")
    expect(activityActionForState("SUSPENDED")).toBe("activate")
    expect(activityActionForState(undefined)).toBe("activate")
  })
})
