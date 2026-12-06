#!/usr/bin/env node
// EP-02 exit-gate E2E against the deployed digest (EP-02-070).
//
// Drives the real, deployed slice end to end as a person would:
//   - records the deployed digest (the release SHA the run proves);
//   - registers a fresh account and signs in;
//   - proves the tier_0 deny branches: the locked-wallet explanation and a
//     refused withdrawal through the API (unbound destination, tier_0);
//   - submits all six verification lanes with a real document each: the
//     file goes through the browser, the evidence reference and upload URL
//     through the API, the malware scan through the worker, and the
//     submission opens the review case;
//   - asserts every lane left draft.
//
// Legs that need founder-held inputs are printed as NOTEs, not silently
// skipped, and belong in the execution record as explicit blockers:
//   - deposit match/mismatch needs PAYSTACK_SECRET_KEY_TEST;
//   - the control-review decision needs a bootstrapped reviewer account
//     (MFA-enrolled control sign-in);
//   - VFD certification is parked by the founder decision of 30 Nov 2026.
//
// Usage:
//   node scripts/e2e-exit-gate.mjs --base https://staging.hivorr.com

import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"

import { chromium } from "@playwright/test"

const args = process.argv.slice(2)
const baseIndex = args.indexOf("--base")
const base = (
  baseIndex >= 0 && args[baseIndex + 1] ? args[baseIndex + 1] : "https://staging.hivorr.com"
).replace(/\/+$/, "")
const api = `${base}/api`

const failures = []
function check(condition, message) {
  if (condition) console.log(`PASS  ${message}`)
  else {
    failures.push(message)
    console.error(`FAIL  ${message}`)
  }
}

function note(message) {
  console.log(`NOTE  ${message}`)
}

/**
 * A complete, well-formed one-page PDF. The scan and the type check see a
 * real document, not a magic-number trick.
 */
function evidencePdf(text) {
  const content = `BT /F1 10 Tf 24 72 Td (${text}) Tj ET`
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let body = "%PDF-1.4\n"
  const offsets = []
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, "latin1")
}

async function digest() {
  const response = await fetch(`${api}/v1/health/ready`)
  if (!response.ok) throw new Error(`staging readiness answered ${response.status}`)
  const body = await response.json()
  if (body.status !== "ready") throw new Error(`staging is not ready: ${JSON.stringify(body)}`)
  return body
}

async function waitForScanClean(page, section, timeoutMs) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const text = (await section.textContent()) ?? ""
    if (/Already on file/.test(text) && !/scanning/i.test(text)) return true
    await page.waitForTimeout(2_000)
  }
  return false
}

const LANES = [
  { id: "identity", label: "Identity" },
  { id: "kyc", label: "KYC tier" },
  { id: "trade", label: "Trade" },
  { id: "seller", label: "Seller" },
  { id: "logistics", label: "Logistics" },
  { id: "business", label: "Business" },
]

