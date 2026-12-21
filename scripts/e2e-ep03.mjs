#!/usr/bin/env node
// EP-03 staging E2E suite (EP-03-060).
//
// Drives the deployed staging API through the complete two-party professional
// services cycle and every deny branch, recording the deployed digest from
// /v1/health/ready. It uses only synthetic accounts and test-mode staging data.
//
// Preparation is a two-step staging setup because control review and operator
// fee configuration are not self-service product actions:
//   1. `node scripts/e2e-ep03.mjs --prepare` registers the synthetic accounts
//      and writes `artifacts/e2e/ep03-accounts.json` (gitignored);
//   2. on the staging API machine, `scripts/e2e-ep03-seed.mjs` approves the
//      synthetic verification lanes, inserts the operator fee configuration,
//      seeds the synthetic client wallet float and prepares the unverified
//      deny engagement, updating the accounts file;
//   3. `node scripts/e2e-ep03.mjs --accounts artifacts/e2e/ep03-accounts.json`
//      runs the full cycle and deny paths against the deployed digest.
//
// Usage:
//   node scripts/e2e-ep03.mjs --base https://staging.hivorr.com --prepare
//   node scripts/e2e-ep03.mjs --base https://staging.hivorr.com \
//     --accounts artifacts/e2e/ep03-accounts.json

import { randomUUID } from "node:crypto"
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
  flag("--accounts", path.join("artifacts", "e2e", "ep03-accounts.json")),
)
const outPath = path.resolve(flag("--out", path.join("artifacts", "e2e", "ep03-staging-run.json")))
const expectEnvironment = flag("--expect-environment", "staging")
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
  deny: {},
  ids: {},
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

function requireCheck(condition, message) {
  if (!check(condition, message)) {
    throw new Error(message)
  }
}

