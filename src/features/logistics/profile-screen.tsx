import { useState } from "react"

import {
  Award,
  Briefcase,
  ClipboardList,
  LogOut,
  ShieldCheck,
  ShoppingCart,
  Store as StoreIcon,
  Truck,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  StatusFor,
  colorTokens,
  fontTokens,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ACTIVITIES, type ActivityId, type DenialCopy, type LaneStatus } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { useSession } from "@/app/session-context"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  payoutAccountLabel,
  type LogisticsActivityEntry,
  type LogisticsAccess,
  type LogisticsPayoutAccount,
} from "./shared"
import { LogisticsFieldNote, LogisticsLinkButton, LogisticsPageHeader } from "./ui"

const ACTIVITY_ICONS: Readonly<Record<ActivityId, LucideIcon>> = {
  "market.buy": ShoppingCart,
  "services.hire": Briefcase,
  "errands.request": ClipboardList,
  "market.sell": StoreIcon,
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

const LANE_LABELS: Readonly<Record<string, string>> = {
  identity: "Identity",
  kyc: "KYC tier",
  logistics: "Logistics lane",
}

export interface LogisticsProfileViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly activities: readonly LogisticsActivityEntry[]
  readonly lanes: readonly LaneStatus[]
  readonly payoutAccounts: readonly LogisticsPayoutAccount[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly signingOut?: boolean
  readonly signOutDenial?: DenialCopy
  readonly onDismissSignOutDenial?: () => void
  readonly onSignOut: () => void
}

export function LogisticsProfileView({
  session,
  access,
  activities,
  lanes,
  payoutAccounts,
  loading = false,
  denial,
  signingOut = false,
  signOutDenial,
  onDismissSignOutDenial,
  onSignOut,
}: LogisticsProfileViewProps) {
  const { isDesktop } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(session.account.displayName, session.account.email)
  const identityLane = lanes.find((lane) => lane.lane === "identity")

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Logistics profile"
        title="Profile & account"
        description="Your personal identity stays shared across every Hivorr activity. Provider coverage, availability and verification details stay in their approved flows."
        action={
          <LogisticsLinkButton to="/earn/logistics/provider" variant="secondary" size="sm">
            Provider details
          </LogisticsLinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {signOutDenial && onDismissSignOutDenial ? (
        <DenialNotice denial={signOutDenial} onDismiss={onDismissSignOutDenial} />
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "0.7fr 1.3fr" : "1fr",
          gap: 18,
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
                background: colorTokens.successTint,
                color: colorTokens.success,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 24,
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
              <Pill tone="success">Logistics Provider</Pill>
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
          <SectionHeader
            title="Verification lanes"
            description="Server-returned verification state; profile edits never bypass these gates."
            action={
              <Link
                to="/verification"
                style={{
                  color: colorTokens.success,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Open verification
              </Link>
            }
          />
          {loading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading verification lanes…
            </p>
          ) : lanes.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck size={22} color={colorTokens.success} />}
              title="No lane status loaded"
              description="Open Verification to review identity, KYC and logistics verification."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {lanes.map((lane) => (
                <div
                  key={lane.lane}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    alignItems: "center",
                    paddingBottom: 10,
                    borderBottom: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {LANE_LABELS[lane.lane] ?? lane.lane}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                      {lane.reasonCode ?? "No denial reason recorded"}
                    </p>
                  </div>
                  <StatusFor value={lane.state} />
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 12 }}>
            <LogisticsFieldNote>
              Dispatch details and accept controls require active Provide logistics, approved
              identity and logistics lanes, KYC tier 1+ and a verified payout destination. The
              server checks every gate on each call.
            </LogisticsFieldNote>
          </div>
        </Card>
      </div>

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Activity identities"
          description="One Hivorr account across every activity; the Logistics provider identity is separate from your personal identity."
          action={
            <Link
              to="/activities"
              style={{
                color: colorTokens.success,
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
          <EmptyState
            icon={<Truck size={22} color={colorTokens.success} />}
            title="No activity status loaded"
            description="Open Activities to review or activate Provide logistics."
          />
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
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

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Payout accounts"
          action={
            <Link
              to="/wallet"
              style={{
                color: colorTokens.success,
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
            icon={<Truck size={22} color={colorTokens.success} />}
            title="No payout account yet"
            description="Add a verified payout account in the shared wallet before accepting dispatches or withdrawing rider earnings."
            action={
              <LogisticsLinkButton to="/wallet" size="sm" variant="secondary">
                Open wallet
              </LogisticsLinkButton>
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
                    {payoutAccountLabel(account)}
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
          Profile and provider-detail edits do not bypass logistics, identity, KYC or payout
          verification requirements. Identity, lane and payout changes stay in Verification and the
          shared Wallet.{" "}
          {access.hasVerifiedPayout
            ? "A verified payout destination is present."
            : "No verified payout destination is present yet."}
        </InfoNote>

        <Card>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 12 }}>
            <ShieldCheck size={17} color={colorTokens.success} />
            <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5 }}>
              Signing out ends this browser session. Your account, provider profile and activity
              records stay intact.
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
    </main>
  )
}

function LogisticsProfileContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const sessionState = useSession()
  const gate = useLogisticsAccessData(session)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutDenial, setSignOutDenial] = useState<DenialCopy | undefined>()

  const activitiesQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "activities"),
    queryFn: async () =>
      expectResult(
        await apiClient.listActivities(),
      ) as unknown as readonly LogisticsActivityEntry[],
  })
  const lanesQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "profile-lanes"),
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "logistics" })),
        expectResult(await apiClient.getVerificationLane({ lane: "kyc" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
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

  const error = activitiesQuery.error ?? lanesQuery.error
  const lanes = lanesQuery.data ?? gate.lanes

  return (
    <LogisticsProfileView
      session={session}
      access={gate.access}
      activities={activitiesQuery.data ?? []}
      lanes={lanes}
      payoutAccounts={gate.payoutAccounts}
      loading={activitiesQuery.isPending || lanesQuery.isPending || gate.lanesLoading}
      denial={error ? denialFrom(error) : gate.accessDenial}
      signingOut={signingOut}
      signOutDenial={signOutDenial}
      onDismissSignOutDenial={() => setSignOutDenial(undefined)}
      onSignOut={() => void signOut()}
    />
  )
}

export function LogisticsProfileScreen() {
  return (
    <LogisticsScreen active="logistics-profile">
      {(session) => <LogisticsProfileContainer session={session} />}
    </LogisticsScreen>
  )
}
