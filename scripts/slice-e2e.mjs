#!/usr/bin/env node
/**
 * Slice interaction harness (`EP-02-062`, and the ground `EP-02-063` needs).
 *
 * The prototype capture proves the prototype. It never touches the slice, so the
 * wallet, verification and dialog screens have been "built and rendered" rather
 * than exercised. This serves the built slice, answers `/api` from fixtures, and
 * drives the flows a person would: open the wallet, open verification, confirm a
 * submission, and meet a refusal.
 *
 * Fixtures are the only thing mocked. The session, the router, the components,
 * the request client and the dialog are the real ones.
 *
 *   pnpm build:all
 *   node scripts/slice-e2e.mjs [--out artifacts/slice-e2e]
 */
import { mkdirSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"

import { chromium } from "@playwright/test"

const WIDTHS = [375, 768, 1280]
const PORT = 4174
const BASE = `http://127.0.0.1:${PORT}`

const args = process.argv.slice(2)
const outIndex = args.indexOf("--out")
const out =
  outIndex >= 0 ? path.resolve(args[outIndex + 1]) : path.resolve("artifacts", "slice-e2e")
mkdirSync(out, { recursive: true })

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

/**
 * The slice is a browser-routed app served at the root; `vite preview` would
 * serve `slice.html` at a path the router does not know, so the harness serves
 * `dist` itself and falls back to the slice entry for unknown paths.
 */
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url ?? "/", BASE).pathname)
  const file = pathname === "/" ? "slice.html" : pathname.replace(/^\//, "")
  const resolved = path.join("dist", file)
  const send = (body, type) => {
    response.writeHead(200, { "content-type": type, "cache-control": "no-store" })
    response.end(body)
  }
  try {
    const body = readFileSync(resolved)
    send(body, TYPES[path.extname(resolved)] ?? "application/octet-stream")
  } catch {
    // Unknown path: hand it to the router, which decides or shows not-found.
    send(readFileSync(path.join("dist", "slice.html")), TYPES[".html"])
  }
})
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve))

function session(kycTier = "tier_1") {
  return {
    sessionId: "session-1",
    accountId: "11111111-1111-4111-8111-111111111111",
    userId: "22222222-2222-4222-8222-222222222222",
    email: "person@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-01T00:00:00.000Z",
    idleExpiresAt: "2026-11-30T22:00:00.000Z",
    account: {
      id: "11111111-1111-4111-8111-111111111111",
      email: "person@example.test",
      displayName: "Amara Diallo",
      status: "active",
    },
    activities: [{ id: "market.buy", state: "ACTIVE" }],
    capabilities: ["session.read", "profile.read.self", "wallet.read", "wallet.withdraw"],
    kycTier,
  }
}

const balances = [
  {
    currency: "NGN",
    available: "120000.0000",
    pending: "5000.0000",
    total: "125000.0000",
    withdrawable: "100000.0000",
  },
]

const payoutAccounts = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    bankCode: "058",
    bankName: "GTBank",
    accountName: "Amara Diallo",
    accountNumberLast4: "4182",
    state: "verified",
  },
]

function laneStatus(lane) {
  const base = {
    lane,
    reasonCode: null,
    hasActiveSubmission: false,
    updatedAt: "2026-11-30T00:00:00.000Z",
  }
  if (lane === "identity") {
    return {
      ...base,
      state: "DRAFT",
      hasActiveSubmission: true,
      evidence: {
        total: 2,
        clean: 2,
        pending: 0,
        infected: 0,
        failed: 0,
        kinds: [{ docKind: "id_document", total: 2, clean: 2, pending: 0, infected: 0, failed: 0 }],
      },
    }
  }
  if (lane === "kyc") {
    // A tier-2 attempt whose ID was carried forward from an approved tier 1:
    // the ID is already on file, only the address proof is missing.
    return {
      ...base,
      state: "DRAFT",
      hasActiveSubmission: true,
      evidence: {
        total: 1,
        clean: 1,
        pending: 0,
        infected: 0,
        failed: 0,
        kinds: [{ docKind: "id_document", total: 1, clean: 1, pending: 0, infected: 0, failed: 0 }],
      },
    }
  }
  if (lane === "trade") {
    // A draft with nothing attached: the card shows the requirement, the
    // attach button, and the note that explains how files are protected.
    return {
      ...base,
      state: "DRAFT",
      hasActiveSubmission: true,
      evidence: {
        total: 0,
        clean: 0,
        pending: 0,
        infected: 0,
        failed: 0,
        kinds: [],
      },
    }
  }
  return {
    ...base,
    state: "NOT_STARTED",
    evidence: { total: 0, clean: 0, pending: 0, infected: 0, failed: 0, kinds: [] },
  }
}

/** Set while a scenario wants the next submit refused. */
let submitRefusal = null

