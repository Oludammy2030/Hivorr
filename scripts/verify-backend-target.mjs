#!/usr/bin/env node
// Verify that a deployment is pointed at its own Supabase project before any
// backend deployment. Never prints DATABASE_URL or any credential.
//
// A refusal prints the parsed host and role, because those are the two values
// the policy compares and neither is a secret. Without them, "DATABASE_URL does
// not belong to SUPABASE_PROJECT_REF" cannot be acted on: it is the same
// message whether the URL names another project, uses a role the policy cannot
// attribute, or does not parse at all.

import { readFileSync } from "node:fs"
import path from "node:path"

import { verifyBackendTarget } from "./lib/backend-target-policy.mjs"

const manifestPath = path.join(process.cwd(), "config", "backend-projects.json")
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))

const result = verifyBackendTarget(process.env, {
  staging: manifest.staging?.projectRef,
  production: manifest.production?.projectRef,
})

if (!result.ok) {
  console.error("verify-backend-target: REFUSED")

  // Host and role only. The password, the query string and the path are never
  // printed, and the value is never copied into an error message.
  let shape = "DATABASE_URL is not a parsable URL"
  try {
    const url = new URL(process.env.DATABASE_URL ?? "")
    const role = decodeURIComponent(url.username) || "<none>"
    shape = `host=${url.hostname} port=${url.port || "5432"} role=${role}`
  } catch {
    // keep the fallback text
  }
  console.error(`- ${shape}`)

  for (const issue of result.issues) console.error(`- ${issue}`)
  process.exit(1)
}

console.log(
  `verify-backend-target: OK — environment=${result.environment} projectRef=${result.projectRef}`,
)
