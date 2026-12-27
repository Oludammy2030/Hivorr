#!/usr/bin/env node
// Refuse a staging worker credential that is not the least-privilege worker
// login role on the expected staging Supabase Session Pooler. Reports only the
// parsed host and role, never the password or full URL.

import { verifyDatabaseRoleConnection } from "./lib/database-role-guard.mjs"

const result = verifyDatabaseRoleConnection(process.env.WORKER_DATABASE_URL, {
  expectedRole: "hivorr_worker_login",
  expectedProjectRef: process.env.SUPABASE_PROJECT_REF,
})

if (!result.ok) {
  console.error(
    "verify-worker-role: REFUSED — WORKER_DATABASE_URL must use the tenant-qualified hivorr_worker_login.<SUPABASE_PROJECT_REF> role on the Supabase Session Pooler with no query parameters",
  )
  if (result.host || result.role) {
    console.error(`- host=${result.host ?? "<none>"} role=${result.role ?? "<none>"}`)
  }
  for (const issue of result.issues) console.error(`- ${issue}`)
  process.exit(1)
}

console.log(`verify-worker-role: OK — role=${result.role} host=${result.host}`)
