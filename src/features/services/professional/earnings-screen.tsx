import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart2,
  Lock,
  ShieldCheck,
  Wallet,
} from "lucide-react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { Pill, colorTokens, fontTokens, gradientTokens, radiusTokens } from "@hivorr/design"
import type {
  ServicesEarningsView,
  ServicesWithdrawalEligibility,
  WalletBalanceView,
} from "@hivorr/shared"

import { denialFrom } from "@/app/client"
import { denialFor, type DenialCopy } from "@hivorr/shared"
import { apiClient } from "@/app/client"
import { expectResult } from "@/app/client"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  PageHeader,
  SectionHeader,
  formatDateTime,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProStatCard } from "./ui"

export interface ProEarningsViewProps {
  readonly session: SessionResponse
  readonly earnings?: ServicesEarningsView
  readonly eligibility?: ServicesWithdrawalEligibility
  readonly balances: readonly WalletBalanceView[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

const FINANCIAL_HOLD_DENIAL = {
  title: "Account financial hold",
  explanation:
    "Withdrawals are paused while your account has an active financial hold. Contact support to resolve the hold before withdrawing.",
}

function eligibilityTarget(reasonCode: string | null | undefined): string | undefined {
  if (
    reasonCode === "KYC_REQUIRED" ||
    reasonCode === "VERIFICATION_REQUIRED" ||
    reasonCode === "KYC_TIER_REQUIRED"
  ) {
    return "/verification"
  }
  if (reasonCode === "PAYOUT_ACCOUNT_REQUIRED") return "/wallet"
  if (reasonCode === "ACTIVITY_INACTIVE") return "/activities"
  return undefined
}

export function ProEarningsView({
  session,
  earnings,
  eligibility,
  balances,
  loading = false,
  denial,
}: ProEarningsViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const tier = eligibility?.tier ?? session.kycTier
  const blockedByTier = tier === "tier_0"
  const eligibilityDenial =
    eligibility && !eligibility.eligible
      ? eligibility.reasonCode === "FINANCIAL_HOLD"
        ? FINANCIAL_HOLD_DENIAL
        : denialFor(eligibility.reasonCode ?? undefined)
      : undefined
  const actionTarget = eligibilityTarget(eligibility?.reasonCode)

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Earnings"
        title="Earnings"
        description="Your shared wallet position and server-computed professional earnings. Gross, fee and net come from released milestones."
        tone="success"
        action={
          <LinkButton
            to="/earn/services/analysis"
            tone="success"
            variant="secondary"
            icon={<BarChart2 size={15} />}
          >
            Earnings Analysis
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      {blockedByTier ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Withdrawals and payout accounts open at tier 1"
            icon={<Lock size={17} />}
          >
            Your account is at tier 0. Verify your identity in{" "}
            <Link to="/verification" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Verification
            </Link>{" "}
            before withdrawing. You can still view your server-recorded earnings below.
          </InfoNote>
        </div>
      ) : eligibilityDenial ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote tone="attention" title={eligibilityDenial.title} icon={<Lock size={17} />}>
            {eligibilityDenial.explanation}
            {actionTarget ? (
              <>
                {" "}
                <Link to={actionTarget} style={{ color: colorTokens.brand, fontWeight: 700 }}>
                  {actionTarget === "/verification"
                    ? "Open verification"
                    : actionTarget === "/wallet"
                      ? "Open wallet"
                      : "Open activities"}
                </Link>
              </>
            ) : null}
          </InfoNote>
        </div>
      ) : eligibility?.eligible ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote tone="success" title="Eligible to withdraw" icon={<ShieldCheck size={17} />}>
            Withdrawal eligibility is confirmed by the server for your tier. Manage payout accounts
            and withdrawals in the{" "}
            <Link to="/wallet" style={{ color: colorTokens.success, fontWeight: 700 }}>
              shared Wallet
            </Link>
            .
          </InfoNote>
        </div>
      ) : null}

