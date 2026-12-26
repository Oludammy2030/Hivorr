#!/usr/bin/env node
// Playwright browser verification for EP-04-053 Logistics provider surfaces.
//
// Serves the local production slice build (`dist/slice.html`) with synthetic
// mocked API fixtures only; no staging/production data or credentials are used.
//
// Usage:
//   pnpm build
//   node scripts/e2e-logistics.mjs
import { readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"

import { chromium } from "@playwright/test"

const WIDTHS = [375, 768, 1280]
const PORT = 4186
const BASE = `http://127.0.0.1:${PORT}`
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ACCOUNT_B_ID = "99999999-9999-4999-8999-999999999999"
const USER_B_ID = "88888888-8888-4888-8888-888888888888"
const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a201"
const OFFER_ID = "01900000-0000-7000-8000-00000000a202"
const HISTORY_ID = "01900000-0000-7000-8000-00000000a203"
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e201"
const CONTEXT_ID = "01900000-0000-7000-8000-00000000d201"
const POOL_ID = "01900000-0000-7000-8000-00000000c201"
const POOL_ERRAND_ID = "01900000-0000-7000-8000-00000000c202"
const STOP_ONE_ID = "01900000-0000-7000-8000-00000000e202"
const STOP_TWO_ID = "01900000-0000-7000-8000-00000000e203"
const LEG_ID = "01900000-0000-7000-8000-00000000e204"
const EVIDENCE_ID = "01900000-0000-7000-8000-00000000f201"
const PAYOUT_ACCOUNT_ID = "01900000-0000-7000-8000-000000000181"
const PROFILE_ID = "01900000-0000-7000-8000-000000000901"
const AT = "2026-12-23T10:00:00.000Z"
const SHA = "a".repeat(64)

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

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
  if (pathname.startsWith("/read/")) {
    response.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" })
    response.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
    return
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
    send(readFileSync(path.join("dist", "slice.html")), TYPES[".html"])
  }
})
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve))

