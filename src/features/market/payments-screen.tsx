import { useState } from "react"

import { AlertCircle, ArrowDownToLine, ArrowUpFromLine, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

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
  formatDateTime,
  gradientTokens,
  moneyLabel,
  shadowTokens,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { WalletBalanceView, WalletStatementEntry } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import type { DenialCopy } from "@hivorr/shared"
import { MarketScreen } from "@/app/shells/market-shell"

import { MarketStatTile } from "./ui"

type StatementTab = "all" | "in" | "out"

export interface MarketPayoutAccount {
  readonly id: string
  readonly bankCode: string
  readonly bankName: string
  readonly accountName: string
  readonly accountNumberMasked: string
  readonly state: "pending" | "verified" | "rejected" | "disabled"
  readonly boundAt: string | null
  readonly createdAt: string
}

export interface MarketPaymentsViewProps {
  readonly kycTier: SessionResponse["kycTier"]
  readonly balances: readonly WalletBalanceView[]
  readonly entries: readonly WalletStatementEntry[]
  readonly accounts: readonly MarketPayoutAccount[]
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly loadingMore?: boolean
  readonly loading?: boolean
  readonly denial?: DenialCopy
}

export function MarketPaymentsView({
  kycTier,
  balances,
  entries,
  accounts,
  hasMore,
  onLoadMore,
  loadingMore = false,
  loading = false,
  denial,
}: MarketPaymentsViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const [tab, setTab] = useState<StatementTab>("all")
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const visibleEntries =
    tab === "all"
      ? entries
      : entries.filter((entry) =>
          tab === "in" ? entry.direction === "credit" : entry.direction === "debit",
        )

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Pill tone="brand">UNIFIED HIVORR WALLET</Pill>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontSize: 26,
              fontWeight: 800,
              color: colorTokens.ink,
              marginTop: 9,
            }}
          >
            Payments
          </h1>
          <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
            Local Market records from your shared Hivorr account.
          </p>
        </div>
        <LinkButton to="/wallet" variant="secondary">
          Open shared wallet
        </LinkButton>
      </div>

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      {kycTier === "tier_0" ? (
        <div style={{ marginTop: 16 }}>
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
          background: gradientTokens.buy,
          borderRadius: 22,
          padding: isMobile ? 20 : 26,
          marginTop: 20,
          color: colorTokens.surface,
          boxShadow: shadowTokens.hover,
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
            <p
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: colorTokens.onBrandSoft,
                letterSpacing: 0.6,
              }}
            >
              TOTAL HIVORR WALLET BALANCE
            </p>
            <p
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: isMobile ? 32 : 38,
                marginTop: 6,
                overflowWrap: "anywhere",
              }}
            >
              {balance ? moneyLabel(balance.total, balance.currency) : "Not loaded"}
            </p>
            <p style={{ fontSize: 10, color: colorTokens.onBrandSoft, marginTop: 5 }}>
              Available balance plus pending funds across Hivorr
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <LinkButton to="/wallet" variant="secondary" size="sm">
              Manage wallet
            </LinkButton>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile
              ? "repeat(2, minmax(0, 1fr))"
              : "repeat(3, minmax(0, 1fr))",
            gap: isMobile ? 6 : 10,
            marginTop: 22,
          }}
        >
          {balance
            ? [
                ["Available balance", balance.available],
                ["Pending across Hivorr", balance.pending],
                ["Withdrawable balance", balance.withdrawable],
              ].map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    background: colorTokens.onBrandSurface,
                    borderRadius: 12,
                    padding: isMobile ? "8px 6px" : 12,
                    minWidth: 0,
                  }}
                >
                  <p
                    style={{
                      fontSize: isMobile ? 8 : 10,
                      color: colorTokens.onBrandSoft,
                      minHeight: isMobile ? 32 : "auto",
                    }}
                  >
                    {label}
                  </p>
                  <p
                    title={moneyLabel(value ?? "", balance.currency)}
                    style={{
                      fontSize: isMobile ? 11 : 17,
                      fontWeight: 800,
                      marginTop: 4,
                      overflow: isMobile ? "visible" : "hidden",
                      textOverflow: isMobile ? undefined : "ellipsis",
                      whiteSpace: isMobile ? "normal" : "nowrap",
                      overflowWrap: isMobile ? "anywhere" : undefined,
                    }}
                  >
                    {moneyLabel(value ?? "", balance.currency)}
                  </p>
                </div>
              ))
            : null}
        </div>
      </section>

      {balance ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop
              ? "repeat(4, minmax(0, 1fr))"
              : "repeat(2, minmax(0, 1fr))",
            gap: 12,
            marginTop: 18,
          }}
        >
          <MarketStatTile
            label="Total"
            value={moneyLabel(balance.total, balance.currency)}
            icon={<Wallet size={18} />}
            color={colorTokens.brand}
            background={colorTokens.brandTint}
          />
          <MarketStatTile
            label="Available"
            value={moneyLabel(balance.available, balance.currency)}
            icon={<ArrowDownToLine size={18} />}
            color={colorTokens.success}
            background={colorTokens.successTint}
          />
          <MarketStatTile
            label="Pending"
            value={moneyLabel(balance.pending, balance.currency)}
            icon={<AlertCircle size={18} />}
            color={colorTokens.attention}
            background={colorTokens.attentionTint}
          />
          <MarketStatTile
            label="Withdrawable"
            value={moneyLabel(balance.withdrawable, balance.currency)}
            icon={<ArrowUpFromLine size={18} />}
            color={colorTokens.seller}
            background={colorTokens.sellerTint}
          />
        </div>
      ) : null}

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
            title="Local Market Payment History"
            description="Only transactions associated with the Buy activity"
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
              title="No Local Market payment records yet"
              description="Cart payments, escrow holds, releases and refunds for Buy orders appear here once posted to your shared wallet."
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
                    <div style={{ flex: 1, minWidth: isMobile ? 160 : 0 }}>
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
                No payout account yet. Add a verified account in the shared wallet before
                withdrawing earnings.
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

          <InfoNote tone="attention" icon={<AlertCircle size={17} />} title="No saved cards">
            Hivorr payment records and funding controls stay in the shared Wallet screen. Saved card
            methods are not stored by this app, and no wallet balance or payment total is calculated
            in the browser.
          </InfoNote>
        </div>
      </div>
    </main>
  )
}

function MarketPaymentsContainer({ session }: { readonly session: SessionResponse }) {
  const balancesQuery = useQuery({
    queryKey: ["market", "wallet-balance"],
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })
  const accountsQuery = useQuery({
    queryKey: ["market", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly MarketPayoutAccount[],
  })
  const statementQuery = useInfiniteQuery({
    queryKey: ["market", "payments", "statement"],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.getWalletStatement({
          activityId: "market.buy",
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
    <MarketPaymentsView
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

export function MarketPaymentsScreen() {
  return (
    <MarketScreen active="market-payments">
      {(session) => <MarketPaymentsContainer session={session} />}
    </MarketScreen>
  )
}
