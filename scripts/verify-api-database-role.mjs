#!/usr/bin/env node
// Refuse a staging API runtime credential that is not the constrained API login
// role on the expected staging Supabase Session Pooler. Reports only the parsed
// host and role, never the password or full URL.

import { verifyDatabaseRoleConnection } from "./lib/database-role-guard.mjs"

const result = verifyDatabaseRoleConnection(process.env.DATABASE_URL, {
  expectedRole: "hivorr_api_login",
  expectedProjectRef: process.env.SUPABASE_PROJECT_REF,
})

if (!result.ok) {
  console.error(
    "verify-api-role: REFUSED — DATABASE_URL must use the tenant-qualified hivorr_api_login.<SUPABASE_PROJECT_REF> role on the Supabase Session Pooler with no query parameters",
  )
  if (result.host || result.role) {
    console.error(`- host=${result.host ?? "<none>"} role=${result.role ?? "<none>"}`)
  }
  for (const issue of result.issues) console.error(`- ${issue}`)
  process.exit(1)
}

console.log(`verify-api-role: OK — role=${result.role} host=${result.host}`)