function makeFixtures() {
  const profile = {
    id: PROFILE_ID,
    accountId: ACCOUNT_ID,
    displayName: "Kemi Adisa",
    serviceAreaText: "Lagos · 30 km radius",
    transportType: "CAR",
    availability: "AVAILABLE",
    active: true,
    createdAt: AT,
    updatedAt: AT,
  }
  const delivery = {
    id: DELIVERY_ID,
    assignmentId: ASSIGNMENT_ID,
    contextType: "order",
    contextId: CONTEXT_ID,
    status: "ARRIVED",
    stops: [
      {
        id: STOP_ONE_ID,
        deliveryId: DELIVERY_ID,
        sequence: 1,
        label: "Lagos Storefront",
        status: "COMPLETED",
        completedAt: AT,
      },
      {
        id: STOP_TWO_ID,
        deliveryId: DELIVERY_ID,
        sequence: 2,
        label: "Victoria Island",
        status: "COMPLETED",
        completedAt: AT,
      },
    ],
    legs: [
      {
        id: LEG_ID,
        deliveryId: DELIVERY_ID,
        sequence: 1,
        status: "IN_PROGRESS",
        startedAt: AT,
        completedAt: null,
      },
    ],
    completedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }
  return {
    mode: "approved",
    profile,
    profileSaved: false,
    delivery,
    proofEvidence: [
      {
        evidenceId: EVIDENCE_ID,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: SHA,
        scanState: "CLEAN",
      },
    ],
    uploadCount: 0,
    assignments: [
      {
        id: ASSIGNMENT_ID,
        contextType: "order",
        contextId: CONTEXT_ID,
        providerAccountId: ACCOUNT_ID,
        status: "ACCEPTED",
        offeredAt: AT,
        acceptedAt: AT,
        startedAt: AT,
        completedAt: null,
        cancelledAt: null,
        expiresAt: AT,
        createdAt: AT,
        updatedAt: AT,
      },
      {
        id: OFFER_ID,
        contextType: "order",
        contextId: POOL_ID,
        providerAccountId: ACCOUNT_ID,
        status: "OFFERED",
        offeredAt: AT,
        acceptedAt: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        expiresAt: AT,
        createdAt: AT,
        updatedAt: AT,
      },
      {
        id: HISTORY_ID,
        contextType: "errand",
        contextId: POOL_ERRAND_ID,
        providerAccountId: ACCOUNT_ID,
        status: "COMPLETED",
        offeredAt: AT,
        acceptedAt: AT,
        startedAt: AT,
        completedAt: AT,
        cancelledAt: null,
        expiresAt: AT,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    pool: [
      {
        id: POOL_ID,
        kind: "delivery",
        pickupArea: "Lekki Phase 1",
        dropoffArea: "Victoria Island",
        itemSummary: "Small fashion parcel",
        weightKg: "1.250",
        distanceKm: "8.4",
        quotedDeliveryFee: "3600.0000",
        quotedRiderPayout: "2800.0000",
        currency: "NGN",
        expiresAt: null,
        createdAt: AT,
      },
      {
        id: POOL_ERRAND_ID,
        kind: "errand",
        pickupArea: "MedPlus Pharmacy, Lekki",
        dropoffArea: "Ikoyi",
        itemSummary: "Prescription collection",
        weightKg: "0.800",
        distanceKm: "7.8",
        quotedDeliveryFee: "3900.0000",
        quotedRiderPayout: "3100.0000",
        currency: "NGN",
        expiresAt: null,
        createdAt: AT,
      },
    ],
    requests: [],
    uploads: [],
    failAcceptOnce: false,
    failProgressOnce: false,
    failWithdrawOnce: false,
    staleProfileOnce: false,
    poolHasMore: false,
  }
}

function logisticsSession(mode) {
  if (mode === "unapproved") {
    return {
      sessionId: "session-1",
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      email: "rider@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: "2026-12-24T10:00:00.000Z",
      idleExpiresAt: "2026-12-23T22:00:00.000Z",
      account: {
        id: ACCOUNT_ID,
        email: "rider@example.test",
        displayName: "Kemi Adisa",
        status: "active",
      },
      activities: [{ id: "logistics.provide", state: "ACTIVE" }],
      capabilities: ["session.read", "profile.read.self", "logistics.pool.browse"],
      kycTier: "tier_0",
    }
  }
  if (mode === "inactive") {
    return {
      sessionId: "session-1",
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      email: "rider@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: "2026-12-24T10:00:00.000Z",
      idleExpiresAt: "2026-12-23T22:00:00.000Z",
      account: {
        id: ACCOUNT_ID,
        email: "rider@example.test",
        displayName: "Kemi Adisa",
        status: "active",
      },
      activities: [{ id: "logistics.provide", state: "INACTIVE" }],
      capabilities: ["session.read", "profile.read.self", "logistics.pool.browse"],
      kycTier: "tier_1",
    }
  }
  if (mode === "account-b") {
    return {
      sessionId: "session-2",
      accountId: ACCOUNT_B_ID,
      userId: USER_B_ID,
      email: "bola@example.test",
      audience: "app",
      environment: "staging",
      expiresAt: "2026-12-24T10:00:00.000Z",
      idleExpiresAt: "2026-12-23T22:00:00.000Z",
      account: {
        id: ACCOUNT_B_ID,
        email: "bola@example.test",
        displayName: "Bola B",
        status: "active",
      },
      activities: [{ id: "logistics.provide", state: "ACTIVE" }],
      capabilities: [
        "session.read",
        "profile.read.self",
        "logistics.pool.browse",
        "logistics.assignment.accept",
        "logistics.delivery.progress",
        "logistics.delivery.complete",
        "logistics.earnings.receive",
      ],
      kycTier: "tier_1",
    }
  }
  return {
    sessionId: "session-1",
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    email: "rider@example.test",
    audience: "app",
    environment: "staging",
    expiresAt: "2026-12-24T10:00:00.000Z",
    idleExpiresAt: "2026-12-23T22:00:00.000Z",
    account: {
      id: ACCOUNT_ID,
      email: "rider@example.test",
      displayName: "Kemi Adisa",
      status: "active",
    },
    activities: [{ id: "logistics.provide", state: "ACTIVE" }],
    capabilities: [
      "session.read",
      "profile.read.self",
      "logistics.pool.browse",
      "logistics.assignment.accept",
      "logistics.delivery.progress",
      "logistics.delivery.complete",
      "logistics.earnings.receive",
    ],
    kycTier: "tier_1",
  }
}

function lane(laneName, state = "APPROVED") {
  return {
    lane: laneName,
    state,
    reasonCode: null,
    hasActiveSubmission: state !== "NOT_STARTED",
    updatedAt: AT,
  }
}

async function mockApi(page, fixtures) {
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
  await page.route("**/upload/**", async (route) => {
    fixtures.uploads.push({
      method: route.request().method(),
      url: route.request().url(),
      contentType: route.request().headers()["content-type"],
    })
    return route.fulfill({ status: 200, contentType: "text/plain", body: "ok" })
  })
  await page.context().route("https://storage.test/read/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/jpeg",
      body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    }),
  )
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname.replace(/^\/api/, "")
    const method = request.method()
    const body = method === "GET" || method === "DELETE" ? undefined : request.postDataJSON?.()
    fixtures.requests.push({
      method,
      pathname: pathname + url.search,
      headers: request.headers(),
      body,
    })
    const json = (payload, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(payload) })
    const error = (code, message, status = 403) => json({ error: { code, message } }, status)

    if (pathname === "/v1/session") {
      if (fixtures.mode === "anonymous") return error("UNAUTHENTICATED", "Sign in required.", 401)
      return json(logisticsSession(fixtures.mode))
    }
    if (pathname === "/v1/activities") {
      return json([{ id: "logistics.provide", state: "ACTIVE" }])
    }
    const laneMatch = /^\/v1\/verification\/([a-z]+)\/status$/.exec(pathname)
    if (laneMatch && method === "GET") {
      if (fixtures.mode === "unapproved" && ["identity", "logistics"].includes(laneMatch[1])) {
        return json(lane(laneMatch[1], "SUBMITTED"))
      }
      return json(lane(laneMatch[1]))
    }
    if (pathname === "/v1/wallet/payout-accounts" && method === "GET") {
      if (fixtures.mode === "unapproved") return json([])
      if (fixtures.mode === "account-b") {
        return json([
          {
            id: "01900000-0000-7000-8000-000000000182",
            bankCode: "058",
            bankName: "GTBank",
            accountName: "Bola B",
            accountNumberMasked: "******9876",
            state: "verified",
            boundAt: AT,
            createdAt: AT,
          },
        ])
      }
      return json([
        {
          id: PAYOUT_ACCOUNT_ID,
          bankCode: "044",
          bankName: "Access Bank",
          accountName: "Kemi Adisa",
          accountNumberMasked: "******4321",
          state: "verified",
          boundAt: AT,
          createdAt: AT,
        },
      ])
    }
    if (pathname === "/v1/wallet/balance" && method === "GET") {
      return json([
        {
          currency: "NGN",
          total: "2880.0000",
          available: "2880.0000",
          pending: "0.0000",
          withdrawable: "2880.0000",
        },
      ])
    }
    if (pathname === "/v1/logistics/provider/profile" && method === "GET") {
      if (fixtures.mode === "unapproved") return json(null)
      return json(fixtures.profile)
    }
    if (pathname === "/v1/logistics/provider/profile" && method === "POST") {
      fixtures.profile = {
        id: PROFILE_ID,
        accountId: ACCOUNT_ID,
        active: true,
        createdAt: AT,
        updatedAt: AT,
        ...body,
      }
      fixtures.profileSaved = true
      return json(fixtures.profile, 201)
    }
    if (pathname === "/v1/logistics/provider/profile" && method === "PATCH") {
      if (fixtures.staleProfileOnce) {
        fixtures.staleProfileOnce = false
        return error("CONFLICT", "The provider profile changed since it was read.", 409)
      }
      fixtures.profile = { ...fixtures.profile, ...body, updatedAt: AT }
      fixtures.profileSaved = true
      return json(fixtures.profile)
    }
    if (pathname === "/v1/logistics/provider/profile/availability" && method === "PATCH") {
      fixtures.profile = { ...fixtures.profile, ...body, updatedAt: AT }
      return json(fixtures.profile)
    }
    if (pathname === "/v1/logistics/request-pool" && method === "GET") {
      if (fixtures.mode === "unapproved") {
        return error(
          "VERIFICATION_REQUIRED",
          "Identity and logistics verification must be approved to view dispatch details.",
        )
      }
      const kind = url.searchParams.get("kind")
      const cursor = url.searchParams.get("cursor")
      const items = fixtures.pool.filter((item) => !kind || item.kind === kind)
      if (fixtures.poolHasMore && !cursor) {
        return json({ data: items, page: { hasMore: true, nextCursor: "cursor-2" } })
      }
      if (fixtures.poolHasMore && cursor === "cursor-2") {
        return json({ data: [], page: { hasMore: false, nextCursor: null } })
      }
      return json({ data: items, page: { hasMore: false, nextCursor: null } })
    }
    if (pathname === "/v1/logistics/assignments" && method === "GET") {
      if (fixtures.mode === "unapproved") {
        return error(
          "VERIFICATION_REQUIRED",
          "Identity and logistics verification must be approved to view dispatch details.",
        )
      }
      const status = url.searchParams.get("status")
      return json(fixtures.assignments.filter((item) => !status || item.status === status))
    }
    const acceptMatch = /^\/v1\/logistics\/assignments\/([^/]+)\/accept$/.exec(pathname)
    if (acceptMatch && method === "POST") {
      if (fixtures.failAcceptOnce) {
        fixtures.failAcceptOnce = false
        return error("PROVIDER_ERROR", "Temporary acceptance failure.", 503)
      }
      const offer = fixtures.assignments.find((item) => item.id === acceptMatch[1])
      if (!offer) return error("NOT_FOUND", "The assignment was not found.", 404)
      if (offer.status !== "OFFERED") {
        return error("ASSIGNMENT_ALREADY_ACCEPTED", "Another provider took this assignment.", 409)
      }
      offer.status = "ACCEPTED"
      offer.acceptedAt = AT
      offer.updatedAt = AT
      return json(offer)
    }
    const deliveryByAssignment = /^\/v1\/logistics\/deliveries\/assignment\/([^/]+)$/.exec(pathname)
    if (deliveryByAssignment && method === "GET") {
      if (deliveryByAssignment[1] === ASSIGNMENT_ID) return json(fixtures.delivery)
      return error("NOT_FOUND", "The delivery was not found.", 404)
    }
    if (pathname === `/v1/logistics/deliveries/${DELIVERY_ID}` && method === "GET") {
      return json(fixtures.delivery)
    }
    if (pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/events` && method === "GET") {
      return json([
        {
          id: "01900000-0000-7000-8000-00000000b201",
          contextType: "order",
          contextId: CONTEXT_ID,
          deliveryId: DELIVERY_ID,
          sequence: 1,
          eventType: "DELIVERY_STATUS_CHANGED",
          deliveryStatus: "ASSIGNED",
          stopSequence: null,
          occurredAt: AT,
        },
        {
          id: "01900000-0000-7000-8000-00000000b202",
          contextType: "order",
          contextId: CONTEXT_ID,
          deliveryId: DELIVERY_ID,
          sequence: 2,
          eventType: "DELIVERY_PROGRESS",
          deliveryStatus: "ARRIVED",
          stopSequence: 2,
          occurredAt: AT,
        },
      ])
    }
    if (
      pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/proof-of-delivery` &&
      method === "GET"
    ) {
      return json({
        deliveryId: DELIVERY_ID,
        note: fixtures.delivery.proofNote ?? null,
        evidence: fixtures.proofEvidence,
        recordedAt: fixtures.delivery.completedAt ?? null,
      })
    }
    if (
      pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/proof-of-delivery` &&
      method === "POST"
    ) {
      fixtures.uploadCount += 1
      const evidenceId = `01900000-0000-7000-8000-00000000f3${String(fixtures.uploadCount).padStart(2, "0")}`
      fixtures.proofEvidence.push({
        evidenceId,
        contentType: body.contentType,
        sizeBytes: body.sizeBytes,
        sha256: body.sha256,
        scanState: "PENDING",
      })
      return json(
        {
          evidenceId,
          uploadUrl: `https://storage.test/upload/proof-${fixtures.uploadCount}`,
          headers: { "content-type": body.contentType },
          expiresAt: AT,
          scanState: "PENDING",
        },
        201,
      )
    }
    const readProofMatch =
      /^\/v1\/logistics\/deliveries\/([^/]+)\/proof-of-delivery\/([^/]+)\/read$/.exec(pathname)
    if (readProofMatch && method === "GET") {
      return json({ url: "https://storage.test/read/proof", expiresAt: AT })
    }
    if (pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/progress` && method === "POST") {
      if (fixtures.failProgressOnce) {
        fixtures.failProgressOnce = false
        return error("PROVIDER_ERROR", "Temporary progress failure.", 503)
      }
      if (body.action === "PICK_UP") {
        fixtures.delivery.status = "PICKED_UP"
        const pickup = fixtures.delivery.stops.find((stop) => stop.sequence === 1)
        if (pickup) {
          pickup.status = "ARRIVED"
          pickup.completedAt = null
        }
      }
      if (body.action === "START_TRANSIT") {
        fixtures.delivery.status = "IN_TRANSIT"
        const leg = fixtures.delivery.legs[0]
        if (leg && leg.status === "PENDING") {
          leg.status = "IN_PROGRESS"
          leg.startedAt = AT
        }
      }
      if (body.action === "ARRIVE") {
        fixtures.delivery.status = "ARRIVED"
        const target = body.stopId
          ? fixtures.delivery.stops.find((stop) => stop.id === body.stopId)
          : fixtures.delivery.stops.find((stop) => stop.status === "PENDING")
        if (target) {
          target.status = "ARRIVED"
          target.completedAt = null
        }
      }
      fixtures.delivery.updatedAt = AT
      return json(fixtures.delivery)
    }
    if (
      pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/stops/complete` &&
      method === "POST"
    ) {
      const stop = fixtures.delivery.stops.find((entry) => entry.id === body.stopId)
      if (stop) {
        stop.status = "COMPLETED"
        stop.completedAt = AT
      }
      fixtures.delivery.updatedAt = AT
      return json(fixtures.delivery)
    }
    if (pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/complete` && method === "POST") {
      if (body.confirmationCode !== "123456") {
        return error("VALIDATION_FAILED", "The confirmation code could not be verified.", 400)
      }
      fixtures.delivery.status = "DELIVERED"
      fixtures.delivery.completedAt = AT
      fixtures.delivery.proofNote = body.note ?? null
      fixtures.delivery.updatedAt = AT
      return json(fixtures.delivery)
    }
    if (pathname === "/v1/logistics/earnings" && method === "GET") {
      if (fixtures.mode === "unapproved") {
        return error("KYC_REQUIRED", "KYC tier 1 or above is required for rider earnings.")
      }
      return json({
        summary: { currency: "NGN", gross: "3600.0000", fee: "720.0000", net: "2880.0000" },
        entries: [
          {
            settlementId: "01900000-0000-7000-8000-000000000171",
            activityId: "market.buy",
            activityRef: fixtures.mode === "inactive" ? POOL_ERRAND_ID : CONTEXT_ID,
            ledgerEntryId: "01900000-0000-7000-8000-000000000172",
            currency: "NGN",
            deliveryFee: "3600.0000",
            riderShareBps: 8000,
            riderPayout: "2880.0000",
            platformDeliveryMargin: "720.0000",
            releaseTrigger: "CONFIRMED",
            releasedAt: AT,
          },
        ],
      })
    }
    if (pathname === "/v1/logistics/earnings/withdrawal-eligibility" && method === "GET") {
      if (fixtures.mode === "unapproved") {
        return json({
          role: "rider",
          eligible: false,
          tier: "tier_0",
          accountActive: true,
          activityActive: true,
          identityApproved: false,
          laneApproved: false,
          payoutDestinationVerified: false,
          payoutAccountRequired: true,
          financialHold: false,
          withdrawableBalance: "2880.0000",
          withdrawalLimitConfigured: true,
          reasons: [
            "IDENTITY_NOT_APPROVED",
            "LANE_NOT_APPROVED",
            "KYC_REQUIRED",
            "PAYOUT_ACCOUNT_REQUIRED",
          ],
        })
      }
      return json({
        role: "rider",
        eligible: true,
        tier: "tier_1",
        accountActive: true,
        activityActive: true,
        identityApproved: true,
        laneApproved: true,
        payoutDestinationVerified: true,
        payoutAccountRequired: false,
        financialHold: false,
        withdrawableBalance: "2880.0000",
        withdrawalLimitConfigured: true,
        reasons: [],
      })
    }
    if (pathname === "/v1/logistics/earnings/withdrawals" && method === "POST") {
      if (fixtures.failWithdrawOnce) {
        fixtures.failWithdrawOnce = false
        return error("PROVIDER_ERROR", "Temporary withdrawal failure.", 503)
      }
      return json(
        {
          id: "44444444-4444-4444-8444-444444444444",
          reference: "PAY-9002",
          payoutAccountId: PAYOUT_ACCOUNT_ID,
          accountNumberLast4: "4321",
          amount: "2880.0000",
          currency: "NGN",
          status: "REQUESTED",
          provider: null,
          providerReference: null,
          failureCode: null,
          createdAt: AT,
          completedAt: null,
        },
        201,
      )
    }
    if (pathname === "/v1/logistics/performance" && method === "GET") {
      const from = url.searchParams.get("from")
      const to = url.searchParams.get("to")
      return json({
        riderAccountId: ACCOUNT_ID,
        from,
        to,
        currency: "NGN",
        completedDeliveries: 3,
        onTimeDeliveries: 2,
        onTimeRate: 0.6667,
        ratingCount: 4,
        ratingAverage: 4.75,
        totalEarnings: "8640.0000",
        deliveries: [
          {
            deliveryId: DELIVERY_ID,
            contextType: "order",
            contextId: CONTEXT_ID,
            acceptedAt: AT,
            completedAt: AT,
            onTime: true,
          },
          {
            deliveryId: "01900000-0000-7000-8000-00000000e299",
            contextType: "errand",
            contextId: "01900000-0000-7000-8000-00000000d299",
            acceptedAt: AT,
            completedAt: AT,
            onTime: false,
          },
        ],
        nextCursor: null,
      })
    }
    if (pathname === "/v1/auth/sign-in" && method === "POST") {
      fixtures.mode = "account-b"
      return json(logisticsSession("account-b"))
    }
    if (pathname === "/v1/auth/sign-out" && method === "POST") {
      fixtures.mode = "anonymous"
      return route.fulfill({ status: 204, body: "" })
    }
    return error("NOT_FOUND", `no fixture for ${method} ${pathname}`, 404)
  })
}

let failures = 0
function check(label, condition) {
  if (condition) console.log(`  ok  ${label}`)
  else {
    failures += 1
    console.error(`FAIL  ${label}`)
  }
}

const proofFile = path.join(process.env.TEMP ?? ".", `hivorr-e2e-proof-${Date.now()}.jpg`)
writeFileSync(proofFile, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))

const browser = await chromium.launch()
try {
  const routes = [
    ["/earn/logistics", "I WANT TO PROVIDE LOGISTICS"],
    ["/earn/logistics/requests", "Available requests"],
    ["/earn/logistics/active", "Delivery progression"],
    ["/earn/logistics/history", "Delivery history"],
    ["/earn/logistics/earnings", "Earnings & payouts"],
    ["/earn/logistics/analysis", "Analysis"],
    ["/earn/logistics/profile", "Profile & account"],
    ["/earn/logistics/provider", "Provider profile"],
  ]
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const pageErrors = []
    page.on("pageerror", (error) => pageErrors.push(String(error)))
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    for (const [route, text] of routes) {
      await page.goto(`${BASE}${route}`, { waitUntil: "load" })
      await page.getByText(text, { exact: false }).first().waitFor({ timeout: 20000 })
      const bodyText = await page.locator("body").innerText()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      check(
        `route ${route} at ${width}px renders without 404`,
        !bodyText.includes("Page not found"),
      )
      check(`route ${route} at ${width}px has no horizontal overflow (${overflow})`, overflow <= 1)
      if (width === 375) {
        const mobileNav = page.getByRole("navigation", { name: "Logistics mobile navigation" })
        check(`route ${route} at 375px shows mobile bottom navigation`, await mobileNav.isVisible())
        check(
          `route ${route} at 375px mobile bottom navigation has five destinations`,
          (await mobileNav.getByRole("link").count()) === 5,
        )
        check(
          `route ${route} at 375px hides desktop sidebar`,
          !(await page
            .locator("aside")
            .first()
            .isVisible()
            .catch(() => false)),
        )
      } else {
        check(
          `route ${route} at ${width}px shows sidebar`,
          await page.locator("aside").first().isVisible(),
        )
      }
    }
    check(`no uncaught page errors at ${width}px`, pageErrors.length === 0)
    await page.close()
  }

  // Mobile drawer focus/Escape/focus-return.
  {
    const page = await browser.newPage({ viewport: { width: 375, height: 900 } })
    await mockApi(page, makeFixtures())
    await page.goto(`${BASE}/earn/logistics`, { waitUntil: "load" })
    await page.getByText("I WANT TO PROVIDE LOGISTICS").waitFor({ timeout: 20000 })
    const toggle = page.getByRole("button", { name: "Toggle Logistics navigation" })
    await toggle.click()
    const drawer = page.getByRole("dialog", { name: "Logistics navigation" })
    await drawer.waitFor()
    check(
      "mobile drawer takes focus",
      await drawer.evaluate((node) => node.contains(document.activeElement)),
    )
    await page.keyboard.press("Escape")
    await drawer.waitFor({ state: "detached" })
    check(
      "Escape closes mobile drawer",
      (await page.getByRole("dialog", { name: "Logistics navigation" }).count()) === 0,
    )
    check(
      "focus returns to mobile menu toggle",
      (await toggle.evaluate((node) => node === document.activeElement)) === true,
    )
    await page.close()
  }

  // Available requests accept with Idempotency-Key, addressed-offer placement,
  // same-key retry, kind filter and cursor load-more.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.failAcceptOnce = true
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/requests`, { waitUntil: "load" })
    await page.getByText("Small fashion parcel").waitFor({ timeout: 20000 })
    check(
      "requests screen preserves server pool order",
      (await page.locator("main").innerText()).indexOf("Small fashion parcel") <
        (await page.locator("main").innerText()).indexOf("Prescription collection"),
    )
    check(
      "only the addressed offer shows Accept request",
      (await page.getByRole("button", { name: "Accept request" }).count()) === 1,
    )
    check(
      "addressed offer is rendered on the matching request card",
      (await page
        .locator("section", { hasText: "Small fashion parcel" })
        .getByRole("button", { name: "Accept request" })
        .count()) === 1 &&
        (await page
          .locator("section", { hasText: "Prescription collection" })
          .getByRole("button", { name: "Accept request" })
          .count()) === 0,
    )
    const firstAcceptResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/assignments/${OFFER_ID}/accept`) &&
        response.request().method() === "POST",
    )
    await page.getByRole("button", { name: "Accept request" }).click()
    await firstAcceptResponse
    await page.getByText("The bank did not accept it", { exact: false }).waitFor({ timeout: 20000 })
    const secondAcceptResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/assignments/${OFFER_ID}/accept`) &&
        response.request().method() === "POST",
    )
    await page.getByRole("button", { name: "Accept request" }).click()
    await secondAcceptResponse
    await page.waitForURL("**/earn/logistics/active", { timeout: 20000 })
    await page.getByRole("heading", { name: "Delivery progression" }).waitFor({ timeout: 20000 })
    const acceptRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/assignments/${OFFER_ID}/accept`,
    )
    check("accept calls the generated client endpoint", acceptRequests.length === 2)
    check(
      "accept retry reuses the same Idempotency-Key",
      typeof acceptRequests[0]?.headers["idempotency-key"] === "string" &&
        acceptRequests[0].headers["idempotency-key"].length >= 16 &&
        acceptRequests[0].headers["idempotency-key"] ===
          acceptRequests[1]?.headers["idempotency-key"],
    )
    check(
      "accepted assignment appears on active screen",
      (await page.locator("body").innerText()).includes("Order ·"),
    )
    await page.close()

    const filterPage = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const filterFixtures = makeFixtures()
    filterFixtures.poolHasMore = true
    await mockApi(filterPage, filterFixtures)
    await filterPage.goto(`${BASE}/earn/logistics/requests`, { waitUntil: "load" })
    await filterPage.getByText("Small fashion parcel").waitFor({ timeout: 20000 })
    await filterPage.getByRole("button", { name: "Load more requests" }).click()
    await filterPage.waitForTimeout(250)
    check(
      "requests load more sends the server cursor",
      filterFixtures.requests.some(
        (entry) =>
          entry.method === "GET" &&
          entry.pathname.startsWith("/v1/logistics/request-pool") &&
          entry.pathname.includes("cursor=cursor-2"),
      ),
    )
    await filterPage.getByRole("button", { name: "Errands" }).click()
    await filterPage.getByText("Prescription collection").waitFor({ timeout: 20000 })
    check(
      "requests kind filter refetches the server pool and hides other kinds",
      filterFixtures.requests.some(
        (entry) =>
          entry.method === "GET" &&
          entry.pathname.startsWith("/v1/logistics/request-pool") &&
          entry.pathname.includes("kind=errand"),
      ) && !(await filterPage.locator("body").innerText()).includes("Small fashion parcel"),
    )
    await filterPage.close()
  }

  // Active assignment: proof upload, pending scan state, signed proof read,
  // dialog focus/Escape/focus return, same-key retry, refusal and completion.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    page.on("popup", (popup) => void popup.close())
    await page.goto(`${BASE}/earn/logistics/active`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Delivery progression" }).waitFor({ timeout: 20000 })
    await page.locator('input[type="file"]').setInputFiles(proofFile)
    await page
      .getByText("Awaiting malware scan", { exact: false })
      .first()
      .waitFor({ timeout: 20000 })
    check("proof upload PUT uses private pre-signed URL", fixtures.uploads.length === 1)
    check(
      "proof upload declares JPEG and no public URL in DOM",
      fixtures.uploads[0]?.contentType === "image/jpeg" &&
        !(await page.locator("body").innerText()).includes("/upload/proof-"),
    )
    check(
      "pending scan state is visible",
      (await page.locator("body").innerText()).includes("Pending"),
    )

    const readResponse = page.waitForResponse(
      (response) =>
        response.url().includes(`/proof-of-delivery/${EVIDENCE_ID}/read`) &&
        response.request().method() === "GET",
    )
    await page.getByRole("button", { name: "Open signed proof" }).click()
    await readResponse
    await page
      .getByText("Short-lived signed read issued", { exact: false })
      .waitFor({ timeout: 20000 })
    check(
      "signed proof read calls the server endpoint without putting the URL in the DOM",
      fixtures.requests.some(
        (entry) =>
          entry.method === "GET" &&
          entry.pathname.includes(`/proof-of-delivery/${EVIDENCE_ID}/read`),
      ) && !(await page.locator("body").innerText()).includes("storage.test/read"),
    )

    const reviewButton = page.getByRole("button", { name: "Review completion" })
    await reviewButton.click()
    const dialog = page.getByRole("dialog", { name: "Complete this delivery?" })
    await dialog.waitFor()
    check(
      "completion dialog takes focus",
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    let focusTrapped = true
    for (let index = 0; index < 8; index += 1) {
      await page.keyboard.press("Tab")
      focusTrapped =
        focusTrapped && (await dialog.evaluate((node) => node.contains(document.activeElement)))
    }
    check("completion dialog traps Tab focus", focusTrapped)
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    check(
      "Escape closes the completion dialog and returns focus to its trigger",
      (await reviewButton.evaluate((node) => node === document.activeElement)) === true,
    )

    await reviewButton.click()
    await dialog.waitFor()
    await dialog.getByLabel("Recipient confirmation code *").fill("000000")
    const firstWrongResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/deliveries/${DELIVERY_ID}/complete`) &&
        response.request().method() === "POST",
    )
    await dialog.getByRole("button", { name: "Complete delivery" }).click()
    await firstWrongResponse
    await dialog
      .getByText("The confirmation code could not be verified.", { exact: false })
      .waitFor({
        timeout: 20000,
      })
    check(
      "wrong confirmation code shows generic refusal",
      await dialog
        .getByText("The confirmation code could not be verified.", { exact: false })
        .isVisible(),
    )
    const secondWrongResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/deliveries/${DELIVERY_ID}/complete`) &&
        response.request().method() === "POST",
    )
    await dialog.getByRole("button", { name: "Complete delivery" }).click()
    await secondWrongResponse
    const wrongRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/complete`,
    )
    check(
      "wrong completion still sends Idempotency-Key",
      typeof wrongRequests[0]?.headers["idempotency-key"] === "string",
    )
    check(
      "same-code retry reuses the same Idempotency-Key",
      wrongRequests.length === 2 &&
        wrongRequests[0].headers["idempotency-key"] === wrongRequests[1].headers["idempotency-key"],
    )
    const correctResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/deliveries/${DELIVERY_ID}/complete`) &&
        response.request().method() === "POST",
    )
    await dialog.getByLabel("Recipient confirmation code *").fill("123456")
    await dialog.getByRole("button", { name: "Complete delivery" }).click()
    await correctResponse
    await dialog.waitFor({ state: "detached" })
    check(
      "correct confirmation code completes the delivery",
      (await page.locator("body").innerText()).includes("Completion recorded"),
    )
    const completeRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/complete`,
    )
    check(
      "changed code uses a new Idempotency-Key",
      completeRequests.length === 3 &&
        completeRequests[0].headers["idempotency-key"] !==
          completeRequests[2].headers["idempotency-key"],
    )
    await page.close()
  }

  // Retained failed upload attempts (>5 rows) render and do not block retry/completion.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.proofEvidence = [
      ...Array.from({ length: 5 }, (_, index) => ({
        evidenceId: `01900000-0000-7000-8000-00000000f4${String(index).padStart(2, "0")}`,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: SHA,
        scanState: "FAILED",
      })),
      ...fixtures.proofEvidence,
    ]
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/active`, { waitUntil: "load" })
    await page.getByRole("heading", { name: "Delivery progression" }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Open signed proof" }).waitFor({ timeout: 20000 })
    check(
      "proof view renders retained failed attempts without blocking completion",
      (await page.getByRole("button", { name: "Open signed proof" }).count()) === 1 &&
        (await page.getByRole("button", { name: "Review completion" }).isEnabled()) &&
        (await page.locator('input[type="file"]').isEnabled()),
    )
    await page.locator('input[type="file"]').setInputFiles(proofFile)
    await page
      .getByText("Awaiting malware scan", { exact: false })
      .first()
      .waitFor({ timeout: 20000 })
    check(
      "upload retry after five failed attempts still uses the private pre-signed flow",
      fixtures.uploads.length === 1 &&
        (await page.locator('input[type="file"]').isEnabled()) &&
        (await page.locator("body").innerText()).includes("Pending"),
    )
    await page.close()
  }

  // Active progression next-action controls: pickup, stop completion, transit,
  // arrival, final stop and complete-delivery availability, with same-key retry.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.delivery.status = "ASSIGNED"
    fixtures.delivery.stops.forEach((stop) => {
      stop.status = "PENDING"
      stop.completedAt = null
    })
    fixtures.delivery.legs[0].status = "PENDING"
    fixtures.delivery.legs[0].startedAt = null
    fixtures.assignments.find((entry) => entry.id === ASSIGNMENT_ID).status = "ACCEPTED"
    fixtures.failProgressOnce = true
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/active`, { waitUntil: "load" })
    const pickupButton = page.getByRole("button", { name: "Confirm pickup" })
    await pickupButton.waitFor({ timeout: 20000 })
    const firstProgress = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/deliveries/${DELIVERY_ID}/progress`) &&
        response.request().method() === "POST",
    )
    await pickupButton.click()
    await firstProgress
    await page.getByText("The bank did not accept it", { exact: false }).waitFor({ timeout: 20000 })
    const retryProgress = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/v1/logistics/deliveries/${DELIVERY_ID}/progress`) &&
        response.request().method() === "POST",
    )
    await pickupButton.click()
    await retryProgress
    await page.getByRole("button", { name: "Complete pickup stop" }).waitFor({ timeout: 20000 })
    const pickupRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/progress`,
    )
    check(
      "progress retry reuses the same Idempotency-Key",
      pickupRequests.length === 2 &&
        typeof pickupRequests[0]?.headers["idempotency-key"] === "string" &&
        pickupRequests[0].headers["idempotency-key"] ===
          pickupRequests[1]?.headers["idempotency-key"] &&
        pickupRequests[0].body?.action === "PICK_UP",
    )
    await page.getByRole("button", { name: "Complete pickup stop" }).click()
    await page.getByRole("button", { name: "Start transit" }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: "Start transit" }).click()
    await page.getByRole("button", { name: /Arrive at/ }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: /Arrive at/ }).click()
    await page.getByRole("button", { name: /Complete stop/ }).waitFor({ timeout: 20000 })
    await page.getByRole("button", { name: /Complete stop/ }).click()
    await page.getByRole("button", { name: "Complete delivery" }).waitFor({ timeout: 20000 })
    const progressRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/progress`,
    )
    const stopRequests = fixtures.requests.filter(
      (entry) =>
        entry.method === "POST" &&
        entry.pathname === `/v1/logistics/deliveries/${DELIVERY_ID}/stops/complete`,
    )
    check(
      "all next-action controls call generated client endpoints with Idempotency-Key",
      progressRequests.length === 4 &&
        stopRequests.length === 2 &&
        [...progressRequests, ...stopRequests].every(
          (entry) =>
            typeof entry.headers["idempotency-key"] === "string" &&
            entry.headers["idempotency-key"].length >= 16,
        ),
    )
    await page.close()
  }

  // Provider details save sends If-Match and refuses stale edits; analysis
  // period changes query; withdraw dialog focus/Escape/retry.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.staleProfileOnce = true
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/provider`, { waitUntil: "load" })
    await page.getByLabel("Display name *").fill("Kemi Adisa Logistics")
    await page.getByLabel("Transport *").selectOption("VAN")
    await page.getByLabel("Availability *").selectOption("BUSY")
    await page.getByRole("button", { name: "Save settings" }).click()
    await page.getByText("Not possible in the current state", { exact: false }).waitFor({
      timeout: 20000,
    })
    check(
      "stale provider ETag refusal is surfaced without saving",
      !fixtures.profileSaved &&
        fixtures.requests.filter(
          (entry) =>
            entry.method === "PATCH" && entry.pathname === "/v1/logistics/provider/profile",
        ).length === 1,
    )
    await page.getByRole("button", { name: "Save settings" }).click()
    await page.getByText("Provider profile saved.").waitFor({ timeout: 20000 })
    const patches = fixtures.requests.filter(
      (entry) => entry.method === "PATCH" && entry.pathname === "/v1/logistics/provider/profile",
    )
    check(
      "provider profile update sends If-Match ETag",
      patches.length === 2 && patches.every((entry) => entry.headers["if-match"] === `"${AT}"`),
    )
    check(
      "provider profile update uses server-owned fields only",
      patches[1]?.body?.displayName === "Kemi Adisa Logistics" &&
        patches[1]?.body?.transportType === "VAN" &&
        patches[1]?.body?.availability === "BUSY",
    )

    await page.goto(`${BASE}/earn/logistics/analysis`, { waitUntil: "load" })
    await page.getByText("Completed delivery breakdown").waitFor({ timeout: 20000 })
    const analysisText = await page.locator("body").innerText()
    check(
      "analysis renders explicit On time and Late labels",
      analysisText.includes("On time") &&
        analysisText.includes("Late") &&
        !analysisText.includes("Clean") &&
        !analysisText.includes("Pending"),
    )
    await page.getByRole("button", { name: "7 days" }).click()
    await page.waitForTimeout(200)
    const performanceRequests = fixtures.requests.filter((entry) =>
      entry.pathname.startsWith("/v1/logistics/performance"),
    )
    check("analysis period change refetches server performance", performanceRequests.length >= 2)
    check(
      "analysis renders server ratio and rating verbatim",
      analysisText.includes("0.6667") && analysisText.includes("4.75"),
    )

    await page.goto(`${BASE}/earn/logistics/earnings`, { waitUntil: "load" })
    await page.getByText("Earnings & payouts").waitFor({ timeout: 20000 })
    const withdrawButton = page.getByRole("button", { name: "Withdraw rider earnings" })
    await withdrawButton.click()
    const withdrawDialog = page.getByRole("dialog", { name: "Withdraw rider earnings?" })
    await withdrawDialog.waitFor()
    check(
      "withdraw dialog takes focus and shows server amount",
      (await withdrawDialog.evaluate((node) => node.contains(document.activeElement))) &&
        (await withdrawDialog.innerText()).includes("NGN 2880.0000"),
    )
    let withdrawFocusTrapped = true
    for (let index = 0; index < 6; index += 1) {
      await page.keyboard.press("Tab")
      withdrawFocusTrapped =
        withdrawFocusTrapped &&
        (await withdrawDialog.evaluate((node) => node.contains(document.activeElement)))
    }
    check("withdraw dialog traps Tab focus", withdrawFocusTrapped)
    await page.keyboard.press("Escape")
    await withdrawDialog.waitFor({ state: "detached" })
    check(
      "Escape closes the withdraw dialog and returns focus to its trigger",
      (await withdrawButton.evaluate((node) => node === document.activeElement)) === true,
    )
    await withdrawButton.click()
    await withdrawDialog.waitFor()
    fixtures.failWithdrawOnce = true
    const failedWithdrawResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/v1/logistics/earnings/withdrawals") &&
        response.request().method() === "POST",
    )
    await withdrawDialog.getByRole("button", { name: "Request withdrawal" }).click()
    await failedWithdrawResponse
    await withdrawDialog
      .getByText("The bank did not accept it", { exact: false })
      .waitFor({ timeout: 20000 })
    await withdrawDialog.getByRole("button", { name: "Close" }).click()
    await withdrawDialog.waitFor({ state: "detached" })
    await withdrawButton.click()
    await withdrawDialog.waitFor()
    const retryWithdrawResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/v1/logistics/earnings/withdrawals") &&
        response.request().method() === "POST",
    )
    await withdrawDialog.getByRole("button", { name: "Request withdrawal" }).click()
    await retryWithdrawResponse
    await withdrawDialog.waitFor({ state: "detached" })
    const withdrawals = fixtures.requests.filter(
      (entry) => entry.method === "POST" && entry.pathname === "/v1/logistics/earnings/withdrawals",
    )
    check(
      "rider withdrawal sends Idempotency-Key and a new attempt after closing a refusal uses a new key",
      withdrawals.length === 2 &&
        typeof withdrawals[0]?.headers["idempotency-key"] === "string" &&
        typeof withdrawals[1]?.headers["idempotency-key"] === "string" &&
        withdrawals[0].headers["idempotency-key"] !== withdrawals[1].headers["idempotency-key"],
    )
    await page.close()
  }

  // Unapproved provider denial states: no dispatch details/accept controls; tier_0 earnings denial.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.mode = "unapproved"
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/requests`, { waitUntil: "load" })
    await page.getByText("Verification needed first").waitFor({ timeout: 20000 })
    const bodyText = await page.locator("body").innerText()
    check(
      "unapproved provider sees explicit denial reasons",
      bodyText.includes("Verification needed first") &&
        bodyText.includes("Raise your tier first") &&
        bodyText.includes("No payout account yet"),
    )
    check(
      "unapproved provider sees no dispatch details or accept controls",
      !bodyText.includes("Small fashion parcel") &&
        !bodyText.includes("Prescription collection") &&
        (await page.getByRole("button", { name: "Accept request" }).count()) === 0,
    )
    check(
      "unapproved provider does not call pool/assignment APIs",
      !fixtures.requests.some(
        (entry) =>
          entry.pathname.startsWith("/v1/logistics/request-pool") ||
          entry.pathname.startsWith("/v1/logistics/assignments"),
      ),
    )

    await page.goto(`${BASE}/earn/logistics/earnings`, { waitUntil: "load" })
    await page.getByText("Raise your identity tier first").waitFor({ timeout: 20000 })
    const earningsText = await page.locator("body").innerText()
    check(
      "tier_0 earnings shows server KYC and payout denial reasons",
      earningsText.includes("WITHDRAWAL NOT AVAILABLE") &&
        earningsText.includes("Raise your identity tier first") &&
        earningsText.includes("Add a verified payout account"),
    )
    check(
      "withdraw control is disabled for ineligible provider",
      await page.getByRole("button", { name: "Withdraw rider earnings" }).isDisabled(),
    )

    await page.goto(`${BASE}/earn/logistics/analysis`, { waitUntil: "load" })
    await page.getByText("Analysis").first().waitFor({ timeout: 20000 })
    await page.waitForTimeout(300)
    const analysisDeniedText = await page.locator("body").innerText()
    check(
      "denied analysis shows no perpetual loading state or performance call",
      !analysisDeniedText.includes("Loading rider performance") &&
        !fixtures.requests.some((entry) => entry.pathname.startsWith("/v1/logistics/performance")),
    )

    await page.goto(`${BASE}/earn/logistics/provider`, { waitUntil: "load" })
    await page.getByRole("button", { name: "Create provider profile" }).waitFor({ timeout: 20000 })
    await page.getByLabel("Display name *").fill("New Provider")
    await page.getByLabel("Service area *").fill("Lagos · 20 km radius")
    await page.getByRole("button", { name: "Create provider profile" }).click()
    await page.getByText("Provider profile saved.").waitFor({ timeout: 20000 })
    const createProfile = fixtures.requests.find(
      (entry) => entry.method === "POST" && entry.pathname === "/v1/logistics/provider/profile",
    )
    check(
      "provider profile creation sends server-owned fields without If-Match",
      createProfile?.body?.displayName === "New Provider" &&
        !("if-match" in (createProfile?.headers ?? {})),
    )
    await page.close()
  }

  // Inactive-activity provider with approved lanes keeps G0-09 history and
  // released payout visibility via continuation-scoped earnings.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    fixtures.mode = "inactive"
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/history`, { waitUntil: "load" })
    await page.getByText("Delivery history").first().waitFor({ timeout: 20000 })
    await page.getByText("NGN 2880.0000").waitFor({ timeout: 20000 })
    const inactiveHistoryText = await page.locator("body").innerText()
    check(
      "inactive continuation history shows completed assignment and released payout",
      inactiveHistoryText.includes("COMPLETED") &&
        inactiveHistoryText.includes("NGN 2880.0000") &&
        !inactiveHistoryText.includes("History is hidden"),
    )
    check(
      "inactive continuation history requests account-scoped earnings",
      fixtures.requests.some(
        (entry) => entry.method === "GET" && entry.pathname.startsWith("/v1/logistics/earnings"),
      ),
    )
    await page.close()
  }

  // Sign-out / sign-in as another account must not render the first account's
  // cached logistics payout data (central cache clear + account-scoped keys).
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const fixtures = makeFixtures()
    await mockApi(page, fixtures)
    await page.goto(`${BASE}/earn/logistics/earnings`, { waitUntil: "load" })
    await page.getByText("Access Bank · ******4321").waitFor({ timeout: 20000 })
    await page.goto(`${BASE}/earn/logistics/profile`, { waitUntil: "load" })
    await page.getByRole("button", { name: "Sign out" }).click()
    await page.waitForURL("**/login", { timeout: 20000 })
    await page.getByLabel("Email").fill("bola@example.test")
    await page.getByLabel("Password").fill("Password123!")
    await page.getByRole("button", { name: "Sign In" }).click()
    await page.waitForURL("**/activities", { timeout: 20000 })
    await page.evaluate(() => {
      window.history.pushState({}, "", "/earn/logistics/earnings")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    await page.getByText("Earnings & payouts").waitFor({ timeout: 20000 })
    await page.getByText("GTBank · ******9876").waitFor({ timeout: 20000 })
    const switchedText = await page.locator("body").innerText()
    check(
      "account B never renders account A's cached logistics payout data after sign-in",
      switchedText.includes("GTBank · ******9876") &&
        !switchedText.includes("Access Bank · ******4321") &&
        !switchedText.includes("Kemi Adisa"),
    )
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}

if (failures > 0) {
  console.error(`\n${failures} browser check(s) failed`)
  process.exit(1)
}
console.log("\nAll Logistics provider browser checks passed.")
