#!/usr/bin/env node
// EP-04 staging E2E setup (EP-04-060).
//
// The EP-04 E2E run needs synthetic accounts that can exercise the real
// deployed three-party commerce and errand flows. This script is run on the
// deployed staging API machine (where DATABASE_URL is available) and does only
// the setup that product APIs cannot legitimately do for synthetic test
// accounts:
//
//   - approves the synthetic seller/rider and KYC lanes through the existing
//     audited control functions (admin.open_verification_review +
//     admin.record_verification_decision), using admin@hivorr.com as the
//     reviewer;
//   - binds one synthetic verified payout destination for each synthetic payee
//     (seller, rider, tier_0 seller and unapproved lanes) so payee eligibility
//     gates are exercised against the real payout-account lookup;
//   - seeds one synthetic product taxonomy vertical/category for store and
//     product bindings when staging has no product taxonomy rows;
//   - appends effective-dated NGN delivery-fee and seller-commission rows when
//     none is configured (synthetic test-mode values from the EP-04-031
//     fixture; operator configuration, BD-D02; no rate is hard-coded);
//   - seeds synthetic buyer and requester wallet float through append-only
//     ledger deposit entries (test-mode staging only; no real money moves).
//
// It never prints secrets or passwords and writes no real personal data.
//
// Usage (on the staging API machine, after `e2e-ep04.mjs --prepare`):
//   node scripts/e2e-ep04-seed.mjs --accounts /app/ep04-accounts.json
//   node scripts/e2e-ep04-seed.mjs --accounts artifacts/e2e/ep04-accounts.json \
//     --api-base http://127.0.0.1:3000/v1   # local verification

import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"

