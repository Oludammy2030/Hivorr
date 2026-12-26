#!/usr/bin/env node
// EP-04 staging E2E suite (EP-04-060).
//
// Drives the deployed staging API through the full three-party Buy cycle, the
// full Errand cycle, pre-dispatch cancellation/refund, post-dispatch
// dispute-only routing, every EP-04 deny branch and the split/reconciliation
// invariants, recording the deployed digest from /v1/health/ready. It uses
// only synthetic accounts and test-mode staging data.
//
// Preparation is a two-step staging setup because control review, operator fee
// configuration and synthetic wallet floats are not self-service product
// actions:
//   1. `node scripts/e2e-ep04.mjs --prepare` registers the synthetic accounts
//      and writes `artifacts/e2e/ep04-accounts.json` (gitignored);
//   2. on the staging API machine, `scripts/e2e-ep04-seed.mjs` approves the
//      synthetic lanes, binds synthetic verified payout destinations, seeds
//      synthetic product taxonomy, fee configuration and wallet float, and
//      updates the accounts file;
//   3. `node scripts/e2e-ep04.mjs --accounts artifacts/e2e/ep04-accounts.json`
//      runs the full suite against the deployed digest.
//
// Usage:
//   node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --prepare
//   node scripts/e2e-ep04.mjs --base https://staging.hivorr.com \
//     --accounts artifacts/e2e/ep04-accounts.json

import { createHash, randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

const args = process.argv.slice(2)
function flag(name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const base = flag("--base", "https://staging.hivorr.com").replace(/\/+$/, "")
const apiBase = flag("--api-base", `${base}/api`).replace(/\/+$/, "")
const accountsPath = path.resolve(
  flag("--accounts", path.join("artifacts", "e2e", "ep04-accounts.json")),
)
const outPath = path.resolve(flag("--out", path.join("artifacts", "e2e", "ep04-staging-run.json")))
const expectEnvironment = flag("--expect-environment", "staging")
const expectReleaseSha = flag("--expect-release-sha", process.env.E2E_EXPECT_RELEASE_SHA ?? "")
const prepareOnly = args.includes("--prepare")
const edgeSecret = process.env.E2E_EDGE_SECRET
const edgeHost = process.env.E2E_EDGE_HOST ?? "staging.hivorr.com"

const passLines = []
const failures = []
const run = {
  base,
  apiBase,
  startedAt: new Date().toISOString(),
  digest: null,
  reconciliation: null,
  splitInvariants: [],
  deny: {},
  ids: {},
  limitations: [],
  geo: {},
}

function check(condition, message) {
  if (condition) {
    passLines.push(message)
    console.log(`PASS  ${message}`)
  } else {
    failures.push(message)
    console.error(`FAIL  ${message}`)
  }
  return Boolean(condition)
}

class CheckFailure extends Error {}

function requireCheck(condition, message) {
  if (!check(condition, message)) {
    throw new CheckFailure(message)
  }
}

function note(message) {
  console.log(`NOTE  ${message}`)
}

class Limitation {
  constructor(message) {
    this.message = message
  }
}

function recordLimitation(message) {
  run.limitations.push(message)
  console.log(`LIMIT ${message}`)
}

function minorUnits(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,19})(\.\d{1,4})?$/.test(value)) {
    throw new Error(`unreadable money amount ${String(value)}`)
  }
  const [whole = "0", fraction = ""] = value.split(".")
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"))
}

