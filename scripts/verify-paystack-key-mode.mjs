#!/usr/bin/env node
// Production preflight for Paystack key/mode consistency (G4-009 P-2).
//
// Reads the active provider/mode from platform.payment_provider_setting as the
// migrator credential (DATABASE_URL) and evaluates the deployment secret names
// in memory. Never prints a key value or connection string.
import { Client } from "pg"

import { evaluatePaystackKeyPreflight } from "./lib/paystack-key-preflight.mjs"

const databaseUrl = process.env.DATABASE_URL?.trim()
if (!databaseUrl) {
  console.error("verify-paystack-key-mode: DATABASE_URL (migrator credential) is required")
  process.exit(2)
}

let databaseHost
try {
  databaseHost = new URL(databaseUrl).hostname
} catch {
  console.error("verify-paystack-key-mode: REFUSED — DATABASE_URL must be a valid postgres URI")
  process.exit(1)
}
const local = /^(?:127\.0\.0\.1|localhost)$/i.test(databaseHost)
const ca = process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n")
const ssl = local
  ? undefined
  : ca
    ? { ca, rejectUnauthorized: true }
    : { rejectUnauthorized: false }

const client = new Client({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 5_000,
  application_name: "hivorr-paystack-key-preflight",
  ssl,
})

try {
  await client.connect()
  const result = await client.query(
    "select active_provider, active_mode from platform.payment_provider_setting where id",
  )
  const row = result.rows[0]
  if (!row) {
    console.error("verify-paystack-key-mode: REFUSED — active payment provider setting is missing")
    process.exit(1)
  }
  const verdict = evaluatePaystackKeyPreflight({
    HIVORR_ENV: process.env.HIVORR_ENV,
    ACTIVE_PROVIDER: row.active_provider,
    ACTIVE_MODE: row.active_mode,
    PAYSTACK_SECRET_KEY_TEST: process.env.PAYSTACK_SECRET_KEY_TEST,
    PAYSTACK_SECRET_KEY_LIVE: process.env.PAYSTACK_SECRET_KEY_LIVE,
  })
  if (!verdict.ok) {
    console.error("verify-paystack-key-mode: REFUSED")
    for (const issue of verdict.issues) console.error(`- ${issue}`)
    process.exitCode = 1
  } else {
    console.log(
      `verify-paystack-key-mode: OK — environment=${verdict.environment} provider=${verdict.provider} mode=${verdict.mode} testConfigured=${verdict.keys.testConfigured} liveConfigured=${verdict.keys.liveConfigured}`,
    )
  }
} catch (error) {
  console.error(
    `verify-paystack-key-mode: FAILED — ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
} finally {
  await client.end().catch(() => undefined)
}