async function mockApi(page) {
  // Nothing but the local build: a font CDN must not decide whether this runs.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === "127.0.0.1") return route.continue()
    return route.abort()
  })

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url())
    const pathname = url.pathname.replace(/^\/api/, "")
    const method = route.request().method()

    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

    if (pathname === "/v1/session") return json(session())
    if (pathname === "/v1/wallet/balance") return json(balances)
    if (pathname === "/v1/wallet/payout-accounts" && method === "GET") return json(payoutAccounts)
    if (pathname === "/v1/wallet/collection-account")
      return json({ accountNumber: "0123456789", bankName: "Titan" })
    if (pathname === "/v1/wallet/statement") return json([])
    if (pathname === "/v1/wallet/withdrawals" && method === "POST") {
      return json({ id: "44444444-4444-4444-8444-444444444444", state: "requested" }, 201)
    }

    const statusMatch = /^\/v1\/verification\/([a-z]+)\/status$/.exec(pathname)
    if (statusMatch && method === "GET") return json(laneStatus(statusMatch[1]))

    const submitMatch = /^\/v1\/verification\/([a-z]+)\/submit$/.exec(pathname)
    if (submitMatch && method === "POST") {
      if (submitRefusal) return json({ error: { code: submitRefusal, message: "refused" } }, 400)
      return json({ ...laneStatus(submitMatch[1]), state: "SUBMITTED" })
    }

    return json({ error: { code: "NOT_FOUND", message: `no fixture for ${pathname}` } }, 404)
  })
}

let failures = 0
function check(label, condition) {
  if (condition) {
    console.log(`  ok  ${label}`)
  } else {
    failures += 1
    console.log(`  FAIL ${label}`)
  }
}

try {
  const browser = await chromium.launch()

  for (const width of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: "light",
      reducedMotion: "reduce",
    })
    await mockApi(page)

    console.log(`\n${width}px`)

    await page.goto(`${BASE}/`, { waitUntil: "load" })
    await page.getByRole("link", { name: "Wallet" }).waitFor({ timeout: 20_000 })
    check("the slice reaches an authenticated session", true)

    await page.goto(`${BASE}/wallet`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Wallet" }).waitFor()
    check("wallet renders server figures", await page.getByText("120000.0000").first().isVisible())
    await page.screenshot({ path: path.join(out, `wallet-${width}.png`), fullPage: true })

    // Withdrawal asks before it acts.
    await page.getByLabel("Amount").fill("25000")
    await page.getByRole("button", { name: "Withdraw" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.waitFor()
    check("withdrawal opens a confirmation", await dialog.getByText("25000 NGN").isVisible())
    await dialog.getByRole("button", { name: "Confirm withdrawal" }).click()
    await dialog.waitFor({ state: "detached" })
    check("confirming closes the dialog", true)

    // A refusal is explained in the dialog, not thrown away.
    await page.goto(`${BASE}/verification`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Your verification" }).waitFor()
    check("six lane cards render", (await page.locator("section[aria-label]").count()) >= 6)
    // The cards render from static data, but the carried-document and privacy
    // copy depends on the lane statuses arriving. Wait for the data itself.
    await page.getByText("Already on file").first().waitFor({ timeout: 15_000 })
    check(
      "an approved document is not asked for again",
      await page.getByText("Already on file").first().isVisible(),
    )
    await page
      .getByText(/encrypted in transit/)
      .first()
      .waitFor({ timeout: 15_000 })
    check(
      "the page explains why documents are protected",
      await page
        .getByText(/encrypted in transit/)
        .first()
        .isVisible(),
    )
    await page.screenshot({ path: path.join(out, `verification-${width}.png`), fullPage: true })

    await page.getByRole("button", { name: "Submit", exact: true }).first().click()
    const verifyDialog = page.getByRole("dialog")
    await verifyDialog.waitFor()
    check(
      "submission asks for confirmation",
      await verifyDialog.getByText(/will go to a reviewer/).isVisible(),
    )

    submitRefusal = "KYC_REQUIRED"
    await verifyDialog.getByRole("button", { name: "Submit for review" }).click()
    await verifyDialog.getByText("Raise your tier first").waitFor()
    check(
      "a refusal replaces the confirmation",
      await verifyDialog.getByText("Verify your identity").isVisible(),
    )
    check(
      "the confirm button is gone after refusal",
      (await verifyDialog.getByRole("button", { name: "Submit for review" }).count()) === 0,
    )
    await page.screenshot({ path: path.join(out, `denial-${width}.png`), fullPage: true })
    submitRefusal = null

    await page.close()
  }

  await browser.close()
} catch (error) {
  failures += 1
  console.error(`slice-e2e: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  server.close()
}

console.log(`\nslice-e2e: ${failures === 0 ? "OK" : `${failures} failure(s)`} — images in ${out}`)
process.exit(failures === 0 ? 0 : 1)
