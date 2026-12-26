#!/usr/bin/env node
// Refuse a staging import credential that is not the least-privilege worker role.
// Reports only the parsed host and role, never the password or full URL.

import { describeConnectionShape } from "./lib/connection-shape.mjs"

const shape = describeConnectionShape(process.env.WORKER_DATABASE_URL)
const role = (shape.role ?? "").toLowerCase()
const allowed = role === "hivorr_worker_login" || role.startsWith("hivorr_worker_login.")

if (shape.form !== "url" || shape.invalidPercentEscape || !allowed) {
  console.error(
    "verify-worker-role: REFUSED — WORKER_DATABASE_URL must use the hivorr_worker_login role",
  )
  if (shape.host) console.error(`- host=${shape.host} role=${shape.role ?? "<none>"}`)
  process.exit(1)
}

console.log(`verify-worker-role: OK — role=${shape.role}`)
