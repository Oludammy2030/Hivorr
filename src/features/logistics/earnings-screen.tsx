import { useRef, useState } from "react"

import { ArrowDownToLine, ShieldCheck, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  Pill,
  SectionHeader,
  SelectField,
  StatusFor,
  TextField,
  colorTokens,
  fontTokens,
  formatDateTime,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  denialFor,
  type DenialCopy,
  type EarningsWithdrawalEligibility,
  type RiderEarningsEntry,
  type RiderEarningsView,
  type WalletBalanceView,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { LogisticsScreen } from "@/app/shells/logistics-shell"

import { logisticsQueryKey, useLogisticsAccessData } from "./hooks"
import {
  RIDER_WITHDRAWAL_REASON_COPY,
  nextIdempotencyKey,
  payoutAccountLabel,
  riderEarningsNextCursor,
  type LogisticsAccess,
  type LogisticsPayoutAccount,
} from "./shared"
import {
  LogisticsAccessNotice,
  LogisticsButton,
  LogisticsFieldNote,
  LogisticsLinkButton,
  LogisticsPageHeader,
  LogisticsStatTile,
} from "./ui"

interface WithdrawResult {
  readonly id: string
  readonly reference: string
  readonly amount: string
  readonly currency: string
  readonly status: string
}

export interface LogisticsEarningsViewProps {
  readonly session: SessionResponse
  readonly access: LogisticsAccess
  readonly earnings?: RiderEarningsView
  readonly eligibility?: EarningsWithdrawalEligibility
  readonly balances: readonly WalletBalanceView[]
  readonly accounts: readonly LogisticsPayoutAccount[]
  readonly loading?: boolean
  readonly laneLoading?: boolean
  readonly payoutLoading?: boolean
  readonly accessDenial?: DenialCopy
  readonly denial?: DenialCopy
  readonly notice?: string
  readonly hasMore: boolean
  readonly loadingMore?: boolean
  readonly withdrawOpen: boolean
  readonly withdrawing?: boolean
  readonly withdrawDenial?: DenialCopy
  readonly payoutAccountId: string
  readonly amount: string
  readonly onLoadMore: () => void
  readonly onPayoutAccountChange: (value: string) => void
  readonly onAmountChange: (value: string) => void
  readonly onOpenWithdraw: () => void
  readonly onCloseWithdraw: () => void
  readonly onConfirmWithdraw: () => void
}

function contextLabel(entry: RiderEarningsEntry): string {
  return `${entry.activityId === "errands.request" ? "Errand" : "Order"} · ${entry.activityRef}`
}

export function LogisticsEarningsView({
  access,
  earnings,
  eligibility,
  balances,
  accounts,
  loading = false,
  laneLoading = false,
  payoutLoading = false,
  accessDenial,
  denial,
  notice,
  hasMore,
  loadingMore = false,
  withdrawOpen,
  withdrawing = false,
  withdrawDenial,
  payoutAccountId,
  amount,
  onLoadMore,
  onPayoutAccountChange,
  onAmountChange,
  onOpenWithdraw,
  onCloseWithdraw,
  onConfirmWithdraw,
}: LogisticsEarningsViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const verifiedAccounts = accounts.filter((account) => account.state === "verified")
  const currency = earnings?.summary.currency ?? "NGN"
  const reasons = eligibility?.reasons ?? []
  const entries = earnings?.entries ?? []

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <LogisticsPageHeader
        eyebrow="Rider earnings"
        title="Earnings & payouts"
        description="Gross assignment earnings, fees, ledger-reconciled payout and withdrawable balance are server-returned values. No client arithmetic is performed."
        action={
          <LogisticsLinkButton to="/earn/logistics/analysis" variant="secondary" size="sm">
            View analysis
          </LogisticsLinkButton>
        }
      />

      <LogisticsAccessNotice
        access={access}
        purpose="earnings"
        laneLoading={laneLoading}
        payoutLoading={payoutLoading}
      />
      {accessDenial ? <DenialNotice denial={accessDenial} /> : null}
      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <LogisticsStatTile
          label="Gross earnings (latest page)"
          value={
            loading
              ? "Loading…"
              : earnings
                ? moneyLabel(earnings.summary.gross, currency)
                : "Not available"
          }
          sub="Server summary for newest earnings page"
          icon={<Wallet size={18} />}
          tone="success"
        />
        <LogisticsStatTile
          label="Platform fee (latest page)"
          value={
            loading
              ? "Loading…"
              : earnings
                ? moneyLabel(earnings.summary.fee, currency)
                : "Not available"
          }
          sub="Server summary for newest earnings page"
          icon={<ArrowDownToLine size={18} />}
          tone="brand"
        />
        <LogisticsStatTile
          label="Net ledger-reconciled payout (latest page)"
          value={
            loading
              ? "Loading…"
              : earnings
                ? moneyLabel(earnings.summary.net, currency)
                : "Not available"
          }
          sub="Server summary for newest earnings page"
          icon={<Wallet size={18} />}
          tone="success"
        />
        <LogisticsStatTile
          label="Withdrawable balance"
          value={
            balance
              ? moneyLabel(balance.withdrawable, balance.currency)
              : eligibility
                ? moneyLabel(eligibility.withdrawableBalance, "NGN")
                : "Not loaded"
          }
          sub="Shared wallet balance"
          icon={<Wallet size={18} />}
          tone="attention"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
          gap: 18,
          marginTop: 18,
        }}
      >
        <Card>
          <SectionHeader
            title="Rider earnings history"
            description="Reportable rider split entries (released and partially refunded) from the ledger, newest first."
          />
          {loading ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading rider earnings…
            </p>
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<Wallet size={22} color={colorTokens.success} />}
              title="No reportable rider earnings yet"
              description="Earnings appear after the server releases a split settlement or pays out a dual-control partial refund for a completed delivery."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {entries.map((entry) => (
                <div
                  key={entry.settlementId}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "center",
                    paddingBottom: 10,
                    borderBottom: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                      {contextLabel(entry)}
                    </p>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                      Fee {moneyLabel(entry.deliveryFee, entry.currency)} · margin{" "}
                      {moneyLabel(entry.platformDeliveryMargin, entry.currency)} · outcome{" "}
                      {formatDateTime(entry.releasedAt)}
                    </p>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                      {entry.releaseTrigger} ·{" "}
                      {entry.riderShareBps === null
                        ? "partial refund outcome (no rate applied)"
                        : `${entry.riderShareBps} bps`}
                    </p>
                  </div>
                  <strong style={{ fontSize: 13, color: colorTokens.success, flexShrink: 0 }}>
                    {moneyLabel(entry.riderPayout, entry.currency)}
                  </strong>
                </div>
              ))}
            </div>
          )}
          {hasMore ? (
            <div style={{ marginTop: 14 }}>
              <LogisticsButton
                variant="secondary"
                size="sm"
                onClick={onLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading more…" : "Load more earnings"}
              </LogisticsButton>
            </div>
          ) : null}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <Pill tone={eligibility?.eligible ? "success" : "attention"}>
              {eligibility?.eligible ? "ELIGIBLE TO WITHDRAW" : "WITHDRAWAL NOT AVAILABLE"}
            </Pill>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 10,
              }}
            >
              Withdrawal eligibility
            </h2>
            {eligibility ? (
              <>
                <p style={{ fontSize: 28, fontWeight: 800, color: colorTokens.ink, marginTop: 8 }}>
                  {moneyLabel(eligibility.withdrawableBalance, "NGN")}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 4 }}>
                  Tier {eligibility.tier} · {eligibility.reasons.length} server reason(s)
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                  {(
                    [
                      ["Account active", eligibility.accountActive],
                      ["Provide logistics active", eligibility.activityActive],
                      ["Identity approved", eligibility.identityApproved],
                      ["Logistics lane approved", eligibility.laneApproved],
                      ["Payout destination verified", eligibility.payoutDestinationVerified],
                      ["Financial hold clear", !eligibility.financialHold],
                    ] as const
                  ).map(([label, value]) => (
                    <div
                      key={label}
                      style={{ display: "flex", justifyContent: "space-between", gap: 8 }}
                    >
                      <span style={{ fontSize: 11, color: colorTokens.gray }}>{label}</span>
                      <Pill tone={value ? "success" : "attention"}>{value ? "Yes" : "No"}</Pill>
                    </div>
                  ))}
                </div>
                {reasons.length > 0 ? (
                  <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                    {reasons.map((reason) => {
                      const copy = RIDER_WITHDRAWAL_REASON_COPY[reason]
                      return (
                        <div
                          key={reason}
                          style={{
                            background: colorTokens.attentionTint,
                            borderRadius: 10,
                            padding: 10,
                          }}
                        >
                          <p
                            style={{ fontSize: 11, fontWeight: 800, color: colorTokens.attention }}
                          >
                            {copy.title}
                          </p>
                          <p
                            style={{
                              fontSize: 10,
                              color: colorTokens.bodySoft,
                              lineHeight: 1.5,
                              marginTop: 2,
                            }}
                          >
                            {copy.explanation}
                          </p>
                          {copy.action ? (
                            <Link
                              to={copy.action.to}
                              style={{
                                display: "inline-block",
                                marginTop: 5,
                                fontSize: 10,
                                fontWeight: 700,
                                color: colorTokens.brand,
                                textDecoration: "none",
                              }}
                            >
                              {copy.action.label}
                            </Link>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : null}
                <div style={{ marginTop: 12 }}>
                  <LogisticsButton
                    size="sm"
                    onClick={onOpenWithdraw}
                    disabled={!eligibility.eligible || verifiedAccounts.length === 0}
                    style={{ width: "100%" }}
                  >
                    Withdraw rider earnings
                  </LogisticsButton>
                  {!eligibility.eligible ? (
                    <LogisticsFieldNote style={{ marginTop: 6 }}>
                      Resolve the server reasons above before withdrawing. The server checks
                      eligibility again on submission.
                    </LogisticsFieldNote>
                  ) : verifiedAccounts.length === 0 ? (
                    <LogisticsFieldNote style={{ marginTop: 6 }}>
                      Add and verify a payout account in the shared Wallet before withdrawing.
                    </LogisticsFieldNote>
                  ) : null}
                </div>
              </>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 8 }}>
                {loading ? "Loading withdrawal eligibility…" : "Eligibility is not available."}
              </p>
            )}
            <p
              style={{ fontSize: 10, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 12 }}
            >
              A pending payout is not marked completed until settlement is confirmed. Tier 0 cannot
              withdraw rider earnings; raise KYC tier first.
            </p>
          </Card>

          <Card>
            <SectionHeader title="Payout accounts" />
            {accounts.length === 0 ? (
              <EmptyState
                icon={<Wallet size={22} color={colorTokens.success} />}
                title="No payout account yet"
                description="Add and verify a payout account in the shared Wallet before withdrawing rider earnings."
                action={
                  <LogisticsLinkButton to="/wallet" size="sm" variant="secondary">
                    Open wallet
                  </LogisticsLinkButton>
                }
              />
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
                        {payoutAccountLabel(account)}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                        {account.accountName}
                      </p>
                    </div>
                    <StatusFor value={account.state} />
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <LogisticsLinkButton to="/wallet" variant="ghost" size="sm">
                Manage payout accounts
              </LogisticsLinkButton>
            </div>
          </Card>

          <InfoNote tone="brand" icon={<ShieldCheck size={17} />} title="No client calculation">
            Gross, fee and net values come from the server's rider earnings projection. Wallet
            balances, withdrawal eligibility and reasons are server-returned; this screen performs
            no arithmetic.
          </InfoNote>
        </div>
      </div>

      {withdrawOpen ? (
        <FinancialActionDialog
          eyebrow="Rider withdrawal"
          title="Withdraw rider earnings?"
          summary={
            <div>
              <Pill tone="success">
                Withdrawable{" "}
                {eligibility ? moneyLabel(eligibility.withdrawableBalance, "NGN") : "Not loaded"}
              </Pill>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
                <TextField
                  label="Amount (NGN) *"
                  value={amount}
                  onChange={(event) => onAmountChange(event.target.value)}
                  inputMode="decimal"
                  placeholder="e.g. 5000"
                  disabled={withdrawing}
                />
                <SelectField
                  label="Payout account *"
                  value={payoutAccountId}
                  onChange={onPayoutAccountChange}
                  options={verifiedAccounts.map((account) => ({
                    value: account.id,
                    label: payoutAccountLabel(account),
                  }))}
                  emptyLabel={
                    verifiedAccounts.length === 0
                      ? "No verified payout account"
                      : "Select a verified payout account"
                  }
                  disabled={withdrawing}
                />
                {verifiedAccounts.length === 0 ? (
                  <InfoNote tone="attention" title="Verified payout account required">
                    Add and verify a payout account in the shared Wallet before withdrawing. The
                    server checks the destination again when the request is submitted.
                  </InfoNote>
                ) : null}
                <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                  The server checks logistics verification, identity, KYC tier, payout destination,
                  balance and limits. Each request carries an Idempotency-Key so a retry cannot move
                  money twice. {currency} only.
                </p>
              </div>
            </div>
          }
          confirmLabel="Request withdrawal"
          busyLabel="Submitting withdrawal…"
          busy={withdrawing}
          denial={withdrawDenial}
          onConfirm={onConfirmWithdraw}
          onClose={onCloseWithdraw}
        />
      ) : null}
    </main>
  )
}

function LogisticsEarningsContainer({ session }: { readonly session: SessionResponse }) {
  const gate = useLogisticsAccessData(session)
  const queryClient = useQueryClient()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [withdrawDenial, setWithdrawDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [payoutAccountId, setPayoutAccountId] = useState("")
  const [amount, setAmount] = useState("")
  const withdrawKey = useRef<string | null>(null)

  const earningsQuery = useInfiniteQuery({
    queryKey: logisticsQueryKey(session.accountId, "earnings", "list"),
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listRiderEarnings({
          limit: "50",
          ...(pageParam ? { before: pageParam.before, beforeId: pageParam.beforeId } : {}),
        }),
      ) as unknown as RiderEarningsView,
    initialPageParam: undefined as
      | { readonly before: string; readonly beforeId: string }
      | undefined,
    getNextPageParam: (lastPage) => riderEarningsNextCursor(lastPage.entries),
    enabled: gate.access.canEarnings,
  })
  const eligibilityQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "withdrawal-eligibility"),
    queryFn: async () =>
      expectResult(
        await apiClient.getRiderWithdrawalEligibility(),
      ) as unknown as EarningsWithdrawalEligibility,
  })
  const balancesQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "wallet-balance"),
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })
  const accountsQuery = useQuery({
    queryKey: logisticsQueryKey(session.accountId, "payout-accounts"),
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly LogisticsPayoutAccount[],
  })

  const accounts = accountsQuery.data ?? []
  const eligibility = eligibilityQuery.data
  const pages = earningsQuery.data?.pages ?? []
  const summary = pages[0]?.summary
  const entries = pages.flatMap((page) => page.entries)
  const earningsData: RiderEarningsView | undefined = summary ? { summary, entries } : undefined

  function openWithdraw() {
    if (!eligibility?.eligible) return
    setWithdrawOpen(true)
    setWithdrawDenial(undefined)
    setAmount(eligibility.withdrawableBalance)
    const verified = accounts.find((account) => account.state === "verified")
    setPayoutAccountId(verified?.id ?? "")
    withdrawKey.current = null
  }

  function closeWithdraw() {
    if (withdrawing) return
    setWithdrawOpen(false)
    setWithdrawDenial(undefined)
    withdrawKey.current = null
  }

  async function confirmWithdraw() {
    if (!payoutAccountId) {
      setWithdrawDenial(
        denialFor("VALIDATION_FAILED", "Select a verified payout account before withdrawing."),
      )
      return
    }
    if (amount.trim().length === 0) {
      setWithdrawDenial(denialFor("VALIDATION_FAILED", "Enter an amount in NGN."))
      return
    }
    setWithdrawing(true)
    setWithdrawDenial(undefined)
    try {
      const key = nextIdempotencyKey(withdrawKey.current, () => crypto.randomUUID())
      withdrawKey.current = key
      const result = expectResult(
        await apiClient.withdrawRiderEarnings(
          { payoutAccountId, amount: amount.trim(), currency: "NGN" },
          { "Idempotency-Key": key },
        ),
      ) as unknown as WithdrawResult
      withdrawKey.current = null
      setWithdrawOpen(false)
      setNotice(
        `Withdrawal request ${result.reference} is ${statusLabel(result.status)} for ${moneyLabel(
          result.amount,
          result.currency,
        )}.`,
      )
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "earnings"),
        }),
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "withdrawal-eligibility"),
        }),
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "wallet-balance"),
        }),
        queryClient.invalidateQueries({
          queryKey: logisticsQueryKey(session.accountId, "payout-accounts"),
        }),
      ])
    } catch (error) {
      setWithdrawDenial(denialFrom(error))
    } finally {
      setWithdrawing(false)
    }
  }

  const mainError =
    earningsQuery.error ?? eligibilityQuery.error ?? balancesQuery.error ?? accountsQuery.error

  return (
    <LogisticsEarningsView
      session={session}
      access={gate.access}
      earnings={earningsData}
      eligibility={eligibility}
      balances={balancesQuery.data ?? []}
      accounts={accounts}
      loading={
        earningsQuery.isPending ||
        eligibilityQuery.isPending ||
        balancesQuery.isPending ||
        accountsQuery.isPending
      }
      laneLoading={gate.lanesLoading}
      payoutLoading={gate.payoutAccountsLoading}
      accessDenial={gate.accessDenial}
      denial={mainError ? denialFrom(mainError) : undefined}
      notice={notice}
      hasMore={Boolean(earningsQuery.hasNextPage)}
      loadingMore={earningsQuery.isFetchingNextPage}
      withdrawOpen={withdrawOpen}
      withdrawing={withdrawing}
      withdrawDenial={withdrawDenial}
      payoutAccountId={payoutAccountId}
      amount={amount}
      onLoadMore={() => void earningsQuery.fetchNextPage()}
      onPayoutAccountChange={(value) => {
        setPayoutAccountId(value)
        setWithdrawDenial(undefined)
        withdrawKey.current = null
      }}
      onAmountChange={(value) => {
        setAmount(value)
        setWithdrawDenial(undefined)
        withdrawKey.current = null
      }}
      onOpenWithdraw={openWithdraw}
      onCloseWithdraw={closeWithdraw}
      onConfirmWithdraw={() => void confirmWithdraw()}
    />
  )
}

export function LogisticsEarningsScreen() {
  return (
    <LogisticsScreen active="logistics-earnings">
      {(session) => <LogisticsEarningsContainer session={session} />}
    </LogisticsScreen>
  )
}