      <section
        style={{
          background: gradientTokens.offer,
          borderRadius: 22,
          padding: isDesktop ? 26 : 20,
          color: colorTokens.surface,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div>
            <span
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: radiusTokens.pill,
                background: colorTokens.onBrandSurface,
                border: `1px solid ${colorTokens.onBrandBorder}`,
                color: colorTokens.onBrandStrong,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: 0.7,
              }}
            >
              SHARED HIVORR WALLET
            </span>
            <p style={{ fontSize: 11, color: colorTokens.onBrandSoft, marginTop: 14 }}>
              TOTAL HIVORR WALLET BALANCE
            </p>
            <p
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: isDesktop ? 34 : 28,
                marginTop: 5,
              }}
            >
              {balance ? moneyLabel(balance.total, balance.currency) : "Not loaded"}
            </p>
            <p style={{ fontSize: 11, color: colorTokens.onBrandSoft, marginTop: 5 }}>
              Available balance plus pending funds across Hivorr
            </p>
          </div>
          <LinkButton to="/wallet" tone="success" variant="secondary" size="sm">
            Open wallet
          </LinkButton>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop
              ? "repeat(3, minmax(0, 1fr))"
              : "repeat(2, minmax(0, 1fr))",
            gap: 10,
            marginTop: 20,
          }}
        >
          {balance
            ? [
                ["Available", balance.available],
                ["Pending", balance.pending],
                ["Withdrawable", balance.withdrawable],
              ].map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    background: colorTokens.onBrandSurface,
                    borderRadius: 12,
                    padding: "10px 12px",
                    minWidth: 0,
                  }}
                >
                  <p style={{ fontSize: 10, color: colorTokens.onBrandSoft }}>{label}</p>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: isDesktop ? 15 : 12,
                      marginTop: 4,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                    title={moneyLabel(value ?? "", balance.currency)}
                  >
                    {moneyLabel(value ?? "", balance.currency)}
                  </p>
                </div>
              ))
            : null}
        </div>
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
          marginTop: 16,
        }}
      >
        <ProStatCard
          label="Gross earnings"
          value={
            earnings ? moneyLabel(earnings.summary.gross, earnings.summary.currency) : "Not loaded"
          }
          icon={<ArrowDownToLine size={18} />}
          tone="success"
        />
        <ProStatCard
          label="Platform fee"
          value={
            earnings ? moneyLabel(earnings.summary.fee, earnings.summary.currency) : "Not loaded"
          }
          icon={<ArrowUpFromLine size={18} />}
          tone="brand"
        />
        <ProStatCard
          label="Net earnings"
          value={
            earnings ? moneyLabel(earnings.summary.net, earnings.summary.currency) : "Not loaded"
          }
          icon={<Wallet size={18} />}
          tone="success"
        />
        <ProStatCard
          label="Withdrawal eligibility"
          value={eligibility ? (eligibility.eligible ? "Eligible" : "Not eligible") : "Not loaded"}
          sub={eligibility ? `Tier: ${eligibility.tier}` : undefined}
          icon={<Lock size={18} />}
          tone={eligibility?.eligible ? "success" : "attention"}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.4fr 0.6fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Professional Services Earnings History"
            description="Released milestone earnings recorded by the server"
          />
          {loading ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
              Loading earnings…
            </p>
          ) : !earnings || earnings.entries.length === 0 ? (
            <EmptyState
              icon={<Wallet size={22} color={colorTokens.success} />}
              title="No recognised earnings yet"
              description="When a client approves and releases a milestone, the server-computed gross, fee and net appear here."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {earnings.entries.map((entry, index) => (
                <div
                  key={entry.id}
                  style={{
                    padding: "13px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      flexWrap: "wrap",
                      alignItems: "flex-start",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        Engagement {entry.engagementId}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                        {entry.milestoneId ? `Milestone ${entry.milestoneId} · ` : ""}
                        {formatDateTime(entry.occurredAt)}
                      </p>
                    </div>
                    <Pill tone="success">Net {moneyLabel(entry.net, entry.currency)}</Pill>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: 8,
                      marginTop: 10,
                    }}
                  >
                    {[
                      ["Gross", entry.gross],
                      ["Fee", entry.fee],
                      ["Net", entry.net],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          background: colorTokens.surfaceSubtle,
                          borderRadius: 10,
                          padding: "8px 10px",
                          minWidth: 0,
                        }}
                      >
                        <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{label}</p>
                        <p
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: colorTokens.ink,
                            marginTop: 3,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={moneyLabel(value ?? "", entry.currency)}
                        >
                          {moneyLabel(value ?? "", entry.currency)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Withdrawal eligibility" />
            {eligibility ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Tier</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    {eligibility.tier}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Eligible</span>
                  <Pill tone={eligibility.eligible ? "success" : "attention"}>
                    {eligibility.eligible ? "Yes" : "No"}
                  </Pill>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, color: colorTokens.gray }}>Payout account</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                    {eligibility.payoutAccountRequired ? "Required" : "Ready"}
                  </span>
                </div>
                {eligibility.reasonCode ? (
                  <p style={{ fontSize: 11, color: colorTokens.attention, fontWeight: 700 }}>
                    Reason:{" "}
                    {eligibility.reasonCode === "FINANCIAL_HOLD"
                      ? "Financial hold"
                      : eligibility.reasonCode}
                  </p>
                ) : null}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray }}>
                Withdrawal eligibility not loaded.
              </p>
            )}
            <div style={{ marginTop: 12 }}>
              <LinkButton to="/wallet" tone="success" variant="secondary" size="sm">
                Manage withdrawals in Wallet
              </LinkButton>
            </div>
          </Card>

          <InfoNote tone="success" icon={<ShieldCheck size={16} />} title="No client calculation">
            Gross, fee and net values are returned by the server's earnings projection. Wallet
            balances and withdrawal eligibility are also server-returned; this screen performs no
            arithmetic.
          </InfoNote>
        </div>
      </div>
    </div>
  )
}

function ProEarningsContainer({ session }: { readonly session: SessionResponse }) {
  const earningsQuery = useQuery({
    queryKey: ["pro", "earnings"],
    queryFn: async () =>
      expectResult(await apiClient.getServicesEarnings()) as unknown as ServicesEarningsView,
  })
  const eligibilityQuery = useQuery({
    queryKey: ["pro", "withdrawal-eligibility"],
    queryFn: async () =>
      expectResult(
        await apiClient.getServicesWithdrawalEligibility(),
      ) as unknown as ServicesWithdrawalEligibility,
  })
  const balancesQuery = useQuery({
    queryKey: ["pro", "wallet-balance"],
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })

  const error = earningsQuery.error ?? eligibilityQuery.error ?? balancesQuery.error

  return (
    <ProEarningsView
      session={session}
      earnings={earningsQuery.data}
      eligibility={eligibilityQuery.data}
      balances={balancesQuery.data ?? []}
      loading={earningsQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
    />
  )
}

export function ProEarningsScreen() {
  return (
    <ProfessionalScreen active="pro-earnings">
      {(session) => <ProEarningsContainer session={session} />}
    </ProfessionalScreen>
  )
}
