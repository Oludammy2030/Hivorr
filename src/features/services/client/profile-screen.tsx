import { useState } from "react"

import { Link, useNavigate } from "react-router"
import { LogOut, ShieldCheck, Wallet } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { useSession } from "@hivorr/app-shell"
import { Button, Pill, colorTokens, fontTokens, radiusTokens, shadowTokens } from "@hivorr/design"
import {
  ACTIVITIES,
  type ActivityActivationState,
  type ActivityId,
  type LaneStatus,
} from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  PageHeader,
  SectionHeader,
  StatusFor,
  formatDate,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"

export interface ClientActivityEntry {
  readonly id: ActivityId
  readonly state: ActivityActivationState | "INACTIVE"
}

interface ClientPayoutAccount {
  readonly id: string
  readonly bankCode: string
  readonly bankName: string
  readonly accountName: string
  readonly accountNumberMasked: string
  readonly state: "pending" | "verified" | "rejected" | "disabled"
  readonly boundAt: string | null
  readonly createdAt: string
}

export interface ClientProfileViewProps {
  readonly session: SessionResponse
  readonly activities: readonly ClientActivityEntry[]
  readonly lanes: readonly LaneStatus[]
  readonly payoutAccounts: readonly ClientPayoutAccount[]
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
}

export function ClientProfileView({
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
}: ClientProfileViewProps) {
  const { isDesktop } = useBreakpoint()
  const displayName = session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(session.account.displayName, session.account.email)

  return (
    <div style={{ maxWidth: 920, margin: "0 auto" }}>
      <PageHeader
        eyebrow="One Hivorr account"
        title="Profile & Settings"
        description="Your personal identity is shared across every Hivorr activity. Values below come from your server session."
        action={
          <LinkButton to="/activities" variant="secondary">
            Switch activities
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {signOutDenial && onDismissSignOutDenial ? (
        <DenialNotice denial={signOutDenial} onDismiss={onDismissSignOutDenial} />
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 280px" : "1fr",
          gap: 20,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
          <Card>
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 18 }}>
              <span
                style={{
                  width: 72,
                  height: 72,
                  background: colorTokens.brandTint,
                  borderRadius: 22,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: fontTokens.display,
                  fontWeight: 800,
                  fontSize: 24,
                  color: colorTokens.brand,
                  flexShrink: 0,
                }}
              >
                {initials}
              </span>
              <div style={{ minWidth: 0 }}>
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 20,
                    color: colorTokens.ink,
                    overflowWrap: "anywhere",
                  }}
                >
                  {displayName}
                </h2>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginTop: 5,
                    flexWrap: "wrap",
                  }}
                >
                  <StatusFor value={session.account.status} />
                  <Pill tone={session.kycTier === "tier_0" ? "attention" : "success"}>
                    {statusLabel(session.kycTier)}
                  </Pill>
                </div>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
                gap: 12,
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
                    background: colorTokens.surfaceSubtle,
                    borderRadius: radiusTokens.control,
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
              style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 12 }}
            >
              Profile editing is not available in this release. Account and identity changes are
              handled through the approved identity and verification flows.
            </p>
          </Card>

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
            {loading ? (
              <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
                Loading verification status…
              </p>
            ) : lanes.length === 0 ? (
              <p style={{ color: colorTokens.gray, fontSize: 12 }}>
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
                icon={<Wallet size={22} color={colorTokens.brand} />}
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

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Activities" />
            {loading ? (
              <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
                Loading activities…
              </p>
            ) : activities.length === 0 ? (
              <p style={{ color: colorTokens.gray, fontSize: 12 }}>
                No activity activations loaded.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {activities.map((activity) => {
                  const definition = ACTIVITIES[activity.id]
                  return (
                    <div
                      key={activity.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        paddingBottom: 10,
                        borderBottom: `1px solid ${colorTokens.border}`,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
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
            <div style={{ marginTop: 12 }}>
              <LinkButton to="/activities" variant="ghost" size="sm">
                Manage activities
              </LinkButton>
            </div>
          </Card>

          <Card>
            <SectionHeader title="Shortcuts" />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Link
                to="/explore/hire"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Client Dashboard
              </Link>
              <Link
                to="/messages"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Messages
              </Link>
              <Link
                to="/verification"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Verification centre
              </Link>
              <Link
                to="/wallet"
                style={{
                  color: colorTokens.brand,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Shared wallet
              </Link>
            </div>
          </Card>

          <Card style={{ background: colorTokens.surface, boxShadow: shadowTokens.rest }}>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 12 }}>
              <ShieldCheck size={17} color={colorTokens.brand} />
              <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5 }}>
                Signing out ends this browser session. Your account and activity records stay
                intact.
              </p>
            </div>
            <Button
              variant="danger"
              onClick={onSignOut}
              disabled={signingOut}
              icon={<LogOut size={15} />}
              style={{ width: "100%" }}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </Button>
          </Card>
        </div>
      </div>
    </div>
  )
}

function ProfileContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const sessionState = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutDenial, setSignOutDenial] = useState<DenialCopy | undefined>()

  const activitiesQuery = useQuery({
    queryKey: ["client", "activities"],
    queryFn: async () =>
      expectResult(await apiClient.listActivities()) as unknown as readonly ClientActivityEntry[],
  })
  const lanesQuery = useQuery({
    queryKey: ["client", "profile", "lanes"],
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
    queryKey: ["client", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly ClientPayoutAccount[],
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
    <ClientProfileView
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

export function ClientProfileScreen() {
  return (
    <ClientScreen active="client-profile">
      {(session) => <ProfileContainer session={session} />}
    </ClientScreen>
  )
}
