import { useId, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import {
  Award,
  Bell,
  ChevronRight,
  Mic,
  Navigation,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react"

import { ApiClientError } from "@hivorr/api-client"
import {
  Button,
  Pill,
  TextField,
  colorTokens,
  fontTokens,
  initialsOf,
  shadowTokens,
  statusLabel,
  useBreakpoint,
  type PillTone,
} from "@hivorr/design"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { apiClient, expectResult } from "@/app/client"
import { useSession } from "@/app/session-context"

/**
 * Configurable display name for the AI Concierge. No permanent product name
 * has been approved, so this stays a descriptive placeholder until one is.
 */
export const AI_CONCIERGE_NAME = "Ìmọ̀"

const AI_COMING_SOON_MESSAGE = `${AI_CONCIERGE_NAME} is not available yet. Use the activity cards below to open a Hivorr service.`

export type TimeGreeting = "Good morning" | "Good afternoon" | "Good evening"

/** Time-based greeting from the viewer's local clock. Pure and testable. */
export function timeOfDayGreeting(date: Date = new Date()): TimeGreeting {
  const hour = date.getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

/** Uses the authenticated account's first name only; never invents one. */
export function greetingFor(date: Date, displayName: string | null | undefined): string {
  const greeting = timeOfDayGreeting(date)
  const display = (displayName ?? "").trim()
  const firstName = display ? (display.split(/\s+/)[0] ?? "") : ""
  return firstName ? `${greeting}, ${firstName}! 👋` : `${greeting}! 👋`
}

/** Registered dashboard destination for each approved activity (ARCHITECTURE §4.2). */
export const ACTIVITY_DESTINATIONS = {
  "market.buy": "/explore/market",
  "services.hire": "/explore/hire",
  "errands.request": "/explore/errands",
  "market.sell": "/earn/sell",
  "services.offer": "/earn/services",
  "logistics.provide": "/earn/logistics",
} as const

const ACTIVITY_SECTIONS = ["Explore with Hivorr", "Earn with Hivorr"] as const
type ActivitySection = (typeof ACTIVITY_SECTIONS)[number]

type ActivityId = keyof typeof ACTIVITY_DESTINATIONS

interface ActivityCard {
  readonly id: ActivityId
  readonly title: string
  readonly icon: LucideIcon
  readonly color: string
  readonly bg: string
  readonly section: ActivitySection
  readonly to: string
}

/**
 * The six approved activities, their prototype chooser accents (VISUAL-IDENTITY
 * §4.3) and their registered dashboard destinations (ARCHITECTURE §4.2).
 */
const ACTIVITIES: readonly ActivityCard[] = [
  {
    id: "market.buy",
    title: "I Want to Buy",
    icon: ShoppingBag,
    color: colorTokens.brand,
    bg: colorTokens.brandTint,
    section: "Explore with Hivorr",
    to: ACTIVITY_DESTINATIONS["market.buy"],
  },
  {
    id: "services.hire",
    title: "I Want to Hire",
    icon: Users,
    color: colorTokens.seller,
    bg: colorTokens.sellerTint,
    section: "Explore with Hivorr",
    to: ACTIVITY_DESTINATIONS["services.hire"],
  },
  {
    id: "errands.request",
    title: "Send an Errand",
    icon: Navigation,
    color: colorTokens.attention,
    bg: colorTokens.attentionTint,
    section: "Explore with Hivorr",
    to: ACTIVITY_DESTINATIONS["errands.request"],
  },
  {
    id: "market.sell",
    title: "I Want to Sell",
    icon: Store,
    color: colorTokens.seller,
    bg: colorTokens.sellerTint,
    section: "Earn with Hivorr",
    to: ACTIVITY_DESTINATIONS["market.sell"],
  },
  {
    id: "services.offer",
    title: "I Want to Offer My Services",
    icon: Award,
    color: colorTokens.success,
    bg: colorTokens.successTint,
    section: "Earn with Hivorr",
    to: ACTIVITY_DESTINATIONS["services.offer"],
  },
  {
    id: "logistics.provide",
    title: "I Want to Provide Logistics",
    icon: Truck,
    color: colorTokens.attention,
    bg: colorTokens.attentionTint,
    section: "Earn with Hivorr",
    to: ACTIVITY_DESTINATIONS["logistics.provide"],
  },
] as const

const SECTION_DESCRIPTIONS: Readonly<Record<ActivitySection, string>> = {
  "Explore with Hivorr": "Shop, hire trusted professionals, or request help with a local errand.",
  "Earn with Hivorr": "Earn through product sales, professional services, or logistics fulfilment.",
}

function stateTone(state: string): PillTone {
  if (state === "ACTIVE") return "success"
  if (state === "RESTRICTED") return "attention"
  if (state === "SUSPENDED") return "danger"
  return "neutral"
}

/** ACTIVE activities open directly; every other state goes through activation. */
export function activityActionForState(state: string | undefined): "navigate" | "activate" {
  return state === "ACTIVE" ? "navigate" : "activate"
}

export function ActivitySwitcher() {
  const { isMobile } = useBreakpoint()
  const navigate = useNavigate()
  const session = useSession()
  const queryClient = useQueryClient()
  const aiInputId = useId()
  const activities = useQuery({
    queryKey: ["activities"],
    queryFn: () => apiClient.listActivities(),
    retry: false,
  })
  const canReadNotifications = session.canPresent("notification.read")
  const notifications = useQuery({
    queryKey: ["notifications", "header"],
    queryFn: async () =>
      expectResult(await apiClient.listNotifications({ limit: "20" })) as unknown as {
        readonly data: readonly { readonly readAt: string | null }[]
        readonly page: { readonly hasMore: boolean }
      },
    enabled: session.status === "authenticated" && canReadNotifications,
    retry: false,
  })
  const [denial, setDenial] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [aiPrompt, setAiPrompt] = useState("")
  const [aiNotice, setAiNotice] = useState<string | null>(null)

  const stateFor = (id: string) => activities.data?.find((entry) => entry.id === id)?.state
  const account = session.status === "authenticated" ? session.session?.account : undefined
  const displayName = account?.displayName ?? null
  const profileName = displayName?.trim() || account?.email || "Your account"
  const profileInitials = initialsOf(displayName, account?.email)
  const unreadNotifications = notifications.data?.data.filter((entry) => !entry.readAt).length ?? 0
  const greeting = greetingFor(new Date(), displayName)

  async function open(activity: ActivityCard) {
    if (busy !== null || activities.isPending) return
    setDenial(null)
    if (activities.isError) {
      setDenial("Your activities could not be loaded. Refresh to try again.")
      return
    }
    if (activityActionForState(stateFor(activity.id)) === "navigate") {
      navigate(activity.to)
      return
    }
    setBusy(activity.id)
    try {
      await apiClient.activateActivity({ id: activity.id })
      await queryClient.invalidateQueries({ queryKey: ["activities"] })
      navigate(activity.to)
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 403) {
        setDenial(
          "You do not have permission to activate this activity. Ask support to review your account.",
        )
      } else if (error instanceof ApiClientError && error.status === 401) {
        setDenial("Your session expired. Sign in again to continue.")
      } else {
        setDenial("The activity could not be activated. Try again.")
      }
    } finally {
      setBusy(null)
    }
  }

  function submitAi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!aiPrompt.trim()) return
    setAiNotice(AI_COMING_SOON_MESSAGE)
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--background)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: 72,
          background: colorTokens.surface,
          borderBottom: `1px solid ${colorTokens.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: isMobile ? "0 16px" : "0 48px",
          position: "sticky",
          top: 0,
          zIndex: 10,
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              background: colorTokens.brand,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Zap size={19} color={colorTokens.surface} fill={colorTokens.surface} />
          </div>
          <span
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 19,
              color: colorTokens.ink,
            }}
          >
            Hivorr
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Link
            to="/explore/hire#notifications"
            aria-label={
              unreadNotifications > 0
                ? `Notifications — ${unreadNotifications} unread`
                : "Notifications"
            }
            title="Notifications"
            style={{
              position: "relative",
              width: 36,
              height: 36,
              borderRadius: "50%",
              border: `1px solid ${colorTokens.border}`,
              background: colorTokens.surface,
              color: colorTokens.ink,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textDecoration: "none",
              flexShrink: 0,
            }}
          >
            <Bell size={18} color={colorTokens.ink} aria-hidden="true" />
            {unreadNotifications > 0 ? (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: -4,
                  right: -4,
                  minWidth: 18,
                  height: 18,
                  padding: "0 4px",
                  borderRadius: 999,
                  background: colorTokens.danger,
                  color: colorTokens.surface,
                  fontFamily: fontTokens.body,
                  fontSize: 10,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxSizing: "border-box",
                }}
              >
                {unreadNotifications > 9 ? "9+" : String(unreadNotifications)}
              </span>
            ) : null}
          </Link>
          <Link
            to="/profile"
            aria-label={`${profileName} — profile`}
            title={`${profileName} — profile`}
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: colorTokens.brandTint,
              color: colorTokens.brand,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 12,
              textDecoration: "none",
              flexShrink: 0,
            }}
          >
            {profileInitials}
          </Link>
        </div>
      </div>

      <main
        style={{
          width: "100%",
          maxWidth: 1080,
          margin: "0 auto",
          padding: isMobile ? "24px 16px 48px" : "40px 32px 64px",
          boxSizing: "border-box",
        }}
      >
        <section
          aria-labelledby="ai-concierge-title"
          style={{
            marginBottom: isMobile ? 24 : 30,
            background: colorTokens.brandTint,
            border: `1px solid ${colorTokens.border}`,
            borderRadius: 22,
            padding: isMobile ? 20 : 28,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <span
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                background: colorTokens.surface,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Sparkles size={24} color={colorTokens.brand} aria-hidden="true" />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <h1
                  id="ai-concierge-title"
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: isMobile ? 26 : 30,
                    fontWeight: 800,
                    color: colorTokens.ink,
                    lineHeight: 1.1,
                    letterSpacing: -0.6,
                    margin: 0,
                  }}
                >
                  {AI_CONCIERGE_NAME}
                </h1>
                <p
                  style={{
                    fontFamily: fontTokens.body,
                    fontSize: 13,
                    fontWeight: 600,
                    color: colorTokens.brand,
                    lineHeight: 1.4,
                  }}
                >
                  Your personal AI assistant on Hivorr
                </p>
              </div>
            </div>
          </div>

          <p
            style={{
              fontFamily: fontTokens.display,
              fontSize: isMobile ? 18 : 20,
              fontWeight: 800,
              color: colorTokens.ink,
              lineHeight: 1.3,
              marginTop: 14,
            }}
          >
            {greeting}
          </p>

          <p
            style={{
              fontFamily: fontTokens.display,
              fontSize: isMobile ? 15 : 16,
              fontWeight: 800,
              color: colorTokens.ink,
              lineHeight: 1.3,
              marginTop: 6,
            }}
          >
            How can I help you today?
          </p>

          <p
            style={{
              fontFamily: fontTokens.body,
              fontSize: 14,
              lineHeight: 1.55,
              color: colorTokens.gray,
              marginTop: 6,
            }}
          >
            {
              "I'm here to help you explore opportunities, discover products and services, connect with the right people, and accomplish more across Hivorr."
            }
          </p>

          <form
            onSubmit={submitAi}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 12,
              background: colorTokens.surface,
              border: `1px solid ${colorTokens.border}`,
              borderRadius: 16,
              padding: 6,
            }}
          >
            <label
              htmlFor={aiInputId}
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                margin: -1,
                padding: 0,
                border: 0,
                overflow: "hidden",
                clipPath: "inset(50%)",
                whiteSpace: "nowrap",
              }}
            >
              Tell {AI_CONCIERGE_NAME} what you need
            </label>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TextField
                id={aiInputId}
                value={aiPrompt}
                onChange={(event) => {
                  setAiPrompt(event.target.value)
                  if (aiNotice) setAiNotice(null)
                }}
                placeholder={`Tell ${AI_CONCIERGE_NAME} what you need...`}
                autoComplete="off"
                style={{
                  background: colorTokens.surface,
                  border: "1.5px solid transparent",
                  borderRadius: 12,
                  padding: "11px 12px",
                  minWidth: 0,
                }}
              />
            </div>
            <Button
              variant="ghost"
              aria-label={`Voice input with ${AI_CONCIERGE_NAME} — coming soon`}
              title={`Voice input will be available when ${AI_CONCIERGE_NAME} launches`}
              disabled
              style={{ width: 40, height: 40, padding: 0, borderRadius: 999, flexShrink: 0 }}
            >
              <Mic size={18} aria-hidden="true" />
            </Button>
            <Button
              type="submit"
              variant="primary"
              aria-label={`Send message to ${AI_CONCIERGE_NAME}`}
              disabled={!aiPrompt.trim()}
              style={{ width: 40, height: 40, padding: 0, borderRadius: 999, flexShrink: 0 }}
            >
              <Send size={18} aria-hidden="true" />
            </Button>
          </form>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              marginTop: 10,
            }}
          >
            {aiNotice ? (
              <p
                role="status"
                style={{ color: colorTokens.bodySoft, fontSize: 12, lineHeight: 1.5 }}
              >
                {aiNotice}
              </p>
            ) : (
              <span />
            )}
            <Pill
              tone="brand"
              style={{
                background: colorTokens.surface,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Sparkles size={12} aria-hidden="true" />
              Coming soon
            </Pill>
          </div>
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? 20 : 26 }}>
          {ACTIVITY_SECTIONS.map((section) => (
            <section key={section}>
              <h2
                style={{
                  fontFamily: fontTokens.display,
                  fontSize: isMobile ? 17 : 19,
                  color: colorTokens.ink,
                  fontWeight: 800,
                }}
              >
                {section}
              </h2>
              <p
                style={{
                  color: colorTokens.gray,
                  fontSize: 13,
                  lineHeight: 1.5,
                  marginTop: 3,
                  marginBottom: 10,
                }}
              >
                {SECTION_DESCRIPTIONS[section]}
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile
                    ? "repeat(2, minmax(0, 1fr))"
                    : "repeat(3, minmax(0, 1fr))",
                  gap: isMobile ? 10 : 14,
                }}
              >
                {ACTIVITIES.filter((item) => item.section === section).map((activity) => {
                  const state = stateFor(activity.id)
                  const isBusy = busy === activity.id
                  return (
                    <button
                      key={activity.id}
                      type="button"
                      onClick={() => void open(activity)}
                      disabled={busy !== null || activities.isPending}
                      aria-busy={isBusy}
                      aria-label={
                        state
                          ? `${activity.title} — ${statusLabel(state).toLowerCase()}`
                          : activity.title
                      }
                      style={{
                        background: colorTokens.surface,
                        border: `1px solid ${colorTokens.border}`,
                        borderRadius: 16,
                        padding: isMobile ? 12 : "14px 16px",
                        textAlign: "left",
                        boxShadow: shadowTokens.rest,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        minHeight: 76,
                        width: "100%",
                        minWidth: 0,
                        cursor: isBusy ? "default" : "pointer",
                        opacity: isBusy ? 0.7 : 1,
                        transition: "box-shadow 0.15s, opacity 0.15s",
                      }}
                      onMouseEnter={(event) => {
                        if (!isBusy) event.currentTarget.style.boxShadow = shadowTokens.hover
                      }}
                      onMouseLeave={(event) => {
                        event.currentTarget.style.boxShadow = shadowTokens.rest
                      }}
                    >
                      <span
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: activity.bg,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <activity.icon size={20} color={activity.color} aria-hidden="true" />
                      </span>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: fontTokens.display,
                            fontSize: isMobile ? 13 : 15,
                            fontWeight: 800,
                            color: colorTokens.ink,
                            lineHeight: 1.25,
                          }}
                        >
                          {activity.title}
                        </span>
                        {isBusy || state ? (
                          <Pill
                            tone={isBusy ? "brand" : stateTone(state ?? "")}
                            style={{ alignSelf: "flex-start", fontSize: 10 }}
                          >
                            {isBusy ? "Opening…" : statusLabel(state ?? "")}
                          </Pill>
                        ) : null}
                      </span>
                      <ChevronRight
                        size={18}
                        color={colorTokens.mutedText}
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                      />
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>

        {activities.isPending ? (
          <p role="status" style={{ color: colorTokens.gray, fontSize: 13, marginTop: 16 }}>
            Loading your activities…
          </p>
        ) : activities.isError ? (
          <p role="alert" style={{ color: colorTokens.danger, fontSize: 13, marginTop: 16 }}>
            Your activities could not be loaded. Refresh to try again.
          </p>
        ) : null}

        {denial ? (
          <p
            role="alert"
            style={{ color: colorTokens.danger, fontWeight: 700, fontSize: 13, marginTop: 16 }}
          >
            {denial}
          </p>
        ) : null}

        <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end" }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void activities.refetch()}
            style={{ fontFamily: fontTokens.body }}
          >
            Refresh activities
          </Button>
        </div>
      </main>
    </div>
  )
}