async function api(pathname, options = {}) {
  const response = await fetch(`${apiBase}${pathname}`, {
    method: options.method ?? "GET",
    headers: {
      origin: base,
      ...(edgeSecret
        ? { "x-hivorr-edge-secret": edgeSecret, "x-hivorr-origin-host": edgeHost }
        : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(60_000),
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return {
    status: response.status,
    json,
    text,
    cookies: response.headers.getSetCookie?.() ?? [],
    headers: response.headers,
  }
}

async function registerAndSignIn(role, email, displayName, password) {
  const registered = await api("/v1/auth/register", {
    method: "POST",
    body: { email, password, displayName },
  })
  if (registered.status !== 201) {
    throw new Error(
      `register ${role} returned ${registered.status}: ${registered.text.slice(0, 200)}`,
    )
  }
  const signedIn = await api("/v1/auth/sign-in", {
    method: "POST",
    body: { email, password },
  })
  if (signedIn.status !== 200) {
    throw new Error(`sign-in ${role} returned ${signedIn.status}: ${signedIn.text.slice(0, 200)}`)
  }
  const cookie = signedIn.cookies.map((value) => value.split(";")[0]).join("; ")
  const session = await api("/v1/session", { cookie })
  if (session.status !== 200) {
    throw new Error(`session ${role} returned ${session.status}`)
  }
  return {
    email,
    displayName,
    accountId: session.json.accountId,
    userId: session.json.userId,
  }
}

async function prepareAccounts() {
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const password = `Hivorr-EP04-${runId}-synthetic`
  const definitions = [
    ["buyer", `e2e-ep04-buyer-${runId}@example.test`, "EP04 Buyer"],
    ["requester", `e2e-ep04-requester-${runId}@example.test`, "EP04 Requester"],
    ["seller", `e2e-ep04-seller-${runId}@example.test`, "EP04 Seller"],
    ["rider", `e2e-ep04-rider-${runId}@example.test`, "EP04 Rider"],
    ["tier0seller", `e2e-ep04-tier0seller-${runId}@example.test`, "EP04 Tier0 Seller"],
    [
      "unapprovedSeller",
      `e2e-ep04-unapprovedseller-${runId}@example.test`,
      "EP04 Unapproved Seller",
    ],
    ["unapprovedRider", `e2e-ep04-unapprovedrider-${runId}@example.test`, "EP04 Unapproved Rider"],
    ["outsider", `e2e-ep04-outsider-${runId}@example.test`, "EP04 Outsider"],
  ]
  const accounts = {}
  for (const [role, email, displayName] of definitions) {
    accounts[role] = await registerAndSignIn(role, email, displayName, password)
    console.log(`prepared ${role} ${accounts[role].accountId}`)
  }
  const payload = {
    runId,
    base,
    apiBase,
    preparedAt: new Date().toISOString(),
    password,
    accounts,
  }
  mkdirSync(path.dirname(accountsPath), { recursive: true })
  writeFileSync(accountsPath, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`e2e-ep04: prepared 8 synthetic accounts -> ${accountsPath}`)
}

function errorCode(response) {
  return response.json?.error?.code ?? response.json?.code ?? null
}

function statusSummary(response) {
  return `${response.status}${errorCode(response) ? ` ${errorCode(response)}` : ""}`
}

// A deterministic 1x1 PNG used only as synthetic proof-of-delivery content on
// staging. The bytes are uploaded through the server-issued signed URL so the
// staging worker and malware scanner can mark the evidence CLEAN.
const PROOF_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
)

async function uploadSyntheticProof(deliveryId, cookie, label) {
  const sha256 = createHash("sha256").update(PROOF_PNG_BYTES).digest("hex")
  const proof = await api(`/v1/logistics/deliveries/${deliveryId}/proof-of-delivery`, {
    method: "POST",
    cookie,
    body: {
      contentType: "image/png",
      sizeBytes: PROOF_PNG_BYTES.length,
      sha256,
    },
  })
  requireCheck(
    proof.status === 201 &&
      Boolean(proof.json?.evidenceId ?? proof.json?.id) &&
      proof.json?.scanState === "PENDING",
    `${label} metadata is recorded with a PENDING scan state (${statusSummary(proof)})`,
  )
  const evidenceId = proof.json?.evidenceId ?? proof.json?.id ?? null
  const upload = await fetch(proof.json.uploadUrl, {
    method: "PUT",
    headers: proof.json.headers ?? {},
    body: PROOF_PNG_BYTES,
    signal: AbortSignal.timeout(60_000),
  })
  requireCheck(
    upload.ok,
    `${label} bytes are stored through the signed upload URL (${upload.status})`,
  )

  let scanState = proof.json?.scanState ?? null
  for (let attempt = 0; attempt < 75 && scanState !== "CLEAN"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2_000))
    const view = await api(`/v1/logistics/deliveries/${deliveryId}/proof-of-delivery`, { cookie })
    const item = Array.isArray(view.json?.evidence)
      ? view.json.evidence.find((entry) => entry.evidenceId === evidenceId)
      : null
    if (item?.scanState) scanState = item.scanState
  }
  requireCheck(
    scanState === "CLEAN",
    `${label} is scanned CLEAN by the staging worker before completion (scanState=${scanState})`,
  )
  return { evidenceId, scanState }
}

async function signInAccount(account, password, role) {
  const signedIn = await api("/v1/auth/sign-in", {
    method: "POST",
    body: { email: account.email, password },
  })
  requireCheck(signedIn.status === 200, `${role} synthetic account signs in on the deployed API`)
  const cookie = signedIn.cookies.map((value) => value.split(";")[0]).join("; ")
  const session = await api("/v1/session", { cookie })
  requireCheck(session.status === 200, `${role} session is readable`)
  requireCheck(
    session.json.accountId === account.accountId && session.json.userId === account.userId,
    `${role} session matches the prepared synthetic account`,
  )
  return { cookie, session: session.json }
}

async function activate(cookie, activityId, label) {
  const result = await api(`/v1/activities/${encodeURIComponent(activityId)}/activate`, {
    method: "POST",
    cookie,
  })
  check(result.status === 200, label)
  return result
}

async function runSection(label, work) {
  try {
    await work()
  } catch (error) {
    if (error instanceof CheckFailure) {
      note(`${label}: stopped after failed check (${error.message})`)
      return
    }
    if (error instanceof Limitation) {
      recordLimitation(error.message)
      return
    }
    const message = error instanceof Error ? error.message : String(error)
    check(false, `${label} aborted: ${message}`)
  }
}

const ORDER_ADDRESS = {
  recipientName: "EP04 Synthetic Buyer",
  phone: "+2348000000000",
  addressLine1: "1 Synthetic Test Street",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

const PICKUP_ADDRESS = {
  recipientName: "EP04 Synthetic Sender",
  phone: "+2348000000001",
  addressLine1: "2 Synthetic Pickup Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

const DROPOFF_ADDRESS = {
  recipientName: "EP04 Synthetic Recipient",
  phone: "+2348000000002",
  addressLine1: "3 Synthetic Dropoff Avenue",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

const STORE_PICKUP_ADDRESS = {
  addressLine1: "4 Synthetic Seller Warehouse Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

async function runSuite() {
  if (!existsSync(accountsPath)) {
    throw new Error(`accounts file not found: ${accountsPath}; run with --prepare first`)
  }
  const prepared = JSON.parse(readFileSync(accountsPath, "utf8"))
  const { runId, accounts, password, seed } = prepared
  if (!seed) {
    throw new Error(
      "accounts file has no staging seed; run scripts/e2e-ep04-seed.mjs on the staging API machine first",
    )
  }
  run.runId = runId
  requireCheck(
    /^[0-9a-f]{40}$/.test(expectReleaseSha),
    "--expect-release-sha must name the exact 40-hex staging release SHA",
  )

  const ready = await api("/v1/health/ready")
  requireCheck(
    ready.status === 200 &&
      ready.json?.status === "ready" &&
      ready.json?.checks?.database === "ok" &&
      ready.json?.checks?.configuration === "ok",
    `staging readiness is ready (release ${ready.json?.releaseSha ?? "missing"}, database ${ready.json?.checks?.database ?? "missing"}, configuration ${ready.json?.checks?.configuration ?? "missing"})`,
  )
  requireCheck(
    ready.json.environment === expectEnvironment,
    `staging readiness reports environment ${ready.json.environment}`,
  )
  requireCheck(
    typeof ready.json.releaseSha === "string" && /^[0-9a-f]{40}$/.test(ready.json.releaseSha),
    "staging readiness reports the deployed release digest",
  )
  requireCheck(
    ready.json.releaseSha === expectReleaseSha,
    `staging readiness matches expected candidate release ${expectReleaseSha}`,
  )
  run.expectedReleaseSha = expectReleaseSha
  run.digest = {
    releaseSha: ready.json.releaseSha,
    environment: ready.json.environment,
    status: ready.json.status,
    configuration: ready.json.checks?.configuration ?? null,
    database: ready.json.checks?.database ?? null,
    checkedAt: new Date().toISOString(),
  }

  const buyer = await signInAccount(accounts.buyer, password, "buyer")
  const requester = await signInAccount(accounts.requester, password, "requester")
  const seller = await signInAccount(accounts.seller, password, "seller")
  const rider = await signInAccount(accounts.rider, password, "rider")
  const tier0seller = await signInAccount(accounts.tier0seller, password, "tier0seller")
  const unapprovedSeller = await signInAccount(
    accounts.unapprovedSeller,
    password,
    "unapprovedSeller",
  )
  const unapprovedRider = await signInAccount(accounts.unapprovedRider, password, "unapprovedRider")
  const outsider = await signInAccount(accounts.outsider, password, "outsider")

  await activate(buyer.cookie, "market.buy", "buyer activates Buy")
  await activate(requester.cookie, "errands.request", "requester activates Errand")
  await activate(seller.cookie, "market.sell", "seller activates Sell")
  await activate(rider.cookie, "logistics.provide", "rider activates Provide logistics")
  await activate(tier0seller.cookie, "market.sell", "tier_0 seller activates Sell")
  await activate(unapprovedSeller.cookie, "market.sell", "unapproved seller activates Sell")
  await activate(
    unapprovedRider.cookie,
    "logistics.provide",
    "unapproved rider activates Provide logistics",
  )

  const buyerSession = (await api("/v1/session", { cookie: buyer.cookie })).json
  const requesterSession = (await api("/v1/session", { cookie: requester.cookie })).json
  const sellerSession = (await api("/v1/session", { cookie: seller.cookie })).json
  const riderSession = (await api("/v1/session", { cookie: rider.cookie })).json
  const tier0Session = (await api("/v1/session", { cookie: tier0seller.cookie })).json
  const unapprovedSellerSession = (await api("/v1/session", { cookie: unapprovedSeller.cookie }))
    .json
  const unapprovedRiderSession = (await api("/v1/session", { cookie: unapprovedRider.cookie })).json

  check(
    buyerSession.kycTier === "tier_1" &&
      ["market.cart.manage", "market.order.place", "market.order.cancel"].every((capability) =>
        buyerSession.capabilities.includes(capability),
      ),
    "seeded buyer holds cart, place-order and cancel capabilities at tier_1",
  )
  check(
    requesterSession.kycTier === "tier_1" &&
      ["errands.request.create", "errands.request.cancel", "errands.request.track"].every(
        (capability) => requesterSession.capabilities.includes(capability),
      ),
    "seeded requester holds errand create, cancel and track capabilities at tier_1",
  )
  check(
    sellerSession.kycTier === "tier_1" &&
      [
        "market.product.publish",
        "market.order.fulfil",
        "market.invoice.issue",
        "market.earnings.receive",
      ].every((capability) => sellerSession.capabilities.includes(capability)),
    "seeded seller holds publish, fulfil, invoice and earnings capabilities at tier_1",
  )
  check(
    riderSession.kycTier === "tier_1" &&
      [
        "logistics.pool.browse",
        "logistics.delivery.progress",
        "logistics.delivery.complete",
        "logistics.earnings.receive",
      ].every((capability) => riderSession.capabilities.includes(capability)),
    "seeded rider holds pool, progress, complete and earnings capabilities at tier_1 (acceptance also requires a verified payout destination)",
  )
  check(
    tier0Session.kycTier === "tier_0" &&
      tier0Session.capabilities.includes("market.product.publish") &&
      !tier0Session.capabilities.includes("market.earnings.receive"),
    "tier_0 seller holds sell capabilities but not earnings.receive",
  )
  check(
    unapprovedSellerSession.capabilities.includes("market.product.draft") &&
      !unapprovedSellerSession.capabilities.includes("market.product.publish") &&
      !unapprovedSellerSession.capabilities.includes("market.order.fulfil"),
    "unapproved seller holds draft capability but not publish/fulfil capabilities",
  )
  check(
    !unapprovedRiderSession.capabilities.includes("logistics.earnings.receive") &&
      !unapprovedRiderSession.capabilities.includes("wallet.withdraw"),
    "unapproved rider holds no earnings or withdraw capabilities",
  )

  const logisticsState = {
    storeId: null,
    productId: null,
    orderId: null,
    assignmentId: null,
    deliveryId: null,
    errandId: null,
    submittedErrandId: null,
    disputeId: null,
    threadId: null,
    errandThreadId: null,
    providerProfileId: null,
  }

  // --- Logistics provider profile ------------------------------------------
  await runSection("Rider provider profile setup", async () => {
    const profileBody = {
      displayName: `EP04 ${runId} synthetic rider`,
      serviceAreaText: "Lagos, Nigeria",
      transportType: "MOTORCYCLE",
      availability: "AVAILABLE",
    }
    const existing = await api("/v1/logistics/provider/profile", { cookie: rider.cookie })
    const profile =
      existing.status === 200 && existing.json?.id
        ? await api("/v1/logistics/provider/profile", {
            method: "PATCH",
            cookie: rider.cookie,
            body: profileBody,
          })
        : await api("/v1/logistics/provider/profile", {
            method: "POST",
            cookie: rider.cookie,
            body: profileBody,
          })
    requireCheck(
      (profile.status === 201 || profile.status === 200) &&
        Boolean(profile.json?.id) &&
        profile.json?.accountId === accounts.rider.accountId,
      `approved rider creates or refreshes its provider profile (${statusSummary(profile)})`,
    )
    requireCheck(
      profile.json?.active === true &&
        profile.json?.availability === "AVAILABLE" &&
        profile.json?.transportType === "MOTORCYCLE" &&
        profile.json?.serviceAreaText === profileBody.serviceAreaText,
      "rider provider profile is active, available and bound to the synthetic rider",
    )
    logisticsState.providerProfileId = profile.json.id
  })

  // --- Shared seller storefront and catalogue ------------------------------
  await runSection("Buy catalogue setup", async () => {
    const store = await api("/v1/market/stores", {
      method: "POST",
      cookie: seller.cookie,
      body: {
        name: `EP04 ${runId} seller store`,
        description: "Synthetic staging E2E storefront.",
        categoryId: seed.taxonomy.categoryId,
        pickupAddress: STORE_PICKUP_ADDRESS,
      },
    })
    let resolvedStore = store
    if (store.status === 409 && errorCode(store) === "CONFLICT") {
      const existing = await api("/v1/market/stores/mine", { cookie: seller.cookie })
      resolvedStore = {
        ...existing,
        status: existing.status === 200 && existing.json?.id ? 201 : existing.status,
      }
    }
    requireCheck(
      resolvedStore.status === 201 &&
        resolvedStore.json?.status === "ACTIVE" &&
        Boolean(resolvedStore.json?.id) &&
        resolvedStore.json?.pickupAddress?.addressLine1 === STORE_PICKUP_ADDRESS.addressLine1 &&
        resolvedStore.json?.pickupAddress?.city === STORE_PICKUP_ADDRESS.city,
      `approved seller has an active store with a private pickup address (${statusSummary(store)})`,
    )
    logisticsState.storeId = resolvedStore.json.id

    const mine = await api("/v1/market/stores/mine", { cookie: seller.cookie })
    check(
      mine.status === 200 && mine.json?.id === logisticsState.storeId,
      "seller reads its own store through /market/stores/mine",
    )

    const product = await api("/v1/market/products", {
      method: "POST",
      cookie: seller.cookie,
      body: {
        title: `EP04 ${runId} synthetic tote`,
        description: "Synthetic staging E2E product.",
        categoryId: seed.taxonomy.categoryId,
        priceAmount: "10000.0000",
        currency: "NGN",
        weightKg: "1.500",
        sku: `EP04-${runId}`,
      },
    })
    requireCheck(
      product.status === 201 && product.json?.status === "DRAFT" && Boolean(product.json?.id),
      `approved seller creates a product draft (${statusSummary(product)})`,
    )
    logisticsState.productId = product.json.id

    const adjust = await api(`/v1/market/products/${logisticsState.productId}/inventory/adjust`, {
      method: "POST",
      cookie: seller.cookie,
      body: { quantityDelta: 10, reason: "STOCK_RECEIVED" },
    })
    check(
      adjust.status === 200 && adjust.json?.availableQuantity === 10,
      "approved seller adjusts inventory to 10 available units",
    )

    const published = await api(`/v1/market/products/${logisticsState.productId}/publish`, {
      method: "POST",
      cookie: seller.cookie,
    })
    check(
      published.status === 200 && published.json?.status === "PUBLISHED",
      "approved seller publishes the product",
    )

    const discovery = await api(
      `/v1/market/catalogue/products?q=${encodeURIComponent(`EP04 ${runId} synthetic tote`)}&limit=100`,
      { cookie: buyer.cookie },
    )
    check(
      discovery.status === 200 &&
        Array.isArray(discovery.json?.data) &&
        discovery.json.data.some(
          (item) =>
            item.id === logisticsState.productId &&
            item.inStock === true &&
            item.priceAmount === "10000.0000" &&
            item.currency === "NGN",
        ),
      "buyer discovers the published product with server-returned price and stock",
    )
  })

  // --- Full Buy cycle -------------------------------------------------------
  await runSection("Buy cycle", async () => {
    requireCheck(
      Boolean(logisticsState.productId),
      "buyer add-to-cart requires the seller product from catalogue setup",
    )
    const added = await api("/v1/market/cart/items", {
      method: "POST",
      cookie: buyer.cookie,
      body: { productId: logisticsState.productId, quantity: 2 },
    })
    requireCheck(
      added.status === 201 &&
        added.json?.items?.some(
          (item) =>
            item.productId === logisticsState.productId &&
            item.quantity === 2 &&
            item.lineSubtotalAmount === "20000.0000",
        ) &&
        added.json?.itemSubtotal === "20000.0000",
      `buyer adds two units to the cart with server line subtotal (${statusSummary(added)})`,
    )

    const updated = await api(`/v1/market/cart/items/${added.json.items[0].id}`, {
      method: "PATCH",
      cookie: buyer.cookie,
      body: { quantity: 2 },
    })
    check(
      updated.status === 200 && updated.json?.itemSubtotal === "20000.0000",
      "buyer updates the cart line quantity with server totals",
    )

    const checkout = await api("/v1/market/cart/checkout", {
      method: "POST",
      cookie: buyer.cookie,
      body: { deliveryAddress: ORDER_ADDRESS },
    })
    run.geo.checkout = statusSummary(checkout)
    if (checkout.status === 503 && errorCode(checkout) === "GEO_PROVIDER_UNAVAILABLE") {
      check(
        true,
        "checkout fails closed with 503 GEO_PROVIDER_UNAVAILABLE when delivery distance cannot be resolved",
      )
      check(
        false,
        "buyer checkout returns server-computed delivery fee and buyer payment (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      const blockedOrder = await api("/v1/market/orders", {
        method: "POST",
        cookie: buyer.cookie,
        headers: { "Idempotency-Key": randomUUID() },
        body: { deliveryAddress: ORDER_ADDRESS },
      })
      check(
        blockedOrder.status === 503 && errorCode(blockedOrder) === "GEO_PROVIDER_UNAVAILABLE",
        "order placement fails closed with 503 GEO_PROVIDER_UNAVAILABLE when checkout cannot resolve distance",
      )
      check(
        false,
        "buyer places an order with the server quote (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      throw new CheckFailure("checkout blocked by unavailable delivery-distance provider")
    }
    requireCheck(
      checkout.status === 200 &&
        checkout.json?.itemSubtotal === "20000.0000" &&
        minorUnits(checkout.json?.deliveryFee ?? "0.0000") > 0n &&
        minorUnits(checkout.json?.buyerPayment ?? "0.0000") ===
          minorUnits(checkout.json.itemSubtotal) + minorUnits(checkout.json.deliveryFee),
      `buyer receives a server-computed checkout quote (${statusSummary(checkout)})`,
    )

    const orderKey = randomUUID()
    const placed = await api("/v1/market/orders", {
      method: "POST",
      cookie: buyer.cookie,
      headers: { "Idempotency-Key": orderKey },
      body: { deliveryAddress: ORDER_ADDRESS },
    })
    requireCheck(
      placed.status === 201 &&
        placed.json?.status === "PENDING_PAYMENT" &&
        placed.json?.buyerPayment === checkout.json.buyerPayment &&
        placed.json?.items?.length === 1,
      `buyer places an order with the server quote (${statusSummary(placed)})`,
    )
    logisticsState.orderId = placed.json.id
    run.ids.orderId = placed.json.id

    const replay = await api("/v1/market/orders", {
      method: "POST",
      cookie: buyer.cookie,
      headers: { "Idempotency-Key": orderKey },
      body: { deliveryAddress: ORDER_ADDRESS },
    })
    check(
      replay.status === 201 && replay.json?.id === logisticsState.orderId,
      "order placement is idempotent and returns the same order",
    )

    const fundKey = randomUUID()
    const funded = await api(`/v1/market/orders/${logisticsState.orderId}/fund`, {
      method: "POST",
      cookie: buyer.cookie,
      headers: { "Idempotency-Key": fundKey },
      body: {},
    })
    requireCheck(
      funded.status === 201 &&
        funded.json?.status === "funded" &&
        funded.json?.escrowState === "held" &&
        funded.json?.escrowIn === placed.json.buyerPayment &&
        funded.json?.held === placed.json.buyerPayment &&
        minorUnits(funded.json?.released ?? "0.0000") === 0n,
      `buyer funds the order into held escrow (${statusSummary(funded)})`,
    )
    const fundReplay = await api(`/v1/market/orders/${logisticsState.orderId}/fund`, {
      method: "POST",
      cookie: buyer.cookie,
      headers: { "Idempotency-Key": fundKey },
      body: {},
    })
    check(
      fundReplay.status === 201 && fundReplay.json?.id === funded.json.id,
      "order funding is idempotent and does not double-post",
    )

    const paidOrder = await api(`/v1/market/orders/${logisticsState.orderId}`, {
      cookie: buyer.cookie,
    })
    check(
      paidOrder.status === 200 &&
        paidOrder.json?.status === "PAID" &&
        Boolean(paidOrder.json?.paidAt),
      "buyer order detail shows PAID with server paidAt",
    )

    const sellerOrder = await api(`/v1/market/seller/orders/${logisticsState.orderId}`, {
      cookie: seller.cookie,
    })
    requireCheck(
      sellerOrder.status === 200 && sellerOrder.json?.status === "PAID",
      `seller reads the incoming paid order (${statusSummary(sellerOrder)})`,
    )

    const sellerAccepted = await api(`/v1/market/seller/orders/${logisticsState.orderId}/accept`, {
      method: "POST",
      cookie: seller.cookie,
      body: {},
    })
    requireCheck(
      sellerAccepted.status === 200 &&
        sellerAccepted.json?.status === "ACCEPTED" &&
        sellerAccepted.json?.fulfilment?.status === "ACCEPTED",
      `seller accepts the paid order and reserves stock (${statusSummary(sellerAccepted)})`,
    )

    const sellerReady = await api(`/v1/market/seller/orders/${logisticsState.orderId}/ready`, {
      method: "POST",
      cookie: seller.cookie,
      body: {},
    })
    requireCheck(
      sellerReady.status === 200 &&
        sellerReady.json?.status === "READY_FOR_DISPATCH" &&
        sellerReady.json?.fulfilment?.status === "READY_FOR_DISPATCH",
      `seller marks the order ready for dispatch (${statusSummary(sellerReady)})`,
    )

    const invoice = await api(`/v1/market/seller/orders/${logisticsState.orderId}/invoice`, {
      method: "POST",
      cookie: seller.cookie,
      body: {},
    })
    check(
      invoice.status === 200 &&
        typeof invoice.json?.reference === "string" &&
        invoice.json.reference.startsWith("INV-") &&
        invoice.json?.buyerPayment === placed.json.buyerPayment,
      "seller issues an immutable server-generated invoice",
    )
    const invoiceReplay = await api(`/v1/market/seller/orders/${logisticsState.orderId}/invoice`, {
      method: "POST",
      cookie: seller.cookie,
      body: {},
    })
    check(
      invoiceReplay.status === 200 && invoiceReplay.json?.reference === invoice.json?.reference,
      "invoice issuance is idempotent",
    )

    const dispatch = await api("/v1/logistics/dispatch", {
      method: "POST",
      cookie: buyer.cookie,
      body: { contextType: "order", contextId: logisticsState.orderId },
    })
    run.geo.orderDispatch = statusSummary(dispatch)
    if (dispatch.status === 503 && errorCode(dispatch) === "GEO_PROVIDER_UNAVAILABLE") {
      check(
        true,
        "order dispatch broadcast fails closed with 503 GEO_PROVIDER_UNAVAILABLE when geo is unavailable",
      )
      check(
        false,
        "buyer broadcasts the ready order to an eligible approved rider (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      throw new CheckFailure("order dispatch blocked by geo provider failure")
    }
    requireCheck(
      dispatch.status === 200 &&
        dispatch.json?.rankedCount >= 1 &&
        dispatch.json?.offeredCount >= 1,
      `buyer broadcasts the order and the server offers it to ranked providers (${statusSummary(dispatch)})`,
    )

    const assignments = await api("/v1/logistics/assignments?status=OFFERED&limit=50", {
      cookie: rider.cookie,
    })
    const offer = (
      Array.isArray(assignments.json) ? assignments.json : assignments.json?.data
    )?.find(
      (item) =>
        item.contextType === "order" &&
        item.contextId === logisticsState.orderId &&
        item.status === "OFFERED",
    )
    requireCheck(
      assignments.status === 200 && Boolean(offer),
      "approved rider sees the order offer in its assignment list",
    )
    logisticsState.assignmentId = offer.id
    const accepted = await api(`/v1/logistics/assignments/${offer.id}/accept`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {},
    })
    requireCheck(
      accepted.status === 200 &&
        accepted.json?.status === "ACCEPTED" &&
        accepted.json?.providerAccountId === accounts.rider.accountId,
      `approved rider accepts the order dispatch assignment (${statusSummary(accepted)})`,
    )

    const dispatchedOrder = await api(`/v1/market/orders/${logisticsState.orderId}`, {
      cookie: buyer.cookie,
    })
    check(
      dispatchedOrder.status === 200 &&
        dispatchedOrder.json?.status === "DISPATCHED" &&
        dispatchedOrder.json?.riderAccountId === accounts.rider.accountId,
      "order detail reflects DISPATCHED with the assigned rider",
    )

    const buyerCancelAfterDispatch = await api(
      `/v1/market/orders/${logisticsState.orderId}/cancel`,
      {
        method: "POST",
        cookie: buyer.cookie,
        body: { reason: "Synthetic post-dispatch cancellation attempt" },
      },
    )
    check(
      buyerCancelAfterDispatch.status === 409 &&
        errorCode(buyerCancelAfterDispatch) === "CANCELLATION_NOT_PERMITTED",
      "post-dispatch buyer cancellation is refused with CANCELLATION_NOT_PERMITTED",
    )

    const delivery = await api(
      `/v1/logistics/deliveries/assignment/${logisticsState.assignmentId}`,
      { cookie: rider.cookie },
    )
    requireCheck(
      delivery.status === 200 &&
        delivery.json?.status === "ASSIGNED" &&
        Array.isArray(delivery.json?.stops) &&
        delivery.json.stops.length === 2,
      `assigned rider receives the delivery with ordered stops (${statusSummary(delivery)})`,
    )
    const deliveryId = delivery.json.id
    logisticsState.deliveryId = deliveryId

    const pickedUp = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "PICK_UP" },
    })
    check(
      pickedUp.status === 200 && pickedUp.json?.status === "PICKED_UP",
      "rider marks pickup and the delivery moves to PICKED_UP",
    )
    const pickupStop = pickedUp.json?.stops?.find((stop) => stop.sequence === 1)
    requireCheck(
      Boolean(pickupStop?.id) && pickupStop?.status === "ARRIVED",
      "first delivery stop is ARRIVED after pickup",
    )
    const pickupComplete = await api(`/v1/logistics/deliveries/${deliveryId}/stops/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { stopId: pickupStop.id },
    })
    check(
      pickupComplete.status === 200 &&
        pickupComplete.json?.stops?.find((stop) => stop.id === pickupStop.id)?.status ===
          "COMPLETED",
      "rider completes the pickup stop",
    )

    const transit = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "START_TRANSIT" },
    })
    check(
      transit.status === 200 && transit.json?.status === "IN_TRANSIT",
      "rider starts transit and the delivery moves to IN_TRANSIT",
    )
    const arrived = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "ARRIVE" },
    })
    const dropoffStop = arrived.json?.stops?.find((stop) => stop.sequence === 2)
    requireCheck(
      arrived.status === 200 &&
        arrived.json?.status === "ARRIVED" &&
        dropoffStop?.status === "ARRIVED",
      "rider arrives at drop-off and the stop is ARRIVED",
    )
    const dropoffComplete = await api(`/v1/logistics/deliveries/${deliveryId}/stops/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { stopId: dropoffStop.id },
    })
    check(
      dropoffComplete.status === 200 &&
        dropoffComplete.json?.stops?.every((stop) => stop.status === "COMPLETED"),
      "rider completes the drop-off stop",
    )

    const { evidenceId } = await uploadSyntheticProof(
      deliveryId,
      rider.cookie,
      "rider order proof-of-delivery",
    )

    const codeResponse = await api(`/v1/logistics/deliveries/${deliveryId}/confirmation-code`, {
      cookie: buyer.cookie,
    })
    check(
      codeResponse.status === 200 &&
        /^\d{6}$/.test(codeResponse.json?.code ?? "") &&
        codeResponse.json?.deliveryId === deliveryId,
      "recipient buyer reads the single-use delivery confirmation code",
    )
    const riderCodeAttempt = await api(`/v1/logistics/deliveries/${deliveryId}/confirmation-code`, {
      cookie: rider.cookie,
    })
    check(
      riderCodeAttempt.status === 404,
      "assigned rider cannot read the recipient confirmation code",
    )

    const completedDelivery = await api(`/v1/logistics/deliveries/${deliveryId}/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        confirmationCode: codeResponse.json?.code ?? "000000",
        ...(evidenceId ? { evidenceIds: [evidenceId] } : {}),
        note: "Synthetic staging proof of delivery.",
      },
    })
    if (completedDelivery.status === 409) {
      // Evidence scanning is performed by the staging worker; when the proof
      // is not yet CLEAN the server refuses completion fail-closed.
      check(
        false,
        `rider completes the delivery with the recipient code and CLEAN proof (blocked: ${statusSummary(completedDelivery)}; proof scan state is worker-owned)`,
      )
      recordLimitation(
        "Staging proof-of-delivery scanning is worker-owned; when the staging worker is suspended the evidence stays PENDING and delivery completion fails closed with 409 INVALID_STATE_TRANSITION.",
      )
      throw new CheckFailure("delivery completion blocked by non-CLEAN proof evidence")
    }
    requireCheck(
      completedDelivery.status === 200 &&
        completedDelivery.json?.status === "DELIVERED" &&
        Boolean(completedDelivery.json?.completedAt),
      `rider completes the delivery with proof and recipient code (${statusSummary(completedDelivery)})`,
    )

    const deliveredOrder = await api(`/v1/market/orders/${logisticsState.orderId}`, {
      cookie: buyer.cookie,
    })
    check(
      deliveredOrder.status === 200 && deliveredOrder.json?.status === "DELIVERED",
      "order detail reflects DELIVERED with server deliveredAt",
    )

    const confirmed = await api(`/v1/market/orders/${logisticsState.orderId}/confirm`, {
      method: "POST",
      cookie: buyer.cookie,
      body: {},
    })
    requireCheck(
      confirmed.status === 200 &&
        confirmed.json?.status === "COMPLETED" &&
        Boolean(confirmed.json?.completedAt),
      `buyer confirms delivery and the order completes (${statusSummary(confirmed)})`,
    )
    const confirmReplay = await api(`/v1/market/orders/${logisticsState.orderId}/confirm`, {
      method: "POST",
      cookie: buyer.cookie,
      body: {},
    })
    check(
      confirmReplay.status === 200 && confirmReplay.json?.status === "COMPLETED",
      "order confirmation replay is idempotent",
    )

    const settlement = await api(`/v1/market/orders/${logisticsState.orderId}/settlement`, {
      cookie: buyer.cookie,
    })
    requireCheck(
      settlement.status === 200 &&
        settlement.json?.status === "released" &&
        settlement.json?.escrowIn === placed.json.buyerPayment &&
        settlement.json?.released === placed.json.buyerPayment &&
        settlement.json?.held === "0.0000" &&
        settlement.json?.refunded === "0.0000" &&
        minorUnits(settlement.json?.sellerPayout ?? "0") > 0n &&
        minorUnits(settlement.json?.riderPayout ?? "0") > 0n &&
        minorUnits(settlement.json?.platformFee ?? "0") > 0n,
      `order settlement statement shows escrow in, seller payout, rider payout and platform fee (${statusSummary(settlement)})`,
    )
    const s = settlement.json
    const orderSplitHolds =
      minorUnits(s.sellerPayout) + minorUnits(s.riderPayout) + minorUnits(s.platformFee) ===
        minorUnits(s.buyerPayment) &&
      minorUnits(s.itemSubtotal) + minorUnits(s.deliveryFee) === minorUnits(s.buyerPayment) &&
      minorUnits(s.sellerPayout) + minorUnits(s.sellerCommission) === minorUnits(s.itemSubtotal) &&
      minorUnits(s.riderPayout) + minorUnits(s.platformDeliveryMargin) ===
        minorUnits(s.deliveryFee) &&
      minorUnits(s.platformFee) ===
        minorUnits(s.sellerCommission) + minorUnits(s.platformDeliveryMargin)
    check(
      orderSplitHolds,
      "split invariant holds for the order settlement (buyerPayment = sellerPayout + riderPayout + platformFee)",
    )
    run.splitInvariants.push({
      activityId: "market.buy",
      activityRef: logisticsState.orderId,
      settlementId: s.id,
      buyerPayment: s.buyerPayment,
      itemSubtotal: s.itemSubtotal,
      deliveryFee: s.deliveryFee,
      sellerCommission: s.sellerCommission,
      sellerPayout: s.sellerPayout,
      riderPayout: s.riderPayout,
      platformDeliveryMargin: s.platformDeliveryMargin,
      platformFee: s.platformFee,
      holds: orderSplitHolds,
    })
    run.reconciliation = {
      settlementId: s.id,
      activityId: s.activityId,
      activityRef: s.activityRef,
      currency: s.currency,
      escrowIn: s.escrowIn,
      released: s.released,
      held: s.held,
      refunded: s.refunded,
      sellerPayout: s.sellerPayout,
      riderPayout: s.riderPayout,
      platformFee: s.platformFee,
      releaseTrigger: s.releaseTrigger,
    }

    const sellerEarnings = await api("/v1/market/earnings", { cookie: seller.cookie })
    check(
      sellerEarnings.status === 200 &&
        sellerEarnings.json?.entries?.some(
          (entry) =>
            entry.orderId === logisticsState.orderId &&
            entry.itemSubtotal === s.itemSubtotal &&
            entry.sellerCommission === s.sellerCommission &&
            entry.sellerPayout === s.sellerPayout,
        ),
      "seller earnings show the server-derived gross, commission and net for the order",
    )
    const riderEarnings = await api("/v1/logistics/earnings", { cookie: rider.cookie })
    check(
      riderEarnings.status === 200 &&
        riderEarnings.json?.entries?.some(
          (entry) =>
            entry.activityRef === logisticsState.orderId &&
            entry.deliveryFee === s.deliveryFee &&
            entry.platformDeliveryMargin === s.platformDeliveryMargin &&
            entry.riderPayout === s.riderPayout,
        ),
      "rider earnings show the server-derived fee, margin and payout for the order",
    )

    const buyerSellerRating = await api(`/v1/market/orders/${logisticsState.orderId}/ratings`, {
      method: "POST",
      cookie: buyer.cookie,
      body: { targetRole: "seller", rating: 5, comment: "Synthetic buyer-to-seller rating." },
    })
    check(
      buyerSellerRating.status === 201 && buyerSellerRating.json?.status === "SUBMITTED",
      "buyer submits a rating for the seller after completion",
    )
    const sellerBuyerRating = await api(`/v1/market/orders/${logisticsState.orderId}/ratings`, {
      method: "POST",
      cookie: seller.cookie,
      body: { targetRole: "buyer", rating: 5, comment: "Synthetic seller-to-buyer rating." },
    })
    check(
      sellerBuyerRating.status === 201 &&
        ["SUBMITTED", "REVEALED"].includes(sellerBuyerRating.json?.status),
      "seller submits a rating for the buyer after completion",
    )
    const buyerRiderRating = await api(`/v1/market/orders/${logisticsState.orderId}/ratings`, {
      method: "POST",
      cookie: buyer.cookie,
      body: { targetRole: "rider", rating: 4, comment: "Synthetic buyer-to-rider rating." },
    })
    check(
      buyerRiderRating.status === 201 && buyerRiderRating.json?.status === "SUBMITTED",
      "buyer submits a rating for the rider after completion",
    )
    const riderBuyerRating = await api(`/v1/market/orders/${logisticsState.orderId}/ratings`, {
      method: "POST",
      cookie: rider.cookie,
      body: { targetRole: "buyer", rating: 5, comment: "Synthetic rider-to-buyer rating." },
    })
    check(
      riderBuyerRating.status === 201 &&
        ["SUBMITTED", "REVEALED"].includes(riderBuyerRating.json?.status),
      "rider submits a rating for the buyer after completion",
    )
    const ratingsView = await api(`/v1/market/orders/${logisticsState.orderId}/ratings`, {
      cookie: buyer.cookie,
    })
    check(
      ratingsView.status === 200 &&
        ratingsView.json?.windowOpen === true &&
        ratingsView.json?.canSubmit === false &&
        Array.isArray(ratingsView.json?.receivedRatings) &&
        ratingsView.json.receivedRatings.some(
          (rating) => rating.id === sellerBuyerRating.json?.id && rating.status === "REVEALED",
        ) &&
        ratingsView.json.receivedRatings.some(
          (rating) => rating.id === riderBuyerRating.json?.id && rating.status === "REVEALED",
        ),
      "double-blind order ratings reveal to the buyer only after both counterparties submit",
    )
    if (sellerBuyerRating.json?.id) {
      const response = await api(`/v1/market/ratings/${sellerBuyerRating.json.id}/response`, {
        method: "POST",
        cookie: buyer.cookie,
        body: { body: "Synthetic buyer response to seller rating." },
      })
      check(
        response.status === 201 && response.json?.ratingId === sellerBuyerRating.json.id,
        "reviewed buyer posts one immutable response to a revealed rating",
      )
    }
    const summary = await api(`/v1/market/ratings/${accounts.seller.accountId}`, {
      cookie: buyer.cookie,
    })
    check(
      summary.status === 200 &&
        summary.json?.asSeller?.ratingCount === 1 &&
        summary.json?.asSeller?.ratingAverage === 5,
      "server-computed seller rating aggregate reflects revealed ratings only",
    )

    const thread = await api("/v1/messaging/threads", {
      method: "POST",
      cookie: buyer.cookie,
      body: { contextType: "order", contextId: logisticsState.orderId },
    })
    requireCheck(
      thread.status === 201 && Boolean(thread.json?.id),
      `buyer opens an order-scoped message thread (${statusSummary(thread)})`,
    )
    logisticsState.threadId = thread.json.id
    const message = await api(`/v1/messaging/threads/${thread.json.id}/messages`, {
      method: "POST",
      cookie: buyer.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { body: "Synthetic staging order message from buyer." },
    })
    check(message.status === 201, "buyer sends an order thread message")
    const reply = await api(`/v1/messaging/threads/${thread.json.id}/messages`, {
      method: "POST",
      cookie: seller.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { body: "Synthetic staging order reply from seller." },
    })
    check(reply.status === 201, "seller replies in the order thread")
    const riderMessage = await api(`/v1/messaging/threads/${thread.json.id}/messages`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { body: "Synthetic staging order message from rider." },
    })
    check(riderMessage.status === 201, "assigned rider participates in the order thread")
    const threadMessages = await api(`/v1/messaging/threads/${thread.json.id}/messages`, {
      cookie: seller.cookie,
    })
    check(
      threadMessages.status === 200 &&
        Array.isArray(threadMessages.json) &&
        threadMessages.json.some((item) => item.id === message.json?.id) &&
        threadMessages.json.some((item) => item.id === reply.json?.id),
      "order participants read the thread messages",
    )
  })

  // --- Full Errand cycle ----------------------------------------------------
  await runSection("Errand cycle", async () => {
    const created = await api("/v1/errands", {
      method: "POST",
      cookie: requester.cookie,
      body: {
        title: `EP04 ${runId} synthetic errand`,
        description: "Synthetic staging E2E errand.",
        pickupAddress: PICKUP_ADDRESS,
        dropoffAddress: DROPOFF_ADDRESS,
        weightKg: "1.500",
      },
    })
    requireCheck(
      created.status === 201 &&
        created.json?.status === "DRAFT" &&
        created.json?.pickupAddress?.city === "Lagos" &&
        created.json?.dropoffAddress?.city === "Lagos",
      `requester creates an errand draft (${statusSummary(created)})`,
    )
    logisticsState.errandId = created.json.id
    run.ids.errandId = created.json.id

    const detail = await api(`/v1/errands/${logisticsState.errandId}`, {
      cookie: requester.cookie,
    })
    check(
      detail.status === 200 &&
        detail.json?.status === "DRAFT" &&
        detail.json?.title === `EP04 ${runId} synthetic errand`,
      "requester reads the errand draft detail",
    )

    const patched = await api(`/v1/errands/${logisticsState.errandId}`, {
      method: "PATCH",
      cookie: requester.cookie,
      body: { description: "Synthetic staging E2E errand updated description." },
    })
    check(
      patched.status === 200 &&
        patched.json?.description === "Synthetic staging E2E errand updated description.",
      "requester updates the errand draft",
    )

    const review = await api(`/v1/errands/${logisticsState.errandId}/review`, {
      cookie: requester.cookie,
    })
    run.geo.errandReview = statusSummary(review)
    if (review.status === 503 && errorCode(review) === "GEO_PROVIDER_UNAVAILABLE") {
      check(
        true,
        "errand review fails closed with 503 GEO_PROVIDER_UNAVAILABLE when geo is unavailable",
      )
      check(
        false,
        "requester reviews the server-computed errand distance, fee and rider payout (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      const blockedSubmit = await api(`/v1/errands/${logisticsState.errandId}/submit`, {
        method: "POST",
        cookie: requester.cookie,
        body: {},
      })
      check(
        blockedSubmit.status === 503 && errorCode(blockedSubmit) === "GEO_PROVIDER_UNAVAILABLE",
        "errand submit fails closed with 503 GEO_PROVIDER_UNAVAILABLE when addresses cannot be geocoded",
      )
      check(
        false,
        "requester submits the errand into the shared pool (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      throw new CheckFailure("errand review blocked by unavailable geo provider")
    }
    requireCheck(
      review.status === 200 &&
        minorUnits(review.json?.distanceKm ?? "0.000") > 0n &&
        minorUnits(review.json?.quotedFeeAmount ?? "0.0000") > 0n &&
        minorUnits(review.json?.quotedRiderPayout ?? "0.0000") > 0n,
      `requester reviews the server-computed errand quote (${statusSummary(review)})`,
    )

    const submitted = await api(`/v1/errands/${logisticsState.errandId}/submit`, {
      method: "POST",
      cookie: requester.cookie,
      body: {},
    })
    run.geo.errandSubmit = statusSummary(submitted)
    if (submitted.status === 503 && errorCode(submitted) === "GEO_PROVIDER_UNAVAILABLE") {
      check(
        true,
        "errand submit fails closed with 503 GEO_PROVIDER_UNAVAILABLE when geo is unavailable",
      )
      check(
        false,
        "requester submits the errand into the shared pool (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      throw new CheckFailure("errand submit blocked by unavailable geo provider")
    }
    requireCheck(
      submitted.status === 200 &&
        submitted.json?.status === "SUBMITTED" &&
        submitted.json?.quotedFeeAmount === review.json.quotedFeeAmount &&
        submitted.json?.quotedRiderPayout === review.json.quotedRiderPayout,
      `requester submits the errand into the shared pool (${statusSummary(submitted)})`,
    )
    logisticsState.submittedErrandId = logisticsState.errandId

    const fundKey = randomUUID()
    const funded = await api(`/v1/errands/${logisticsState.errandId}/fund`, {
      method: "POST",
      cookie: requester.cookie,
      headers: { "Idempotency-Key": fundKey },
      body: {},
    })
    requireCheck(
      funded.status === 201 &&
        funded.json?.status === "funded" &&
        funded.json?.escrowState === "held" &&
        funded.json?.escrowIn === review.json.quotedFeeAmount &&
        funded.json?.held === review.json.quotedFeeAmount,
      `requester funds the errand quote into held escrow (${statusSummary(funded)})`,
    )
    const fundReplay = await api(`/v1/errands/${logisticsState.errandId}/fund`, {
      method: "POST",
      cookie: requester.cookie,
      headers: { "Idempotency-Key": fundKey },
      body: {},
    })
    check(
      fundReplay.status === 201 && fundReplay.json?.id === funded.json.id,
      "errand funding is idempotent and does not double-post",
    )

    const pool = await api("/v1/logistics/request-pool?kind=errand&limit=100", {
      cookie: rider.cookie,
    })
    check(
      pool.status === 200 &&
        Array.isArray(pool.json?.data) &&
        pool.json.data.some(
          (item) => item.kind === "errand" && item.id === logisticsState.errandId,
        ),
      "approved rider sees the submitted errand in the shared request pool",
    )

    const dispatch = await api("/v1/logistics/dispatch", {
      method: "POST",
      cookie: requester.cookie,
      body: { contextType: "errand", contextId: logisticsState.errandId },
    })
    run.geo.errandDispatch = statusSummary(dispatch)
    if (dispatch.status === 503 && errorCode(dispatch) === "GEO_PROVIDER_UNAVAILABLE") {
      check(
        true,
        "errand dispatch broadcast fails closed with 503 GEO_PROVIDER_UNAVAILABLE when geo is unavailable",
      )
      check(
        false,
        "requester broadcasts the submitted errand to an eligible approved rider (blocked: 503 GEO_PROVIDER_UNAVAILABLE)",
      )
      throw new CheckFailure("errand dispatch blocked by geo provider failure")
    }
    requireCheck(
      dispatch.status === 200 &&
        dispatch.json?.rankedCount >= 1 &&
        dispatch.json?.offeredCount >= 1,
      `requester broadcasts the errand to ranked providers (${statusSummary(dispatch)})`,
    )

    const assignments = await api("/v1/logistics/assignments?status=OFFERED&limit=50", {
      cookie: rider.cookie,
    })
    const offer = (
      Array.isArray(assignments.json) ? assignments.json : assignments.json?.data
    )?.find(
      (item) =>
        item.contextType === "errand" &&
        item.contextId === logisticsState.errandId &&
        item.status === "OFFERED",
    )
    requireCheck(
      assignments.status === 200 && Boolean(offer),
      "approved rider sees the errand offer in its assignment list",
    )
    const accepted = await api(`/v1/logistics/assignments/${offer.id}/accept`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {},
    })
    requireCheck(
      accepted.status === 200 && accepted.json?.status === "ACCEPTED",
      `approved rider accepts the errand assignment (${statusSummary(accepted)})`,
    )

    const assignedErrand = await api(`/v1/errands/${logisticsState.errandId}`, {
      cookie: requester.cookie,
    })
    check(
      assignedErrand.status === 200 &&
        assignedErrand.json?.status === "ASSIGNED" &&
        assignedErrand.json?.assignedProviderAccountId === accounts.rider.accountId,
      "errand detail reflects ASSIGNED with the accepting rider",
    )
    const cancelAfterAssign = await api(`/v1/errands/${logisticsState.errandId}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic post-assignment cancellation attempt" },
    })
    check(
      cancelAfterAssign.status === 409 &&
        errorCode(cancelAfterAssign) === "CANCELLATION_NOT_PERMITTED",
      "errand cancellation after provider assignment is refused with CANCELLATION_NOT_PERMITTED",
    )

    const delivery = await api(`/v1/logistics/deliveries/assignment/${offer.id}`, {
      cookie: rider.cookie,
    })
    requireCheck(
      delivery.status === 200 && delivery.json?.status === "ASSIGNED",
      `assigned rider receives the errand delivery (${statusSummary(delivery)})`,
    )
    const deliveryId = delivery.json.id
    const pickedUp = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "PICK_UP" },
    })
    check(
      pickedUp.status === 200 && pickedUp.json?.status === "PICKED_UP",
      "rider marks errand pickup and the delivery moves to PICKED_UP",
    )
    const progressErrand = await api(`/v1/errands/${logisticsState.errandId}/lifecycle`, {
      cookie: requester.cookie,
    })
    check(
      progressErrand.status === 200 && progressErrand.json?.status === "IN_PROGRESS",
      "errand lifecycle reflects IN_PROGRESS after rider pickup",
    )
    const pickupStop = pickedUp.json?.stops?.find((stop) => stop.sequence === 1)
    requireCheck(Boolean(pickupStop?.id), "errand pickup stop is present after pickup")
    await api(`/v1/logistics/deliveries/${deliveryId}/stops/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { stopId: pickupStop.id },
    })
    const transit = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "START_TRANSIT" },
    })
    const arrived = await api(`/v1/logistics/deliveries/${deliveryId}/progress`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { action: "ARRIVE" },
    })
    const dropoffStop = arrived.json?.stops?.find((stop) => stop.sequence === 2)
    requireCheck(
      transit.status === 200 &&
        arrived.status === 200 &&
        arrived.json?.status === "ARRIVED" &&
        Boolean(dropoffStop?.id),
      "rider transits and arrives at errand drop-off",
    )
    await api(`/v1/logistics/deliveries/${deliveryId}/stops/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { stopId: dropoffStop.id },
    })
    const { evidenceId } = await uploadSyntheticProof(
      deliveryId,
      rider.cookie,
      "rider errand proof-of-delivery",
    )
    const codeResponse = await api(`/v1/logistics/deliveries/${deliveryId}/confirmation-code`, {
      cookie: requester.cookie,
    })
    check(
      codeResponse.status === 200 && /^\d{6}$/.test(codeResponse.json?.code ?? ""),
      "requester reads the errand delivery confirmation code",
    )
    const completedDelivery = await api(`/v1/logistics/deliveries/${deliveryId}/complete`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        confirmationCode: codeResponse.json?.code ?? "000000",
        ...(evidenceId ? { evidenceIds: [evidenceId] } : {}),
        note: "Synthetic staging errand proof of delivery.",
      },
    })
    if (completedDelivery.status === 409) {
      check(
        false,
        `rider completes the errand delivery with CLEAN proof (blocked: ${statusSummary(completedDelivery)}; proof scan state is worker-owned)`,
      )
      throw new CheckFailure("errand delivery completion blocked by non-CLEAN proof evidence")
    }
    requireCheck(
      completedDelivery.status === 200 && completedDelivery.json?.status === "DELIVERED",
      `rider completes the errand delivery (${statusSummary(completedDelivery)})`,
    )
    const deliveredErrand = await api(`/v1/errands/${logisticsState.errandId}/lifecycle`, {
      cookie: requester.cookie,
    })
    const autoReleaseMs = Date.parse(deliveredErrand.json?.releaseEligibility?.autoReleaseAt ?? "")
    check(
      deliveredErrand.status === 200 &&
        deliveredErrand.json?.status === "DELIVERED" &&
        Number.isFinite(autoReleaseMs) &&
        autoReleaseMs - Date.now() >= 47 * 60 * 60 * 1000 &&
        autoReleaseMs - Date.now() <= 49 * 60 * 60 * 1000,
      "errand lifecycle shows DELIVERED with the server 48-hour auto-release timestamp",
    )

    const confirmed = await api(`/v1/errands/${logisticsState.errandId}/confirm`, {
      method: "POST",
      cookie: requester.cookie,
      body: {},
    })
    requireCheck(
      confirmed.status === 200 &&
        confirmed.json?.status === "COMPLETED" &&
        Boolean(confirmed.json?.completedAt),
      `requester confirms errand completion (${statusSummary(confirmed)})`,
    )
    const settlement = await api(`/v1/errands/${logisticsState.errandId}/settlement`, {
      cookie: requester.cookie,
    })
    requireCheck(
      settlement.status === 200 &&
        settlement.json?.status === "released" &&
        settlement.json?.escrowIn === review.json.quotedFeeAmount &&
        settlement.json?.released === review.json.quotedFeeAmount &&
        settlement.json?.held === "0.0000" &&
        minorUnits(settlement.json?.sellerPayout ?? "1") === 0n &&
        minorUnits(settlement.json?.riderPayout ?? "0") > 0n &&
        minorUnits(settlement.json?.platformFee ?? "0") > 0n,
      `errand settlement statement shows escrow in, rider payout and platform fee with zero seller leg (${statusSummary(settlement)})`,
    )
    const s = settlement.json
    const errandSplitHolds =
      minorUnits(s.riderPayout) + minorUnits(s.platformFee) === minorUnits(s.buyerPayment) &&
      minorUnits(s.buyerPayment) === minorUnits(s.deliveryFee) &&
      minorUnits(s.riderPayout) + minorUnits(s.platformDeliveryMargin) ===
        minorUnits(s.deliveryFee) &&
      minorUnits(s.platformFee) === minorUnits(s.platformDeliveryMargin)
    check(
      errandSplitHolds,
      "split invariant holds for the errand settlement (buyerPayment = riderPayout + platformFee)",
    )
    run.splitInvariants.push({
      activityId: "errands.request",
      activityRef: logisticsState.errandId,
      settlementId: s.id,
      buyerPayment: s.buyerPayment,
      deliveryFee: s.deliveryFee,
      riderPayout: s.riderPayout,
      platformDeliveryMargin: s.platformDeliveryMargin,
      platformFee: s.platformFee,
      sellerPayout: s.sellerPayout,
      holds: errandSplitHolds,
    })

    const requesterRiderRating = await api(`/v1/errands/${logisticsState.errandId}/ratings`, {
      method: "POST",
      cookie: requester.cookie,
      body: { targetRole: "rider", rating: 5, comment: "Synthetic requester-to-rider rating." },
    })
    const riderRequesterRating = await api(`/v1/errands/${logisticsState.errandId}/ratings`, {
      method: "POST",
      cookie: rider.cookie,
      body: { targetRole: "requester", rating: 5, comment: "Synthetic rider-to-requester rating." },
    })
    const errandRatings = await api(`/v1/errands/${logisticsState.errandId}/ratings`, {
      cookie: requester.cookie,
    })
    check(
      requesterRiderRating.status === 201 &&
        riderRequesterRating.status === 201 &&
        errandRatings.status === 200 &&
        errandRatings.json?.windowOpen === true &&
        errandRatings.json?.receivedRatings?.some(
          (rating) => rating.id === riderRequesterRating.json?.id && rating.status === "REVEALED",
        ),
      "double-blind errand ratings reveal after requester and rider both submit",
    )

    const errandThread = await api("/v1/messaging/threads", {
      method: "POST",
      cookie: requester.cookie,
      body: { contextType: "errand", contextId: logisticsState.errandId },
    })
    requireCheck(
      errandThread.status === 201 && Boolean(errandThread.json?.id),
      `requester opens an errand-scoped message thread (${statusSummary(errandThread)})`,
    )
    logisticsState.errandThreadId = errandThread.json.id
    const errandMessage = await api(`/v1/messaging/threads/${errandThread.json.id}/messages`, {
      method: "POST",
      cookie: requester.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: { body: "Synthetic staging errand thread message from requester." },
    })
    check(errandMessage.status === 201, "requester sends an errand thread message")
    const errandThreadMessages = await api(
      `/v1/messaging/threads/${errandThread.json.id}/messages`,
      {
        cookie: rider.cookie,
      },
    )
    check(
      errandThreadMessages.status === 200 &&
        Array.isArray(errandThreadMessages.json) &&
        errandThreadMessages.json.some((item) => item.id === errandMessage.json?.id),
      "assigned rider reads the errand thread messages",
    )
  })

  // --- Pre-dispatch cancellation and post-dispatch dispute paths ------------
  await runSection("Cancellation and dispute paths", async () => {
    // Draft cancellation without any funding: no ledger movement.
    const draftCancelErrand = await api("/v1/errands", {
      method: "POST",
      cookie: requester.cookie,
      body: {
        title: `EP04 ${runId} draft cancel errand`,
        description: "Synthetic staging E2E cancel-in-draft errand.",
        pickupAddress: PICKUP_ADDRESS,
        dropoffAddress: DROPOFF_ADDRESS,
        weightKg: "1.500",
      },
    })
    requireCheck(
      draftCancelErrand.status === 201 && draftCancelErrand.json?.status === "DRAFT",
      `requester creates a second errand draft for cancellation (${statusSummary(draftCancelErrand)})`,
    )
    const cancelledDraft = await api(`/v1/errands/${draftCancelErrand.json.id}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic pre-submission cancellation" },
    })
    check(
      cancelledDraft.status === 200 &&
        cancelledDraft.json?.status === "CANCELLED" &&
        cancelledDraft.json?.refundRoute === "NOT_REQUIRED",
      "requester cancels an unfunded errand draft with refundRoute NOT_REQUIRED",
    )

    // Funded pre-dispatch cancellation fully through the deployed product API:
    // create a fresh errand, review its server quote, submit, fund and cancel.
    const refundErrand = await api("/v1/errands", {
      method: "POST",
      cookie: requester.cookie,
      body: {
        title: `EP04 ${runId} refresh refund errand`,
        description: "Synthetic staging E2E API-driven pre-dispatch refund errand.",
        pickupAddress: PICKUP_ADDRESS,
        dropoffAddress: DROPOFF_ADDRESS,
        weightKg: "1.500",
      },
    })
    requireCheck(
      refundErrand.status === 201 && Boolean(refundErrand.json?.id),
      `requester creates an errand for API-driven pre-dispatch refund (${statusSummary(refundErrand)})`,
    )
    const refundErrandId = refundErrand.json.id
    const refundReview = await api(`/v1/errands/${refundErrandId}/review`, {
      cookie: requester.cookie,
    })
    requireCheck(
      refundReview.status === 200 &&
        minorUnits(refundReview.json?.quotedFeeAmount ?? "0") > 0n &&
        minorUnits(refundReview.json?.quotedRiderPayout ?? "0") > 0n,
      `requester reviews the API-created refund errand quote (${statusSummary(refundReview)})`,
    )
    const refundSubmit = await api(`/v1/errands/${refundErrandId}/submit`, {
      method: "POST",
      cookie: requester.cookie,
      body: {},
    })
    requireCheck(
      refundSubmit.status === 200 &&
        refundSubmit.json?.status === "SUBMITTED" &&
        refundSubmit.json?.quotedFeeAmount === refundReview.json.quotedFeeAmount,
      `requester submits the API-created refund errand (${statusSummary(refundSubmit)})`,
    )
    const expectedRefundFee = refundReview.json.quotedFeeAmount
    const balanceBefore = await api("/v1/wallet/balance", { cookie: requester.cookie })
    const availableBefore = balanceBefore.json?.find((entry) => entry.currency === "NGN")?.available
    requireCheck(
      balanceBefore.status === 200 && typeof availableBefore === "string",
      `requester reads wallet balance before cancellation (${statusSummary(balanceBefore)})`,
    )
    const refundFunded = await api(`/v1/errands/${refundErrandId}/fund`, {
      method: "POST",
      cookie: requester.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {},
    })
    requireCheck(
      refundFunded.status === 201 &&
        refundFunded.json?.status === "funded" &&
        refundFunded.json?.escrowState === "held" &&
        refundFunded.json?.escrowIn === expectedRefundFee &&
        refundFunded.json?.held === expectedRefundFee &&
        refundFunded.json?.released === "0.0000",
      `requester funds the API-created pre-dispatch errand into held escrow (${statusSummary(refundFunded)})`,
    )
    const fee = refundFunded.json.escrowIn
    const balanceWhileHeld = await api("/v1/wallet/balance", { cookie: requester.cookie })
    const availableWhileHeld = balanceWhileHeld.json?.find(
      (entry) => entry.currency === "NGN",
    )?.available
    check(
      balanceWhileHeld.status === 200 &&
        minorUnits(availableWhileHeld ?? "0") === minorUnits(availableBefore) - minorUnits(fee),
      "funding reduces requester available wallet balance by the held amount",
    )
    const cancelled = await api(`/v1/errands/${refundErrandId}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic pre-dispatch cancellation with full refund" },
    })
    check(
      cancelled.status === 200 &&
        cancelled.json?.status === "CANCELLED" &&
        cancelled.json?.refundRoute === "FULL_REFUND",
      "requester cancels the funded errand before dispatch with FULL_REFUND route",
    )
    const refundSettlement = await api(`/v1/errands/${refundErrandId}/settlement`, {
      cookie: requester.cookie,
    })
    check(
      refundSettlement.status === 200 &&
        refundSettlement.json?.status === "refunded" &&
        refundSettlement.json?.escrowState === "cancelled" &&
        refundSettlement.json?.escrowIn === fee &&
        refundSettlement.json?.refunded === fee &&
        refundSettlement.json?.held === "0.0000" &&
        refundSettlement.json?.released === "0.0000" &&
        refundSettlement.json?.sellerPayout === "0.0000" &&
        refundSettlement.json?.riderPayout === "0.0000" &&
        refundSettlement.json?.platformFee === "0.0000",
      `pre-dispatch cancellation settlement is refunded with zero payee/platform legs (${statusSummary(refundSettlement)})`,
    )
    const balanceAfter = await api("/v1/wallet/balance", { cookie: requester.cookie })
    const availableAfter = balanceAfter.json?.find((entry) => entry.currency === "NGN")?.available
    check(
      balanceAfter.status === 200 && availableAfter === availableBefore,
      "pre-dispatch refund returns the requester wallet balance to its pre-funding figure",
    )
    const refundLedger = refundSettlement.json
      ? {
          settlementId: refundSettlement.json.id,
          escrowIn: refundSettlement.json.escrowIn,
          refunded: refundSettlement.json.refunded,
          held: refundSettlement.json.held,
          released: refundSettlement.json.released,
          balanceBefore: availableBefore,
          balanceWhileHeld: availableWhileHeld,
          balanceAfter: availableAfter,
        }
      : null
    run.refundEvidence = refundLedger
    const cancelReplay = await api(`/v1/errands/${refundErrandId}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic pre-dispatch cancellation replay" },
    })
    check(
      cancelReplay.status === 200 && cancelReplay.json?.status === "CANCELLED",
      "pre-dispatch cancellation replay is idempotent",
    )
    const refundSettlementReplay = await api(`/v1/errands/${refundErrandId}/settlement`, {
      cookie: requester.cookie,
    })
    check(
      refundSettlementReplay.status === 200 &&
        refundSettlementReplay.json?.id === refundSettlement.json?.id &&
        refundSettlementReplay.json?.refunded === fee &&
        refundSettlementReplay.json?.held === "0.0000",
      "refund replay does not double-post a second refund entry",
    )

    // Post-assignment cancellation is refused and routes to the dispute flow.
    // Create, review, submit, fund, dispatch and accept a fresh errand entirely
    // through the deployed API before opening the dispute.
    const disputeErrandCreate = await api("/v1/errands", {
      method: "POST",
      cookie: requester.cookie,
      body: {
        title: `EP04 ${runId} refresh dispute errand`,
        description: "Synthetic staging E2E API-driven post-assignment dispute errand.",
        pickupAddress: PICKUP_ADDRESS,
        dropoffAddress: DROPOFF_ADDRESS,
        weightKg: "1.500",
      },
    })
    requireCheck(
      disputeErrandCreate.status === 201 && Boolean(disputeErrandCreate.json?.id),
      `requester creates an errand for API-driven post-assignment dispute (${statusSummary(disputeErrandCreate)})`,
    )
    const disputeErrandId = disputeErrandCreate.json.id
    const disputeReview = await api(`/v1/errands/${disputeErrandId}/review`, {
      cookie: requester.cookie,
    })
    requireCheck(
      disputeReview.status === 200 && minorUnits(disputeReview.json?.quotedFeeAmount ?? "0") > 0n,
      `requester reviews the API-created dispute errand quote (${statusSummary(disputeReview)})`,
    )
    const disputeSubmit = await api(`/v1/errands/${disputeErrandId}/submit`, {
      method: "POST",
      cookie: requester.cookie,
      body: {},
    })
    requireCheck(
      disputeSubmit.status === 200 &&
        disputeSubmit.json?.status === "SUBMITTED" &&
        disputeSubmit.json?.quotedFeeAmount === disputeReview.json.quotedFeeAmount,
      `requester submits the API-created dispute errand (${statusSummary(disputeSubmit)})`,
    )
    const disputeFunding = await api(`/v1/errands/${disputeErrandId}/fund`, {
      method: "POST",
      cookie: requester.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {},
    })
    requireCheck(
      disputeFunding.status === 201 &&
        disputeFunding.json?.status === "funded" &&
        disputeFunding.json?.escrowState === "held" &&
        disputeFunding.json?.escrowIn === disputeReview.json.quotedFeeAmount &&
        disputeFunding.json?.held === disputeReview.json.quotedFeeAmount,
      `requester funds the API-created dispute errand into held escrow (${statusSummary(disputeFunding)})`,
    )
    const disputeDispatch = await api("/v1/logistics/dispatch", {
      method: "POST",
      cookie: requester.cookie,
      body: { contextType: "errand", contextId: disputeErrandId },
    })
    requireCheck(
      disputeDispatch.status === 200 &&
        disputeDispatch.json?.rankedCount >= 1 &&
        disputeDispatch.json?.offeredCount >= 1,
      `requester broadcasts the API-created dispute errand (${statusSummary(disputeDispatch)})`,
    )
    const disputeAssignments = await api("/v1/logistics/assignments?status=OFFERED&limit=50", {
      cookie: rider.cookie,
    })
    const disputeOffer = (
      Array.isArray(disputeAssignments.json)
        ? disputeAssignments.json
        : disputeAssignments.json?.data
    )?.find(
      (item) =>
        item.contextType === "errand" &&
        item.contextId === disputeErrandId &&
        item.status === "OFFERED",
    )
    requireCheck(
      disputeAssignments.status === 200 && Boolean(disputeOffer),
      "approved rider sees the API-created dispute errand offer",
    )
    const disputeAccept = await api(`/v1/logistics/assignments/${disputeOffer.id}/accept`, {
      method: "POST",
      cookie: rider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {},
    })
    requireCheck(
      disputeAccept.status === 200 &&
        disputeAccept.json?.status === "ACCEPTED" &&
        disputeAccept.json?.providerAccountId === accounts.rider.accountId,
      `approved rider accepts the API-created dispute errand assignment (${statusSummary(disputeAccept)})`,
    )
    const disputedFee = disputeFunding.json.escrowIn
    const cancelAfterAssign = await api(`/v1/errands/${disputeErrandId}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic post-assignment cancellation attempt" },
    })
    check(
      cancelAfterAssign.status === 409 &&
        errorCode(cancelAfterAssign) === "CANCELLATION_NOT_PERMITTED",
      "post-assignment cancellation is refused with CANCELLATION_NOT_PERMITTED (routes to dispute)",
    )
    const dispute = await api(`/v1/errands/${disputeErrandId}/disputes`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic staging dispute after provider assignment." },
    })
    requireCheck(
      dispute.status === 201 &&
        dispute.json?.status === "OPENED" &&
        dispute.json?.activityId === "errands.request" &&
        dispute.json?.activityRef === disputeErrandId &&
        dispute.json?.disputedAmount === disputedFee &&
        Boolean(dispute.json?.id),
      `requester opens the post-assignment errand dispute (${statusSummary(dispute)})`,
    )
    logisticsState.disputeId = dispute.json.id
    run.ids.disputeId = dispute.json.id
    const errandAfterDispute = await api(`/v1/errands/${disputeErrandId}`, {
      cookie: requester.cookie,
    })
    check(
      errandAfterDispute.status === 200 && errandAfterDispute.json?.status === "DISPUTED",
      "errand status moves to DISPUTED when the dispute opens",
    )
    const settlementAfterDispute = await api(`/v1/errands/${disputeErrandId}/settlement`, {
      cookie: requester.cookie,
    })
    check(
      settlementAfterDispute.status === 200 &&
        settlementAfterDispute.json?.status === "funded" &&
        settlementAfterDispute.json?.escrowState === "disputed" &&
        settlementAfterDispute.json?.held === disputedFee &&
        settlementAfterDispute.json?.released === "0.0000" &&
        settlementAfterDispute.json?.refunded === "0.0000",
      `open dispute marks the escrow disputed and keeps funds held (${statusSummary(settlementAfterDispute)})`,
    )
    const confirmWhileDisputed = await api(`/v1/errands/${disputeErrandId}/confirm`, {
      method: "POST",
      cookie: requester.cookie,
      body: {},
    })
    check(
      confirmWhileDisputed.status === 409 &&
        errorCode(confirmWhileDisputed) === "RELEASE_NOT_PERMITTED",
      "requester confirmation cannot release a disputed escrow (409 RELEASE_NOT_PERMITTED)",
    )
    const cancelWhileDisputed = await api(`/v1/errands/${disputeErrandId}/cancel`, {
      method: "POST",
      cookie: requester.cookie,
      body: { reason: "Synthetic cancellation after dispute opened" },
    })
    check(
      cancelWhileDisputed.status === 409 &&
        errorCode(cancelWhileDisputed) === "CANCELLATION_NOT_PERMITTED",
      "errand cancellation stays refused while disputed",
    )
    const settlementStillHeld = await api(`/v1/errands/${disputeErrandId}/settlement`, {
      cookie: requester.cookie,
    })
    check(
      settlementStillHeld.status === 200 &&
        settlementStillHeld.json?.status === "funded" &&
        settlementStillHeld.json?.escrowState === "disputed" &&
        settlementStillHeld.json?.held === disputedFee &&
        settlementStillHeld.json?.released === "0.0000" &&
        settlementStillHeld.json?.refunded === "0.0000",
      "dispute path leaves the settlement held and disputed with no duplicate release or refund",
    )
    run.disputeEvidence = settlementStillHeld.json
      ? {
          settlementId: settlementStillHeld.json.id,
          activityId: settlementStillHeld.json.activityId,
          activityRef: settlementStillHeld.json.activityRef,
          status: settlementStillHeld.json.status,
          escrowState: settlementStillHeld.json.escrowState,
          buyerPayment: settlementStillHeld.json.buyerPayment,
          escrowIn: settlementStillHeld.json.escrowIn,
          held: settlementStillHeld.json.held,
          released: settlementStillHeld.json.released,
          refunded: settlementStillHeld.json.refunded,
          disputeId: dispute.json.id,
          disputeReference: dispute.json.reference,
        }
      : null
    const disputeList = await api(`/v1/errands/${disputeErrandId}/disputes`, {
      cookie: requester.cookie,
    })
    check(
      disputeList.status === 200 &&
        Array.isArray(disputeList.json) &&
        disputeList.json.some((item) => item.id === dispute.json.id),
      "requester lists the open errand dispute",
    )
    const riderDisputeList = await api(`/v1/errands/${disputeErrandId}/disputes`, {
      cookie: rider.cookie,
    })
    check(
      riderDisputeList.status === 200 &&
        Array.isArray(riderDisputeList.json) &&
        riderDisputeList.json.some((item) => item.id === dispute.json.id),
      "assigned rider lists the open errand dispute as a party",
    )
    const outsiderDispute = await api(`/v1/disputes/${dispute.json.id}`, {
      cookie: outsider.cookie,
    })
    check(outsiderDispute.status === 404, "non-party cannot read the errand dispute")
    const outsiderDisputeList = await api(`/v1/errands/${disputeErrandId}/disputes`, {
      cookie: outsider.cookie,
    })
    check(
      outsiderDisputeList.status === 404 ||
        (outsiderDisputeList.status === 200 &&
          Array.isArray(outsiderDisputeList.json) &&
          outsiderDisputeList.json.length === 0),
      "non-party cannot list another requester's errand disputes",
    )
    const evidenceUpload = await api(`/v1/disputes/${dispute.json.id}/evidence`, {
      method: "POST",
      cookie: requester.cookie,
      body: { contentType: "image/jpeg", sizeBytes: 2048, sha256: "e".repeat(64) },
    })
    check(
      evidenceUpload.status === 201 &&
        Boolean(evidenceUpload.json?.evidenceId ?? evidenceUpload.json?.id),
      `dispute party begins private evidence upload (${statusSummary(evidenceUpload)})`,
    )
    const evidenceList = await api(`/v1/disputes/${dispute.json.id}/evidence`, {
      cookie: requester.cookie,
    })
    const outsiderEvidenceList = await api(`/v1/disputes/${dispute.json.id}/evidence`, {
      cookie: outsider.cookie,
    })
    check(
      evidenceList.status === 200 && outsiderEvidenceList.status === 404,
      "dispute evidence metadata is party-only",
    )
    note(
      "dual-control dispute outcome request/decision stays on the control portal (control host session not available to this app-stage runner); open dispute, locked escrow and party-only evidence are proven above",
    )
    recordLimitation(
      "Dual-control dispute resolution (control-host operator approvals) was not exercised by the app-audience staging runner; it is covered by repository integration/API/DB tests and requires control-host credentials.",
    )
  })

  // --- Deny branches --------------------------------------------------------
  await runSection("Deny branches", async () => {
    // Unapproved seller cannot publish or earn. The unapproved store, product
    // and paid order fixture were inserted directly by the audited staging
    // seed because the unapproved seller cannot legitimately publish or receive
    // an order; the deny assertions below call the deployed API gates.
    const unapprovedStoreRead = await api("/v1/market/stores/mine", {
      cookie: unapprovedSeller.cookie,
    })
    const unapprovedStoreId = unapprovedStoreRead.json?.id ?? null
    check(
      unapprovedStoreRead.status === 200 && unapprovedStoreId === seed.fixtures?.unapprovedStoreId,
      "unapproved seller owns the seeded storefront fixture",
    )
    const unapprovedProduct = await api("/v1/market/products", {
      method: "POST",
      cookie: unapprovedSeller.cookie,
      body: {
        title: `EP04 ${runId} unapproved product`,
        description: "Synthetic unapproved seller product.",
        categoryId: seed.taxonomy.categoryId,
        priceAmount: "500.0000",
        currency: "NGN",
        weightKg: "1.000",
      },
    })
    check(
      unapprovedProduct.status === 201 && unapprovedProduct.json?.status === "DRAFT",
      "unapproved seller may hold a private product draft",
    )
    if (unapprovedProduct.status === 201 && unapprovedProduct.json?.id) {
      const publish = await api(`/v1/market/products/${unapprovedProduct.json.id}/publish`, {
        method: "POST",
        cookie: unapprovedSeller.cookie,
      })
      check(
        publish.status === 403 && errorCode(publish) === "VERIFICATION_REQUIRED",
        "unapproved seller cannot publish a product (403 VERIFICATION_REQUIRED)",
      )
      const adjust = await api(
        `/v1/market/products/${unapprovedProduct.json.id}/inventory/adjust`,
        {
          method: "POST",
          cookie: unapprovedSeller.cookie,
          body: { quantityDelta: 5, reason: "STOCK_RECEIVED" },
        },
      )
      check(
        adjust.status === 403 && errorCode(adjust) === "VERIFICATION_REQUIRED",
        "unapproved seller cannot manage inventory (403 VERIFICATION_REQUIRED)",
      )
      const unapprovedPublishError = errorCode(publish)
      const unapprovedAdjustError = errorCode(adjust)
      run.deny.unapprovedSeller = {
        storeStatus: unapprovedStoreRead.status,
        storeId: unapprovedStoreId,
        publish: unapprovedPublishError,
        inventoryAdjust: unapprovedAdjustError,
      }
    }
    const unapprovedSellerOrders = await api("/v1/market/seller/orders?limit=10", {
      cookie: unapprovedSeller.cookie,
    })
    check(
      unapprovedSellerOrders.status === 403 &&
        errorCode(unapprovedSellerOrders) === "VERIFICATION_REQUIRED",
      "unapproved seller cannot list incoming orders (403 VERIFICATION_REQUIRED)",
    )
    requireCheck(
      Boolean(seed.fixtures?.unapprovedSellerOrderId),
      "seeded paid order fixture exists for the unapproved seller fulfil denial",
    )
    const unapprovedAccept = await api(
      `/v1/market/seller/orders/${seed.fixtures.unapprovedSellerOrderId}/accept`,
      { method: "POST", cookie: unapprovedSeller.cookie, body: {} },
    )
    check(
      unapprovedAccept.status === 403 && errorCode(unapprovedAccept) === "VERIFICATION_REQUIRED",
      "unapproved seller cannot accept/fulfil the seeded paid order (403 VERIFICATION_REQUIRED)",
    )
    run.deny.unapprovedSeller.accept = statusSummary(unapprovedAccept)

    // Unapproved rider cannot see or accept dispatch or earn.
    const unapprovedPool = await api("/v1/logistics/request-pool", {
      cookie: unapprovedRider.cookie,
    })
    check(
      unapprovedPool.status === 403 && errorCode(unapprovedPool) === "VERIFICATION_REQUIRED",
      "unapproved rider cannot browse the shared request pool (403 VERIFICATION_REQUIRED)",
    )
    const unapprovedAssignments = await api("/v1/logistics/assignments", {
      cookie: unapprovedRider.cookie,
    })
    check(
      unapprovedAssignments.status === 403 &&
        errorCode(unapprovedAssignments) === "VERIFICATION_REQUIRED",
      "unapproved rider cannot list dispatch assignments (403 VERIFICATION_REQUIRED)",
    )
    requireCheck(
      Boolean(seed.fixtures?.unapprovedRiderAssignmentId),
      "seeded offered assignment fixture exists for the unapproved rider accept denial",
    )
    const unapprovedAcceptAssignment = await api(
      `/v1/logistics/assignments/${seed.fixtures.unapprovedRiderAssignmentId}/accept`,
      {
        method: "POST",
        cookie: unapprovedRider.cookie,
        headers: { "Idempotency-Key": randomUUID() },
        body: {},
      },
    )
    check(
      unapprovedAcceptAssignment.status === 403 &&
        errorCode(unapprovedAcceptAssignment) === "VERIFICATION_REQUIRED",
      "unapproved rider cannot accept the seeded dispatch offer (403 VERIFICATION_REQUIRED)",
    )
    const unapprovedRiderEligibility = await api("/v1/logistics/earnings/withdrawal-eligibility", {
      cookie: unapprovedRider.cookie,
    })
    check(
      unapprovedRiderEligibility.status === 200 &&
        unapprovedRiderEligibility.json?.eligible === false &&
        unapprovedRiderEligibility.json?.laneApproved === false &&
        unapprovedRiderEligibility.json?.reasons?.includes("LANE_NOT_APPROVED"),
      "unapproved rider withdrawal eligibility is refused with LANE_NOT_APPROVED",
    )
    const unapprovedRiderWithdraw = await api("/v1/logistics/earnings/withdrawals", {
      method: "POST",
      cookie: unapprovedRider.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        payoutAccountId: seed.payoutAccounts.unapprovedRider,
        amount: "50.0000",
        currency: "NGN",
      },
    })
    check(
      unapprovedRiderWithdraw.status === 403 &&
        errorCode(unapprovedRiderWithdraw) === "PAYEE_NOT_ELIGIBLE",
      `unapproved rider cannot withdraw earnings (403 ${errorCode(unapprovedRiderWithdraw)})`,
    )
    run.deny.unapprovedRider = {
      pool: errorCode(unapprovedPool),
      assignments: errorCode(unapprovedAssignments),
      accept: statusSummary(unapprovedAcceptAssignment),
      eligibilityReason: unapprovedRiderEligibility.json?.reasons ?? [],
      withdraw: errorCode(unapprovedRiderWithdraw),
    }

    // tier_0 payee cannot receive earnings or withdraw.
    const tier0Eligibility = await api("/v1/market/earnings/withdrawal-eligibility", {
      cookie: tier0seller.cookie,
    })
    check(
      tier0Eligibility.status === 200 &&
        tier0Eligibility.json?.eligible === false &&
        tier0Eligibility.json?.tier === "tier_0" &&
        tier0Eligibility.json?.reasons?.includes("KYC_REQUIRED"),
      "tier_0 seller withdrawal eligibility is refused with KYC_REQUIRED",
    )
    const tier0Withdraw = await api("/v1/market/earnings/withdrawals", {
      method: "POST",
      cookie: tier0seller.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        payoutAccountId: seed.payoutAccounts.tier0seller,
        amount: "50.0000",
        currency: "NGN",
      },
    })
    check(
      tier0Withdraw.status === 403 && errorCode(tier0Withdraw) === "KYC_REQUIRED",
      "tier_0 seller cannot withdraw earnings (403 KYC_REQUIRED)",
    )
    const unapprovedSellerEligibility = await api("/v1/market/earnings/withdrawal-eligibility", {
      cookie: unapprovedSeller.cookie,
    })
    check(
      unapprovedSellerEligibility.status === 200 &&
        unapprovedSellerEligibility.json?.eligible === false &&
        unapprovedSellerEligibility.json?.laneApproved === false &&
        unapprovedSellerEligibility.json?.reasons?.includes("LANE_NOT_APPROVED"),
      "unapproved seller withdrawal eligibility is refused with LANE_NOT_APPROVED",
    )
    const unapprovedSellerWithdraw = await api("/v1/market/earnings/withdrawals", {
      method: "POST",
      cookie: unapprovedSeller.cookie,
      headers: { "Idempotency-Key": randomUUID() },
      body: {
        payoutAccountId: seed.payoutAccounts.unapprovedSeller,
        amount: "50.0000",
        currency: "NGN",
      },
    })
    check(
      unapprovedSellerWithdraw.status === 403 &&
        errorCode(unapprovedSellerWithdraw) === "PAYEE_NOT_ELIGIBLE",
      "unapproved seller cannot withdraw earnings (403 PAYEE_NOT_ELIGIBLE)",
    )
    run.deny.unapprovedPayee = {
      tier0Eligibility: tier0Eligibility.json?.reasons ?? [],
      tier0Withdraw: errorCode(tier0Withdraw),
      unapprovedSellerEligibility: unapprovedSellerEligibility.json?.reasons ?? [],
      unapprovedSellerWithdraw: errorCode(unapprovedSellerWithdraw),
    }

    // Non-party read denials.
    const nonPartyChecks = []
    if (logisticsState.storeId) {
      nonPartyChecks.push([
        "store",
        `/v1/market/stores/${logisticsState.storeId}`,
        "non-party cannot read another seller's store",
      ])
      const publicStore = await api(`/v1/market/catalogue/stores/${logisticsState.storeId}`, {
        cookie: outsider.cookie,
      })
      const publicStoreKeys = Object.keys(publicStore.json ?? {}).sort()
      check(
        publicStore.status === 200 &&
          publicStoreKeys.every((key) =>
            ["id", "name", "description", "categoryId"].includes(key),
          ) &&
          !("pickupAddress" in (publicStore.json ?? {})) &&
          !("ownerAccountId" in (publicStore.json ?? {})) &&
          !("businessId" in (publicStore.json ?? {})),
        "public storefront projection is readable without pickup/private owner fields",
      )
      run.deny.storeCatalogue = publicStore.status
    }
    if (logisticsState.productId) {
      nonPartyChecks.push([
        "product",
        `/v1/market/products/${logisticsState.productId}`,
        "non-party cannot read seller product management detail",
      ])
    }
    if (logisticsState.errandId) {
      nonPartyChecks.push(
        [
          "errand",
          `/v1/errands/${logisticsState.errandId}`,
          "non-party cannot read another requester's errand",
        ],
        [
          "errandEvents",
          `/v1/errands/${logisticsState.errandId}/events`,
          "non-party cannot read errand events",
        ],
        [
          "errandReview",
          `/v1/errands/${logisticsState.errandId}/review`,
          "non-party cannot review another requester's errand",
        ],
        [
          "errandLifecycle",
          `/v1/errands/${logisticsState.errandId}/lifecycle`,
          "non-party cannot read errand lifecycle",
        ],
        [
          "errandSettlement",
          `/v1/errands/${logisticsState.errandId}/settlement`,
          "non-party cannot read errand settlement",
        ],
        [
          "errandDisputes",
          `/v1/errands/${logisticsState.errandId}/disputes`,
          "non-party cannot list errand disputes",
        ],
        [
          "errandRatings",
          `/v1/errands/${logisticsState.errandId}/ratings`,
          "non-party cannot read errand ratings",
        ],
      )
      requireCheck(
        Boolean(logisticsState.errandThreadId),
        "errand message thread exists before non-party message deny checks",
      )
      nonPartyChecks.push([
        "errandMessages",
        `/v1/messaging/threads/${logisticsState.errandThreadId}/messages`,
        "non-party cannot read an existing errand message thread",
      ])
    }
    if (logisticsState.orderId) {
      nonPartyChecks.push(
        [
          "order",
          `/v1/market/orders/${logisticsState.orderId}`,
          "non-party cannot read another buyer's order",
        ],
        [
          "orderEvents",
          `/v1/market/orders/${logisticsState.orderId}/events`,
          "non-party cannot read order events",
        ],
        [
          "orderSettlement",
          `/v1/market/orders/${logisticsState.orderId}/settlement`,
          "non-party cannot read order settlement",
        ],
        [
          "sellerOrder",
          `/v1/market/seller/orders/${logisticsState.orderId}`,
          "non-party cannot read seller order detail",
        ],
        [
          "sellerInvoice",
          `/v1/market/seller/orders/${logisticsState.orderId}/invoice`,
          "non-party cannot read seller invoice",
        ],
        [
          "orderDisputes",
          `/v1/market/orders/${logisticsState.orderId}/disputes`,
          "non-party cannot list order disputes",
        ],
        [
          "orderRatings",
          `/v1/market/orders/${logisticsState.orderId}/ratings`,
          "non-party cannot read order ratings",
        ],
      )
      requireCheck(
        Boolean(logisticsState.threadId),
        "order message thread exists before non-party message deny checks",
      )
      nonPartyChecks.push([
        "orderMessages",
        `/v1/messaging/threads/${logisticsState.threadId}/messages`,
        "non-party cannot read an existing order message thread",
      ])
    }
    if (logisticsState.assignmentId) {
      nonPartyChecks.push([
        "assignment",
        `/v1/logistics/assignments/${logisticsState.assignmentId}`,
        "non-party cannot read a dispatch assignment",
      ])
    }
    if (logisticsState.deliveryId) {
      nonPartyChecks.push(
        [
          "delivery",
          `/v1/logistics/deliveries/${logisticsState.deliveryId}`,
          "non-party cannot read a delivery",
        ],
        [
          "deliveryEvents",
          `/v1/logistics/deliveries/${logisticsState.deliveryId}/events`,
          "non-party cannot read delivery events",
        ],
        [
          "confirmationCode",
          `/v1/logistics/deliveries/${logisticsState.deliveryId}/confirmation-code`,
          "non-party cannot read a delivery confirmation code",
        ],
        [
          "proofOfDelivery",
          `/v1/logistics/deliveries/${logisticsState.deliveryId}/proof-of-delivery`,
          "non-party cannot read proof of delivery",
        ],
      )
    }
    if (logisticsState.disputeId) {
      nonPartyChecks.push([
        "dispute",
        `/v1/disputes/${logisticsState.disputeId}`,
        "non-party cannot read a commerce dispute",
      ])
    }
    requireCheck(
      Boolean(logisticsState.errandId),
      "errand exists before non-party thread deny check",
    )
    const outsiderThread = await api("/v1/messaging/threads", {
      method: "POST",
      cookie: outsider.cookie,
      body: { contextType: "errand", contextId: logisticsState.errandId },
    })
    check(
      outsiderThread.status === 404,
      "non-party cannot open a thread on another requester's errand",
    )
    for (const [key, pathname, message, expected = 404] of nonPartyChecks) {
      const response = await api(pathname, { cookie: outsider.cookie })
      check(response.status === expected, message)
      run.deny[key] = response.status
    }
    for (const [key, threadId] of [
      ["orderMessagePost", logisticsState.threadId],
      ["errandMessagePost", logisticsState.errandThreadId],
    ]) {
      if (!threadId) continue
      const deniedPost = await api(`/v1/messaging/threads/${threadId}/messages`, {
        method: "POST",
        cookie: outsider.cookie,
        headers: { "Idempotency-Key": randomUUID() },
        body: { body: "Synthetic non-party message attempt." },
      })
      check(
        deniedPost.status === 404,
        `non-party cannot post to an existing ${key === "orderMessagePost" ? "order" : "errand"} message thread`,
      )
      run.deny[key] = deniedPost.status
    }

    // Client authority and forged field rejection.
    const forged = []
    if (logisticsState.productId) {
      forged.push(
        [
          "cartItemPrice",
          "/v1/market/cart/items",
          { productId: logisticsState.productId, quantity: 1, unitPriceAmount: "1.0000" },
          buyer.cookie,
          "VALIDATION_FAILED",
        ],
        [
          "productStatus",
          `/v1/market/products/${logisticsState.productId}`,
          { status: "PUBLISHED", sellerAccountId: seed.taxonomy.categoryId },
          seller.cookie,
          "VALIDATION_FAILED",
          "PATCH",
        ],
      )
      // Seller lacks Buy activity unless activated; activate then retry.
      const sellerBuyActivation = await activate(
        seller.cookie,
        "market.buy",
        "seller activates Buy for self-dealing probe",
      )
      const ownCartAfter = await api("/v1/market/cart/items", {
        method: "POST",
        cookie: seller.cookie,
        body: { productId: logisticsState.productId, quantity: 1 },
      })
      check(
        sellerBuyActivation.status === 200 &&
          ownCartAfter.status === 403 &&
          errorCode(ownCartAfter) === "SELF_DEALING_FORBIDDEN",
        "seller cannot add its own product to its cart (403 SELF_DEALING_FORBIDDEN)",
      )
      run.deny.selfDealing = {
        ownProductCart: errorCode(ownCartAfter),
        seededDatabaseSelfAssignmentRejected: seed.fixtures?.selfAssignmentRejected === true,
      }
      check(
        seed.fixtures?.selfAssignmentRejected === true,
        "seed fixture recorded database rejection of a self-assignment dispatch offer (provider = requester)",
      )
    }
    forged.push(
      [
        "catalogueRank",
        "/v1/market/catalogue/products?rank=boost&score=100&weight=10",
        null,
        buyer.cookie,
        "VALIDATION_FAILED",
        "GET",
      ],
      [
        "checkoutAuthority",
        "/v1/market/cart/checkout",
        { deliveryAddress: ORDER_ADDRESS, deliveryFee: "0.0000", distanceKm: "1.000" },
        buyer.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "placeOrderAuthority",
        "/v1/market/orders",
        { deliveryAddress: ORDER_ADDRESS, buyerPayment: "1.0000", feeBps: 0 },
        buyer.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "errandCreateAuthority",
        "/v1/errands",
        {
          title: "EP04 forged errand",
          description: "Synthetic forged field request.",
          pickupAddress: PICKUP_ADDRESS,
          dropoffAddress: DROPOFF_ADDRESS,
          weightKg: "1.500",
          quotedFeeAmount: "1.0000",
          status: "COMPLETED",
        },
        requester.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "providerProfileAuthority",
        "/v1/logistics/provider/profile",
        {
          displayName: "EP04 Forged Rider",
          serviceAreaText: "Lagos",
          transportType: "MOTORCYCLE",
          availability: "AVAILABLE",
          active: false,
          verified: true,
          kycTier: "tier_3",
        },
        rider.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "dispatchAuthority",
        "/v1/logistics/dispatch",
        {
          contextType: "order",
          contextId: randomUUID(),
          radiusMetres: 1000000,
          providerAccountId: accounts.rider.accountId,
        },
        buyer.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "assignmentAcceptAuthority",
        `/v1/logistics/assignments/${randomUUID()}/accept`,
        { providerAccountId: accounts.rider.accountId, status: "ACCEPTED" },
        rider.cookie,
        "VALIDATION_FAILED",
        "POST",
        true,
      ],
      [
        "sellerWithdrawAuthority",
        "/v1/market/earnings/withdrawals",
        {
          payoutAccountId: seed.payoutAccounts.seller,
          amount: "10.0000",
          currency: "NGN",
          split: "ZERO_FEE",
        },
        seller.cookie,
        "VALIDATION_FAILED",
        "POST",
        true,
      ],
      [
        "errandCancelAuthority",
        `/v1/errands/${logisticsState.errandId ?? randomUUID()}/cancel`,
        { reason: "Synthetic forged cancel", refundAmount: "1000.0000" },
        requester.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "ratingAuthority",
        `/v1/market/orders/${logisticsState.orderId ?? randomUUID()}/ratings`,
        { targetRole: "seller", rating: 5, targetAccountId: accounts.outsider.accountId },
        buyer.cookie,
        "VALIDATION_FAILED",
      ],
      [
        "disputeAuthority",
        `/v1/market/orders/${logisticsState.orderId ?? randomUUID()}/disputes`,
        { reason: "Synthetic forged dispute", outcome: "FULL_REFUND" },
        buyer.cookie,
        "VALIDATION_FAILED",
      ],
    )
    if (logisticsState.errandId) {
      forged.push([
        "errandSubmitAuthority",
        `/v1/errands/${logisticsState.errandId}/submit`,
        { quotedFeeAmount: "1.0000", distanceKm: "0.100" },
        requester.cookie,
        "VALIDATION_FAILED",
      ])
    }
    if (logisticsState.orderId) {
      forged.push([
        "orderCancelAuthority",
        `/v1/market/orders/${logisticsState.orderId}/cancel`,
        { reason: "Synthetic forged cancel", refundAmount: "1.0000" },
        buyer.cookie,
        "VALIDATION_FAILED",
      ])
    }
    for (const [
      key,
      pathname,
      body,
      cookie,
      expectedCode,
      method = "POST",
      idempotency = false,
    ] of forged) {
      const response = await api(pathname, {
        method,
        cookie,
        ...(body === null ? {} : { body }),
        headers: {
          ...(method !== "GET" ? { "Idempotency-Key": randomUUID() } : {}),
          ...(idempotency ? { "If-Match": '"0"' } : {}),
        },
      })
      check(
        response.status === 400 && errorCode(response) === expectedCode,
        `forged ${key} request is rejected at the API boundary (400 ${expectedCode})`,
      )
      run.deny[`clientAuthority:${key}`] = statusSummary(response)
    }
  })

  if (!logisticsState.orderId) {
    recordLimitation(
      "Order-scoped non-party read denials (order, events, settlement, seller invoice, ratings, disputes), order messaging threads, order ratings, seller/rider earnings and post-delivery dispute flow did not run because order placement did not complete on deployed staging (see failed checks).",
    )
  }
  if (!logisticsState.deliveryId) {
    recordLimitation(
      "Delivery progress/stop/POD/confirmation-code, tracking stream, seller/rider rating aggregates and split release settlement did not run because dispatch and delivery did not complete on deployed staging (see failed checks).",
    )
  }
  if (run.splitInvariants.length === 0) {
    check(
      false,
      "released split settlement reconciliation statement and split invariant from staging postings (no released split settlement was produced)",
    )
    recordLimitation(
      "No released split settlement (seller payout + rider payout + platform fee) could be produced on staging because order placement or errand settlement release did not complete. DoD-03 split invariant/reconciliation from released staging postings remains unproven.",
    )
  }

  // --- Geo/provider evidence ----------------------------------------------
  const geoStatuses = Object.values(run.geo)
  check(
    geoStatuses.length > 0 && geoStatuses.every((value) => value === "200"),
    `geo-dependent endpoints succeed on deployed staging (${geoStatuses.join(", ")})`,
  )
  if (geoStatuses.some((value) => value !== "200")) {
    recordLimitation(
      `Geo-dependent steps did not all succeed on deployed staging (${geoStatuses.join(", ")}); full Buy/Errand cycles are not complete passing evidence.`,
    )
  }

  const seededRefundDispute = {
    refundEvidence: run.refundEvidence ?? null,
    disputeEvidence: run.disputeEvidence ?? null,
  }
  note(
    `seed-assisted refund/dispute evidence recorded (${Boolean(seededRefundDispute.refundEvidence)} refund statement, ${Boolean(seededRefundDispute.disputeEvidence)} disputed settlement)`,
  )
  note(
    "all staging evidence uses synthetic accounts and test-mode staging; no production path or real money was touched",
  )
}

try {
  if (prepareOnly) {
    await prepareAccounts()
  } else {
    await runSuite()
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  if (!(error instanceof CheckFailure)) {
    failures.push(message)
    console.error(`FAIL  ${message}`)
  }
}

run.finishedAt = new Date().toISOString()
run.pass = passLines
run.fail = failures
mkdirSync(path.dirname(outPath), { recursive: true })
writeFileSync(outPath, `${JSON.stringify(run, null, 2)}\n`)

if (failures.length) {
  console.error(`\ne2e:ep04: FAILED - ${failures.length} check(s); wrote ${outPath}`)
  process.exit(1)
}
console.log(`\ne2e:ep04: OK - ${passLines.length} PASS line(s); wrote ${outPath}`)
