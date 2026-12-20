#!/usr/bin/env node
// EP-03 staging E2E setup (EP-03-060).
//
// The EP-03 E2E run needs synthetic accounts that can exercise the real
// deployed flow. This script is run on the deployed staging API machine (where
// DATABASE_URL is available) and does only the setup that product APIs cannot
// legitimately do for synthetic test accounts:
//
//   - approves the synthetic professional's identity, trade and kyc lanes and
//     the synthetic client's kyc lane through the existing audited control
//     functions (admin.open_verification_review +
//     admin.record_verification_decision), using admin@hivorr.com as the
//     reviewer;
//   - inserts one effective-dated NGN fee configuration row if none exists
//     (operator configuration, BD-D02; no rate is hard-coded in the product);
//   - seeds a synthetic client wallet float through an append-only ledger
//     deposit entry (test-mode staging only; no real money moves);
//   - prepares one unverified-professional engagement for the "cannot accept
//     work" deny path by creating a job/application/engagement through the
//     product API and placing the draft application into SUBMITTED so the
//     client can accept it. The deployed deliver endpoint is what denies the
//     unverified professional later in the E2E run.
//
// It never prints secrets or passwords and writes no real personal data.
//
// Usage (on the staging API machine, after `e2e-ep03.mjs --prepare`):
//   node scripts/e2e-ep03-seed.mjs --accounts /app/ep03-accounts.json
//   node scripts/e2e-ep03-seed.mjs --accounts artifacts/e2e/ep03-accounts.json \
//     --api-base http://127.0.0.1:3000/v1   # local verification

import { randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"

const args = process.argv.slice(2)
function flag(name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const accountsPath = path.resolve(flag("--accounts", "/app/ep03-accounts.json"))
const outPath = path.resolve(flag("--out", accountsPath))
const accounts = JSON.parse(readFileSync(accountsPath, "utf8"))
const base = flag("--base", accounts.base ?? "https://staging.hivorr.com").replace(/\/+$/, "")
const apiBase = flag("--api-base", accounts.apiBase ?? `${base}/api`).replace(/\/+$/, "")
const adminEmail = flag("--admin-email", "admin@hivorr.com").toLowerCase()
const environment = process.env.HIVORR_ENV ?? "staging"
const edgeSecret = process.env.E2E_EDGE_SECRET
const edgeHost = process.env.E2E_EDGE_HOST ?? "staging.hivorr.com"
const floatAmount = "5000.0000"
const denyAmount = "100.0000"
const runId = accounts.runId
const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  console.error("e2e-ep03-seed: DATABASE_URL is required")
  process.exit(2)
}
if (!runId || !accounts.accounts) {
  console.error("e2e-ep03-seed: accounts file is missing runId/accounts")
  process.exit(2)
}

const failures = []
function check(condition, message) {
  if (condition) console.log(`PASS  ${message}`)
  else {
    failures.push(message)
    console.error(`FAIL  ${message}`)
  }
  return Boolean(condition)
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
    signal: AbortSignal.timeout(45_000),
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

async function signIn(email, password) {
  const signedIn = await api("/v1/auth/sign-in", {
    method: "POST",
    body: { email, password },
  })
  if (signedIn.status !== 200) {
    throw new Error(`sign-in for ${email} returned ${signedIn.status}`)
  }
  return signedIn.cookies.map((value) => value.split(";")[0]).join("; ")
}

async function activate(cookie, activityId) {
  const result = await api(`/v1/activities/${encodeURIComponent(activityId)}/activate`, {
    method: "POST",
    cookie,
  })
  if (result.status !== 200) {
    throw new Error(`activity ${activityId} activation returned ${result.status}`)
  }
  return result.json
}

const client = new Client({ connectionString: databaseUrl })
let seeded = null

try {
  await client.connect()
  await client.query("begin")

  const admin = await client.query(
    "select id from identity.users where lower(email) = $1 and status <> 'closed' limit 1",
    [adminEmail],
  )
  if (admin.rowCount === 0) {
    throw new Error(`reviewer account ${adminEmail} was not found on this environment`)
  }
  const adminUserId = admin.rows[0].id

  const approvedLanes = []
  async function approveLane(accountId, lane, requestedTier = null) {
    const existing = await client.query(
      "select id, state from profile.verification_cases where account_id = $1 and lane = $2",
      [accountId, lane],
    )
    if (existing.rowCount > 0) {
      if (existing.rows[0].state === "APPROVED") {
        approvedLanes.push(`${lane}:already-approved`)
        return
      }
      throw new Error(`verification case for ${lane} is in state ${existing.rows[0].state}`)
    }

    const created = await client.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'SUBMITTED')
       returning id`,
      [accountId, lane],
    )
    const submission = await client.query(
      `insert into profile.verification_submissions
         (case_id, account_id, lane, state, submitted_at, requested_kyc_tier)
       values ($1, $2, $3, 'SUBMITTED', now(), $4)
       returning id`,
      [created.rows[0].id, accountId, lane, requestedTier],
    )
    const review = await client.query(
      "select case_id from admin.open_verification_review($1, $2, $3, $4)",
      [adminUserId, accountId, submission.rows[0].id, `EP-03 staging E2E ${lane} seed`],
    )
    await client.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, content_type, size_bytes, sha256, scan_state)
       values ($1, $2, $3, 'application/pdf', 2048, $4, 'CLEAN')`,
      [
        submission.rows[0].id,
        accountId,
        `staging-seed/ep03/${runId}/${accountId}-${lane}.pdf`,
        "e".repeat(64),
      ],
    )
    await client.query("select * from admin.record_verification_decision($1, $2, 'approve', $3)", [
      adminUserId,
      review.rows[0].case_id,
      "EP-03 staging E2E synthetic verification seed",
    ])
    const state = await client.query("select state from profile.verification_cases where id = $1", [
      created.rows[0].id,
    ])
    if (state.rows[0]?.state !== "APPROVED") {
      throw new Error(`verification case for ${lane} did not reach APPROVED`)
    }
    approvedLanes.push(`${lane}:approved`)
  }

  const proId = accounts.accounts.pro.accountId
  const clientId = accounts.accounts.client.accountId
  const tier0Id = accounts.accounts.tier0.accountId

  await approveLane(proId, "identity")
  await approveLane(proId, "trade")
  await approveLane(proId, "kyc", "tier_1")
  await approveLane(clientId, "kyc", "tier_1")
  await approveLane(tier0Id, "identity")
  await approveLane(tier0Id, "trade")

  const tierRows = await client.query(
    `select a.id, a.kyc_tier from identity.accounts a where a.id = any($1::uuid[])`,
    [[proId, clientId, tier0Id]],
  )
  const tiers = Object.fromEntries(tierRows.rows.map((row) => [row.id, row.kyc_tier]))
  if (tiers[proId] !== "tier_1" || tiers[clientId] !== "tier_1" || tiers[tier0Id] !== "tier_0") {
    throw new Error(`unexpected seeded KYC tiers: ${JSON.stringify(tiers)}`)
  }

  // Effective-dated fee configuration. Staging is a synthetic test environment;
  // seed one 10% NGN row only when the table has no rows. If rows already exist
  // they are authoritative and must resolve unambiguously.
  const feeRows = await client.query(
    `select id, rate_bps, effective_from, effective_to
       from services.fee_configurations
      where currency = 'NGN'
        and effective_from <= now()
        and (effective_to is null or effective_to > now())
      order by effective_from asc, id asc`,
  )
  let fee
  if (feeRows.rowCount === 0) {
    const anyFees = await client.query(
      "select count(*)::int as count from services.fee_configurations where currency = 'NGN'",
    )
    if (anyFees.rows[0].count > 0) {
      throw new Error("NGN fee configuration rows exist but none is effective now")
    }
    const inserted = await client.query(
      `insert into services.fee_configurations (rate_bps, currency, effective_from, created_by)
       values (1000, 'NGN', '2026-12-20T00:00:00.000Z', $1)
       returning id, rate_bps`,
      [adminUserId],
    )
    fee = { id: inserted.rows[0].id, rateBps: Number(inserted.rows[0].rate_bps), seeded: true }
  } else if (feeRows.rowCount === 1) {
    fee = { id: feeRows.rows[0].id, rateBps: Number(feeRows.rows[0].rate_bps), seeded: false }
  } else {
    throw new Error(`ambiguous effective fee configuration rows: ${feeRows.rowCount}`)
  }

  // Synthetic client wallet float via an append-only ledger deposit entry.
  await client.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('user_wallet', 'account', $1, 'NGN')
     on conflict do nothing`,
    [clientId],
  )
  await client.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('platform_clearing', 'platform', null, 'NGN')
     on conflict do nothing`,
  )
  const wallet = await client.query(
    `select id from finance.ledger_accounts
      where kind = 'user_wallet' and owner_type = 'account' and owner_id = $1 and currency = 'NGN'`,
    [clientId],
  )
  const clearing = await client.query(
    `select id from finance.ledger_accounts
      where kind = 'platform_clearing' and owner_type = 'platform' and owner_id is null
        and currency = 'NGN'`,
  )
  const floatReference = `EP03-E2E-FLOAT-${runId}`
  const floatIdempotency = `ep03-e2e-float:${runId}`
  const existingFloat = await client.query(
    "select id from finance.journal_entries where idempotency_key = $1",
    [floatIdempotency],
  )
  let floatEntryId = existingFloat.rows[0]?.id ?? null
  if (!floatEntryId) {
    const insertedEntry = await client.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key, created_by)
       values ('deposit', $1, 'NGN', 'services.hire', $2, $3)
       returning id`,
      [floatReference, floatIdempotency, accounts.accounts.client.userId],
    )
    floatEntryId = insertedEntry.rows[0].id
    await client.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values
         ($1, $2, 'debit', $3::numeric, 'NGN', 'services.hire'),
         ($1, $4, 'credit', $3::numeric, 'NGN', 'services.hire')`,
      [floatEntryId, wallet.rows[0].id, floatAmount, clearing.rows[0].id],
    )
  }
  await client.query(
    `insert into platform.audit_log
       (actor_type, actor_id, actor_audience, environment, action, target_type, target_id,
        after_summary)
     values ('system', null, 'system', $1, 'system.staging_e2e_seed', 'account', $2, $3::jsonb)`,
    [
      environment,
      clientId,
      JSON.stringify({
        runId,
        purpose: "EP-03 staging E2E synthetic setup",
        feeConfigurationId: fee.id,
        feeRateBps: fee.rateBps,
        floatJournalEntryId: floatEntryId,
        floatAmount,
        verificationLanes: approvedLanes,
      }),
    ],
  )

  await client.query("commit")

  // Create one unverified-professional engagement through the product API.
  // The draft application is moved to SUBMITTED by the staging seed only so
  // the client can accept it; the deliver endpoint's capability check is the
  // deployed deny path proven by the E2E run.
  const clientCookie = await signIn(accounts.accounts.client.email, accounts.password)
  const unverifiedCookie = await signIn(accounts.accounts.unverified.email, accounts.password)
  await activate(clientCookie, "services.hire")
  await activate(unverifiedCookie, "services.offer")

  const createdJob = await api("/v1/services/jobs", {
    method: "POST",
    cookie: clientCookie,
    body: {
      title: `EP03-${runId} unverified accept deny`,
      description: "Synthetic staging setup for the unverified deliver deny path.",
      budgetAmount: denyAmount,
      currency: "NGN",
      locationText: "Remote",
    },
  })
  if (createdJob.status !== 201) {
    throw new Error(
      `deny job create returned ${createdJob.status}: ${createdJob.text.slice(0, 200)}`,
    )
  }
  const denyJobId = createdJob.json.id
  const publishedJob = await api(`/v1/services/jobs/${denyJobId}/publish`, {
    method: "POST",
    cookie: clientCookie,
  })
  if (publishedJob.status !== 200) {
    throw new Error(`deny job publish returned ${publishedJob.status}`)
  }
  const draftApplication = await api(`/v1/services/jobs/${denyJobId}/applications`, {
    method: "POST",
    cookie: unverifiedCookie,
    body: {
      coverNote: "Synthetic staging unverified draft application.",
      proposedAmount: denyAmount,
      currency: "NGN",
    },
  })
  if (draftApplication.status !== 201) {
    throw new Error(
      `deny application create returned ${draftApplication.status}: ${draftApplication.text.slice(0, 200)}`,
    )
  }
  const denyApplicationId = draftApplication.json.id
  const promoted = await client.query(
    `update services.applications
        set status = 'SUBMITTED', submitted_at = now(), updated_at = now()
      where id = $1 and status = 'DRAFT'
      returning id, status`,
    [denyApplicationId],
  )
  if (promoted.rowCount !== 1) {
    throw new Error("deny application was not in DRAFT state for staging seed")
  }
  const accepted = await api(
    `/v1/services/jobs/${denyJobId}/applications/${denyApplicationId}/decision`,
    {
      method: "POST",
      cookie: clientCookie,
      body: { decision: "ACCEPT", reason: "Staging E2E unverified deny setup" },
    },
  )
  if (accepted.status !== 200 || accepted.json?.status !== "ACCEPTED") {
    throw new Error(`deny application accept returned ${accepted.status}`)
  }
  const denyEngagement = await api("/v1/services/engagements", {
    method: "POST",
    cookie: clientCookie,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      applicationId: denyApplicationId,
      releaseArrangement: "milestone",
      milestones: [
        {
          title: "Unverified deliver deny milestone",
          description: "Synthetic staging deny-path milestone.",
          amount: denyAmount,
        },
      ],
    },
  })
  if (denyEngagement.status !== 201) {
    throw new Error(
      `deny engagement create returned ${denyEngagement.status}: ${denyEngagement.text.slice(0, 200)}`,
    )
  }
  const denyMilestoneId = denyEngagement.json.milestones?.[0]?.id
  if (!denyEngagement.json.id || !denyMilestoneId) {
    throw new Error("deny engagement did not return its milestone")
  }

  seeded = {
    seededAt: new Date().toISOString(),
    adminEmail,
    fee,
    verification: {
      pro: ["identity", "trade", "kyc"],
      client: ["kyc"],
      tier0: ["identity", "trade"],
    },
    float: {
      journalEntryId: floatEntryId,
      amount: floatAmount,
      currency: "NGN",
      reference: floatReference,
    },
    denyEngagement: {
      jobId: denyJobId,
      applicationId: denyApplicationId,
      engagementId: denyEngagement.json.id,
      milestoneId: denyMilestoneId,
      amount: denyAmount,
      currency: "NGN",
      applicationStatusSeeded: true,
    },
  }

  accounts.seed = seeded
  writeFileSync(outPath, `${JSON.stringify(accounts, null, 2)}\n`)

  check(true, `seeded verification lanes (${approvedLanes.join(", ")})`)
  check(true, `seeded NGN fee configuration ${fee.rateBps} bps${fee.seeded ? " (new row)" : ""}`)
  check(true, `seeded client float ledger entry ${floatEntryId} (${floatAmount} NGN)`)
  check(
    true,
    `prepared unverified deny engagement ${denyEngagement.json.id} (${denyAmount} NGN milestone)`,
  )
} catch (error) {
  await client.query("rollback").catch(() => undefined)
  failures.push(error instanceof Error ? error.message : String(error))
  console.error(`FAIL  ${failures.at(-1)}`)
} finally {
  await client.end().catch(() => undefined)
}

if (failures.length) {
  console.error(`\ne2e-ep03-seed: FAILED — ${failures.length} check(s)`)
  process.exit(1)
}
console.log(`\ne2e-ep03-seed: OK — wrote ${path.basename(outPath)}`)
