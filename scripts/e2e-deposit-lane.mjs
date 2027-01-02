#!/usr/bin/env node
// EP-02 deposit lane: a real Paystack test deposit into a real collection account.
//
// The exit gate (`e2e-exit-gate.mjs`) stops at the tier_0 deny branches and the
// verification lanes. This script owns the money leg it cannot reach:
//
//   1. register (or sign in to) a staging account with an email domain Paystack
//      accepts;
//   2. provision the collection account through `POST /v1/wallet/collection-account`
//      against the Paystack test key that is set on the staging apps;
//   3. stop unless the account holds a financially eligible tier, because a
//      deposit attempted at tier_0 is recorded as `failed` for good;
//   4. wait for a real transfer from Paystack's demo bank
//      (https://demobank.paystackintegrations.com/) into the account number;
//   5. assert the wallet balance and the statement entry the webhook posted.
//
// The deposit is real in test mode: Paystack creates the transaction and
// delivers `charge.success`; the API stores the signed raw event in the durable
// inbox and returns quickly, and the staging worker verifies it with Paystack
// and posts asynchronously. The worker must be running this release (use
// scripts/staging-start.ps1 and check worker /health/queue webhookInbox).
// The script never reads or prints the secret key; only the staging API/worker do.
//
// Usage:
//   node scripts/e2e-deposit-lane.mjs
//   node scripts/e2e-deposit-lane.mjs --base https://staging.hivorr.com --wait 900
//   E2E_EMAIL=... E2E_PASSWORD=... node scripts/e2e-deposit-lane.mjs
//
// Exit codes: 0 the deposit posted, 1 the run failed, 2 a prerequisite is missing
// (tier or collection account). A missing prerequisite is reported, never faked.

const args = process.argv.slice(2)
function arg(name, fallback) {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const base = arg("base", "https://staging.hivorr.com").replace(/\/+$/, "")
const waitSeconds = Number(arg("wait", "600"))
const email = process.env.E2E_EMAIL ?? `e2e-deposit-${Date.now()}@example.com`
const password = process.env.E2E_PASSWORD ?? "correct-horse-battery-staple"
const fresh = !process.env.E2E_EMAIL

if (!Number.isFinite(waitSeconds) || waitSeconds < 30) {
  console.error("--wait must be at least 30 seconds")
  process.exit(1)
}

function fail(message) {
  console.error(`FAIL  ${message}`)
  process.exitCode = 1
}

function note(message) {
  console.log(`NOTE  ${message}`)
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

async function request(pathname, options = {}) {
  const response = await fetch(base + pathname, {
    ...options,
    headers: {
      origin: base,
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.headers ?? {}),
    },
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return { status: response.status, json, text, cookies: response.headers.getSetCookie?.() ?? [] }
}

let cookie = ""

try {
  if (fresh) {
    const registered = await request("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, displayName: "Deposit Lane Runner" }),
    })
    if (registered.status >= 400) {
      fail(
        `registration was refused (${registered.status}): ${registered.json?.error?.message ?? ""}`,
      )
      process.exit(1)
    }
  }

  const signedIn = await request("/api/v1/auth/sign-in", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  })
  if (signedIn.status >= 400) {
    fail(`sign-in was refused (${signedIn.status}): ${signedIn.json?.error?.message ?? ""}`)
    process.exit(1)
  }
  cookie = signedIn.cookies.map((value) => value.split(";")[0]).join("; ")

  const session = await request("/api/v1/session", { cookie })
  if (session.status >= 400) {
    fail(`session was refused (${session.status})`)
    process.exit(1)
  }
  const { accountId, kycTier } = session.json
  console.log(`account ${accountId} (${kycTier})`)

  const existing = await request("/api/v1/wallet/collection-account", { cookie })
  let collection = existing.json
  if (!collection) {
    const created = await request("/api/v1/wallet/collection-account", {
      method: "POST",
      cookie,
      body: JSON.stringify({}),
    })
    if (created.status >= 400) {
      fail(
        `collection account was refused (${created.status}): ${created.json?.error?.message ?? created.text.slice(0, 120)}`,
      )
      process.exit(2)
    }
    collection = created.json
  }
  console.log(
    `collection ${collection.accountNumber} ${collection.bankName ?? ""} (${collection.provider})`,
  )

  if (!["tier_1", "tier_2", "tier_3"].includes(kycTier)) {
    note(`the deposit needs tier_1 or above; this account is ${kycTier}`)
    note(
      "a control reviewer sets it with `POST /v1/control/accounts/:id/kyc-tier`; this lane does not bypass KYC",
    )
    note(`account id: ${accountId}`)
    process.exit(2)
  }

  console.log("")
  console.log(`Transfer a small amount (for example NGN 100) to ${collection.accountNumber}.`)
  console.log("Paystack demo bank: https://demobank.paystackintegrations.com/")
  console.log(
    `Waiting up to ${waitSeconds}s for the webhook to be stored and the worker to post the deposit...`,
  )

  const deadline = Date.now() + waitSeconds * 1000
  let balance = null
  while (Date.now() < deadline) {
    await sleep(5_000)
    const current = await request("/api/v1/wallet/balance", { cookie })
    if (current.status >= 400) {
      note(`balance poll returned ${current.status}`)
      continue
    }
    const rows = Array.isArray(current.json) ? current.json : []
    const ngn = rows.find((row) => row.currency === "NGN")
    if (ngn && Number(ngn.available ?? 0) > 0) {
      balance = ngn
      break
    }
  }

  if (!balance) {
    fail(
      `no deposit arrived within ${waitSeconds}s (confirm the staging worker is running this release and /health/queue reports webhookInbox)`,
    )
    process.exit(1)
  }

  const statement = await request("/api/v1/wallet/statement?limit=5", { cookie })
  const entries = Array.isArray(statement.json) ? statement.json : []
  const deposit = entries.find((entry) => entry.entryKind === "deposit")
  console.log(`balance ${JSON.stringify(balance)}`)
  if (deposit) console.log(`statement ${JSON.stringify(deposit)}`)

  if (!deposit) {
    fail("the balance moved but the statement shows no deposit entry")
    process.exit(1)
  }

  console.log(`PASS  a real Paystack test deposit posted to account ${accountId}`)
} catch (error) {
  fail(error instanceof Error ? error.message : String(error))
}
