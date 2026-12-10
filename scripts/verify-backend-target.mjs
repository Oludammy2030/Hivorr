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
import { describeConnectionShape } from "./lib/connection-shape.mjs"

const manifestPath = path.join(process.cwd(), "config", "backend-projects.json")
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))

const result = verifyBackendTarget(process.env, {
  staging: manifest.staging?.projectRef,
  production: manifest.production?.projectRef,
})

if (!result.ok) {
  console.error("verify-backend-target: REFUSED")

  // Host, port and role only. The password, the query string, the path and the
  // database name are never printed, and the value is never copied into a
  // message. See lib/connection-shape.mjs for what each field means.
  const shape = describeConnectionShape(process.env.DATABASE_URL)
  console.error(
    `- connection: length=${shape.length} strict-parse=${shape.strictParse} ` +
      `claims-url=${shape.claimsUrl ? "yes" : "no"} ` +
      `whitespace=${shape.whitespace ? "yes" : "no"} ` +
      `invalid-percent-escape=${shape.invalidPercentEscape ? "yes" : "no"}`,
  )
  if (shape.form === "url") {
    console.error(
      `- driver view: host=${shape.host} port=${shape.port} role=${shape.role ?? "<none>"}`,
    )
  } else if (shape.form === "not-a-connection-string") {
    console.error("- driver view: not a connection string")
  } else {
    console.error("- driver view: unparseable")
  }
  if (shape.finding) console.error(`- finding: ${shape.finding}`)

  for (const issue of result.issues) console.error(`- ${issue}`)
  process.exit(1)
}

console.log(
  `verify-backend-target: OK — environment=${result.environment} projectRef=${result.projectRef}`,
)
