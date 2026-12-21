import { useEffect, useState, type FormEvent } from "react"

import { Link } from "react-router"

import { ApiClientError } from "@hivorr/api-client"

import {
  Button,
  Pill,
  TextField,
  colorTokens,
  fontTokens,
  radiusTokens,
  shadowTokens,
} from "@hivorr/design"

import { useSession } from "@hivorr/app-shell"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import { type DenialCopy } from "@hivorr/shared"

import { apiClient } from "@hivorr/app-shell"

interface Balance {
  readonly currency: string

  readonly available: string

  readonly pending: string

  readonly total: string

  readonly withdrawable: string
}

interface PayoutAccount {
  readonly id: string

  readonly bankCode: string

  readonly bankName: string

  readonly accountName: string

  readonly accountNumberMasked: string

  readonly state: "pending" | "verified" | "rejected" | "disabled"

  readonly boundAt: string | null

  readonly createdAt: string
}

interface CollectionAccount {
  readonly id: string

  readonly accountNumber: string

  readonly accountName: string

  readonly bankName: string | null

  readonly currency: string

  readonly status: string
}

interface StatementEntry {
  readonly postingId: string

  readonly reference: string

  readonly entryKind: string

  readonly currency: string

  readonly direction: "credit" | "debit"

  readonly amount: string

  readonly signedAmount: string

  readonly occurredAt: string
}

/**
 * The statement pages in fixed slices so a short page means the end. The
 * server caps a page at 100; 25 keeps the list readable and makes the
 * "Show more" cursor meaningful (EP-02-061).
 */
const STATEMENT_PAGE = 25

function messageFor(error: unknown): string {
  if (error instanceof ApiClientError) return error.message

  return "Something went wrong. Try again."
}

const card = {
  background: "#fff",

  borderRadius: radiusTokens.control,

  boxShadow: shadowTokens.rest,

  padding: 20,
} as const

