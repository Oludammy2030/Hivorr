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
 * The same command produces the committed baseline and the current run, so both
 * always share a browser build and viewport (EP-02-063):
 *
 *   pnpm build:all
 *   node scripts/slice-e2e.mjs --out visual/slice-baseline
 *   node scripts/slice-e2e.mjs               # visual/slice-current
 *   node scripts/visual-diff.mjs --baseline visual/slice-baseline \
 *     --current visual/slice-current --threshold 0 --pixel-tolerance 2 --fail-on-diff
 *
 * Determinism controls, the same recipe as `visual-capture.mjs` plus the one
 * the slice needs and the prototype does not:
 *   - one pinned Playwright Chromium and one pinned runner platform (see
 *     `.github/workflows/ci.yml`); the manifest records both;
 *   - deviceScaleFactor 1, light colour scheme, en-GB, UTC, reduced motion;
 *   - animations and transitions disabled by injected CSS;
 *   - only same-origin requests are allowed — the webfonts are vendored and
 *     served locally, because Google Fonts answers the same URL with
 *     different CSS and woff2 builds, and different font bytes rasterize
 *     differently (`scripts/vendor-fonts.mjs`);
 *   - capture fails if Inter or Plus Jakarta Sans did not load, so a system
 *     fallback can never enter a baseline silently;
 *   - the gate runs at --threshold 0, so a deliberate 1px change fails (R-07).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"

import { chromium } from "@playwright/test"

import { EP03_IDS, createEp03Fixtures } from "./fixtures/ep03-visual-fixtures.mjs"
import { EP04_CAPTURES } from "./fixtures/ep04-visual-captures.mjs"
import { EP04_IDS, createEp04Fixtures } from "./fixtures/ep04-visual-fixtures.mjs"

const WIDTHS = [375, 768, 1280]
const PORT = 4174
const BASE = `http://127.0.0.1:${PORT}`

const ep03 = createEp03Fixtures()
const ep04 = createEp04Fixtures()
let activeSession = null
let activeFixture = null

