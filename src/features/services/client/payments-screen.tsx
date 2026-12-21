import { useState } from "react"

import { ArrowDownToLine, ArrowUpFromLine, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { Button, Pill, colorTokens, fontTokens, gradientTokens, radiusTokens } from "@hivorr/design"
import type { WalletBalanceView, WalletStatementEntry } from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  PageHeader,
  SectionHeader,
  StatusFor,
  formatDateTime,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"

type StatementTab = "all" | "in" | "out"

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

export interface ClientPaymentsViewProps {
  readonly kycTier: SessionResponse["kycTier"]
  readonly balances: readonly WalletBalanceView[]
  readonly entries: readonly WalletStatementEntry[]
  readonly accounts: readonly ClientPayoutAccount[]
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly loadingMore?: boolean
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function ClientPaymentsView({
  kycTier,
  balances,
  entries,
  accounts,
  hasMore,
  onLoadMore,
  loadingMore = false,
  loading = false,
  denial,
}: ClientPaymentsViewProps) {
  const { isDesktop } = useBreakpoint()
  const [tab, setTab] = useState<StatementTab>("all")
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const visibleEntries =
    tab === "all"
      ? entries
      : entries.filter((entry) =>
          tab === "in" ? entry.direction === "credit" : entry.direction === "debit",
        )

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Payments"
        title="Payments"
        description="Your Hire payment records from the shared Hivorr wallet. Balances and statement rows come from the server."
        action={
          <LinkButton to="/wallet" variant="secondary">
            Open wallet
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      {kycTier === "tier_0" ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Withdrawals and payout accounts open at tier 1"
            icon={<Wallet size={17} />}
          >
            Your account is at tier 0. Verify your identity in{" "}
            <Link to="/verification" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Verification
            </Link>{" "}
            to unlock financial actions in the shared wallet.
          </InfoNote>
        </div>
      ) : null}

      <section
        style={{
          background: gradientTokens.hire,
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
              UNIFIED HIVORR WALLET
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
          <LinkButton to="/wallet" variant="secondary" size="sm">
            Manage wallet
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
          gridTemplateColumns: isDesktop
            ? "repeat(4, minmax(0, 1fr))"
            : "repeat(2, minmax(0, 1fr))",
          gap: 12,
          marginTop: 16,
        }}
      >
        {balance
          ? [
              ["Total", balance.total],
              ["Available", balance.available],
              ["Pending", balance.pending],
              ["Withdrawable", balance.withdrawable],
            ].map(([label, value]) => (
              <Card key={label} padding={16}>
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>{label}</p>
                <p
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 15,
                    color: colorTokens.ink,
                    marginTop: 5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={moneyLabel(value ?? "", balance.currency)}
                >
                  {moneyLabel(value ?? "", balance.currency)}
                </p>
              </Card>
            ))
          : null}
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
            title="Hire Payment History"
            description="Only transactions associated with the Hire activity"
            action={
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["all", "All"],
                    ["in", "Money in"],
                    ["out", "Money out"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={tab === value}
                    onClick={() => setTab(value)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 20,
                      fontSize: 11,
                      fontWeight: 700,
                      background: tab === value ? colorTokens.brand : colorTokens.surface,
                      color: tab === value ? colorTokens.surface : colorTokens.gray,
                      border: `1px solid ${tab === value ? colorTokens.brand : colorTokens.border}`,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          />

          {loading ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
              Loading payment records…
            </p>
          ) : visibleEntries.length === 0 ? (
            <EmptyState
              icon={<Wallet size={22} color={colorTokens.brand} />}
              title="No payment records yet"
              description="Funding, releases and refunds for Hire engagements appear here once posted to your wallet."
            />
          ) : (
            <div>
              {visibleEntries.map((entry, index) => {
                const credit = entry.direction === "credit"
                return (
                  <div
                    key={entry.postingId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 11,
                      padding: "13px 0",
                      borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 11,
                        background: credit ? colorTokens.successTint : colorTokens.brandTint,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {credit ? (
                        <ArrowDownToLine size={16} color={colorTokens.success} />
                      ) : (
                        <ArrowUpFromLine size={16} color={colorTokens.brand} />
                      )}
                    </span>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        {statusLabel(entry.entryKind)}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                        {formatDateTime(entry.occurredAt)} · {entry.reference}
                      </p>
                    </div>
                    <strong
                      style={{
                        fontSize: 12,
                        color: credit ? colorTokens.success : colorTokens.ink,
                      }}
                    >
                      {moneyLabel(entry.signedAmount, entry.currency)}
                    </strong>
                    <Pill tone={credit ? "success" : "neutral"}>{credit ? "Credit" : "Debit"}</Pill>
                  </div>
                )
              })}
              {hasMore ? (
                <div style={{ marginTop: 12 }}>
                  <Button variant="secondary" size="sm" disabled={loadingMore} onClick={onLoadMore}>
                    {loadingMore ? "Loading…" : "Show more"}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader title="Payout accounts" />
            {accounts.length === 0 ? (
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.5 }}>
                No payout account yet. Add a verified account in the shared wallet to withdraw.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {accounts.map((account) => (
                  <div
                    key={account.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      alignItems: "center",
                      paddingBottom: 10,
                      borderBottom: `1px solid ${colorTokens.border}`,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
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
            <div style={{ marginTop: 12 }}>
              <LinkButton to="/wallet" variant="ghost" size="sm">
                Manage payout accounts
              </LinkButton>
            </div>
          </Card>

          <InfoNote tone="brand" icon={<Wallet size={16} />} title="One shared wallet">
            Deposit, withdrawal and payout settings stay in the shared Wallet screen. This screen
            shows server-returned balances and Hire activity records without recalculating them.
          </InfoNote>
        </div>
      </div>
    </div>
  )
}

function PaymentsContainer({ session }: { readonly session: SessionResponse }) {
  const balancesQuery = useQuery({
    queryKey: ["client", "wallet-balance"],
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })
  const accountsQuery = useQuery({
    queryKey: ["client", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly ClientPayoutAccount[],
  })
  const statementQuery = useInfiniteQuery({
    queryKey: ["client", "payments", "statement"],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.getWalletStatement({
          activityId: "services.hire",
          limit: "25",
          ...(pageParam ? { before: pageParam.before, beforeId: pageParam.beforeId } : {}),
        }),
      ) as unknown as readonly WalletStatementEntry[],
    initialPageParam: undefined as { before: string; beforeId: string } | undefined,
    getNextPageParam: (lastPage) => {
      if (lastPage.length < 25) return undefined
      const last = lastPage[lastPage.length - 1]
      return last ? { before: last.occurredAt, beforeId: last.postingId } : undefined
    },
  })

  const entries = (statementQuery.data?.pages ?? []).flatMap((page) => page)
  const error = balancesQuery.error ?? accountsQuery.error ?? statementQuery.error

  return (
    <ClientPaymentsView
      kycTier={session.kycTier}
      balances={balancesQuery.data ?? []}
      entries={entries}
      accounts={accountsQuery.data ?? []}
      hasMore={statementQuery.hasNextPage}
      onLoadMore={() => void statementQuery.fetchNextPage()}
      loadingMore={statementQuery.isFetchingNextPage}
      loading={balancesQuery.isPending || statementQuery.isPending}
      denial={error ? denialFrom(error) : undefined}
    />
  )
}

export function ClientPaymentsScreen() {
  return (
    <ClientScreen active="client-payments">
      {(session) => <PaymentsContainer session={session} />}
    </ClientScreen>
  )
}