const args = process.argv.slice(2)
function flag(name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const accountsPath = path.resolve(flag("--accounts", "/app/ep04-accounts.json"))
const outPath = path.resolve(flag("--out", accountsPath))
const accounts = JSON.parse(readFileSync(accountsPath, "utf8"))
const base = flag("--base", accounts.base ?? "https://staging.hivorr.com").replace(/\/+$/, "")
const apiBase = flag("--api-base", accounts.apiBase ?? `${base}/api`).replace(/\/+$/, "")
const adminEmail = flag("--admin-email", "admin@hivorr.com").toLowerCase()
const environment = process.env.HIVORR_ENV ?? "staging"
const edgeSecret = process.env.E2E_EDGE_SECRET
const edgeHost = process.env.E2E_EDGE_HOST ?? "staging.hivorr.com"
const floatAmount = "50000.0000"
const runId = accounts.runId
const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  console.error("e2e-ep04-seed: DATABASE_URL is required")
  process.exit(2)
}
if (!runId || !accounts.accounts) {
  console.error("e2e-ep04-seed: accounts file is missing runId/accounts")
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
      [adminUserId, accountId, submission.rows[0].id, `EP-04 staging E2E ${lane} seed`],
    )
    await client.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, doc_kind, object_key, content_type, size_bytes,
          sha256, scan_state)
       values ($1, $2, $3, $4, 'application/pdf', 2048, $5, 'CLEAN')`,
      [
        submission.rows[0].id,
        accountId,
        lane === "identity" || lane === "kyc" ? "id_document" : "supporting",
        `staging-seed/ep04/${runId}/${accountId}-${lane}.pdf`,
        "f".repeat(64),
      ],
    )
    await client.query("select * from admin.record_verification_decision($1, $2, 'approve', $3)", [
      adminUserId,
      review.rows[0].case_id,
      "EP-04 staging E2E synthetic verification seed",
    ])
    const state = await client.query("select state from profile.verification_cases where id = $1", [
      created.rows[0].id,
    ])
    if (state.rows[0]?.state !== "APPROVED") {
      throw new Error(`verification case for ${lane} did not reach APPROVED`)
    }
    approvedLanes.push(`${lane}:approved`)
  }

  const ids = Object.fromEntries(
    Object.entries(accounts.accounts).map(([role, account]) => [role, account.accountId]),
  )

  // Approved seller/rider lanes and KYC tiers.
  for (const lane of ["identity", "seller"]) await approveLane(ids.seller, lane)
  await approveLane(ids.seller, "kyc", "tier_1")
  for (const lane of ["identity", "logistics"]) await approveLane(ids.rider, lane)
  await approveLane(ids.rider, "kyc", "tier_1")

  // tier_0 payee: approved identity/seller lanes, KYC stays tier_0.
  for (const lane of ["identity", "seller"]) await approveLane(ids.tier0seller, lane)

  // Unapproved seller: approved identity + KYC, missing seller lane.
  await approveLane(ids.unapprovedSeller, "identity")
  await approveLane(ids.unapprovedSeller, "kyc", "tier_1")

  // Unapproved rider: approved identity + KYC, missing logistics lane.
  await approveLane(ids.unapprovedRider, "identity")
  await approveLane(ids.unapprovedRider, "kyc", "tier_1")

  // Buyers/requester need a financially eligible KYC tier for order checkout
  // and wallet funding.
  await approveLane(ids.buyer, "kyc", "tier_1")
  await approveLane(ids.requester, "kyc", "tier_1")

  const tierRows = await client.query(
    `select a.id, a.kyc_tier from identity.accounts a where a.id = any($1::uuid[])`,
    [Object.values(ids)],
  )
  const tiers = Object.fromEntries(tierRows.rows.map((row) => [row.id, row.kyc_tier]))
  const expectedTiers = {
    [ids.seller]: "tier_1",
    [ids.rider]: "tier_1",
    [ids.buyer]: "tier_1",
    [ids.requester]: "tier_1",
    [ids.unapprovedSeller]: "tier_1",
    [ids.unapprovedRider]: "tier_1",
    [ids.tier0seller]: "tier_0",
  }
  for (const [accountId, expected] of Object.entries(expectedTiers)) {
    if (tiers[accountId] !== expected) {
      throw new Error(`unexpected seeded KYC tier for ${accountId}: ${tiers[accountId]}`)
    }
  }

  // Synthetic verified payout destinations for payee lanes. The ciphertext is
  // a synthetic placeholder (never decrypted by eligibility reads) and the
  // fingerprint is a synthetic hash; no bank details or PII are real.
  const payoutAccounts = {}
  for (const role of ["seller", "rider", "tier0seller", "unapprovedSeller", "unapprovedRider"]) {
    const existingPayout = await client.query(
      `select id from finance.payout_accounts
        where account_id = $1 and status = 'verified'
        order by created_at asc, id asc limit 1`,
      [ids[role]],
    )
    if (existingPayout.rowCount > 0) {
      payoutAccounts[role] = existingPayout.rows[0].id
      continue
    }
    const fingerprint = createHash("sha256")
      .update(`ep04-synthetic-payout:${runId}:${role}`)
      .digest("hex")
    const inserted = await client.query(
      `insert into finance.payout_accounts
         (account_id, bank_code, bank_name, account_name, account_name_normalized,
          account_number_ciphertext, encryption_key_id, account_number_last4,
          account_number_fingerprint, status, provider_reference, verified_at)
       values ($1, '058', 'EP04 Synthetic Test Bank', $2, $3, $4::bytea, $5,
               '0000', $6, 'verified', $7, now())
       returning id`,
      [
        ids[role],
        `EP04 Synthetic ${role}`,
        `ep04 synthetic ${role}`,
        Buffer.alloc(32, 0x04).toString("hex"),
        "ep04-e2e-synthetic-key-v1",
        fingerprint,
        `EP04-SYNTHETIC-PAYOUT-${runId}-${role}`,
      ],
    )
    payoutAccounts[role] = inserted.rows[0].id
  }

  // Synthetic product taxonomy vertical + category when staging has no
  // product taxonomy configuration.
  const existingCategory = await client.query(
    `select id, parent_id from platform.taxonomy_nodes
      where taxonomy = 'product' and level = 'category'
        and slug = 'ep04-e2e-category'
        and effective_from <= now()
        and (effective_to is null or effective_to > now())
        and is_active
      limit 1`,
  )
  let taxonomy
  let taxonomySeeded = false
  if (existingCategory.rowCount > 0) {
    taxonomy = {
      verticalId: existingCategory.rows[0].parent_id,
      categoryId: existingCategory.rows[0].id,
    }
  } else {
    const verticalSlug = "ep04-e2e-vertical"
    const existingVertical = await client.query(
      `select id from platform.taxonomy_nodes
        where taxonomy = 'product' and level = 'vertical' and slug = $1
          and parent_id is null
        limit 1`,
      [verticalSlug],
    )
    let verticalId = existingVertical.rows[0]?.id
    if (!verticalId) {
      const insertedVertical = await client.query(
        `insert into platform.taxonomy_nodes
           (taxonomy, level, parent_id, slug, name, description, effective_from, is_active)
         values ('product', 'vertical', null, $1, 'EP04 Staging Synthetic Vertical', $2,
                 '2026-01-01T00:00:00.000Z', true)
         returning id`,
        [verticalSlug, "Synthetic staging-only taxonomy vertical for EP-04 E2E."],
      )
      verticalId = insertedVertical.rows[0].id
    }
    const insertedCategory = await client.query(
      `insert into platform.taxonomy_nodes
         (taxonomy, level, parent_id, slug, name, description, effective_from, is_active)
       values ('product', 'category', $1, 'ep04-e2e-category', 'EP04 Staging Synthetic Category',
               $2, '2026-01-01T00:00:00.000Z', true)
       returning id`,
      [verticalId, "Synthetic staging-only taxonomy category for EP-04 E2E."],
    )
    taxonomy = { verticalId, categoryId: insertedCategory.rows[0].id }
    taxonomySeeded = true
  }

  // Effective-dated delivery fee configuration (operator configuration,
  // synthetic EP-04-031 fixture values; never production values).
  const deliveryRows = await client.query(
    `select id, base_fee::text as base_fee, included_km::text as included_km,
            per_km_fee::text as per_km_fee, included_kg::text as included_kg,
            per_kg_fee::text as per_kg_fee, rider_share_bps,
            effective_from, effective_to
       from market.delivery_fee_configurations
      where currency = 'NGN'
        and effective_from <= now()
        and (effective_to is null or effective_to > now())
      order by effective_from asc, id asc`,
  )
  let deliveryFee
  if (deliveryRows.rowCount === 0) {
    const anyDelivery = await client.query(
      "select count(*)::int as count from market.delivery_fee_configurations where currency = 'NGN'",
    )
    if (anyDelivery.rows[0].count > 0) {
      throw new Error("NGN delivery fee rows exist but none is effective now")
    }
    const inserted = await client.query(
      `select * from market.create_delivery_fee_configuration(
         $1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric, $6::numeric,
         $7::integer, $8::timestamptz, $9::timestamptz, $10::text
       )`,
      [
        adminUserId,
        "500.0000",
        "3.000",
        "100.0000",
        "5.000",
        "50.0000",
        8000,
        "2026-01-01T00:00:00.000Z",
        null,
        "EP-04 staging E2E synthetic test-mode delivery fee configuration (not production values)",
      ],
    )
    deliveryFee = {
      id: inserted.rows[0].id,
      baseFee: inserted.rows[0].base_fee,
      includedKm: inserted.rows[0].included_km,
      perKmFee: inserted.rows[0].per_km_fee,
      includedKg: inserted.rows[0].included_kg,
      perKgFee: inserted.rows[0].per_kg_fee,
      riderShareBps: Number(inserted.rows[0].rider_share_bps),
      seeded: true,
    }
  } else if (deliveryRows.rowCount === 1) {
    const row = deliveryRows.rows[0]
    deliveryFee = {
      id: row.id,
      baseFee: row.base_fee,
      includedKm: row.included_km,
      perKmFee: row.per_km_fee,
      includedKg: row.included_kg,
      perKgFee: row.per_kg_fee,
      riderShareBps: Number(row.rider_share_bps),
      seeded: false,
    }
  } else {
    throw new Error(`ambiguous effective delivery fee rows: ${deliveryRows.rowCount}`)
  }

  // Effective-dated seller commission schedule (synthetic EP-04-031 fixture
  // windows: 0 bps from 2026-01-01, 500 bps from 2026-07-01).
  const commissionEffective = await client.query(
    `select id, seller_commission_bps, effective_from, effective_to
       from market.seller_commission_configurations
      where currency = 'NGN'
        and effective_from <= now()
        and (effective_to is null or effective_to > now())
      order by effective_from asc, id asc`,
  )
  let sellerCommission
  if (commissionEffective.rowCount === 0) {
    const anyCommission = await client.query(
      `select count(*)::int as count from market.seller_commission_configurations
        where currency = 'NGN'`,
    )
    if (anyCommission.rows[0].count > 0) {
      throw new Error("NGN seller commission rows exist but none is effective now")
    }
    const launch = await client.query(
      `select * from market.create_seller_commission_configuration(
         $1::uuid, $2::integer, $3::timestamptz, $4::timestamptz, $5::text
       )`,
      [
        adminUserId,
        0,
        "2026-01-01T00:00:00.000Z",
        "2026-07-01T00:00:00.000Z",
        "EP-04 staging E2E synthetic test-mode seller commission launch window (not production values)",
      ],
    )
    const current = await client.query(
      `select * from market.create_seller_commission_configuration(
         $1::uuid, $2::integer, $3::timestamptz, $4::timestamptz, $5::text
       )`,
      [
        adminUserId,
        500,
        "2026-07-01T00:00:00.000Z",
        null,
        "EP-04 staging E2E synthetic test-mode seller commission window (not production values)",
      ],
    )
    sellerCommission = {
      id: current.rows[0].id,
      launchId: launch.rows[0].id,
      sellerCommissionBps: Number(current.rows[0].seller_commission_bps),
      effectiveFrom: "2026-07-01T00:00:00.000Z",
      seeded: true,
    }
  } else if (commissionEffective.rowCount === 1) {
    sellerCommission = {
      id: commissionEffective.rows[0].id,
      sellerCommissionBps: Number(commissionEffective.rows[0].seller_commission_bps),
      effectiveFrom: commissionEffective.rows[0].effective_from,
      seeded: false,
    }
  } else {
    throw new Error(`ambiguous effective seller commission rows: ${commissionEffective.rowCount}`)
  }

  // Synthetic buyer and requester wallet float via append-only ledger deposits.
  const floats = {}
  await client.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('platform_clearing', 'platform', null, 'NGN')
     on conflict do nothing`,
  )
  const clearing = await client.query(
    `select id from finance.ledger_accounts
      where kind = 'platform_clearing' and owner_type = 'platform' and owner_id is null
        and currency = 'NGN'`,
  )
  for (const role of ["buyer", "requester"]) {
    await client.query(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')
       on conflict do nothing`,
      [ids[role]],
    )
    const wallet = await client.query(
      `select id from finance.ledger_accounts
        where kind = 'user_wallet' and owner_type = 'account' and owner_id = $1
          and currency = 'NGN'`,
      [ids[role]],
    )
    const reference = `EP04-E2E-FLOAT-${runId}-${role}`.slice(0, 64)
    const idempotency = `ep04-e2e-float:${runId}:${role}`
    const existingFloat = await client.query(
      "select id from finance.journal_entries where idempotency_key = $1",
      [idempotency],
    )
    let entryId = existingFloat.rows[0]?.id ?? null
    if (!entryId) {
      const insertedEntry = await client.query(
        `insert into finance.journal_entries
           (kind, reference, currency, activity_id, idempotency_key, created_by)
         values ('deposit', $1, 'NGN', $2, $3, $4)
         returning id`,
        [
          reference,
          role === "buyer" ? "market.buy" : "errands.request",
          idempotency,
          accounts.accounts[role].userId,
        ],
      )
      entryId = insertedEntry.rows[0].id
      await client.query(
        `insert into finance.postings
           (entry_id, ledger_account_id, direction, amount, currency, activity_id)
         values
           ($1, $2, 'debit', $3::numeric, 'NGN', $4),
           ($1, $5, 'credit', $3::numeric, 'NGN', $4)`,
        [
          entryId,
          wallet.rows[0].id,
          floatAmount,
          role === "buyer" ? "market.buy" : "errands.request",
          clearing.rows[0].id,
        ],
      )
    }
    floats[role] = {
      journalEntryId: entryId,
      amount: floatAmount,
      currency: "NGN",
      reference,
    }
  }

  await client.query(
    `insert into platform.audit_log
       (actor_type, actor_id, actor_audience, environment, action, target_type, target_id,
        after_summary)
     values ('system', null, 'system', $1, 'system.staging_e2e_seed', 'account', $2, $3::jsonb)`,
    [
      environment,
      ids.buyer,
      JSON.stringify({
        runId,
        purpose: "EP-04 staging E2E synthetic setup",
        deliveryFeeConfigurationId: deliveryFee.id,
        deliveryFeeRiderShareBps: deliveryFee.riderShareBps,
        sellerCommissionConfigurationId: sellerCommission.id,
        sellerCommissionBps: sellerCommission.sellerCommissionBps,
        taxonomy,
        payoutAccounts,
        floats: Object.fromEntries(
          Object.entries(floats).map(([role, value]) => [role, value.journalEntryId]),
        ),
        verificationLanes: approvedLanes,
      }),
    ],
  )

  // Deny-path fixtures (EP-03 seed precedent): a paid order owned by the
  // unapproved seller and an OFFERED dispatch assignment addressed to the
  // unapproved rider are inserted directly so the deployed API's capability
  // gates can be exercised even though geo-dependent dispatch/checkout cannot
  // run on staging. A self-assignment offer (provider = requester) is probed
  // inside a savepoint and must be rejected by the database constraint.
  const unapprovedStore = await client.query(
    `insert into market.stores (owner_account_id, name, description, category_id)
     values ($1, $2, 'Synthetic unapproved seller staging fixture store.', $3)
     returning id, status`,
    [ids.unapprovedSeller, `EP04 ${runId} unapproved fixture store`, taxonomy.categoryId],
  )
  const unapprovedStoreId = unapprovedStore.rows[0].id
  const unapprovedFixtureProduct = await client.query(
    `insert into market.products
       (store_id, title, description, category_id, price_amount, currency, weight_kg, sku)
     values ($1, $2, 'Synthetic unapproved seller staging fixture product.', $3,
             1000.0000, 'NGN', 1.000, $4)
     returning id`,
    [
      unapprovedStoreId,
      `EP04 ${runId} unapproved fixture product`,
      taxonomy.categoryId,
      `EP04-FIX-${runId}`.slice(0, 80),
    ],
  )
  const unapprovedFixtureProductId = unapprovedFixtureProduct.rows[0].id
  await client.query(
    "update market.products set status = 'PUBLISHED' where id = $1 and status = 'DRAFT'",
    [unapprovedFixtureProductId],
  )
  const unapprovedFixtureOrder = await client.query(
    `insert into market.orders
       (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, currency,
        delivery_address)
     values ($1, $2, 1000.0000, 0.0000, 1000.0000, 'NGN', $3::jsonb)
     returning id, status`,
    [
      ids.buyer,
      unapprovedStoreId,
      JSON.stringify({
        recipientName: "EP04 Synthetic Buyer",
        phone: "+2348000000000",
        addressLine1: "1 Synthetic Test Street",
        city: "Lagos",
        state: "Lagos",
        country: "NG",
      }),
    ],
  )
  const unapprovedSellerOrderId = unapprovedFixtureOrder.rows[0].id
  await client.query(
    "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
    [unapprovedSellerOrderId, unapprovedFixtureProductId],
  )
  const paidFixture = await client.query(
    "update market.orders set status = 'PAID' where id = $1 and status = 'PENDING_PAYMENT' returning id, status",
    [unapprovedSellerOrderId],
  )
  if (paidFixture.rows[0]?.status !== "PAID") {
    throw new Error("unapproved seller fixture order did not reach PAID")
  }
  const unapprovedOffer = await client.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now(), now() + interval '15 minutes')
     returning id`,
    [unapprovedSellerOrderId, ids.unapprovedRider, ids.buyer, ids.unapprovedSeller],
  )
  const unapprovedRiderAssignmentId = unapprovedOffer.rows[0].id

  let selfAssignmentRejected = false
  await client.query("savepoint self_offer_probe")
  try {
    await client.query(
      `insert into logistics.assignments
         (context_type, context_id, provider_account_id, requester_account_id,
          seller_account_id, status, offered_at, expires_at)
       values ('order', $1, $2, $2, $3, 'OFFERED', now(), now() + interval '5 minutes')`,
      [unapprovedSellerOrderId, ids.requester, ids.unapprovedSeller],
    )
  } catch (error) {
    selfAssignmentRejected =
      typeof error === "object" && error !== null && "code" in error && error.code === "23514"
  }
  await client.query("rollback to savepoint self_offer_probe")
  if (!selfAssignmentRejected) {
    throw new Error("self-assignment offer was not rejected by the database constraint")
  }

  await client.query("commit")

  // Geo-independent errand lifecycle fixtures created through the real
  // product API, then advanced only in the minimum way the staging geo
  // blocker prevents (server-computed quote values consistent with the
  // effective synthetic fee configuration: 5.000 km, 700.0000 NGN fee,
  // 560.0000 NGN rider payout at 8000 bps).
  const requesterCookie = await signIn(accounts.accounts.requester.email, accounts.password)
  await activate(requesterCookie, "errands.request")
  const errandBody = (title) => ({
    title,
    description: "Synthetic EP-04 staging seed errand.",
    pickupAddress: {
      recipientName: "EP04 Synthetic Sender",
      phone: "+2348000000001",
      addressLine1: "2 Synthetic Pickup Road",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
    },
    dropoffAddress: {
      recipientName: "EP04 Synthetic Recipient",
      phone: "+2348000000002",
      addressLine1: "3 Synthetic Dropoff Avenue",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
    },
    weightKg: "1.500",
  })

  const refundDraft = await api("/v1/errands", {
    method: "POST",
    cookie: requesterCookie,
    body: errandBody(`EP04 ${runId} seeded refund errand`),
  })
  if (refundDraft.status !== 201 || !refundDraft.json?.id) {
    throw new Error(`refund errand draft create returned ${refundDraft.status}`)
  }
  const refundErrandId = refundDraft.json.id
  const refundSubmitted = await client.query(
    `update errands.errand_requests
        set status = 'SUBMITTED',
            distance_km = 5.000,
            quoted_fee_amount = 700.0000,
            quoted_rider_payout = 560.0000,
            submitted_at = now(),
            updated_at = now()
      where id = $1 and status = 'DRAFT'
      returning id, status`,
    [refundErrandId],
  )
  if (refundSubmitted.rows[0]?.status !== "SUBMITTED") {
    throw new Error("seeded refund errand did not reach SUBMITTED")
  }

  const disputeDraft = await api("/v1/errands", {
    method: "POST",
    cookie: requesterCookie,
    body: errandBody(`EP04 ${runId} seeded dispute errand`),
  })
  if (disputeDraft.status !== 201 || !disputeDraft.json?.id) {
    throw new Error(`dispute errand draft create returned ${disputeDraft.status}`)
  }
  const disputeErrandId = disputeDraft.json.id
  const disputeSubmitted = await client.query(
    `update errands.errand_requests
        set status = 'SUBMITTED',
            distance_km = 5.000,
            quoted_fee_amount = 700.0000,
            quoted_rider_payout = 560.0000,
            submitted_at = now(),
            updated_at = now()
      where id = $1 and status = 'DRAFT'
      returning id, status`,
    [disputeErrandId],
  )
  if (disputeSubmitted.rows[0]?.status !== "SUBMITTED") {
    throw new Error("seeded dispute errand did not reach SUBMITTED")
  }
  const disputeAssigned = await client.query(
    `update errands.errand_requests
        set status = 'ASSIGNED',
            assigned_provider_account_id = $2,
            updated_at = now()
      where id = $1 and status = 'SUBMITTED'
      returning id, status, assigned_provider_account_id`,
    [disputeErrandId, ids.rider],
  )
  if (disputeAssigned.rows[0]?.status !== "ASSIGNED") {
    throw new Error("seeded dispute errand did not reach ASSIGNED")
  }

  await client.query(
    `insert into platform.audit_log
       (actor_type, actor_id, actor_audience, environment, action, target_type, target_id,
        after_summary)
     values ('system', null, 'system', $1, 'system.staging_e2e_seed', 'account', $2, $3::jsonb)`,
    [
      environment,
      ids.unapprovedSeller,
      JSON.stringify({
        runId,
        purpose: "EP-04 staging E2E synthetic deny/refund/dispute precondition fixtures",
        unapprovedStoreId,
        unapprovedFixtureProductId,
        unapprovedSellerOrderId,
        unapprovedRiderAssignmentId,
        selfAssignmentRejected,
        refundErrandId,
        disputeErrandId,
        quote: { distanceKm: "5.000", deliveryFee: "700.0000", riderPayout: "560.0000" },
      }),
    ],
  )

  seeded = {
    seededAt: new Date().toISOString(),
    adminEmail,
    verification: {
      seller: ["identity", "seller", "kyc:tier_1"],
      rider: ["identity", "logistics", "kyc:tier_1"],
      tier0seller: ["identity", "seller"],
      unapprovedSeller: ["identity", "kyc:tier_1"],
      unapprovedRider: ["identity", "kyc:tier_1"],
      buyer: ["kyc:tier_1"],
      requester: ["kyc:tier_1"],
    },
    payoutAccounts,
    taxonomy: { ...taxonomy, seeded: taxonomySeeded },
    deliveryFee,
    sellerCommission,
    floats,
    fixtures: {
      unapprovedStoreId,
      unapprovedFixtureProductId,
      unapprovedSellerOrderId,
      unapprovedRiderAssignmentId,
      selfAssignmentRejected,
      refundErrandId,
      disputeErrandId,
      quote: { distanceKm: "5.000", deliveryFee: "700.0000", riderPayout: "560.0000" },
    },
  }

  accounts.seed = seeded
  writeFileSync(outPath, `${JSON.stringify(accounts, null, 2)}\n`)

  check(true, `seeded verification lanes (${approvedLanes.join(", ")})`)
  check(
    true,
    `seeded verified synthetic payout destinations for ${Object.keys(payoutAccounts).length} payees`,
  )
  check(
    true,
    `seeded synthetic product taxonomy category ${taxonomy.categoryId}${taxonomySeeded ? " (new rows)" : ""}`,
  )
  check(
    true,
    `seeded NGN delivery fee configuration ${deliveryFee.id} (${deliveryFee.riderShareBps} bps rider share)`,
  )
  check(
    true,
    `seeded NGN seller commission configuration ${sellerCommission.id} (${sellerCommission.sellerCommissionBps} bps)`,
  )
  check(
    true,
    `seeded deny order ${unapprovedSellerOrderId} and unapproved-rider assignment ${unapprovedRiderAssignmentId}`,
  )
  check(true, "database rejected a self-assignment offer (provider = requester)")
  check(
    true,
    `prepared refund errand ${refundErrandId} and assigned dispute errand ${disputeErrandId}`,
  )
  check(true, `seeded buyer/requester synthetic float (${floatAmount} NGN each)`)
} catch (error) {
  await client.query("rollback").catch(() => undefined)
  failures.push(error instanceof Error ? error.message : String(error))
  console.error(`FAIL  ${failures.at(-1)}`)
} finally {
  await client.end().catch(() => undefined)
}

if (failures.length) {
  console.error(`\ne2e-ep04-seed: FAILED - ${failures.length} check(s)`)
  process.exit(1)
}
console.log(`\ne2e-ep04-seed: OK - wrote ${path.basename(outPath)}`)
