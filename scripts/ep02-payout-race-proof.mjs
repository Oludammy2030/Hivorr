#!/usr/bin/env node
// EP-02-072 evidence: concurrent payout reserves can overdraw a wallet because
// READ COMMITTED reads the same available balance twice. Scenario 2 shows the
// per-account advisory lock the reserve path now takes serialises the reserves.
//
// This is not a unit test and not part of `pnpm test`. It creates and drops a
// throwaway database on a local PostgreSQL that already has the migrations
// available in `supabase/migrations`.
//
// Run: DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres \
//        node scripts/ep02-payout-race-proof.mjs
//
// The script refuses a non-local host so it cannot touch a hosted database.

import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"

const baseUrl = process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:55432/postgres"
const dbName = "hivorr_race_proof"

const host = new URL(baseUrl).hostname
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error(`refusing to run against ${host}: this proof creates and drops a database`)
}

function assert(condition, message) {
  if (!condition) throw new Error(`race proof failed: ${message}`)
}

async function freshDatabase() {
  const admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${dbName}`)
  await admin.query(`create database ${dbName}`)
  await admin.end()
  const url = new URL(baseUrl)
  url.pathname = `/${dbName}`
  const client = new Client({ connectionString: url.toString() })
  await client.connect()
  const files = readdirSync(path.join(process.cwd(), "supabase", "migrations"))
    .filter((file) => file.endsWith(".sql"))
    .sort()
  for (const file of files) {
    await client.query(
      readFileSync(path.join(process.cwd(), "supabase", "migrations", file), "utf8"),
    )
  }
  return { client, url }
}

async function ledgerAccount(client, kind, ownerType, ownerId, currency = "NGN") {
  const result = await client.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ($1, $2, $3, $4) returning id`,
    [kind, ownerType, ownerId, currency],
  )
  return result.rows[0].id
}

async function post(client, kind, reference, idempotencyKey, postings) {
  const entry = await client.query(
    `insert into finance.journal_entries (kind, reference, currency, idempotency_key)
     values ($1, $2, 'NGN', $3) returning id`,
    [kind, reference, idempotencyKey],
  )
  const entryId = entry.rows[0].id
  for (const posting of postings) {
    await client.query(
      `insert into finance.postings (entry_id, ledger_account_id, direction, amount, currency)
       values ($1, $2, $3, $4, 'NGN')`,
      [entryId, posting.account, posting.direction, posting.amount],
    )
  }
  return entryId
}

async function available(client, accountId) {
  const result = await client.query(
    `select available::text as available from finance.wallet_balances
      where account_id = $1 and currency = 'NGN'`,
    [accountId],
  )
  return result.rows[0]?.available ?? "0.0000"
}

async function ensurePlatformAccount(client, kind) {
  const existing = await client.query(
    `select id from finance.ledger_accounts
      where owner_type = 'platform' and kind = $1 and currency = 'NGN'`,
    [kind],
  )
  if (existing.rows[0]) return existing.rows[0].id
  return ledgerAccount(client, kind, "platform", null)
}

async function scenarioRace(url) {
  const setup = new Client({ connectionString: url.toString() })
  await setup.connect()
  const accountId = "11111111-1111-4111-8111-111111111111"
  const wallet = await ledgerAccount(setup, "user_wallet", "account", accountId)
  const payable = await ensurePlatformAccount(setup, "payout_payable")
  const clearing = await ensurePlatformAccount(setup, "platform_clearing")
  await setup.query("begin")
  await post(setup, "deposit", "DEPOSIT-0001", "deposit-0001", [
    { account: wallet, direction: "debit", amount: "100.0000" },
    { account: clearing, direction: "credit", amount: "100.0000" },
  ])
  await setup.query("commit")
  assert((await available(setup, accountId)) === "100.0000", "opening balance is 100")

  const a = new Client({ connectionString: url.toString() })
  const b = new Client({ connectionString: url.toString() })
  await a.connect()
  await b.connect()

  await a.query("begin")
  await b.query("begin")
  const readA = await available(a, accountId)
  const readB = await available(b, accountId)
  assert(readA === "100.0000" && readB === "100.0000", "both sessions read the same balance")

  await post(a, "payout", "PAY-RACE-A", "payout-reserve:a", [
    { account: wallet, direction: "credit", amount: "100.0000" },
    { account: payable, direction: "debit", amount: "100.0000" },
  ])
  await post(b, "payout", "PAY-RACE-B", "payout-reserve:b", [
    { account: wallet, direction: "credit", amount: "100.0000" },
    { account: payable, direction: "debit", amount: "100.0000" },
  ])

  await a.query("commit")
  await b.query("commit")
  const final = await available(setup, accountId)
  console.log(`race: both reads ${readA} / ${readB}; final available ${final}`)
  assert(final === "-100.0000", "concurrent reserves drive the wallet negative")

  await a.end()
  await b.end()
  await setup.end()
  return { overdraw: final }
}

async function scenarioLock(url) {
  const setup = new Client({ connectionString: url.toString() })
  await setup.connect()
  const accountId = "22222222-2222-4222-8222-222222222222"
  const wallet = await ledgerAccount(setup, "user_wallet", "account", accountId)
  const payable = await ensurePlatformAccount(setup, "payout_payable")
  const clearing = await ensurePlatformAccount(setup, "platform_clearing")
  await setup.query("begin")
  await post(setup, "deposit", "DEPOSIT-0002", "deposit-0002", [
    { account: wallet, direction: "debit", amount: "100.0000" },
    { account: clearing, direction: "credit", amount: "100.0000" },
  ])
  await setup.query("commit")

  const a = new Client({ connectionString: url.toString() })
  const b = new Client({ connectionString: url.toString() })
  await a.connect()
  await b.connect()

  await a.query("begin")
  await a.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId])
  assert((await available(a, accountId)) === "100.0000", "lock holder reads 100")
  await post(a, "payout", "PAY-LOCK-A", "payout-reserve:lock-a", [
    { account: wallet, direction: "credit", amount: "100.0000" },
    { account: payable, direction: "debit", amount: "100.0000" },
  ])

  await b.query("begin")
  await b.query("set local lock_timeout = '1s'")
  let blocked = false
  try {
    await b.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId])
  } catch (error) {
    blocked = error.code === "55P03"
    await b.query("rollback")
  }
  assert(blocked, "second session waits on the account lock")
  await a.query("commit")

  await b.query("begin")
  await b.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId])
  const after = await available(b, accountId)
  console.log(`lock: second session blocked, then reads ${after}`)
  assert(after === "0.0000", "second session sees the committed reserve")
  await b.query("rollback")

  const final = await available(setup, accountId)
  assert(final === "0.0000", "locked reserves leave the wallet at zero")

  await a.end()
  await b.end()
  await setup.end()
  return { final }
}

const { client, url } = await freshDatabase()
await client.end()
const race = await scenarioRace(url)
const lock = await scenarioLock(url)
console.log(JSON.stringify({ race, lock, verdict: "reproduced" }, null, 2))
