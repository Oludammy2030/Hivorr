import { useState } from "react"

import {
  Award,
  Briefcase,
  ClipboardList,
  LogOut,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
} from "lucide-react"
import { Link, useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  formatDate,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  ACTIVITIES,
  type ActivityActivationState,
  type ActivityId,
  type DenialCopy,
  type LaneStatus,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { useSession } from "@/app/session-context"
import { MarketScreen } from "@/app/shells/market-shell"

import type { MarketPayoutAccount } from "./payments-screen"
import type { LucideIcon } from "lucide-react"

export interface MarketActivityEntry {
  readonly id: ActivityId
  readonly state: ActivityActivationState | "INACTIVE"
}

export interface MarketProfileViewProps {
  readonly session: SessionResponse
  readonly activities: readonly MarketActivityEntry[]
  readonly lanes: readonly LaneStatus[]
  readonly payoutAccounts: readonly MarketPayoutAccount[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly signingOut?: boolean
  readonly signOutDenial?: DenialCopy
  readonly onDismissSignOutDenial?: () => void
  readonly onSignOut: () => void
}

const LANE_LABELS: Readonly<Record<string, string>> = {
  identity: "Identity",
  kyc: "KYC tier",
  business: "Business",
  seller: "Seller lane",
  trade: "Trade lane",
  logistics: "Logistics lane",
}

const ACTIVITY_ICONS: Readonly<Record<ActivityId, LucideIcon>> = {
  "market.buy": ShoppingCart,
  "services.hire": Briefcase,
  "errands.request": ClipboardList,
  "market.sell": Store,
  "services.offer": Award,
  "logistics.provide": Truck,
}

const ACTIVITY_TONES: Readonly<Record<ActivityId, { color: string; background: string }>> = {
  "market.buy": { color: colorTokens.brand, background: colorTokens.brandTint },
  "services.hire": { color: colorTokens.brand, background: colorTokens.brandTint },
  "errands.request": { color: colorTokens.attention, background: colorTokens.attentionTint },
  "market.sell": { color: colorTokens.seller, background: colorTokens.sellerTint },
  "services.offer": { color: colorTokens.success, background: colorTokens.successTint },
  "logistics.provide": { color: colorTokens.success, background: colorTokens.successTint },
}

export function MarketProfileView({
  session,
  activities,
  lanes,
  payoutAccounts,
  loading = false,
  denial,
  signingOut = false,
  signOutDenial,
  onDismissSignOutDenial,
  onSignOut,
}: MarketProfileViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(session.account.displayName, session.account.email)
  const identityLane = lanes.find((lane) => lane.lane === "identity")

  return (
    <div style={{ maxWidth: 920, margin: "0 auto" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 14,
          flexWrap: "wrap",
          marginBottom: 20,
        }}
      >
        <div>
          <Pill tone="brand">ONE HIVORR ACCOUNT</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 9,
            }}
          >
            Profile &amp; account
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Your personal identity remains shared across every Hivorr activity.
          </p>
        </div>
        <LinkButton to="/activities" variant="secondary">
          Switch activities
        </LinkButton>
      </header>

      {denial ? <DenialNotice denial={denial} /> : null}
      {signOutDenial && onDismissSignOutDenial ? (
        <DenialNotice denial={signOutDenial} onDismiss={onDismissSignOutDenial} />
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "0.7fr 1.3fr" : "1fr",
          gap: 18,
          marginTop: 20,
          alignItems: "start",
        }}
      >
        <Card>
          <div style={{ textAlign: "center" }}>
            <span
              style={{
                width: 72,
                height: 72,
                borderRadius: "50%",
                background: colorTokens.brandTint,
                color: colorTokens.brand,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 24,
                margin: "0 auto",
              }}
            >
              {initials}
            </span>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 17,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 10,
                overflowWrap: "anywhere",
              }}
            >
              {displayName}
            </h2>
            <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
              {session.account.email}
            </p>
            <div
              style={{
                marginTop: 10,
                display: "flex",
                justifyContent: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <Pill tone={identityLane?.state === "APPROVED" ? "success" : "attention"}>
                {identityLane
                  ? `IDENTITY ${statusLabel(identityLane.state).toUpperCase()}`
                  : "IDENTITY STATUS NOT LOADED"}
              </Pill>
              <Pill tone={session.kycTier === "tier_0" ? "attention" : "success"}>
                {statusLabel(session.kycTier).toUpperCase()}
              </Pill>
            </div>
          </div>
        </Card>

        <Card>
          <h2
            style={{
              fontFamily: fontTokens.display,
              fontSize: 15,
              fontWeight: 800,
              color: colorTokens.ink,
            }}
          >
            Personal information
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
              gap: 12,
              marginTop: 14,
            }}
          >
            {[
              ["Display name", session.account.displayName ?? "Not set"],
              ["Email", session.account.email],
              ["Account status", statusLabel(session.account.status)],
              ["KYC tier", statusLabel(session.kycTier)],
            ].map(([label, value]) => (
              <div
                key={label}
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 12,
                  minWidth: 0,
                }}
              >
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
                <p
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: colorTokens.ink,
                    marginTop: 4,
                    overflowWrap: "anywhere",
                  }}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>
          <p
            style={{
              fontSize: 11,
              color: colorTokens.mutedText,
              lineHeight: 1.5,
              marginTop: 12,
            }}
          >
            Profile editing is not available in this release. Account and identity changes are
            handled through the approved identity and verification flows.
          </p>
        </Card>
      </div>

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Activity identities"
          description="One account can activate multiple activities; server state is shown below"
          action={
            <Link
              to="/activities"
              style={{
                color: colorTokens.brand,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Manage activities
            </Link>
          }
        />
        {loading && activities.length === 0 ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
            Loading activities…
          </p>
        ) : activities.length === 0 ? (
          <p style={{ fontSize: 12, color: colorTokens.gray }}>No activity activations loaded.</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(3, minmax(0, 1fr))" : "1fr",
              gap: 10,
            }}
          >
            {activities.map((activity) => {
              const definition = ACTIVITIES[activity.id]
              const Icon = ACTIVITY_ICONS[activity.id]
              const tone = ACTIVITY_TONES[activity.id]
              return (
                <div
                  key={activity.id}
                  style={{
                    padding: 13,
                    borderRadius: 13,
                    background: colorTokens.surfaceMuted,
                    display: "flex",
                    gap: 9,
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: tone.background,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={16} color={tone.color} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                      {definition.label}
                    </p>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                      {definition.dashboard}
                    </p>
                  </div>
                  <StatusFor value={activity.state} />
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Verification lanes"
            action={
              <Link
                to="/verification"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Open verification
              </Link>
            }
          />
          {loading && lanes.length === 0 ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading verification status…
            </p>
          ) : lanes.length === 0 ? (
            <p style={{ fontSize: 12, color: colorTokens.gray }}>
              Verification status is not available right now.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {lanes.map((lane) => (
                <div
                  key={lane.lane}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    paddingBottom: 10,
                    borderBottom: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {LANE_LABELS[lane.lane] ?? statusLabel(lane.lane)}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                      Updated {formatDate(lane.updatedAt)}
                    </p>
                  </div>
                  <StatusFor value={lane.state} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <SectionHeader
            title="Payout accounts"
            action={
              <Link
                to="/wallet"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Manage wallet
              </Link>
            }
          />
          {payoutAccounts.length === 0 ? (
            <EmptyState
              icon={<Store size={22} color={colorTokens.brand} />}
              title="No payout account yet"
              description="Add a verified payout account in the shared wallet before withdrawing earnings."
              action={
                <LinkButton to="/wallet" size="sm" variant="secondary">
                  Open wallet
                </LinkButton>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {payoutAccounts.map((account) => (
                <div
                  key={account.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    alignItems: "center",
                    paddingBottom: 10,
                    borderBottom: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {account.bankName} · {account.accountNumberMasked}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                      {account.accountName}
                    </p>
                  </div>
                  <StatusFor value={account.state} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <InfoNote tone="attention" icon={<ShieldCheck size={17} />}>
          Profile edits do not bypass store, professional, trade or logistics verification
          requirements. Identity, lane and payout changes stay in Verification and the shared
          Wallet.
        </InfoNote>

        <Card>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 12 }}>
            <ShieldCheck size={17} color={colorTokens.brand} />
            <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5 }}>
              Signing out ends this browser session. Your account and activity records stay intact.
            </p>
          </div>
          <Button
            type="button"
            variant="danger"
            onClick={onSignOut}
            disabled={signingOut}
            icon={<LogOut size={15} color={colorTokens.danger} />}
            style={{ width: "100%" }}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </Card>
      </div>
    </div>
  )
}

function MarketProfileContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const sessionState = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutDenial, setSignOutDenial] = useState<DenialCopy | undefined>()

  const activitiesQuery = useQuery({
    queryKey: ["market", "activities"],
    queryFn: async () =>
      expectResult(await apiClient.listActivities()) as unknown as readonly MarketActivityEntry[],
  })
  const lanesQuery = useQuery({
    queryKey: ["market", "profile", "lanes"],
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "kyc" })),
        expectResult(await apiClient.getVerificationLane({ lane: "business" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
  })
  const accountsQuery = useQuery({
    queryKey: ["market", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly MarketPayoutAccount[],
  })

  async function signOut() {
    setSigningOut(true)
    setSignOutDenial(undefined)
    try {
      await expectResult(await apiClient.signOut())
      sessionState.refresh()
      navigate("/login", { replace: true })
    } catch (error) {
      setSignOutDenial(denialFrom(error))
    } finally {
      setSigningOut(false)
    }
  }

  const error = activitiesQuery.error ?? lanesQuery.error ?? accountsQuery.error

  return (
    <MarketProfileView
      session={session}
      activities={activitiesQuery.data ?? []}
      lanes={lanesQuery.data ?? []}
      payoutAccounts={accountsQuery.data ?? []}
      loading={activitiesQuery.isPending || lanesQuery.isPending || accountsQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
      signingOut={signingOut}
      signOutDenial={signOutDenial}
      onDismissSignOutDenial={() => setSignOutDenial(undefined)}
      onSignOut={() => void signOut()}
    />
  )
}

export function MarketProfileScreen() {
  return (
    <MarketScreen active="market-profile">
      {(session) => <MarketProfileContainer session={session} />}
    </MarketScreen>
  )
}