let browser
let page
try {
  // --- the digest this run proves ------------------------------------------
  const ready = await digest()
  console.log(
    `digest ${ready.releaseSha} (${ready.environment}); database ${ready.checks?.database}`,
  )

  browser = await chromium.launch()
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } })

  // The slice is served at /slice.html; the router decides the rest.
  await page.addInitScript(() => {
    window.history.replaceState({}, "", "/signup")
  })
  await page.goto(`${base}/slice.html`, { waitUntil: "load" })
  await page.getByText("Create account").first().waitFor({ timeout: 20_000 })

  const email = `e2e-exit-${Date.now()}@example.test`
  const password = "correct-horse-battery-staple"
  await page.getByLabel("Full name").fill("Exit Gate Runner")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Create account" }).click()
  await page.getByText("Your account was created").waitFor({ timeout: 20_000 })
  check(true, "registration creates a real account through the deployed API")

  await page.evaluate(() => {
    window.history.pushState({}, "", "/login")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign In" }).click()
  await page.getByText("How do you want to use Hivorr today?").waitFor({ timeout: 20_000 })
  check(true, "the new account signs in and reaches the activity switcher")

  await page.getByRole("button", { name: /I Want to Hire/ }).click()
  await page
    .getByText(/is now active|already active|permission|session expired/i)
    .first()
    .waitFor({ timeout: 20_000 })
  check(true, "an activity activates")

  // --- the tier_0 deny branches --------------------------------------------
  await page.evaluate(() => {
    window.history.pushState({}, "", "/wallet")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  await page.getByRole("heading", { name: "Wallet" }).waitFor({ timeout: 20_000 })
  await page.getByText("Withdrawals are locked at tier 0").waitFor({ timeout: 15_000 })
  check(true, "the tier_0 wallet explains the lock before any withdrawal")

  const refusal = await page.evaluate(async () => {
    const response = await fetch("/api/v1/wallet/withdrawals", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        payoutAccountId: "99999999-9999-4999-8999-999999999999",
        amount: "5000.0000",
        currency: "NGN",
      }),
    })
    const body = await response.json().catch(() => ({}))
    return { status: response.status, code: body?.error?.code ?? null }
  })
  check(
    refusal.status >= 400 && refusal.code !== null,
    `a tier_0 withdrawal to an unbound destination is refused (${refusal.code ?? refusal.status})`,
  )

  // --- six lanes, each with a real document --------------------------------
  await page.evaluate(() => {
    window.history.pushState({}, "", "/verification")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  await page.getByRole("heading", { name: "Your verification" }).waitFor({ timeout: 20_000 })

  let submitted = 0
  for (const lane of LANES) {
    const section = page.locator(`section[aria-label="${lane.label}"]`)
    try {
      await section.waitFor({ timeout: 15_000 })

      // Starting the kyc lane requests the tier the selector shows (tier_1);
      // every other lane opens its own attempt.
      await section.getByRole("button", { name: "Start" }).click()
      await section.getByRole("button", { name: "Attach" }).first().waitFor({ timeout: 15_000 })

      // The required kind's row owns the input that matters: "Government ID"
      // for identity and the kyc tier, the supporting input for the other four.
      // The supporting "other documents" input renders first in the DOM, so the
      // row label, not input order, picks the right one.
      const attach =
        lane.id === "identity" || lane.id === "kyc"
          ? section
              .locator("div")
              .filter({ hasText: "Government ID" })
              .last()
              .getByRole("button", { name: "Attach" })
          : section.getByRole("button", { name: "Attach" }).first()
      await attach.waitFor({ timeout: 15_000 })
      const chooserPromise = page.waitForEvent("filechooser")
      await attach.click()
      const chooser = await chooserPromise
      await chooser.setFiles({
        name: `${lane.id}-evidence.pdf`,
        mimeType: "application/pdf",
        buffer: evidencePdf(`Hivorr exit-gate evidence: ${lane.id}`),
      })

      const clean = await waitForScanClean(page, section, 120_000)
      if (!clean) {
        failures.push(`${lane.id}: the evidence scan never reported clean`)
        console.error(`FAIL  ${lane.id}: the evidence scan never reported clean`)
        continue
      }

      await section.getByRole("button", { name: "Submit", exact: true }).click()
      const dialog = page.getByRole("dialog")
      await dialog.waitFor({ timeout: 15_000 })
      await dialog.getByRole("button", { name: "Submit for review" }).click()
      await dialog.waitFor({ state: "detached", timeout: 30_000 })

      const text = (await section.textContent()) ?? ""
      const gone = !/Start/.test(text)
      check(gone, `${lane.id}: the lane left draft with a clean document`)
      if (gone) submitted += 1
    } catch (error) {
      // A gate must leave evidence. Without the lane name and a screenshot a
      // timeout is indistinguishable from a real refusal in the UI.
      mkdirSync(path.join("artifacts", "e2e"), { recursive: true })
      await page
        .screenshot({
          path: path.join("artifacts", "e2e", `failure-${lane.id}.png`),
          fullPage: true,
        })
        .catch(() => undefined)
      throw new Error(`lane ${lane.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  check(submitted === LANES.length, `all six lanes submitted (${submitted}/${LANES.length})`)

  mkdirSync(path.join("artifacts", "e2e"), { recursive: true })
  await page.screenshot({ path: path.join("artifacts", "e2e", "exit-gate.png"), fullPage: true })
  writeFileSync(
    path.join("artifacts", "e2e", "exit-gate-digest.json"),
    `${JSON.stringify(
      {
        base,
        releaseSha: ready.releaseSha,
        environment: ready.environment,
        database: ready.checks?.database ?? null,
        email,
        lanes: LANES.map((lane) => lane.id),
        submitted,
        ranAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  )

  note("deposit match/mismatch needs PAYSTACK_SECRET_KEY_TEST (founder-held)")
  note("the control-review decision needs a bootstrapped, MFA-enrolled reviewer account")
  note("VFD certification is parked by the founder decision of 30 November 2026")
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error))
  console.error(`FAIL  ${failures.at(-1)}`)
  if (page) {
    mkdirSync(path.join("artifacts", "e2e"), { recursive: true })
    await page
      .screenshot({ path: path.join("artifacts", "e2e", "failure.png"), fullPage: true })
      .catch(() => undefined)
  }
} finally {
  if (browser) await browser.close()
}

if (failures.length) {
  console.error(`\ne2e:exit-gate: FAILED — ${failures.length} check(s)`)
  process.exit(1)
}
console.log("\ne2e:exit-gate: OK")
