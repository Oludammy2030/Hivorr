#!/usr/bin/env node
// Live proof of the withdrawal header gate (EP-02-060/061).
//
// The API refuses `POST /v1/wallet/withdrawals` without an `Idempotency-Key`
// header. The published contract used to omit the header, so the generated
// client could not send it and every confirmed withdrawal would have been
// refused. This probe proves, against a deployed environment, that the gate is
// enforced and that a request carrying the header gets past it — it is the
// live counterpart of `tests/api-client.test.ts` and the openapi diff.
//
// It calls the edge, not the Fly host: the audience is resolved from the `Host`
// header, and on staging only `staging.hivorr.com` (and the portal subdomains)
// are recognised, so a direct Fly-host call is refused 403 before auth.
//
// It prints status codes and error codes only; credentials are never printed.
// The account file is gitignored and must be supplied by the operator.
//
// Usage:
//   node scripts/e2e-probe-withdraw-header.mjs --base https://staging.hivorr.com

import { readFileSync } from "node:fs"
import path from "node:path"

const args = process.argv.slice(2)
const baseIndex = args.indexOf("--base")
const base = (
  baseIndex >= 0 && args[baseIndex + 1] ? args[baseIndex + 1] : "https://staging.hivorr.com"
).replace(/\/+$/, "")
const api = `${base}/api`
const accountFile = path.join(process.cwd(), "artifacts", "e2e", "deposit-lane-account.json")

let account
try {
  account = JSON.parse(readFileSync(accountFile, "utf8"))
} catch {
  console.error(`e2e-probe-withdraw-header: cannot read the lane account at ${accountFile}`)
  process.exit(1)
}

const signIn = await fetch(`${api}/v1/auth/sign-in`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: account.email, password: account.password }),
})

console.log(`sign-in: ${signIn.status}`)
const cookies = signIn.headers.getSetCookie?.() ?? []
const cookie = cookies.map((value) => value.split(";")[0]).join("; ")
if (!cookie) {
  console.log("no session cookie; stopping")
  process.exit(1)
}

// A body the server accepts: the header gate runs after body parsing, so an
// invalid body would mask it with a different VALIDATION_FAILED.
const body = {
  payoutAccountId: "00000000-0000-4000-8000-000000000000",
  amount: "1.0000",
  currency: "NGN",
}

async function probe(label, headers) {
  const response = await fetch(`${api}/v1/wallet/withdrawals`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, ...headers },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  let code = ""
  try {
    code = JSON.parse(text)?.error?.code ?? ""
  } catch {
    // Not a JSON envelope; the status code alone is the finding.
  }
  console.log(`${label}: ${response.status} ${code}`.trim())
  return { status: response.status, code }
}

const without = await probe("without Idempotency-Key", {})
const withKey = await probe("with Idempotency-Key", {
  "idempotency-key": crypto.randomUUID(),
})

const passed =
  without.status === 400 &&
  without.code === "VALIDATION_FAILED" &&
  withKey.code !== "VALIDATION_FAILED"

console.log(
  passed
    ? "e2e-probe-withdraw-header: PASS — the header gate is enforced and passable"
    : "e2e-probe-withdraw-header: FAIL — unexpected responses",
)
process.exit(passed ? 0 : 1)
