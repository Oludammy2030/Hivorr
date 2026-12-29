import { useRef, useState } from "react"

import { ArrowDownToLine, ArrowUpFromLine, Lock, ShieldCheck, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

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
  gradientTokens,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  denialFor,
  type DenialCopy,
  type EarningsWithdrawalEligibility,
  type SellerEarningsView as SellerEarningsData,
  type WalletBalanceView,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import {
  WITHDRAWAL_REASON_COPY,
  earningsNextCursor,
  nextWithdrawalKey,
  payoutAccountLabel,
  type SellerPayoutAccount,
} from "./shared"
import {
  SellerButton,
  SellerFieldNote,
  SellerLinkButton,
  SellerPageHeader,
  SellerStatTile,
} from "./ui"

interface WithdrawResult {
  readonly id: string
  readonly reference: string
  readonly payoutAccountId: string
  readonly accountNumberLast4: string
  readonly amount: string
  readonly currency: string
  readonly status: string
  readonly createdAt: string
}

export interface SellerEarningsViewProps {
  readonly earnings?: SellerEarningsData
  readonly eligibility?: EarningsWithdrawalEligibility
  readonly balances: readonly WalletBalanceView[]
  readonly accounts: readonly SellerPayoutAccount[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly notice?: string
  readonly hasMore: boolean
  readonly loadingMore?: boolean
  readonly onLoadMore: () => void
  readonly withdrawOpen: boolean
  readonly withdrawing?: boolean
  readonly withdrawDenial?: DenialCopy
  readonly payoutAccountId: string
  readonly onPayoutAccountChange: (value: string) => void
  readonly amount: string
  readonly onAmountChange: (value: string) => void
  readonly onOpenWithdraw: () => void
  readonly onCloseWithdraw: () => void
  readonly onConfirmWithdraw: () => void
}

function EligibilityFlag({ label, value }: { readonly label: string; readonly value: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
      <span style={{ fontSize: 11, color: colorTokens.gray }}>{label}</span>
      <Pill tone={value ? "success" : "attention"}>{value ? "Yes" : "No"}</Pill>
    </div>
  )
}

export function SellerEarningsView({
  earnings,
  eligibility,
  balances,
  accounts,
  loading = false,
  denial,
  notice,
  hasMore,
  loadingMore = false,
  onLoadMore,
  withdrawOpen,
  withdrawing = false,
  withdrawDenial,
  payoutAccountId,
  onPayoutAccountChange,
  amount,
  onAmountChange,
  onOpenWithdraw,
  onCloseWithdraw,
  onConfirmWithdraw,
}: SellerEarningsViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]
  const verifiedAccounts = accounts.filter((account) => account.state === "verified")
  const currency = earnings?.summary.currency ?? "NGN"

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller earnings"
        title="Earnings"
        description="Your shared wallet position and server-computed seller earnings. Gross, fee and net come from reportable split-settlement outcomes (released and partially refunded)."
        action={
          <SellerLinkButton to="/earn/sell/analysis" variant="secondary">
            Sales Analysis
          </SellerLinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <section
        style={{
          background: gradientTokens.seller,
          borderRadius: 22,
          padding: isMobile ? 20 : 26,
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
          <div style={{ minWidth: 0 }}>
            <span
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: 20,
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
                overflowWrap: "anywhere",
              }}
            >
              {balance ? moneyLabel(balance.total, balance.currency) : "Not loaded"}
            </p>
            <p style={{ fontSize: 11, color: colorTokens.onBrandSoft, marginTop: 5 }}>
              Available balance plus pending funds across Hivorr
            </p>
          </div>
          <SellerLinkButton to="/wallet" variant="secondary" size="sm">
            Open shared wallet
          </SellerLinkButton>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: isMobile ? 6 : 10,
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
                    padding: isMobile ? "8px 6px" : "10px 12px",
                    minWidth: 0,
                  }}
                >
                  <p style={{ fontSize: isMobile ? 9 : 10, color: colorTokens.onBrandSoft }}>
                    {label}
                  </p>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: isMobile ? 11 : 15,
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
        <SellerStatTile
          label="Gross earnings (latest page)"
          value={
            earnings
              ? moneyLabel(earnings.summary.gross, earnings.summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server summary for newest earnings page"
          icon={<ArrowDownToLine size={18} />}
          tone="seller"
        />
        <SellerStatTile
          label="Platform fee (latest page)"
          value={
            earnings
              ? moneyLabel(earnings.summary.fee, earnings.summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server summary for newest earnings page"
          icon={<ArrowUpFromLine size={18} />}
          tone="attention"
        />
        <SellerStatTile
          label="Net earnings (latest page)"
          value={
            earnings
              ? moneyLabel(earnings.summary.net, earnings.summary.currency)
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub="Server summary for newest earnings page"
          icon={<Wallet size={18} />}
          tone="success"
        />
        <SellerStatTile
          label="Withdrawable balance"
          value={
            eligibility
              ? moneyLabel(eligibility.withdrawableBalance, "NGN")
              : loading
                ? "Loading…"
                : "Not loaded"
          }
          sub={eligibility ? `Tier ${statusLabel(eligibility.tier)}` : "Server eligibility"}
          icon={<Lock size={18} />}
          tone="brand"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.35fr 0.65fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader
            title="Seller earnings history"
            description="Reportable split-settlement outcomes (released and partially refunded); gross, fee and net are server-returned"
          />
          <p
            style={{
              fontSize: 11,
              color: colorTokens.mutedText,
              lineHeight: 1.5,
              marginBottom: 10,
            }}
          >
            Summary tiles show the server summary for the newest earnings page. Load more pages to
            view older reportable settlements.
          </p>
          {loading && !earnings ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading seller earnings…
            </p>
          ) : !earnings || earnings.entries.length === 0 ? (
            <EmptyState
              icon={<Wallet size={22} color={colorTokens.seller} />}
              title="No reportable seller earnings yet"
              description="When an order settlement releases or a partial refund pays out to your seller wallet, the server-computed gross, fee and net appear here with their order and ledger references."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {earnings.entries.map((entry, index) => (
                <div
                  key={`${entry.settlementId}-${entry.ledgerEntryId}`}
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
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: colorTokens.ink,
                          overflowWrap: "anywhere",
                        }}
                      >
                        Order {entry.orderId}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                        Released {formatDateTime(entry.releasedAt)} · Settlement{" "}
                        {entry.settlementId}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                        Ledger entry {entry.ledgerEntryId}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Pill tone="seller">{statusLabel(entry.releaseTrigger)}</Pill>
                      <Pill tone="success">
                        Net {moneyLabel(entry.sellerPayout, entry.currency)}
                      </Pill>
                    </div>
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
                      ["Gross", entry.itemSubtotal],
                      ["Fee", entry.sellerCommission],
                      ["Net", entry.sellerPayout],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          background: colorTokens.surfaceMuted,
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
                            color: label === "Net" ? colorTokens.success : colorTokens.ink,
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
                  <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 8 }}>
                    {entry.sellerCommissionBps === null
                      ? "Partial refund outcome: commission rate not applicable; realized net-of-refund basis"
                      : `Server commission rate: ${entry.sellerCommissionBps} bps`}
                  </p>
                </div>
              ))}
            </div>
          )}
          {hasMore ? (
            <div style={{ marginTop: 12 }}>
              <SellerButton
                size="sm"
                variant="secondary"
                onClick={onLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading more…" : "Load more earnings"}
              </SellerButton>
            </div>
          ) : null}
          <div style={{ marginTop: 10 }}>
            <SellerFieldNote>
              Each entry is a server projection of a released split settlement and wallet posting.
              The browser does not calculate fees, payouts, balances or eligibility.
            </SellerFieldNote>
          </div>
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <SectionHeader
              title="Withdrawal eligibility"
              description="Server-returned flags and denial reasons"
            />
            {eligibility ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 11, color: colorTokens.gray }}>Tier</span>
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {statusLabel(eligibility.tier)}
                  </strong>
                </div>
                <EligibilityFlag label="Account active" value={eligibility.accountActive} />
                <EligibilityFlag label="Sell activity active" value={eligibility.activityActive} />
                <EligibilityFlag label="Identity approved" value={eligibility.identityApproved} />
                <EligibilityFlag label="Seller lane approved" value={eligibility.laneApproved} />
                <EligibilityFlag
                  label="Payout destination verified"
                  value={eligibility.payoutDestinationVerified}
                />
                <EligibilityFlag label="Financial hold" value={eligibility.financialHold} />
                <EligibilityFlag
                  label="Withdrawal limit configured"
                  value={eligibility.withdrawalLimitConfigured}
                />
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 11, color: colorTokens.gray }}>
                    Withdrawable balance
                  </span>
                  <strong style={{ fontSize: 12, color: colorTokens.ink }}>
                    {moneyLabel(eligibility.withdrawableBalance, "NGN")}
                  </strong>
                </div>

                {eligibility.eligible ? (
                  <InfoNote
                    tone="success"
                    title="Eligible to withdraw"
                    icon={<ShieldCheck size={16} />}
                  >
                    The server confirms every seller withdrawal gate is satisfied.
                  </InfoNote>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <InfoNote
                      tone="attention"
                      title="Withdrawal is not available yet"
                      icon={<Lock size={16} />}
                    >
                      The server returned the following reasons. Nothing was requested.
                    </InfoNote>
                    {eligibility.reasons.map((reason) => {
                      const copy = WITHDRAWAL_REASON_COPY[reason]
                      return (
                        <div
                          key={reason}
                          style={{
                            background: colorTokens.attentionTint,
                            borderRadius: 12,
                            padding: 11,
                          }}
                        >
                          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {copy.title}
                          </p>
                          <p
                            style={{
                              fontSize: 11,
                              color: colorTokens.gray,
                              lineHeight: 1.5,
                              marginTop: 3,
                            }}
                          >
                            {copy.explanation}
                          </p>
                          {copy.action ? (
                            <Link
                              to={copy.action.to}
                              style={{
                                display: "inline-block",
                                marginTop: 6,
                                fontSize: 11,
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
                )}

                <SellerButton
                  onClick={onOpenWithdraw}
                  disabled={!eligibility.eligible || loading}
                  icon={<ArrowUpFromLine size={14} color={colorTokens.surface} />}
                  style={{ width: "100%" }}
                >
                  Withdraw earnings
                </SellerButton>
              </div>
            ) : loading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                Loading withdrawal eligibility…
              </p>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.gray }}>
                Withdrawal eligibility is not loaded.
              </p>
            )}
            <div style={{ marginTop: 12 }}>
              <SellerLinkButton to="/wallet" variant="secondary" size="sm">
                Manage withdrawals in Wallet
              </SellerLinkButton>
            </div>
          </Card>

          <Card>
            <SectionHeader title="Payout accounts" />
            {accounts.length === 0 ? (
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.5 }}>
                No payout account yet. Add and verify a payout account in the shared Wallet before
                withdrawing seller earnings.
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
              <SellerLinkButton to="/wallet" variant="ghost" size="sm">
                Manage payout accounts
              </SellerLinkButton>
            </div>
          </Card>

          <InfoNote tone="brand" icon={<ShieldCheck size={17} />} title="No client calculation">
            Gross, fee and net values are returned by the server's earnings projection. Wallet
            balances, withdrawal eligibility and reasons are also server-returned; this screen
            performs no arithmetic.
          </InfoNote>
        </div>
      </div>

      {withdrawOpen ? (
        <FinancialActionDialog
          eyebrow="Seller withdrawal"
          title="Withdraw seller earnings?"
          summary={
            <div>
              <Pill tone="seller">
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
                  The server checks seller verification, identity, KYC tier, payout destination,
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

function SellerEarningsContainer() {
  const queryClient = useQueryClient()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [withdrawDenial, setWithdrawDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [payoutAccountId, setPayoutAccountId] = useState("")
  const [amount, setAmount] = useState("")
  const withdrawKey = useRef<string | null>(null)

  const earningsQuery = useInfiniteQuery({
    queryKey: ["seller", "earnings", "list"],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.listSellerEarnings({
          limit: "50",
          ...(pageParam ? { before: pageParam.before, beforeId: pageParam.beforeId } : {}),
        }),
      ) as unknown as SellerEarningsData,
    initialPageParam: undefined as
      | { readonly before: string; readonly beforeId: string }
      | undefined,
    getNextPageParam: (lastPage) => earningsNextCursor(lastPage.entries),
  })
  const eligibilityQuery = useQuery({
    queryKey: ["seller", "withdrawal-eligibility"],
    queryFn: async () =>
      expectResult(
        await apiClient.getSellerWithdrawalEligibility(),
      ) as unknown as EarningsWithdrawalEligibility,
  })
  const balancesQuery = useQuery({
    queryKey: ["seller", "wallet-balance"],
    queryFn: async () =>
      expectResult(await apiClient.getWalletBalance()) as unknown as readonly WalletBalanceView[],
  })
  const accountsQuery = useQuery({
    queryKey: ["seller", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly SellerPayoutAccount[],
  })

  const accounts = accountsQuery.data ?? []
  const eligibility = eligibilityQuery.data
  const earningsPages = earningsQuery.data?.pages ?? []
  const earningsSummary = earningsPages[0]?.summary
  const earningsEntries = earningsPages.flatMap((page) => page.entries)
  const earningsData: SellerEarningsData | undefined = earningsSummary
    ? { summary: earningsSummary, entries: earningsEntries }
    : undefined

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
      const key = nextWithdrawalKey(withdrawKey.current, () => crypto.randomUUID())
      withdrawKey.current = key
      const result = expectResult(
        await apiClient.withdrawSellerEarnings(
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
        queryClient.invalidateQueries({ queryKey: ["seller", "earnings"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "withdrawal-eligibility"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "wallet-balance"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "payout-accounts"] }),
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
    <SellerEarningsView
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
      denial={mainError ? denialFrom(mainError) : undefined}
      notice={notice}
      hasMore={Boolean(earningsQuery.hasNextPage)}
      loadingMore={earningsQuery.isFetchingNextPage}
      onLoadMore={() => void earningsQuery.fetchNextPage()}
      withdrawOpen={withdrawOpen}
      withdrawing={withdrawing}
      withdrawDenial={withdrawDenial}
      payoutAccountId={payoutAccountId}
      onPayoutAccountChange={(value) => {
        setPayoutAccountId(value)
        setWithdrawDenial(undefined)
        withdrawKey.current = null
      }}
      amount={amount}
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

export function SellerEarningsScreen() {
  return <SellerScreen active="seller-earnings">{() => <SellerEarningsContainer />}</SellerScreen>
}