export function WalletScreen() {
  const session = useSession()

  const [balances, setBalances] = useState<readonly Balance[]>([])

  const [accounts, setAccounts] = useState<readonly PayoutAccount[]>([])

  const [collection, setCollection] = useState<CollectionAccount | null>(null)

  const [statement, setStatement] = useState<readonly StatementEntry[]>([])

  /** True once a page came back short: there is nothing older to fetch. */
  const [statementComplete, setStatementComplete] = useState(false)

  const [loadingMore, setLoadingMore] = useState(false)

  const [error, setError] = useState<string | undefined>()

  const [busy, setBusy] = useState(false)

  const [selectedAccount, setSelectedAccount] = useState("")

  const [amount, setAmount] = useState("")

  const [bindOpen, setBindOpen] = useState(false)

  const [confirm, setConfirm] = useState<"withdraw" | "bind" | null>(null)

  const [denial, setDenial] = useState<DenialCopy | undefined>()

  const [pendingBind, setPendingBind] = useState<{
    bankCode: string
    bankName: string
    accountNumber: string
  } | null>(null)

  async function refresh() {
    const [nextBalances, nextAccounts, nextCollection, nextStatement] = await Promise.all([
      apiClient.getWalletBalance(),

      apiClient.listPayoutAccounts(),

      apiClient.getCollectionAccount(),

      apiClient.getWalletStatement({ limit: String(STATEMENT_PAGE) }),
    ])

    setBalances(nextBalances as never)

    setAccounts(nextAccounts as never)

    setCollection(nextCollection as never)

    setStatement(nextStatement as never)

    // A short page is the only honest "no more rows": the server cannot promise
    // a count, so the cursor walk ends when a page runs out.
    setStatementComplete((nextStatement as readonly StatementEntry[]).length < STATEMENT_PAGE)

    setSelectedAccount(
      (current) =>
        current ||
        (nextAccounts as readonly PayoutAccount[]).find((account) => account.state === "verified")
          ?.id ||
        "",
    )
  }

  /**
   * One more page, older than everything already shown. The cursor is the last
   * row on screen — the same keyset pair the server orders by — so a page can
   * never repeat or skip a posting.
   */
  async function showMoreStatement() {
    const last = statement[statement.length - 1]
    if (!last || loadingMore) return

    setLoadingMore(true)
    try {
      const page = (await apiClient.getWalletStatement({
        before: last.occurredAt,
        beforeId: last.postingId,
        limit: String(STATEMENT_PAGE),
      })) as readonly StatementEntry[]

      setStatement((current) => [...current, ...page])
      if (page.length < STATEMENT_PAGE) setStatementComplete(true)
    } catch (value: unknown) {
      setError(messageFor(value))
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    if (session.status !== "authenticated") return

    let active = true

    setBusy(true)

    refresh()
      .catch((value: unknown) => {
        if (active) setError(messageFor(value))
      })

      .finally(() => {
        if (active) setBusy(false)
      })

    return () => {
      active = false
    }
  }, [session.status])

  if (session.status === "loading") {
    return <main style={{ padding: 32 }}>Loading wallet…</main>
  }

  if (session.status !== "authenticated" || !session.session) {
    return (
      <main style={{ padding: 32 }}>
        <h1>Wallet</h1>
        <p>
          <Link to="/login">Sign in</Link> to see your wallet.
        </p>
      </main>
    )
  }

  const balance = balances.find((entry) => entry.currency === "NGN") ?? balances[0]

  const verifiedAccounts = accounts.filter((account) => account.state === "verified")

  async function createCollection() {
    setBusy(true)

    setError(undefined)

    try {
      const value = await apiClient.createCollectionAccount()

      setCollection(value as never)
    } catch (value) {
      setError(messageFor(value))
    } finally {
      setBusy(false)
    }
  }

  async function bindPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const form = new FormData(event.currentTarget)

    setPendingBind({
      bankCode: String(form.get("bankCode") ?? "").trim(),

      bankName: String(form.get("bankName") ?? "").trim(),

      accountNumber: String(form.get("accountNumber") ?? "").trim(),
    })

    setDenial(undefined)

    setConfirm("bind")
  }

  async function confirmBind() {
    if (!pendingBind) return

    setBusy(true)

    setError(undefined)

    try {
      await apiClient.bindPayoutAccount(pendingBind)

      setBindOpen(false)

      setPendingBind(null)

      setConfirm(null)

      await refresh()
    } catch (value) {
      setDenial(denialFrom(value))
    } finally {
      setBusy(false)
    }
  }

  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!selectedAccount) {
      setError("Bind a verified payout account first.")

      return
    }

    setDenial(undefined)

    setConfirm("withdraw")
  }

  async function confirmWithdraw() {
    if (!selectedAccount) return

    setBusy(true)

    setError(undefined)

    try {
      await apiClient.requestWithdrawal(
        {
          payoutAccountId: selectedAccount,

          amount: amount.trim(),

          currency: "NGN",
        },
        // The API refuses a withdrawal without this header, so the client
        // sends a fresh key with every confirmed request.
        { "Idempotency-Key": crypto.randomUUID() },
      )

      setAmount("")

      setConfirm(null)

      await refresh()
    } catch (value) {
      setDenial(denialFrom(value))
    } finally {
      setBusy(false)
    }
  }

  async function disable(id: string) {
    setBusy(true)

    setError(undefined)

    try {
      await apiClient.disablePayoutAccount(
        { id },

        { reason: "Disabled from the wallet screen" },
      )

      await refresh()
    } catch (value) {
      setError(messageFor(value))
    } finally {
      setBusy(false)
    }
  }

  // Tier 0 carries no financial limits, so the API refuses withdrawals and
  // payout binding. Saying so before the form is better than surfacing the
  // refusal afterwards, and it points at the thing that lifts it.
  const belowTier = session.session.kycTier === "tier_0"

  return (
    <main
      style={{
        maxWidth: 1080,

        margin: "0 auto",

        padding: "32px 24px 80px",

        fontFamily: fontTokens.body,

        color: colorTokens.ink,
      }}
    >
      <header style={{ marginBottom: 22 }}>
        <p
          style={{
            color: colorTokens.mutedText,
            fontSize: 12,
            letterSpacing: 1,
          }}
        >
          HIVORR WALLET
        </p>
        <h1 style={{ fontSize: 30, fontWeight: 800, marginTop: 6 }}>Wallet</h1>
        <p style={{ color: colorTokens.gray, marginTop: 5 }}>
          Deposit, bind a payout destination and withdraw. Limits follow your KYC tier.
        </p>
      </header>

      {belowTier ? (
        <section
          style={{
            ...card,
            borderLeft: `4px solid ${colorTokens.brand}`,
            marginBottom: 16,
          }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>Withdrawals are locked at tier 0</h2>
          <p style={{ color: colorTokens.mutedText, fontSize: 13, marginTop: 6 }}>
            Your account has no financial limits yet: no withdrawals and no payout accounts. Verify
            your identity to open tier 1, which allows deposits, withdrawals and a payout
            destination.
          </p>
          <div style={{ marginTop: 12 }}>
            <Link
              to="/verification"
              style={{
                color: colorTokens.brand,
                fontSize: 13,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Start verification
            </Link>
          </div>
        </section>
      ) : null}

      {error && (
        <p role="alert" style={{ color: colorTokens.danger, marginBottom: 16 }}>
          {error}
        </p>
      )}

      <section
        style={{
          display: "grid",

          gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",

          gap: 12,
        }}
      >
        {[
          ["Available", balance?.available ?? "0.0000"],

          ["Pending", balance?.pending ?? "0.0000"],

          ["Withdrawable", balance?.withdrawable ?? "0.0000"],

          ["Total", balance?.total ?? "0.0000"],
        ].map(([label, value]) => (
          <div key={label} style={card}>
            <p style={{ color: colorTokens.mutedText, fontSize: 11 }}>{label}</p>
            <p style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{value}</p>
            <p style={{ color: colorTokens.mutedText, fontSize: 10 }}>NGN</p>
          </div>
        ))}
      </section>

      <div
        style={{
          display: "grid",

          gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))",

          gap: 16,

          marginTop: 18,
        }}
      >
        <section style={card}>
          <div
            style={{
              display: "flex",

              justifyContent: "space-between",

              alignItems: "center",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 800 }}>Deposit account</h2>
            {collection ? (
              <Pill tone="success">Active</Pill>
            ) : (
              <Pill tone="attention">Not created</Pill>
            )}
          </div>
          {collection ? (
            <div style={{ marginTop: 14 }}>
              <p style={{ fontSize: 24, fontWeight: 800, letterSpacing: 1 }}>
                {collection.accountNumber}
              </p>
              <p style={{ color: colorTokens.gray, marginTop: 4 }}>{collection.accountName}</p>
              <p style={{ color: colorTokens.mutedText, fontSize: 12 }}>
                {collection.bankName ?? "Paystack"} · {collection.currency}
              </p>
              <p
                style={{
                  color: colorTokens.mutedText,

                  fontSize: 11,

                  marginTop: 12,
                }}
              >
                Transfer to this account from your bank. The wallet is credited after Paystack
                confirms the payment.
              </p>
            </div>
          ) : (
            <div style={{ marginTop: 14 }}>
              <p style={{ color: colorTokens.gray, fontSize: 12 }}>
                Create a dedicated virtual account to fund this wallet.
              </p>
              <div style={{ marginTop: 14 }}>
                <Button onClick={createCollection} disabled={busy}>
                  Create deposit account
                </Button>
              </div>
            </div>
          )}
        </section>

        <section style={card}>
          <div
            style={{
              display: "flex",

              justifyContent: "space-between",

              alignItems: "center",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 800 }}>Withdraw</h2>
            <Pill tone="neutral">NGN</Pill>
          </div>
          <form onSubmit={withdraw} style={{ marginTop: 12 }}>
            <label style={{ display: "block", fontSize: 12, marginBottom: 6 }}>
              Payout account
            </label>
            <select
              value={selectedAccount}
              onChange={(event) => setSelectedAccount(event.target.value)}
              disabled={busy || verifiedAccounts.length === 0}
              style={{
                width: "100%",

                padding: "10px 12px",

                borderRadius: radiusTokens.control,

                border: `1px solid ${colorTokens.border}`,
              }}
            >
              <option value="">Select a verified account</option>
              {verifiedAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.bankName} · {account.accountNumberMasked}
                </option>
              ))}
            </select>
            <div style={{ marginTop: 12 }}>
              <TextField
                label="Amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                inputMode="decimal"
                disabled={busy || verifiedAccounts.length === 0}
              />
            </div>
            <div style={{ marginTop: 14 }}>
              <Button type="submit" disabled={busy || belowTier || verifiedAccounts.length === 0}>
                {busy ? "Working…" : "Withdraw"}
              </Button>
            </div>
            <p
              style={{
                color: colorTokens.mutedText,

                fontSize: 11,

                marginTop: 8,
              }}
            >
              Withdrawals are checked against your KYC tier's daily CBN limit.
            </p>
          </form>
        </section>
      </div>

      <section style={{ ...card, marginTop: 18 }}>
        <div
          style={{
            display: "flex",

            justifyContent: "space-between",

            alignItems: "center",
          }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>Recent activity</h2>
          <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={busy}>
            Refresh
          </Button>
        </div>
        {statement.length === 0 ? (
          <p style={{ color: colorTokens.gray, fontSize: 12, marginTop: 12 }}>
            No wallet activity yet. A deposit or withdrawal appears here after it is posted to your
            wallet.
          </p>
        ) : (
          <div style={{ marginTop: 12 }}>
            {statement.map((entry) => {
              const credit = entry.direction === "credit"
              return (
                <div
                  key={entry.postingId}
                  style={{
                    display: "flex",

                    justifyContent: "space-between",

                    gap: 12,

                    padding: "12px 0",

                    borderTop: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div>
                    <p style={{ fontWeight: 700, fontSize: 13 }}>
                      {entry.entryKind.replace(/_/g, " ")}
                    </p>
                    <p style={{ color: colorTokens.mutedText, fontSize: 11 }}>
                      {new Date(entry.occurredAt).toLocaleString()} · {entry.reference}
                    </p>
                  </div>
                  <p
                    style={{
                      fontWeight: 800,
                      fontSize: 13,
                      color: credit ? colorTokens.success : colorTokens.ink,
                    }}
                  >
                    {entry.signedAmount} {entry.currency}
                  </p>
                </div>
              )
            })}
            {statementComplete ? null : (
              <div style={{ marginTop: 12 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void showMoreStatement()}
                >
                  {loadingMore ? "Loading…" : "Show more"}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <section style={{ ...card, marginTop: 18 }}>
        <div
          style={{
            display: "flex",

            justifyContent: "space-between",

            alignItems: "center",
          }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 800 }}>Payout accounts</h2>
          <Button
            variant="secondary"
            size="sm"
            disabled={belowTier}
            onClick={() => setBindOpen(!bindOpen)}
          >
            {bindOpen ? "Cancel" : "Add account"}
          </Button>
        </div>
        {accounts.length === 0 && (
          <p style={{ color: colorTokens.gray, fontSize: 12, marginTop: 12 }}>
            No payout account yet. Add one to withdraw.
          </p>
        )}
        <div style={{ marginTop: 12 }}>
          {accounts.map((account) => (
            <div
              key={account.id}
              style={{
                display: "flex",

                justifyContent: "space-between",

                gap: 12,

                padding: "12px 0",

                borderTop: `1px solid ${colorTokens.border}`,
              }}
            >
              <div>
                <p style={{ fontWeight: 700, fontSize: 13 }}>
                  {account.bankName} · {account.accountNumberMasked}
                </p>
                <p style={{ color: colorTokens.mutedText, fontSize: 11 }}>
                  {account.accountName} · {account.state}
                </p>
              </div>
              {account.state === "verified" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => disable(account.id)}
                  disabled={busy}
                >
                  Disable
                </Button>
              )}
            </div>
          ))}
        </div>
        {bindOpen && (
          <form
            onSubmit={bindPayout}
            style={{
              marginTop: 16,

              paddingTop: 16,

              borderTop: `1px solid ${colorTokens.border}`,
            }}
          >
            <div
              style={{
                display: "grid",

                gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",

                gap: 12,
              }}
            >
              <TextField label="Bank code" name="bankCode" required />
              <TextField label="Bank name" name="bankName" required />
              <TextField label="Account number" name="accountNumber" inputMode="numeric" required />
            </div>
            <div style={{ marginTop: 14 }}>
              <Button type="submit" disabled={busy}>
                {busy ? "Verifying…" : "Bind account"}
              </Button>
            </div>
            <p
              style={{
                color: colorTokens.mutedText,

                fontSize: 11,

                marginTop: 8,
              }}
            >
              The bank account name must match your verified legal name.
            </p>
          </form>
        )}
      </section>

      {confirm === "withdraw" ? (
        <FinancialActionDialog
          eyebrow="Wallet"
          title="Send this withdrawal?"
          confirmLabel="Confirm withdrawal"
          busy={busy}
          denial={denial}
          onConfirm={() => void confirmWithdraw()}
          onClose={() => {
            setConfirm(null)
            setDenial(undefined)
          }}
          summary={
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>
              <p>
                <strong>{amount.trim() || "0.0000"} NGN</strong> to{" "}
                {accounts.find((account) => account.id === selectedAccount)?.accountName ??
                  "the selected account"}
                .
              </p>
              <p style={{ color: colorTokens.mutedText, marginTop: 8 }}>
                Withdrawals are final once the bank accepts them. Your tier&apos;s daily limit still
                applies.
              </p>
            </div>
          }
        />
      ) : null}

      {confirm === "bind" && pendingBind ? (
        <FinancialActionDialog
          eyebrow="Payout account"
          title="Bind this payout account?"
          confirmLabel="Bind account"
          busy={busy}
          denial={denial}
          onConfirm={() => void confirmBind()}
          onClose={() => {
            setConfirm(null)
            setDenial(undefined)
          }}
          summary={
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>
              <p>
                <strong>{pendingBind.bankName || pendingBind.bankCode}</strong> ·ending{" "}
                {pendingBind.accountNumber.slice(-4)}
              </p>
              <p style={{ color: colorTokens.mutedText, marginTop: 8 }}>
                Withdrawals can only go to an account that is verified and held in your name.
              </p>
            </div>
          }
        />
      ) : null}
    </main>
  )
}