function note(message) {
  console.log(`NOTE  ${message}`)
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
  const password = `Hivorr-EP03-${runId}-synthetic`
  const definitions = [
    ["pro", `e2e-ep03-pro-${runId}@example.test`, "EP03 Professional"],
    ["client", `e2e-ep03-client-${runId}@example.test`, "EP03 Client"],
    ["tier0", `e2e-ep03-tier0-${runId}@example.test`, "EP03 Tier0 Professional"],
    ["unverified", `e2e-ep03-unverified-${runId}@example.test`, "EP03 Unverified Professional"],
    ["outsider", `e2e-ep03-outsider-${runId}@example.test`, "EP03 Outsider"],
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
  console.log(`e2e-ep03: prepared 5 synthetic accounts -> ${accountsPath}`)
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

async function createJobAndPublish(cookie, title, description, amount) {
  const created = await api("/v1/services/jobs", {
    method: "POST",
    cookie,
    body: {
      title,
      description,
      budgetAmount: amount,
      currency: "NGN",
      locationText: "Remote",
    },
  })
  if (created.status !== 201) {
    throw new Error(`job create returned ${created.status}: ${created.text.slice(0, 200)}`)
  }
  const published = await api(`/v1/services/jobs/${created.json.id}/publish`, {
    method: "POST",
    cookie,
  })
  if (published.status !== 200) {
    throw new Error(`job publish returned ${published.status}: ${published.text.slice(0, 200)}`)
  }
  return created.json.id
}

async function createApplicationAndSubmit(cookie, jobId, coverNote, amount) {
  const created = await api(`/v1/services/jobs/${jobId}/applications`, {
    method: "POST",
    cookie,
    body: { coverNote, proposedAmount: amount, currency: "NGN" },
  })
  if (created.status !== 201) {
    throw new Error(`application create returned ${created.status}: ${created.text.slice(0, 200)}`)
  }
  const submitted = await api(`/v1/services/applications/${created.json.id}/submit`, {
    method: "POST",
    cookie,
  })
  if (submitted.status !== 200) {
    throw new Error(
      `application submit returned ${submitted.status}: ${submitted.text.slice(0, 200)}`,
    )
  }
  return created.json.id
}

async function acceptApplication(cookie, jobId, applicationId) {
  const accepted = await api(`/v1/services/jobs/${jobId}/applications/${applicationId}/decision`, {
    method: "POST",
    cookie,
    body: { decision: "ACCEPT", reason: "Selected for staging E2E" },
  })
  if (accepted.status !== 200 || accepted.json?.status !== "ACCEPTED") {
    throw new Error(`application accept returned ${accepted.status}`)
  }
}

async function createEngagement(cookie, applicationId, title, amount) {
  const created = await api("/v1/services/engagements", {
    method: "POST",
    cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      applicationId,
      releaseArrangement: "milestone",
      milestones: [
        {
          title,
          description: "Synthetic staging E2E milestone.",
          amount,
        },
      ],
    },
  })
  if (created.status !== 201) {
    throw new Error(`engagement create returned ${created.status}: ${created.text.slice(0, 200)}`)
  }
  const milestoneId = created.json.milestones?.[0]?.id
  if (!created.json.id || !milestoneId) {
    throw new Error("engagement create did not return an engagement and milestone id")
  }
  return { engagementId: created.json.id, milestoneId, engagement: created.json }
}

async function fundMilestone(cookie, engagementId, milestoneId, label) {
  const funded = await api(`/v1/services/engagements/${engagementId}/fund`, {
    method: "POST",
    cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: { milestoneId },
  })
  check(
    funded.status === 201 &&
      funded.json?.milestones?.some(
        (milestone) =>
          milestone.milestoneId === milestoneId && milestone.milestoneStatus === "FUNDED",
      ),
    label,
  )
  return funded
}

async function deliverMilestone(cookie, engagementId, milestoneId, description) {
  return api(`/v1/services/engagements/${engagementId}/milestones/${milestoneId}/deliverables`, {
    method: "POST",
    cookie,
    body: { description, evidenceIds: [] },
  })
}

async function approveMilestone(cookie, engagementId, milestoneId) {
  return api(`/v1/services/engagements/${engagementId}/milestones/${milestoneId}/decision`, {
    method: "POST",
    cookie,
    body: { decision: "approve", reason: "Accepted for staging E2E" },
  })
}

async function releaseMilestone(cookie, engagementId, milestoneId, extraBody = {}) {
  return api(`/v1/services/engagements/${engagementId}/milestones/${milestoneId}/release`, {
    method: "POST",
    cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: extraBody,
  })
}

function errorCode(response) {
  return response.json?.error?.code ?? null
}

async function runSuite() {
  if (!existsSync(accountsPath)) {
    throw new Error(`accounts file not found: ${accountsPath}; run with --prepare first`)
  }
  const prepared = JSON.parse(readFileSync(accountsPath, "utf8"))
  const { runId, accounts, password, seed } = prepared
  if (!seed) {
    throw new Error(
      "accounts file has no staging seed; run scripts/e2e-ep03-seed.mjs on the staging API machine first",
    )
  }
  run.runId = runId

  const ready = await api("/v1/health/ready")
  requireCheck(
    ready.status === 200 && ready.json?.status === "ready" && ready.json?.checks?.database === "ok",
    `staging readiness is ready (release ${ready.json?.releaseSha ?? "missing"}, database ${ready.json?.checks?.database ?? "missing"})`,
  )
  requireCheck(
    ready.json.environment === expectEnvironment,
    `staging readiness reports environment ${ready.json.environment}`,
  )
  requireCheck(
    typeof ready.json.releaseSha === "string" && /^[0-9a-f]{40}$/.test(ready.json.releaseSha),
    "staging readiness reports the deployed release digest",
  )
  run.digest = {
    releaseSha: ready.json.releaseSha,
    environment: ready.json.environment,
    status: ready.json.status,
    database: ready.json.checks?.database ?? null,
    checkedAt: new Date().toISOString(),
  }

  const pro = await signInAccount(accounts.pro, password, "professional")
  const client = await signInAccount(accounts.client, password, "client")
  const tier0 = await signInAccount(accounts.tier0, password, "tier0")
  const unverified = await signInAccount(accounts.unverified, password, "unverified")
  const outsider = await signInAccount(accounts.outsider, password, "outsider")

  await activate(pro.cookie, "services.offer", "verified professional activates Offer services")
  await activate(client.cookie, "services.hire", "client activates Hire")
  await activate(tier0.cookie, "services.offer", "tier_0 professional activates Offer services")
  await activate(
    unverified.cookie,
    "services.offer",
    "unverified professional activates Offer services",
  )

  const proSession = (await api("/v1/session", { cookie: pro.cookie })).json
  const clientSession = (await api("/v1/session", { cookie: client.cookie })).json
  const tier0Session = (await api("/v1/session", { cookie: tier0.cookie })).json
  const unverifiedSession = (await api("/v1/session", { cookie: unverified.cookie })).json

  check(
    proSession.kycTier === "tier_1" &&
      [
        "services.service.publish",
        "services.job.apply",
        "services.engagement.deliver",
        "services.earnings.receive",
      ].every((capability) => proSession.capabilities.includes(capability)),
    "seeded professional holds publish, apply, deliver and earnings capabilities at tier_1",
  )
  check(
    clientSession.kycTier === "tier_1" &&
      ["services.job.post", "services.application.review", "services.engagement.fund"].every(
        (capability) => clientSession.capabilities.includes(capability),
      ),
    "seeded client holds post, review and fund capabilities at tier_1",
  )
  check(
    tier0Session.kycTier === "tier_0" &&
      ["services.service.publish", "services.job.apply", "services.engagement.deliver"].every(
        (capability) => tier0Session.capabilities.includes(capability),
      ) &&
      !tier0Session.capabilities.includes("services.earnings.receive"),
    "tier_0 professional has publish/apply/deliver but not earnings.receive",
  )
  check(
    !unverifiedSession.capabilities.includes("services.service.publish") &&
      !unverifiedSession.capabilities.includes("services.job.apply") &&
      !unverifiedSession.capabilities.includes("services.engagement.deliver"),
    "unverified professional has no publish, apply or deliver capability",
  )

  // --- Full two-party cycle ------------------------------------------------
  const listingTitle = `EP03-${runId} published service`
  const listing = await api("/v1/services/listings", {
    method: "POST",
    cookie: pro.cookie,
    body: {
      title: listingTitle,
      description: "Synthetic staging E2E service listing.",
      professionId: null,
      skills: ["staging"],
      rateAmount: "2500.0000",
      currency: "NGN",
    },
  })
  requireCheck(
    listing.status === 201 && listing.json?.status === "DRAFT",
    "verified professional creates a service listing draft",
  )
  const listingId = listing.json.id
  const publishedListing = await api(`/v1/services/listings/${listingId}/publish`, {
    method: "POST",
    cookie: pro.cookie,
  })
  check(
    publishedListing.status === 200 && publishedListing.json?.status === "PUBLISHED",
    "verified professional publishes the service listing",
  )

  const discovery = await api(
    `/v1/services/listings?q=${encodeURIComponent(listingTitle)}&limit=100`,
    { cookie: client.cookie },
  )
  check(
    discovery.status === 200 &&
      Array.isArray(discovery.json?.data) &&
      discovery.json.data.some((item) => item.id === listingId),
    "requester discovers the published service through server-side search",
  )

  const jobId = await createJobAndPublish(
    client.cookie,
    `EP03-${runId} staging job`,
    "Synthetic staging E2E job.",
    "1000.0000",
  )
  check(Boolean(jobId), "requester posts and publishes a job")

  const applicationId = await createApplicationAndSubmit(
    pro.cookie,
    jobId,
    "Synthetic staging E2E application.",
    "1000.0000",
  )
  check(Boolean(applicationId), "verified professional submits an application")
  await acceptApplication(client.cookie, jobId, applicationId)
  check(true, "client accepts the professional's application")

  const { engagementId, milestoneId } = await createEngagement(
    client.cookie,
    applicationId,
    "Staging E2E milestone",
    "1000.0000",
  )
  check(true, "client creates the engagement from the accepted application")
  run.ids = { listingId, jobId, applicationId, engagementId, milestoneId }

  await fundMilestone(
    client.cookie,
    engagementId,
    milestoneId,
    "client funds the milestone into escrow",
  )
  const deliverable = await deliverMilestone(
    pro.cookie,
    engagementId,
    milestoneId,
    "Synthetic staging deliverable.",
  )
  check(
    deliverable.status === 201 && Boolean(deliverable.json?.id),
    "professional submits the milestone deliverable",
  )
  const approved = await approveMilestone(client.cookie, engagementId, milestoneId)
  check(
    approved.status === 200 &&
      approved.json?.status === "APPROVED" &&
      approved.json?.releaseEligibility?.eligible === true &&
      approved.json?.releaseEligibility?.reasonCode === "CLIENT_ACCEPTED",
    "client approves the milestone and server marks it release-eligible",
  )

  const released = await releaseMilestone(client.cookie, engagementId, milestoneId)
  check(
    released.status === 200 &&
      released.json?.escrowIn === "1000.0000" &&
      released.json?.released === "1000.0000" &&
      released.json?.held === "0.0000" &&
      released.json?.refunded === "0.0000" &&
      minorUnits(released.json?.platformFee ?? "0.0000") > 0n,
    "client releases the milestone; escrow releases and platform fee is posted",
  )

  const detail = await api(`/v1/services/engagements/${engagementId}`, { cookie: client.cookie })
  check(
    detail.status === 200 &&
      detail.json?.status === "COMPLETED" &&
      Boolean(detail.json?.completedAt),
    "engagement completes when all milestones are released",
  )

  const engagementEarnings = await api(`/v1/services/engagements/${engagementId}/earnings`, {
    cookie: pro.cookie,
  })
  const earningsEntry = engagementEarnings.json?.entries?.find(
    (entry) => entry.milestoneId === milestoneId,
  )
  const earningsSummary = engagementEarnings.json?.summary
  check(
    engagementEarnings.status === 200 &&
      Boolean(earningsEntry) &&
      earningsEntry.gross === "1000.0000" &&
      earningsEntry.fee === released.json?.platformFee &&
      minorUnits(earningsEntry.gross) ===
        minorUnits(earningsEntry.fee) + minorUnits(earningsEntry.net),
    "earnings show server-computed gross, fee and net matching the release",
  )
  const callerEarnings = await api("/v1/services/earnings", { cookie: pro.cookie })
  check(
    callerEarnings.status === 200 &&
      callerEarnings.json?.summary?.gross === earningsSummary?.gross &&
      callerEarnings.json?.summary?.fee === earningsSummary?.fee &&
      callerEarnings.json?.summary?.net === earningsSummary?.net &&
      callerEarnings.json?.entries?.some((entry) => entry.id === earningsEntry.id),
    "caller earnings read model matches the engagement earnings",
  )

  const clientReview = await api(`/v1/services/engagements/${engagementId}/reviews`, {
    method: "POST",
    cookie: client.cookie,
    body: { rating: 5, comment: "Synthetic staging review from client." },
  })
  check(
    clientReview.status === 201 && clientReview.json?.status === "SUBMITTED",
    "client submits a review after completion",
  )
  const proReview = await api(`/v1/services/engagements/${engagementId}/reviews`, {
    method: "POST",
    cookie: pro.cookie,
    body: { rating: 5, comment: "Synthetic staging review from professional." },
  })
  check(proReview.status === 201, "professional submits a review after completion")
  const reviewsForClient = await api(`/v1/services/engagements/${engagementId}/reviews`, {
    cookie: client.cookie,
  })
  check(
    reviewsForClient.status === 200 &&
      reviewsForClient.json?.windowOpen === true &&
      reviewsForClient.json?.canSubmit === false &&
      reviewsForClient.json?.myReview?.status === "REVEALED" &&
      reviewsForClient.json?.counterpartyReview?.status === "REVEALED",
    "double-blind reviews reveal to both parties after both submit",
  )

  const thread = await api("/v1/messaging/threads", {
    method: "POST",
    cookie: client.cookie,
    body: { contextType: "engagement", contextId: engagementId },
  })
  check(
    thread.status === 201 && Boolean(thread.json?.id),
    "client opens an engagement-scoped message thread",
  )
  const threadId = thread.json.id
  const message = await api(`/v1/messaging/threads/${threadId}/messages`, {
    method: "POST",
    cookie: client.cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: { body: "Synthetic staging message from client." },
  })
  check(
    message.status === 201 && message.json?.body === "Synthetic staging message from client.",
    "client sends a message in the engagement thread",
  )
  const reply = await api(`/v1/messaging/threads/${threadId}/messages`, {
    method: "POST",
    cookie: pro.cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: { body: "Synthetic staging reply from professional." },
  })
  check(reply.status === 201, "professional replies in the engagement thread")
  const threadMessages = await api(`/v1/messaging/threads/${threadId}/messages`, {
    cookie: pro.cookie,
  })
  check(
    threadMessages.status === 200 &&
      Array.isArray(threadMessages.json) &&
      threadMessages.json.some((item) => item.id === message.json.id) &&
      threadMessages.json.some((item) => item.id === reply.json.id),
    "participants read the thread messages",
  )

  const statement = await api(`/v1/services/engagements/${engagementId}/escrow`, {
    cookie: client.cookie,
  })
  check(
    statement.status === 200 &&
      statement.json?.escrowIn === "1000.0000" &&
      statement.json?.released === "1000.0000" &&
      statement.json?.held === "0.0000" &&
      statement.json?.refunded === "0.0000" &&
      minorUnits(statement.json?.platformFee ?? "0.0000") > 0n,
    "reconciliation statement shows escrow in, release out and platform fee",
  )
  run.reconciliation = {
    engagementId,
    currency: statement.json?.currency,
    escrowIn: statement.json?.escrowIn,
    released: statement.json?.released,
    platformFee: statement.json?.platformFee,
    held: statement.json?.held,
    refunded: statement.json?.refunded,
    gross: earningsEntry?.gross,
    fee: earningsEntry?.fee,
    net: earningsEntry?.net,
  }
  console.log(
    `RECON  escrowIn=${statement.json?.escrowIn} released=${statement.json?.released} platformFee=${statement.json?.platformFee} held=${statement.json?.held} refunded=${statement.json?.refunded}`,
  )

  // --- Deny paths ----------------------------------------------------------
  const unverifiedDraftTitle = `EP03-${runId} unverified draft`
  const unverifiedListing = await api("/v1/services/listings", {
    method: "POST",
    cookie: unverified.cookie,
    body: {
      title: unverifiedDraftTitle,
      description: "Synthetic unverified draft listing.",
      professionId: null,
      skills: ["staging"],
      rateAmount: "1500.0000",
      currency: "NGN",
    },
  })
  check(
    unverifiedListing.status === 201 && unverifiedListing.json?.status === "DRAFT",
    "unverified professional may hold a private listing draft",
  )
  const unverifiedPublish = await api(
    `/v1/services/listings/${unverifiedListing.json.id}/publish`,
    { method: "POST", cookie: unverified.cookie },
  )
  check(
    unverifiedPublish.status === 403 && errorCode(unverifiedPublish) === "VERIFICATION_REQUIRED",
    "unverified professional cannot publish a service",
  )
  const draftDiscovery = await api(
    `/v1/services/listings?q=${encodeURIComponent(unverifiedDraftTitle)}&limit=100`,
    { cookie: client.cookie },
  )
  check(
    draftDiscovery.status === 200 &&
      Array.isArray(draftDiscovery.json?.data) &&
      !draftDiscovery.json.data.some((item) => item.id === unverifiedListing.json.id),
    "unverified listing draft stays out of public discovery",
  )

  const applyDenyJobId = await createJobAndPublish(
    client.cookie,
    `EP03-${runId} unverified apply deny`,
    "Synthetic staging job for the unverified apply deny path.",
    "200.0000",
  )
  const unverifiedApplication = await api(`/v1/services/jobs/${applyDenyJobId}/applications`, {
    method: "POST",
    cookie: unverified.cookie,
    body: {
      coverNote: "Synthetic unverified application draft.",
      proposedAmount: "200.0000",
      currency: "NGN",
    },
  })
  check(
    unverifiedApplication.status === 201 && unverifiedApplication.json?.status === "DRAFT",
    "unverified professional may hold a private application draft",
  )
  const unverifiedSubmit = await api(
    `/v1/services/applications/${unverifiedApplication.json.id}/submit`,
    { method: "POST", cookie: unverified.cookie },
  )
  check(
    unverifiedSubmit.status === 403 && errorCode(unverifiedSubmit) === "VERIFICATION_REQUIRED",
    "unverified professional cannot apply to a job",
  )

  const denyEngagement = seed.denyEngagement
  await fundMilestone(
    client.cookie,
    denyEngagement.engagementId,
    denyEngagement.milestoneId,
    "client funds the unverified deny engagement (staging setup)",
  )
  const unverifiedDeliver = await deliverMilestone(
    unverified.cookie,
    denyEngagement.engagementId,
    denyEngagement.milestoneId,
    "Synthetic unverified deliverable attempt.",
  )
  check(
    unverifiedDeliver.status === 403 && errorCode(unverifiedDeliver) === "VERIFICATION_REQUIRED",
    "unverified professional cannot accept or deliver work",
  )
  run.deny.unverified = {
    publish: errorCode(unverifiedPublish),
    apply: errorCode(unverifiedSubmit),
    deliver: errorCode(unverifiedDeliver),
  }

  // tier_0 professional: verified identity/trade, no KYC tier. The engagement
  // reaches approved delivery, then release must be refused with KYC_REQUIRED
  // and the escrow must remain held.
  const tier0JobId = await createJobAndPublish(
    client.cookie,
    `EP03-${runId} tier0 deny job`,
    "Synthetic staging job for the tier_0 deny path.",
    "100.0000",
  )
  const tier0ApplicationId = await createApplicationAndSubmit(
    tier0.cookie,
    tier0JobId,
    "Synthetic tier_0 application.",
    "100.0000",
  )
  await acceptApplication(client.cookie, tier0JobId, tier0ApplicationId)
  const tier0Engagement = await createEngagement(
    client.cookie,
    tier0ApplicationId,
    "Staging tier_0 deny milestone",
    "100.0000",
  )
  await fundMilestone(
    client.cookie,
    tier0Engagement.engagementId,
    tier0Engagement.milestoneId,
    "client funds the tier_0 deny milestone",
  )
  const tier0Deliverable = await deliverMilestone(
    tier0.cookie,
    tier0Engagement.engagementId,
    tier0Engagement.milestoneId,
    "Synthetic tier_0 deliverable.",
  )
  check(tier0Deliverable.status === 201, "tier_0 professional can deliver work while verified")
  const tier0Approved = await approveMilestone(
    client.cookie,
    tier0Engagement.engagementId,
    tier0Engagement.milestoneId,
  )
  check(tier0Approved.status === 200, "client approves the tier_0 milestone")
  const tier0Release = await releaseMilestone(
    client.cookie,
    tier0Engagement.engagementId,
    tier0Engagement.milestoneId,
  )
  check(
    tier0Release.status === 403 && errorCode(tier0Release) === "KYC_REQUIRED",
    "tier_0 professional cannot receive released earnings",
  )
  const tier0Statement = await api(
    `/v1/services/engagements/${tier0Engagement.engagementId}/escrow`,
    { cookie: client.cookie },
  )
  check(
    tier0Statement.status === 200 &&
      tier0Statement.json?.held === "100.0000" &&
      tier0Statement.json?.released === "0.0000",
    "tier_0 release refusal leaves the escrow held",
  )
  const tier0Eligibility = await api("/v1/services/earnings/withdrawal-eligibility", {
    cookie: tier0.cookie,
  })
  check(
    tier0Eligibility.status === 200 &&
      tier0Eligibility.json?.eligible === false &&
      tier0Eligibility.json?.tier === "tier_0" &&
      tier0Eligibility.json?.reasonCode === "KYC_REQUIRED",
    "tier_0 withdrawal eligibility is refused with KYC_REQUIRED",
  )
  const tier0Withdraw = await api("/v1/wallet/withdrawals", {
    method: "POST",
    cookie: tier0.cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      payoutAccountId: "99999999-9999-4999-8999-999999999999",
      amount: "50.0000",
      currency: "NGN",
    },
  })
  check(
    tier0Withdraw.status === 403 && errorCode(tier0Withdraw) === "KYC_REQUIRED",
    "tier_0 professional cannot withdraw",
  )
  run.deny.tier0 = {
    release: errorCode(tier0Release),
    withdrawalEligibility: tier0Eligibility.json?.reasonCode,
    withdraw: errorCode(tier0Withdraw),
  }

  // Open a real dispute on the tier_0 milestone (approved, escrow still held)
  // so non-party read denials cover a real dispute record.
  const dispute = await api(`/v1/services/engagements/${tier0Engagement.engagementId}/disputes`, {
    method: "POST",
    cookie: client.cookie,
    body: {
      milestoneId: tier0Engagement.milestoneId,
      reason: "Synthetic staging dispute for non-party read denial.",
    },
  })
  check(
    dispute.status === 201 && dispute.json?.status === "OPENED",
    "client opens a services dispute on the held milestone",
  )
  const disputeId = dispute.json?.id

  const nonPartyReads = [
    ["contract", `/v1/services/engagements/${engagementId}`, "non-party cannot read the contract"],
    [
      "milestone",
      `/v1/services/engagements/${engagementId}/milestones/${milestoneId}`,
      "non-party cannot read the milestone",
    ],
    [
      "escrow",
      `/v1/services/engagements/${engagementId}/escrow`,
      "non-party cannot read the escrow statement",
    ],
    [
      "messages",
      `/v1/messaging/threads/${threadId}/messages`,
      "non-party cannot read the messages",
    ],
    ["thread", `/v1/messaging/threads/${threadId}`, "non-party cannot read the message thread"],
    ["dispute", `/v1/services/disputes/${disputeId}`, "non-party cannot read the dispute"],
    [
      "disputeEvidence",
      `/v1/services/disputes/${disputeId}/evidence`,
      "non-party cannot read dispute evidence",
    ],
    [
      "engagementDisputes",
      `/v1/services/engagements/${engagementId}/disputes`,
      "non-party cannot list engagement disputes",
    ],
    [
      "milestones",
      `/v1/services/engagements/${engagementId}/milestones`,
      "non-party cannot list milestones",
    ],
    [
      "appointments",
      `/v1/services/engagements/${engagementId}/appointments`,
      "non-party cannot read appointments",
    ],
    [
      "reviews",
      `/v1/services/engagements/${engagementId}/reviews`,
      "non-party cannot read reviews",
    ],
    [
      "engagementEarnings",
      `/v1/services/engagements/${engagementId}/earnings`,
      "non-party cannot read engagement earnings",
    ],
  ]
  for (const [key, pathname, message] of nonPartyReads) {
    const response = await api(pathname, { cookie: outsider.cookie })
    check(response.status === 404, message)
    run.deny[key] = response.status
  }

  // Client-supplied rank, fee and eligibility fields are rejected at the API
  // contract boundary; the server owns all of them.
  const rankQuery = await api("/v1/services/listings?q=staging&score=100&rank=boost", {
    cookie: client.cookie,
  })
  check(
    rankQuery.status === 400 && errorCode(rankQuery) === "VALIDATION_FAILED",
    "client cannot supply rank or score parameters to discovery",
  )
  const jobRankQuery = await api("/v1/services/jobs?rank=boost&weight=100", {
    cookie: client.cookie,
  })
  check(
    jobRankQuery.status === 400 && errorCode(jobRankQuery) === "VALIDATION_FAILED",
    "client cannot supply rank or weight parameters to job discovery",
  )
  const forgedEngagement = await api("/v1/services/engagements", {
    method: "POST",
    cookie: client.cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      applicationId,
      releaseArrangement: "milestone",
      feeBps: 0,
      releaseEligibility: "CLIENT_ACCEPTED",
      totalAmount: "1.0000",
    },
  })
  check(
    forgedEngagement.status === 400 && errorCode(forgedEngagement) === "VALIDATION_FAILED",
    "client cannot supply fee, eligibility or total amount on engagement creation",
  )
  const forgedFund = await api(`/v1/services/engagements/${engagementId}/fund`, {
    method: "POST",
    cookie: client.cookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: { milestoneId, amount: "1.0000", fee: "0.0000" },
  })
  check(
    forgedFund.status === 400 && errorCode(forgedFund) === "VALIDATION_FAILED",
    "client cannot supply an amount or fee when funding escrow",
  )
  const forgedRelease = await releaseMilestone(client.cookie, engagementId, milestoneId, {
    platformFee: "0.0000",
    releaseEligibility: "CLIENT_ACCEPTED",
  })
  check(
    forgedRelease.status === 400 && errorCode(forgedRelease) === "VALIDATION_FAILED",
    "client cannot supply a platform fee or eligibility when releasing",
  )
  run.deny.clientAuthority = {
    listingRankQuery: errorCode(rankQuery),
    jobRankQuery: errorCode(jobRankQuery),
    engagementBody: errorCode(forgedEngagement),
    fundBody: errorCode(forgedFund),
    releaseBody: errorCode(forgedRelease),
  }

  note(
    "all staging evidence uses synthetic accounts and Paystack test-mode staging; no production path was touched",
  )
}

try {
  if (prepareOnly) {
    await prepareAccounts()
  } else {
    await runSuite()
  }
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error))
  console.error(`FAIL  ${failures.at(-1)}`)
}

run.finishedAt = new Date().toISOString()
run.pass = passLines
run.fail = failures
mkdirSync(path.dirname(outPath), { recursive: true })
writeFileSync(outPath, `${JSON.stringify(run, null, 2)}\n`)

if (failures.length) {
  console.error(`\ne2e:ep03: FAILED — ${failures.length} check(s); wrote ${outPath}`)
  process.exit(1)
}
console.log(`\ne2e:ep03: OK — ${passLines.length} PASS line(s); wrote ${outPath}`)
