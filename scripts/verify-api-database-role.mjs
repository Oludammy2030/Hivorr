#!/usr/bin/env node
// Refuse a staging API runtime credential that is not the constrained API login role.
// Reports only the parsed host and role, never the password or full URL.

import { describeConnectionShape } from "./lib/connection-shape.mjs"

const shape = describeConnectionShape(process.env.DATABASE_URL)
const role = (shape.role ?? "").toLowerCase()
const allowed = role === "hivorr_api_login" || role.startsWith("hivorr_api_login.")

if (shape.form !== "url" || shape.invalidPercentEscape || !allowed) {
  console.error("verify-api-role: REFUSED — DATABASE_URL must use the hivorr_api_login role")
  if (shape.host) console.error(`- host=${shape.host} role=${shape.role ?? "<none>"}`)
  process.exit(1)
}

console.log(`verify-api-role: OK — role=${shape.role}`)