const EP03_CAPTURES = [
  {
    name: "client-dashboard",
    role: "client",
    path: "/explore/hire",
    wait: "React build for a fintech dashboard",
  },
  {
    name: "client-discover",
    role: "client",
    path: "/explore/hire/services",
    wait: "Zulu Design System",
  },
  {
    name: "client-post-job",
    role: "client",
    path: "/explore/hire/post-job",
    wait: "Post a New Job",
  },
  {
    name: "client-jobs",
    role: "client",
    path: "/explore/hire/jobs",
    wait: "React build for a fintech dashboard",
  },
  {
    name: "client-applications",
    role: "client",
    path: "/explore/hire/applications",
    wait: "I have seven years of React experience.",
  },
  {
    name: "client-messages",
    role: "client",
    path: "/messages",
    wait: EP03_IDS.activeEngagement,
    action: "open-thread",
    waitAfter: "Can we review the first milestone this week?",
  },
  { name: "client-payments", role: "client", path: "/explore/hire/payments", wait: "HSBC-001" },
  { name: "client-profile", role: "client", path: "/profile", wait: "GTBank" },
  {
    name: "client-contract-overview",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
  },
  {
    name: "client-contract-milestones",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Milestones",
    waitAfter: "Release eligibility:",
  },
  {
    name: "client-contract-escrow",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Escrow",
    waitAfter: "Client accepted the milestone",
  },
  {
    name: "client-contract-scheduling",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Scheduling",
    waitAfter: "Kickoff review",
  },
  {
    name: "client-contract-reviews",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.completedEngagement}`,
    wait: "Contract terms",
    tab: "Reviews",
    waitAfter: "Submit your review",
  },
  {
    name: "client-contract-disputes",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Disputes",
    waitAfter: "No evidence attached to this dispute yet.",
  },
  {
    name: "client-contract-denial",
    role: "client",
    path: `/explore/hire/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Escrow",
    waitAfter: "Release milestone",
    action: "release-denial",
  },
  {
    name: "pro-dashboard",
    role: "professional",
    path: "/earn/services",
    wait: "React build for a fintech dashboard",
  },
  {
    name: "pro-discover",
    role: "professional",
    path: "/earn/services/find-work",
    wait: "React build for a fintech dashboard",
  },
  {
    name: "pro-jobs",
    role: "professional",
    path: "/earn/services/jobs",
    wait: "Fintech dashboard engagement",
  },
  {
    name: "pro-messages",
    role: "professional",
    path: "/earn/services/messages",
    wait: EP03_IDS.activeEngagement,
    action: "open-thread",
    waitAfter: "Can we review the first milestone this week?",
  },
  {
    name: "pro-earnings",
    role: "professional",
    path: "/earn/services/earnings",
    wait: "NGN 4750.0000",
  },
  {
    name: "pro-earnings-tier0",
    role: "pro-tier0",
    path: "/earn/services/earnings",
    wait: "Withdrawals and payout accounts open at tier 1",
  },
  {
    name: "pro-analysis",
    role: "professional",
    path: "/earn/services/analysis",
    wait: "NGN 4750.0000",
  },
  { name: "pro-profile", role: "professional", path: "/earn/services/profile", wait: "GTBank" },
  {
    name: "pro-contract-overview",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
  },
  {
    name: "pro-contract-milestones",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Milestones",
    waitAfter: "Submit deliverable",
  },
  {
    name: "pro-contract-escrow",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Escrow",
    waitAfter: "Only the engagement client can fund or release milestones.",
  },
  {
    name: "pro-contract-scheduling",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Scheduling",
    waitAfter: "Kickoff review",
  },
  {
    name: "pro-contract-reviews",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.completedEngagement}`,
    wait: "Contract terms",
    tab: "Reviews",
    waitAfter: "Submit your review",
  },
  {
    name: "pro-contract-disputes",
    role: "professional",
    path: `/earn/services/contracts?engagementId=${EP03_IDS.activeEngagement}`,
    wait: "Contract terms",
    tab: "Disputes",
    waitAfter: "No evidence attached to this dispute yet.",
  },
]

const SCREENS = [
  "wallet",
  "verification",
  "denial",
  ...EP03_CAPTURES.map((capture) => capture.name),
  ...EP04_CAPTURES.map((capture) => capture.name),
]

const args = process.argv.slice(2)
const outIndex = args.indexOf("--out")
const out =
  outIndex >= 0 && args[outIndex + 1]
    ? path.resolve(args[outIndex + 1])
    : path.resolve("visual", "slice-current")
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
 *
 * `/fonts/` is served from the vendored fixtures instead of `dist`: the page's
 * own stylesheet asks Google Fonts for Inter and Plus Jakarta Sans, and the
 * route layer below answers that request locally (EP-02-063).
 */
const VENDORED_FONTS = path.join("scripts", "fixtures", "fonts")
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url ?? "/", BASE).pathname)
  if (pathname.startsWith("/fonts/")) {
    try {
      const body = readFileSync(path.join(VENDORED_FONTS, pathname.replace(/^\/fonts\//, "")))
      response.writeHead(200, {
        "content-type": TYPES[path.extname(pathname)] ?? "application/octet-stream",
        "cache-control": "no-store",
      })
      response.end(body)
      return
    } catch {
      response.writeHead(404, { "content-type": "text/plain" })
      response.end("no such font")
      return
    }
  }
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

/**
 * A statement long enough for two pages: the first page fills the requested
 * limit (so the "Show more" cursor appears), the second comes back short (so
 * the walk ends). Timestamps are fixed so the baseline never moves.
 */
const statementRows = Array.from({ length: 29 }, (unused, index) => {
  const day = 29 - index
  return {
    postingId: `77777777-7777-4777-8777-7777777777${String(day).padStart(2, "0")}`,
    entryId: `88888888-8888-4888-8888-8888888888${String(day).padStart(2, "0")}`,
    reference: `HSBC-${String(day).padStart(3, "0")}`,
    entryKind: index % 3 === 0 ? "payout" : "deposit",
    currency: "NGN",
    direction: index % 3 === 0 ? "debit" : "credit",
    amount: index % 3 === 0 ? "5000.0000" : "10000.0000",
    signedAmount: index % 3 === 0 ? "-5000.0000" : "10000.0000",
    activityId: "market.buy",
    occurredAt: `2026-11-${String(day).padStart(2, "0")}T12:00:00.000Z`,
  }
})

/** Keyset page: the rows strictly older than the cursor, newest first. */
function statementPage(url) {
  const limit = Number(url.searchParams.get("limit") ?? "50")
  const beforeId = url.searchParams.get("beforeId")
  if (!beforeId) return statementRows.slice(0, limit)
  const cursor = statementRows.findIndex((row) => row.postingId === beforeId)
  if (cursor < 0) return []
  return statementRows.slice(cursor + 1, cursor + 1 + limit)
}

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

/** Set while a scenario wants the next money action refused. */
let withdrawRefusal = null
let bindRefusal = null

async function mockApi(page) {
  // Everything the page needs comes from this machine: the built slice, the
  // fixtures, and the vendored webfonts. Google Fonts is intercepted because
  // it serves different CSS and woff2 builds per request — a threshold-0
  // baseline cannot depend on which one the CDN happens to answer with
  // (EP-02-063). The fonts themselves are the real Inter and Plus Jakarta
  // Sans, vendored by `scripts/vendor-fonts.mjs`; their paths are rewritten
  // to this server because a stylesheet fulfilled at the CDN origin would
  // otherwise resolve them against the CDN host.
  const vendoredCss = readFileSync(
    path.join("scripts", "fixtures", "fonts", "fonts.css"),
    "utf8",
  ).replaceAll("/fonts/", `${BASE}/fonts/`)
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === "127.0.0.1") return route.continue()
    if (url.hostname === "fonts.googleapis.com") {
      return route.fulfill({ status: 200, contentType: "text/css", body: vendoredCss })
    }
    return route.abort()
  })

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url())
    const pathname = url.pathname.replace(/^\/api/, "")
    const method = route.request().method()
    let requestBody
    try {
      const text = route.request().postData()
      requestBody = text ? JSON.parse(text) : undefined
    } catch {
      requestBody = undefined
    }

    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

    if (pathname === "/v1/session") return json(activeSession ?? session())
    if (activeSession) {
      const fixture = activeFixture === "ep04" ? ep04 : ep03
      const result = await fixture.handle({
        pathname,
        method,
        url,
        headers: route.request().headers(),
        body: requestBody,
      })
      if (result) {
        if (result.contentType) {
          return route.fulfill({
            status: result.status,
            contentType: result.contentType,
            body: result.body,
          })
        }
        return json(result.body, result.status)
      }
    }
    if (pathname === "/v1/wallet/balance") return json(balances)
    if (pathname === "/v1/wallet/payout-accounts" && method === "GET") return json(payoutAccounts)
    if (pathname === "/v1/wallet/collection-account")
      return json({ accountNumber: "0123456789", bankName: "Titan" })
    if (pathname === "/v1/wallet/statement") return json(statementPage(url))
    if (pathname === "/v1/wallet/withdrawals" && method === "POST") {
      if (withdrawRefusal) {
        return json({ error: { code: withdrawRefusal, message: "refused" } }, 403)
      }
      return json({ id: "44444444-4444-4444-8444-444444444444", state: "requested" }, 201)
    }
    if (pathname === "/v1/wallet/payout-accounts" && method === "POST") {
      if (bindRefusal) return json({ error: { code: bindRefusal, message: "refused" } }, 502)
      return json({ id: "55555555-5555-4555-8555-555555555555", state: "pending" }, 201)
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

/** Kill anything that could render differently between two runs. */
const DETERMINISM_CSS =
  "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html{scroll-behavior:auto!important}"

async function open(page, pathname) {
  await page.goto(`${BASE}${pathname}`, { waitUntil: "load" })
  await page.addStyleTag({ content: DETERMINISM_CSS })
}

async function runEp04Action(page, action) {
  if (action === "open-confirm-dialog") {
    await page.getByRole("button", { name: "Confirm receipt", exact: true }).click()
    await page.getByRole("dialog").waitFor({ timeout: 10_000 })
    return
  }
  if (action === "confirm-order-refusal") {
    ep04.setRefusal("order-confirm")
    await page.getByRole("button", { name: "Confirm receipt", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await dialog.waitFor({ timeout: 10_000 })
    await dialog.getByRole("button", { name: "Confirm receipt", exact: true }).click()
    await dialog.getByText("Not possible at this stage").waitFor({ timeout: 10_000 })
    return
  }
  if (action === "tab-ratings") {
    await page.getByRole("tab", { name: "Ratings & reviews", exact: true }).click()
    return
  }
  if (action === "tab-disputes") {
    await page.getByRole("tab", { name: "Disputes", exact: true }).click()
    return
  }
  if (action === "seller-order-ratings") {
    await page.getByRole("button", { name: "View", exact: true }).first().click()
    await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 15_000 })
    return
  }
  if (action === "seller-order-disputes") {
    await page.getByRole("button", { name: "View", exact: true }).first().click()
    await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 15_000 })
    await page.getByRole("tab", { name: "Disputes", exact: true }).click()
    return
  }
  throw new Error(`unknown EP-04 capture action: ${action}`)
}

async function runEp04InteractionChecks(page) {
  async function rolePage(role, pathname) {
    activeFixture = "ep04"
    activeSession = ep04.sessionFor(role)
    ep04.setMode(role)
    await open(page, pathname)
  }

  async function dialogActiveInside() {
    return page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))
  }

  async function pageOrStorageContains(value) {
    const content = await page.content()
    const state = await page.evaluate(() => {
      const dump = (storage) =>
        Array.from({ length: storage.length }, (_, index) => {
          const key = storage.key(index)
          return key === null ? "" : `${key}=${storage.getItem(key) ?? ""}`
        }).join("\n")
      return {
        href: window.location.href,
        local: dump(window.localStorage),
        session: dump(window.sessionStorage),
      }
    })
    return (
      content.includes(value) ||
      state.href.includes(value) ||
      state.local.includes(value) ||
      state.session.includes(value)
    )
  }

  // Buyer order detail: recipient code discipline, reconnect resume, dialog keyboard.
  await rolePage("buyer", `/explore/market/orders/${EP04_IDS.orderDelivered}`)
  await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page
    .getByText("Show confirmation code", { exact: false })
    .first()
    .waitFor({ timeout: 20_000 })
  check(
    "EP-04 confirmation code is not requested or rendered before reveal",
    !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      !(await page.locator("body").innerText()).includes(EP04_IDS.recipientConfirmationCode),
  )

  const reconnectRequestPromise = page.waitForRequest(
    (request) =>
      request.url().includes(`/tracking/stream/order/${EP04_IDS.orderDelivered}`) &&
      request.url().includes("cursor="),
    { timeout: 10_000 },
  )
  const reconnectResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes(`/tracking/stream/order/${EP04_IDS.orderDelivered}`) &&
      response.url().includes("cursor="),
    { timeout: 10_000 },
  )
  await page.getByRole("button", { name: "Reconnect stream", exact: true }).click()
  const reconnectRequest = await reconnectRequestPromise
  const reconnectResponse = await reconnectResponsePromise
  const reconnectBody = await reconnectResponse.text()
  const reconnectCursor = new URL(reconnectRequest.url()).searchParams.get("cursor")
  const reconnectHeader = reconnectRequest.headers()["last-event-id"]
  check(
    "EP-04 tracking reconnect resumes from the exact last cursor and Last-Event-ID header",
    reconnectCursor === EP04_IDS.trackingDeliveredLast &&
      reconnectHeader === EP04_IDS.trackingDeliveredLast &&
      reconnectBody === "" &&
      ep04
        .calls()
        .some(
          (entry) =>
            entry.includes(
              `/tracking/stream/order/${EP04_IDS.orderDelivered}?cursor=${EP04_IDS.trackingDeliveredLast}`,
            ) && entry.includes(`[last-event-id=${EP04_IDS.trackingDeliveredLast}]`),
        ),
  )

  await page.getByRole("button", { name: "Confirm receipt", exact: true }).click()
  let dialog = page.getByRole("dialog")
  await dialog.waitFor({ timeout: 10_000 })
  check(
    "EP-04 financial dialog takes focus when it opens",
    await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
  )
  await page.keyboard.press("Shift+Tab")
  check(
    "EP-04 shift-tab from the panel wraps to the last control",
    await page.evaluate(
      () =>
        document.activeElement?.closest('[role="dialog"]') !== null &&
        document.activeElement?.textContent?.trim() === "Confirm receipt",
    ),
  )
  await page.keyboard.press("Tab")
  check(
    "EP-04 tab from the last control wraps to the first",
    await page.evaluate(
      () =>
        document.activeElement?.closest('[role="dialog"]') !== null &&
        document.activeElement?.textContent?.trim() === "Cancel",
    ),
  )
  await page.keyboard.press("Shift+Tab")
  check(
    "EP-04 shift-tab from the first control wraps to the last",
    await page.evaluate(
      () =>
        document.activeElement?.closest('[role="dialog"]') !== null &&
        document.activeElement?.textContent?.trim() === "Confirm receipt",
    ),
  )
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "detached", timeout: 10_000 })
  check(
    "EP-04 escape closes the dialog and returns focus to the opener",
    await page.evaluate(
      () =>
        document.activeElement?.closest('[role="dialog"]') === null &&
        document.activeElement?.textContent?.trim() === "Confirm receipt",
    ),
  )

  await page.getByRole("button", { name: "Confirm receipt", exact: true }).click()
  dialog = page.getByRole("dialog")
  await dialog.waitFor({ timeout: 10_000 })
  ep04.setRefusal("order-confirm")
  ep04.setDelay(`POST /v1/market/orders/${EP04_IDS.orderDelivered}/confirm`, 700)
  await dialog.getByRole("button", { name: "Confirm receipt", exact: true }).click()
  await dialog.getByText("Confirming…", { exact: false }).first().waitFor({ timeout: 5_000 })
  await page.keyboard.press("Tab")
  const busyTabInside = await dialogActiveInside()
  await page.keyboard.press("Shift+Tab")
  const busyShiftInside = await dialogActiveInside()
  await page.keyboard.press("Escape")
  const stillOpenWhileBusy = await dialog.isVisible()
  await dialog
    .getByText("Not possible at this stage", { exact: false })
    .waitFor({ timeout: 10_000 })
  const focusAfterDenial = await dialogActiveInside()
  check(
    "EP-04 busy dialog keeps focus trapped and ignores Escape until the request settles",
    busyTabInside && busyShiftInside && stillOpenWhileBusy && focusAfterDenial,
  )
  check(
    "EP-04 order confirmation refusal replaces the confirm control",
    (await dialog.getByRole("button", { name: "Confirm receipt", exact: true }).count()) === 0,
  )
  await dialog.getByRole("button", { name: "Close", exact: true }).click()
  await dialog.waitFor({ state: "detached", timeout: 10_000 })
  ep04.clearRefusal()
  ep04.clearDelays()

  await page.getByRole("button", { name: "Show confirmation code", exact: true }).click()
  await page.getByText(EP04_IDS.recipientConfirmationCode, { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  check(
    "EP-04 recipient reveals the single-use confirmation code on demand",
    ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page.getByText(EP04_IDS.recipientConfirmationCode, { exact: false }).count()) > 0,
  )
  await page.getByRole("button", { name: "Hide code", exact: true }).click()
  check(
    "EP-04 hiding the confirmation code removes it from the page",
    !(await page.locator("body").innerText()).includes(EP04_IDS.recipientConfirmationCode),
  )

  await page.getByRole("button", { name: "Show confirmation code", exact: true }).click()
  await page.getByText(EP04_IDS.recipientConfirmationCode, { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  await page.getByRole("tab", { name: "Ratings & reviews", exact: true }).click()
  await page.getByText("No rating can be submitted", { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  await page.getByRole("tab", { name: "Tracking & delivery", exact: true }).click()
  await page
    .getByText("Show confirmation code", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 leaving the tracking view clears the revealed confirmation code",
    !(await page.locator("body").innerText()).includes(EP04_IDS.recipientConfirmationCode) &&
      (await page.getByText("Show confirmation code", { exact: false }).count()) > 0,
  )

  ep04.setRefusal("confirmation-code")
  await page.getByRole("button", { name: "Show confirmation code", exact: true }).click()
  await page.getByText("Temporarily unavailable", { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  check(
    "EP-04 confirmation-code refusal is shown without rendering a code",
    (await page.getByRole("alert").count()) > 0 &&
      !(await page.locator("body").innerText()).includes(EP04_IDS.recipientConfirmationCode),
  )
  ep04.clearRefusal()

  // Completed order disputes + ratings + one immutable response.
  await rolePage("buyer", `/explore/market/orders/${EP04_IDS.orderCompleted}`)
  await page.getByText("Order #INV-20482", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("tab", { name: "Disputes", exact: true }).click()
  await page.getByText("Open evidence", { exact: false }).first().waitFor({ timeout: 20_000 })
  const uploadTrigger = page.getByRole("button", {
    name: "Upload private evidence",
    exact: true,
  })
  await uploadTrigger.focus()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  const uploadTriggerFocused = await page.evaluate(
    () =>
      document.activeElement?.tagName === "BUTTON" &&
      Boolean(document.activeElement?.textContent?.includes("Upload private evidence")),
  )
  const fileChooserPromise = page.waitForEvent("filechooser", { timeout: 10_000 })
  await page.keyboard.press("Space")
  const fileChooser = await fileChooserPromise
  check(
    "EP-04 dispute evidence upload is a keyboard-focusable trigger that opens the file chooser",
    uploadTriggerFocused && Boolean(fileChooser) && (await uploadTrigger.isEnabled()),
  )
  // Resolve the intercepted chooser without selecting a file so the host
  // browser is not left with a pending chooser across viewport pages.
  await fileChooser.setFiles([])
  check(
    "EP-04 dispute evidence signed read is not requested before the party opens CLEAN evidence",
    !ep04.calls().some((entry) => entry.includes("/evidence/") && entry.includes("/read")) &&
      !(await pageOrStorageContains("signed.example.test")),
  )
  await page.getByRole("button", { name: "Open evidence", exact: true }).click()
  await page
    .getByText("Signed read link issued by the server for this evidence.", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 CLEAN evidence opens through a server-issued signed read without a URL in the DOM or storage",
    ep04.calls().some((entry) => entry.includes("/evidence/") && entry.includes("/read")) &&
      !(await pageOrStorageContains("signed.example.test")) &&
      !(await pageOrStorageContains("synthetic-read-token")),
  )
  for (const extra of page.context().pages()) {
    if (extra !== page) await extra.close().catch(() => undefined)
  }
  const readCallsAfterSuccess = ep04
    .calls()
    .filter((entry) => entry.includes("/evidence/") && entry.includes("/read")).length
  await page.evaluate(() => {
    window.__hivorrOriginalOpen = window.open
    window.open = () => null
  })
  await page.getByRole("button", { name: "Open evidence", exact: true }).click()
  await page
    .getByText("The browser blocked the private evidence tab", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  const readCallsAfterBlocked = ep04
    .calls()
    .filter((entry) => entry.includes("/evidence/") && entry.includes("/read")).length
  check(
    "EP-04 blocked evidence popup is refused without requesting or rendering a signed URL",
    (await page.getByRole("alert").count()) > 0 &&
      readCallsAfterBlocked === readCallsAfterSuccess &&
      !(await pageOrStorageContains("signed.example.test")) &&
      !(await pageOrStorageContains("synthetic-read-token")),
  )
  await page.evaluate(() => {
    window.open = window.__hivorrOriginalOpen
  })

  await page.getByRole("tab", { name: "Ratings & reviews", exact: true }).click()
  await page.getByText("Submit a rating", { exact: false }).first().waitFor({ timeout: 20_000 })
  const fourStarRating = page.getByRole("button", { name: "4 stars", exact: true })
  await fourStarRating.click()
  const fourStarPressed = (await fourStarRating.getAttribute("aria-pressed")) === "true"
  await page.getByLabel("Comment (optional)").fill("Clear updates and careful packing.")
  ep04.setRefusal("rating-submit")
  await page.getByRole("button", { name: "Submit rating", exact: true }).click()
  await page
    .getByText("Not possible at this stage", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 rating refusal is displayed as an alert",
    (await page.getByRole("alert").count()) > 0,
  )
  ep04.clearRefusal()
  const ratingRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().includes(`/v1/market/orders/${EP04_IDS.orderCompleted}/ratings`),
    { timeout: 10_000 },
  )
  await page.getByRole("button", { name: "Submit rating", exact: true }).click()
  const ratingRequest = await ratingRequestPromise
  const ratingPayload = ratingRequest.postDataJSON()
  await page
    .getByText("Rating submitted. Double-blind reveal timing", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 selected non-default star submits rating 4 payload and shows server-governed notice",
    fourStarPressed &&
      ratingPayload?.rating === 4 &&
      ratingPayload?.targetRole === "seller" &&
      ratingPayload?.comment === "Clear updates and careful packing." &&
      ep04
        .calls()
        .some((entry) => entry === `POST /v1/market/orders/${EP04_IDS.orderCompleted}/ratings`),
  )

  await page.getByLabel("Post one response").waitFor({ timeout: 10_000 })
  await page.getByRole("button", { name: "Post response", exact: true }).click()
  await page.getByText("Write a response before posting.", { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  check(
    "EP-04 empty rating response is refused before calling the server",
    !ep04.calls().some((entry) => entry.includes("/response")),
  )
  await page.getByLabel("Post one response").fill("Thank you for the clear handoff.")
  ep04.setRefusal("rating-response")
  await page.getByRole("button", { name: "Post response", exact: true }).click()
  await page
    .getByText("Not possible in the current state", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 rating-response server refusal is displayed as an alert",
    (await page.getByRole("alert").count()) > 0,
  )
  ep04.clearRefusal()
  await page.getByRole("button", { name: "Post response", exact: true }).click()
  await page
    .getByText("Response posted. Responses are immutable.", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  await page.getByText("YOUR RESPONSE", { exact: false }).first().waitFor({ timeout: 10_000 })
  check(
    "EP-04 posted response becomes immutable and removes the response form",
    (await page.getByLabel("Post one response").count()) === 0 &&
      (await page.getByText("Thank you for the clear handoff.", { exact: false }).count()) > 0,
  )

  // Errand disputes: validation bounds, server refusal, open success.
  await rolePage("errand", `/explore/errands/${EP04_IDS.activeErrand}/tracking`)
  await page.getByText("Track your errand", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("tab", { name: "Tracking & delivery", exact: true }).click()
  await page
    .getByText("Tracking stream ended", { exact: false })
    .first()
    .waitFor({ timeout: 20_000 })
  const errandStreamCalls = ep04
    .calls()
    .filter((entry) =>
      entry.startsWith(`GET /v1/logistics/tracking/stream/errand/${EP04_IDS.activeErrand}`),
    )
  check(
    "EP-04 errand workspace reuses the requester's single tracking stream without a second SSE connection",
    errandStreamCalls.length === 1 &&
      (await page.getByText("Delivery tracking", { exact: false }).count()) > 0,
  )
  await page.getByRole("tab", { name: "Disputes", exact: true }).click()
  await page
    .getByText("No disputes recorded", { exact: false })
    .first()
    .waitFor({ timeout: 20_000 })
  await page.getByRole("button", { name: "Open dispute", exact: true }).click()
  await page.getByRole("button", { name: "Submit dispute", exact: true }).click()
  await page
    .getByText("Explain the issue with at least 5 characters.", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 dispute reason validation shows a refusal before calling the server",
    !ep04.calls().some((entry) => entry === `POST /v1/errands/${EP04_IDS.activeErrand}/disputes`),
  )
  await page.getByLabel("Reason *").fill("x".repeat(2001))
  await page.getByRole("button", { name: "Submit dispute", exact: true }).click()
  await page
    .getByText("Keep the reason within 2000 characters.", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 oversized dispute reason is refused before calling the server",
    !ep04.calls().some((entry) => entry === `POST /v1/errands/${EP04_IDS.activeErrand}/disputes`),
  )
  await page.getByLabel("Reason *").fill("Parcel arrived damaged.")
  ep04.setRefusal("dispute-open")
  await page.getByRole("button", { name: "Submit dispute", exact: true }).click()
  await page
    .getByText("Not possible at this stage", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 dispute-open server refusal is displayed as an alert",
    (await page.getByRole("alert").count()) > 0,
  )
  ep04.clearRefusal()
  await page.getByRole("button", { name: "Submit dispute", exact: true }).click()
  await page.getByText("Dispute opened.", { exact: false }).first().waitFor({ timeout: 10_000 })
  await page
    .getByText("Dispute DSP-NEW123456", { exact: false })
    .first()
    .waitFor({ timeout: 10_000 })
  check(
    "EP-04 party opens a dispute and the server-recorded reference replaces the form",
    ep04.calls().some((entry) => entry === `POST /v1/errands/${EP04_IDS.activeErrand}/disputes`),
  )

  // Completed errand (escrow released) renders no open-dispute action.
  await rolePage("errand", `/explore/errands/${EP04_IDS.completedErrand}/tracking`)
  await page.getByText("Track your errand", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("tab", { name: "Disputes", exact: true }).click()
  await page.getByText("Dispute opening is unavailable", { exact: false }).first().waitFor({
    timeout: 20_000,
  })
  check(
    "EP-04 dispute open action is hidden when server state does not permit opening",
    (await page.getByRole("button", { name: "Open dispute", exact: true }).count()) === 0 &&
      !ep04
        .calls()
        .some((entry) => entry === `POST /v1/errands/${EP04_IDS.completedErrand}/disputes`),
  )

  // Stream unavailable: confirmation code has an explicit failure state and is not derived.
  activeFixture = "ep04"
  activeSession = ep04.sessionFor("buyer")
  ep04.setMode("buyer")
  ep04.setRefusal("tracking-stream")
  await open(page, `/explore/market/orders/${EP04_IDS.orderDelivered}`)
  await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page
    .getByText("Recipient confirmation code unavailable", { exact: false })
    .first()
    .waitFor({
      timeout: 20_000,
    })
  check(
    "EP-04 unavailable tracking stream shows an explicit confirmation-code failure state",
    !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page.getByText("Show confirmation code", { exact: false }).count()) === 0,
  )
  ep04.clearRefusal()

  // Rider delivery detail via history link: no recipient code or code endpoint call.
  await rolePage("rider", "/earn/logistics/history")
  await page.getByText("View details", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("link", { name: "View details", exact: true }).first().click()
  await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page
    .getByText("Tracking stream ended", { exact: false })
    .first()
    .waitFor({ timeout: 20_000 })
  check(
    "EP-04 history link reaches delivery detail and rider never requests or renders a recipient code",
    page.url().includes(`/earn/logistics/history/${EP04_IDS.historyAssignment}`) &&
      !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page.getByText("Recipient confirmation code", { exact: false }).count()) === 0,
  )

  await rolePage("rider", "/earn/logistics/active")
  await page.getByText("Open signed proof", { exact: false }).first().waitFor({ timeout: 20_000 })
  check(
    "EP-04 active-delivery rider view never requests or renders a recipient confirmation code",
    !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page
        .getByText("Shown only to the buyer/requester account", { exact: false })
        .count()) === 0 &&
      (await page.getByText("Show confirmation code", { exact: false }).count()) === 0 &&
      !(await page.locator("body").innerText()).includes(EP04_IDS.recipientConfirmationCode),
  )

  // Assigned provider on the requester errand route never gets recipient-code UI.
  await rolePage("rider", `/explore/errands/${EP04_IDS.activeErrand}/tracking`)
  await page.getByText("Track your errand", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByText("Errand workspace", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("tab", { name: "Tracking & delivery", exact: true }).click()
  await page
    .getByText("Tracking stream ended", { exact: false })
    .first()
    .waitFor({ timeout: 20_000 })
  check(
    "EP-04 assigned provider errand tracking route shows no recipient confirmation-code affordance",
    !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page.getByText("Recipient confirmation code", { exact: false }).count()) === 0 &&
      (await page.getByText("Show confirmation code", { exact: false }).count()) === 0,
  )

  // Seller tracking tab is participant-only and opens no stream or code request.
  await rolePage("seller", "/earn/sell/orders")
  await page.getByText("INV-20482", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("button", { name: "View", exact: true }).first().click()
  await page.getByText("Order workspace", { exact: false }).first().waitFor({ timeout: 20_000 })
  await page.getByRole("tab", { name: "Tracking & delivery", exact: true }).click()
  await page.getByText("Tracking is participant-only", { exact: false }).first().waitFor({
    timeout: 10_000,
  })
  check(
    "EP-04 seller tracking tab is participant-only and opens no stream or code request",
    !ep04.calls().some((entry) => entry.includes("/logistics/tracking/stream")) &&
      !ep04.calls().some((entry) => entry.includes("/confirmation-code")) &&
      (await page.getByText("Show confirmation code", { exact: false }).count()) === 0,
  )
}

/**
 * Wait until the page is quiet: webfonts resolved, two frames painted. The
 * slice renders with the vendored Inter and Plus Jakarta Sans, and a page that
 * never renders a given weight would not load it on its own, so the faces
 * are loaded explicitly before the check — a fallback font can never enter a
 * baseline silently, whatever the current screen happens to render.
 */
async function settle(page) {
  await page.evaluate(async () => {
    const faces = [
      '400 16px "Inter"',
      '600 16px "Inter"',
      '700 16px "Plus Jakarta Sans"',
      '800 16px "Plus Jakarta Sans"',
    ]
    await Promise.all(faces.map((face) => document.fonts.load(face)))
    await document.fonts.ready
    // A native select can compute its inner text baseline before the webfont
    // loads and keep that 1px-shifted position even after document.fonts.ready.
    // Force a relayout of each select now that the fonts are present.
    for (const select of document.querySelectorAll("select")) {
      const display = select.style.display
      select.style.display = "none"
      void select.offsetHeight
      select.style.display = display
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const loaded = await page.evaluate(
    () =>
      document.fonts.check('400 16px "Inter"') &&
      document.fonts.check('600 16px "Inter"') &&
      document.fonts.check('700 16px "Plus Jakarta Sans"') &&
      document.fonts.check('800 16px "Plus Jakarta Sans"'),
  )
  if (!loaded) {
    throw new Error(
      "the Inter and Plus Jakarta Sans webfonts did not load; refusing to capture a fallback",
    )
  }
}

async function snap(page, name) {
  await page.screenshot({
    path: path.join(out, `${name}.png`),
    animations: "disabled",
    caret: "hide",
    fullPage: true,
  })
}

try {
  // Partial raster can re-rasterize the rounded edges of pills and avatars with
  // slightly different antialiasing depending on invalidation order. Full-tile
  // rasterization is bit-stable across runs without changing the rendering.
  const browser = await chromium.launch({ args: ["--disable-partial-raster"] })
  const browserVersion = browser.version()

  for (const width of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: "light",
      locale: "en-GB",
      timezoneId: "UTC",
      reducedMotion: "reduce",
    })
    await mockApi(page)

    console.log(`\n${width}px`)

    await open(page, "/")
    await page.getByRole("link", { name: /profile/i }).waitFor({ timeout: 20_000 })
    check("the slice reaches an authenticated session", true)

    await open(page, "/wallet")
    await page.getByRole("heading", { name: "Wallet" }).waitFor()
    await page.getByText("120000.0000").first().waitFor({ timeout: 15_000 })
    check("wallet renders server figures", await page.getByText("120000.0000").first().isVisible())
    await settle(page)
    await snap(page, `wallet-${width}`)

    // The statement pages by keyset cursor: a full first page offers more,
    // the short second page ends the walk.
    await page.getByText("HSBC-029").first().waitFor({ timeout: 15_000 })
    check(
      "the statement shows the first page",
      await page.getByText("HSBC-029").first().isVisible(),
    )
    check("the older page is not loaded yet", (await page.getByText("HSBC-004").count()) === 0)
    await page.getByRole("button", { name: "Show more" }).click()
    await page.getByText("HSBC-004").first().waitFor({ timeout: 15_000 })
    check("show more appends the older page", await page.getByText("HSBC-001").first().isVisible())
    check(
      "a short page ends the walk",
      (await page.getByRole("button", { name: "Show more" }).count()) === 0,
    )

    // Withdrawal asks before it acts.
    await page.getByLabel("Amount").fill("25000")
    await page.getByRole("button", { name: "Withdraw" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.waitFor()

    // Keyboard: focus moves into the dialog, Tab shows a visible ring, Escape
    // closes it and gives focus back to the control that opened it.
    check(
      "the dialog takes focus when it opens",
      await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
    )
    await page.keyboard.press("Tab")
    const ring = await page.evaluate(() => {
      const element = document.activeElement
      if (!element || !element.closest('[role="dialog"]')) return ""
      const style = getComputedStyle(element)
      return `${style.outlineStyle} ${style.outlineWidth}`
    })
    check("keyboard focus is visible in the dialog", ring === "solid 2px")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    check("escape closes the dialog", true)
    check(
      "focus returns to the action that opened it",
      await page.evaluate(() => document.activeElement?.textContent?.trim() === "Withdraw"),
    )

    await page.getByRole("button", { name: "Withdraw" }).click()
    await dialog.waitFor()
    check("withdrawal opens a confirmation", await dialog.getByText("25000 NGN").isVisible())
    await dialog.getByRole("button", { name: "Confirm withdrawal" }).click()
    await dialog.waitFor({ state: "detached" })
    check("confirming closes the dialog", true)

    // A money refusal is explained and the confirm is not left to retry blindly.
    withdrawRefusal = "INSUFFICIENT_FUNDS"
    await page.getByLabel("Amount").fill("25000")
    await page.getByRole("button", { name: "Withdraw" }).click()
    const refused = page.getByRole("dialog")
    await refused.waitFor()
    await refused.getByRole("button", { name: "Confirm withdrawal" }).click()
    await refused.getByText("Not enough withdrawable money").waitFor()
    check("a refused withdrawal explains why", await refused.getByRole("alert").isVisible())
    check(
      "the withdrawal confirm is gone after refusal",
      (await refused.getByRole("button", { name: "Confirm withdrawal" }).count()) === 0,
    )
    await refused.getByRole("button", { name: "Close" }).click()
    await refused.waitFor({ state: "detached" })
    withdrawRefusal = null

    // The bank's refusal on a new payout account is explained the same way.
    bindRefusal = "PROVIDER_ERROR"
    await page.getByRole("button", { name: "Add account" }).click()
    await page.getByLabel("Bank code").fill("058")
    await page.getByLabel("Bank name").fill("Guaranty Trust Bank")
    await page.getByLabel("Account number").fill("0123456789")
    await page.getByRole("button", { name: "Bind account" }).click()
    const refusedBind = page.getByRole("dialog")
    await refusedBind.waitFor()
    check(
      "binding asks before it is sent",
      await refusedBind.getByText("Bind this payout account?").isVisible(),
    )
    await refusedBind.getByRole("button", { name: "Bind account" }).click()
    await refusedBind.getByText("The bank did not accept it").waitFor()
    check(
      "a refused payout account says nothing was moved",
      await refusedBind.getByText(/Nothing was moved/).isVisible(),
    )
    await refusedBind.getByRole("button", { name: "Close" }).click()
    await refusedBind.waitFor({ state: "detached" })
    bindRefusal = null
    await page.getByRole("button", { name: "Cancel" }).click()

    // A refusal is explained in the dialog, not thrown away.
    await open(page, "/verification")
    await page.getByRole("heading", { name: "Your verification" }).waitFor()
    check("six lane cards render", (await page.locator("section[aria-label]").count()) >= 6)
    // The cards render from static data, but the carried-document and privacy
    // copy depends on the lane statuses arriving. Wait for the data itself.
    await page.getByText("Already on file").first().waitFor({ timeout: 15_000 })
    check(
      "an approved document is not asked for again",
      await page.getByText("Already on file").first().isVisible(),
    )
    // A lane that has not been started still says what it will ask for, so the
    // cost of starting is visible before the start button is pressed.
    const business = page.locator('section[aria-label="Business"]')
    check(
      "requirements are shown before an attempt starts",
      await business.getByText(/Requires: Supporting document/).isVisible(),
    )
    check(
      "a lane that has not started offers no attach control",
      (await business.getByRole("button", { name: "Attach" }).count()) === 0,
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
    await settle(page)
    await snap(page, `verification-${width}`)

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
    await settle(page)
    await snap(page, `denial-${width}`)
    submitRefusal = null

    // EP-03 screens and states (EP-03-053). Each capture switches the synthetic
    // session role and reloads the slice, so the role shells and their server
    // fixtures are exercised independently. Everything is fixed data.
    for (const capture of EP03_CAPTURES) {
      activeSession = ep03.sessionFor(capture.role)
      ep03.setMode(capture.role)
      await open(page, capture.path)
      await page.getByText(capture.wait, { exact: false }).first().waitFor({ timeout: 20_000 })
      if (capture.tab) {
        await page.getByRole("tab", { name: capture.tab }).click()
      }
      if (capture.action === "open-thread") {
        await page
          .getByRole("button", { name: new RegExp(EP03_IDS.activeEngagement) })
          .first()
          .click()
      }
      if (capture.waitAfter) {
        await page
          .getByText(capture.waitAfter, { exact: false })
          .first()
          .waitFor({ timeout: 20_000 })
      }
      if (capture.action === "release-denial") {
        await page.getByRole("button", { name: "Release milestone" }).first().click()
        const refusalDialog = page.getByRole("dialog")
        await refusalDialog.waitFor({ timeout: 10_000 })
        await refusalDialog.getByRole("button", { name: "Release milestone" }).click()
        await refusalDialog.getByText("Release is not allowed yet").waitFor({ timeout: 10_000 })
      }
      await settle(page)
      await snap(page, `${capture.name}-${width}`)
    }
    activeSession = null
    activeFixture = null
    ep03.setMode("client")

    // EP-04 screens and shared states (EP-04-054). Each capture switches the
    // synthetic role/session and reloads the slice so every shell, shared
    // workspace panel and server fixture is exercised independently.
    for (const capture of EP04_CAPTURES) {
      try {
        activeFixture = "ep04"
        activeSession = ep04.sessionFor(capture.role)
        ep04.setMode(capture.role)
        await open(page, capture.path)
        await page.getByText(capture.wait, { exact: false }).first().waitFor({ timeout: 20_000 })
        for (const action of capture.actions ?? []) {
          await runEp04Action(page, action)
        }
        const waitsAfter = Array.isArray(capture.waitAfter)
          ? capture.waitAfter
          : capture.waitAfter
            ? [capture.waitAfter]
            : []
        for (const waitAfter of waitsAfter) {
          await page.getByText(waitAfter, { exact: false }).first().waitFor({ timeout: 20_000 })
        }
        if (capture.scrollTo) {
          await page
            .getByText(capture.scrollTo, { exact: false })
            .first()
            .evaluate((element) => element.scrollIntoView({ block: "start" }))
        }
        await settle(page)
        await snap(page, `${capture.name}-${width}`)
      } catch (error) {
        throw new Error(
          `EP-04 capture ${capture.name} (${width}px): ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
    activeSession = null
    activeFixture = null

    await runEp04InteractionChecks(page)

    ep04.setMode("buyer")
    activeSession = null
    activeFixture = null

    await page.close()
  }

  await browser.close()

  // The manifest explains which environment produced these images; the diff
  // gate ignores it (it reads PNGs only).
  writeFileSync(
    path.join(out, "manifest.json"),
    `${JSON.stringify(
      {
        platform: process.platform,
        playwright: JSON.parse(
          readFileSync(path.join("node_modules", "@playwright", "test", "package.json"), "utf8"),
        ).version,
        chromium: browserVersion,
        viewportHeight: 900,
        widths: WIDTHS,
        screens: SCREENS,
        capturedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  )
} catch (error) {
  failures += 1
  console.error(`slice-e2e: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  server.close()
}

console.log(`\nslice-e2e: ${failures === 0 ? "OK" : `${failures} failure(s)`} — images in ${out}`)
process.exit(failures === 0 ? 0 : 1)
