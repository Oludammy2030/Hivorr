#!/usr/bin/env node
// Tests for the release manifest and founder-approval policy.
//
// Builds a throwaway artifact tree under the OS temp directory, generates a
// manifest, verifies it, then proves that tampering is detected. Also exercises
// the approval decision logic without touching GitHub.

import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { createReleaseManifest, verifyReleaseManifest } from "./lib/release-manifest.mjs"
import { evaluateFounderApproval, parseApprovalCommand } from "./lib/founder-approval.mjs"
import { evaluatePaystackKeyPreflight } from "./lib/paystack-key-preflight.mjs"
import { evaluateWorkerHealth } from "./lib/worker-health-policy.mjs"
import { buildWorkerHealthProbeCommand } from "./lib/worker-health-probe.mjs"

const SHA = "0123456789abcdef0123456789abcdef01234567"
const OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98"
const temp = mkdtempSync(path.join(tmpdir(), "hivorr-release-test-"))
const failures = []

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS  ${name}`)
  } else {
    console.log(`FAIL  ${name}${detail ? `\n${detail}` : ""}`)
    failures.push(name)
  }
}

function write(relative, contents) {
  const full = path.join(temp, relative)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, contents)
}

function fixture() {
  write("dist/index.html", "<!doctype html><title>Hivorr</title>")
  write("dist/assets/app.js", "console.log('main')\n")
  write("dist/portals/control/index.html", "<!doctype html><title>Control</title>")
  write("dist/portals/control/assets/control.js", "console.log('control')\n")
  write("dist/portals/staff/index.html", "<!doctype html><title>Staff</title>")
  write("dist/portals/staff/assets/staff.js", "console.log('staff')\n")
  write("dist/portals/partner/index.html", "<!doctype html><title>Partner</title>")
  write("dist/portals/partner/assets/partner.js", "console.log('partner')\n")
  write("server/src/main.ts", "export const entry = 'api'\n")
  write("server/src/worker.ts", "export const entry = 'worker'\n")
  write("server/src/db/pool.ts", "export const pool = true\n")
  write("supabase/migrations/001_init.sql", "create schema if not exists test;\n")
  write("supabase/migrations/002_more.sql", "create table test.t (id int);\n")
}

try {
  fixture()

  const manifest = createReleaseManifest({
    releaseSha: SHA,
    releaseRef: "staging",
    distDir: path.join(temp, "dist"),
    serverDir: path.join(temp, "server", "src"),
    migrationsDir: path.join(temp, "supabase", "migrations"),
    generatedAt: "2026-11-08T00:00:00.000Z",
  })

  check(
    "manifest covers four bundles",
    Object.keys(manifest.bundles).join(",") === "main,control,staff,partner",
  )
  check(
    "main bundle excludes nested portals",
    manifest.bundles.main.files === 2,
    `main had ${manifest.bundles.main.files} file(s)`,
  )
  check("portal bundle records its own files", manifest.bundles.control.files === 2)
  check(
    "migration set is represented",
    manifest.migrations.files === 2 && manifest.migrations.digest.startsWith("sha256:"),
  )

  const options = {
    releaseSha: SHA,
    distDir: path.join(temp, "dist"),
    serverDir: path.join(temp, "server", "src"),
    migrationsDir: path.join(temp, "supabase", "migrations"),
  }

  const first = verifyReleaseManifest(manifest, options)
  check("verification accepts the generated manifest", first.ok, first.issues.join("\n"))

  const second = createReleaseManifest({
    releaseSha: SHA,
    releaseRef: "staging",
    distDir: path.join(temp, "dist"),
    serverDir: path.join(temp, "server", "src"),
    migrationsDir: path.join(temp, "supabase", "migrations"),
  })
  check(
    "digests are deterministic across runs",
    JSON.stringify(second.bundles) === JSON.stringify(manifest.bundles),
  )

  write("dist/portals/control/assets/control.js", "console.log('tampered')\n")
  const tampered = verifyReleaseManifest(manifest, options)
  check(
    "edited portal bundle is refused",
    !tampered.ok && tampered.issues.some((issue) => issue.includes("control bundle digest")),
    tampered.issues.join("\n"),
  )
  write("dist/portals/control/assets/control.js", "console.log('control')\n")

  write("dist/assets/extra.js", "console.log('extra')\n")
  const extra = verifyReleaseManifest(manifest, options)
  check(
    "extra main bundle file is refused",
    !extra.ok && extra.issues.some((issue) => issue.includes("main bundle digest")),
    extra.issues.join("\n"),
  )
  rmSync(path.join(temp, "dist", "assets", "extra.js"))

  write("server/src/main.ts", "export const entry = 'changed'\n")
  const sourceChanged = verifyReleaseManifest(manifest, options)
  check(
    "edited backend source is refused",
    !sourceChanged.ok &&
      sourceChanged.issues.some((issue) => issue.includes("backend source digest")),
    sourceChanged.issues.join("\n"),
  )
  write("server/src/main.ts", "export const entry = 'api'\n")

  write("supabase/migrations/003_late.sql", "select 1;\n")
  const migrationChanged = verifyReleaseManifest(manifest, options)
  check(
    "extra migration is refused",
    !migrationChanged.ok &&
      migrationChanged.issues.some((issue) => issue.includes("migration set digest")),
    migrationChanged.issues.join("\n"),
  )
  rmSync(path.join(temp, "supabase", "migrations", "003_late.sql"))

  const wrongSha = verifyReleaseManifest(manifest, {
    ...options,
    releaseSha: OTHER_SHA,
  })
  check(
    "a different requested SHA is refused",
    !wrongSha.ok && wrongSha.issues.some((issue) => issue.includes("does not match requested")),
  )

  const missingBundle = verifyReleaseManifest(manifest, {
    ...options,
    distDir: path.join(temp, "server"),
  })
  check("missing artifacts are refused", !missingBundle.ok)

  check(
    "approval command parses the exact form",
    parseApprovalCommand(`/approve-release ${SHA}`) === SHA,
  )
  check(
    "approval command rejects extra words",
    parseApprovalCommand(`/approve-release ${SHA} please`) === null,
  )
  check(
    "approval command rejects a short SHA",
    parseApprovalCommand("/approve-release 0123456") === null,
  )
  check(
    "approval command ignores later lines",
    parseApprovalCommand(`looks good\n/approve-release ${SHA}`) === null,
  )

  const baseIssue = {
    number: 42,
    body: `Release SHA: ${SHA}`,
    labels: [{ name: "release-candidate" }],
  }
  const founderComment = (sha, id, created = "2026-11-08T10:00:00Z") => ({
    id,
    body: sha ? `/approve-release ${sha}` : "looks good",
    created_at: created,
    user: { login: "founder" },
  })

  const approved = evaluateFounderApproval({
    issue: baseIssue,
    comments: [founderComment(SHA, 1)],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("founder approval of the exact SHA is accepted", approved.ok, approved.issues.join("\n"))

  const notFounder = evaluateFounderApproval({
    issue: baseIssue,
    comments: [
      {
        id: 2,
        body: `/approve-release ${SHA}`,
        created_at: "2026-11-08T10:00:00Z",
        user: { login: "someone-else" },
      },
    ],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("approval from another account is refused", !notFounder.ok)

  const wrongApproval = evaluateFounderApproval({
    issue: baseIssue,
    comments: [founderComment(OTHER_SHA, 3)],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("approval of a different SHA is refused", !wrongApproval.ok)

  const superseded = evaluateFounderApproval({
    issue: baseIssue,
    comments: [
      founderComment(SHA, 4, "2026-11-08T10:00:00Z"),
      founderComment(OTHER_SHA, 5, "2026-11-08T11:00:00Z"),
    ],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("a later approval for another SHA supersedes", !superseded.ok)

  const wrongLabel = evaluateFounderApproval({
    issue: { ...baseIssue, labels: [{ name: "bug" }] },
    comments: [founderComment(SHA, 6)],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("an unlabelled issue is refused", !wrongLabel.ok)

  const wrongBody = evaluateFounderApproval({
    issue: { ...baseIssue, body: "Release SHA: unknown" },
    comments: [founderComment(SHA, 7)],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("an issue for another release is refused", !wrongBody.ok)

  const noCommand = evaluateFounderApproval({
    issue: baseIssue,
    comments: [founderComment(null, 8)],
    founderLogin: "founder",
    releaseSha: SHA,
  })
  check("a plain approval comment is refused", !noCommand.ok)

  // G4-009 EP-02-044 P-2: production Paystack key/mode preflight.
  check(
    "production test-mode without keys is allowed (fail-closed collections)",
    evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
    }).ok,
  )
  check(
    "production live mode requires the live key",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "live",
    }).ok,
  )
  check(
    "production live mode accepts a live key",
    evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "live",
      PAYSTACK_SECRET_KEY_LIVE: "sk_live_example",
    }).ok,
  )
  check(
    "production forbids the test key",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
      PAYSTACK_SECRET_KEY_TEST: "sk_test_example",
    }).ok,
  )
  check(
    "a live mode with a test-shaped live key is refused",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "live",
      PAYSTACK_SECRET_KEY_LIVE: "sk_test_wrong_prefix",
    }).ok,
  )
  check(
    "staging forbids the live key when mode is test",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "staging",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
      PAYSTACK_SECRET_KEY_LIVE: "sk_live_example",
    }).ok,
  )
  check(
    "staging forbids live mode",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "staging",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "live",
      PAYSTACK_SECRET_KEY_TEST: "sk_test_example",
    }).ok,
  )
  check(
    "staging allows the test key in test mode",
    evaluatePaystackKeyPreflight({
      HIVORR_ENV: "staging",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
      PAYSTACK_SECRET_KEY_TEST: "sk_test_example",
    }).ok,
  )
  check(
    "staging refuses a mis-shaped test key",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "staging",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
      PAYSTACK_SECRET_KEY_TEST: "not_a_test_key",
    }).ok,
  )
  check(
    "invalid environment, provider or mode is refused",
    !evaluatePaystackKeyPreflight({
      HIVORR_ENV: "local",
      ACTIVE_PROVIDER: "paystack",
      ACTIVE_MODE: "test",
    }).ok &&
      !evaluatePaystackKeyPreflight({
        HIVORR_ENV: "production",
        ACTIVE_PROVIDER: "other",
        ACTIVE_MODE: "test",
      }).ok &&
      !evaluatePaystackKeyPreflight({
        HIVORR_ENV: "production",
        ACTIVE_PROVIDER: "paystack",
        ACTIVE_MODE: "other",
      }).ok,
  )
  check(
    "non-Paystack production live mode does not require a Paystack live key",
    evaluatePaystackKeyPreflight({
      HIVORR_ENV: "production",
      ACTIVE_PROVIDER: "vfd",
      ACTIVE_MODE: "live",
    }).ok,
  )

  // G4-009 EP-02-044 P-4: worker queue health/release/alerting policy.
  const healthyWorker = {
    status: "ok",
    environment: "production",
    workerId: "worker-1",
    releaseSha: SHA,
    pending: 0,
    leased: 0,
    deadLettered: 0,
    oldestPendingAt: null,
    webhookInbox: {
      pending: 0,
      processing: 0,
      ignored: 0,
      deadLettered: 0,
      oldestPendingAt: null,
    },
  }
  check(
    "healthy worker health payload passes with expected release",
    evaluateWorkerHealth(healthyWorker, {
      environment: "production",
      expectReleaseSha: SHA,
      now: "2027-01-02T10:00:00Z",
    }).ok,
  )
  check(
    "worker release mismatch is refused",
    !evaluateWorkerHealth(healthyWorker, {
      environment: "production",
      expectReleaseSha: OTHER_SHA,
    }).ok,
  )
  check(
    "dead-lettered webhook events fail the monitor",
    !evaluateWorkerHealth(
      { ...healthyWorker, webhookInbox: { ...healthyWorker.webhookInbox, deadLettered: 1 } },
      { environment: "production" },
    ).ok,
  )
  check(
    "stale pending webhook event fails the monitor",
    !evaluateWorkerHealth(
      {
        ...healthyWorker,
        webhookInbox: {
          ...healthyWorker.webhookInbox,
          pending: 1,
          oldestPendingAt: "2027-01-02T09:40:00Z",
        },
      },
      {
        environment: "production",
        maxOldestPendingMinutes: 10,
        now: "2027-01-02T10:00:00Z",
      },
    ).ok,
  )
  check(
    "missing webhookInbox fails the monitor",
    !evaluateWorkerHealth(
      { ...healthyWorker, webhookInbox: undefined },
      { environment: "production" },
    ).ok,
  )
  check(
    "missing oldestPendingAt fails the monitor",
    !evaluateWorkerHealth(
      {
        ...healthyWorker,
        webhookInbox: {
          pending: 0,
          processing: 0,
          ignored: 0,
          deadLettered: 0,
        },
      },
      { environment: "production" },
    ).ok,
  )
  check(
    "pending backlog with null oldestPendingAt fails the monitor",
    !evaluateWorkerHealth(
      {
        ...healthyWorker,
        webhookInbox: { ...healthyWorker.webhookInbox, pending: 3, oldestPendingAt: null },
      },
      { environment: "production" },
    ).ok,
  )
  check(
    "fresh pending backlog passes with a valid now",
    evaluateWorkerHealth(
      {
        ...healthyWorker,
        webhookInbox: {
          ...healthyWorker.webhookInbox,
          pending: 1,
          oldestPendingAt: "2027-01-02T09:55:00Z",
        },
      },
      {
        environment: "production",
        maxOldestPendingMinutes: 10,
        now: "2027-01-02T10:00:00Z",
      },
    ).ok,
  )
  check(
    "stale check without now fails closed",
    !evaluateWorkerHealth(healthyWorker, {
      environment: "production",
      maxOldestPendingMinutes: 10,
    }).ok,
  )
  check(
    "stale check with an invalid now fails closed",
    !evaluateWorkerHealth(healthyWorker, {
      environment: "production",
      maxOldestPendingMinutes: 10,
      now: "not-a-date",
    }).ok,
  )
  check(
    "worker environment mismatch is refused",
    !evaluateWorkerHealth(healthyWorker, {
      environment: "staging",
    }).ok,
  )
  check(
    "empty expected environment fails closed",
    !evaluateWorkerHealth(healthyWorker, { environment: "" }).ok,
  )
  check(
    "maxPending threshold is enforced",
    !evaluateWorkerHealth(
      {
        ...healthyWorker,
        webhookInbox: {
          ...healthyWorker.webhookInbox,
          pending: 2,
          oldestPendingAt: "2027-01-02T09:59:00Z",
        },
      },
      { environment: "production", maxPending: 1 },
    ).ok,
  )
  check(
    "invalid worker health payload, status, counter or timestamp is refused",
    !evaluateWorkerHealth([], {}).ok &&
      !evaluateWorkerHealth(null, {}).ok &&
      !evaluateWorkerHealth({ ...healthyWorker, status: "degraded" }, {}).ok &&
      !evaluateWorkerHealth(
        { ...healthyWorker, webhookInbox: { ...healthyWorker.webhookInbox, pending: -1 } },
        {},
      ).ok &&
      !evaluateWorkerHealth(
        {
          ...healthyWorker,
          webhookInbox: { ...healthyWorker.webhookInbox, oldestPendingAt: "nope" },
        },
        {},
      ).ok,
  )
  check(
    "probe builder escapes single quotes in a custom URL",
    buildWorkerHealthProbeCommand("http://127.0.0.1:3001/a'b").includes("'\\''"),
  )
  const cliHealthy = spawnSync(
    process.execPath,
    [
      "scripts/check-worker-health.mjs",
      "--json",
      JSON.stringify(healthyWorker),
      "--environment",
      "production",
    ],
    { encoding: "utf8" },
  )
  check("health CLI accepts a healthy payload", cliHealthy.status === 0, cliHealthy.stderr)
  const cliBadNow = spawnSync(
    process.execPath,
    [
      "scripts/check-worker-health.mjs",
      "--json",
      JSON.stringify(healthyWorker),
      "--now",
      "not-a-date",
    ],
    { encoding: "utf8" },
  )
  check(
    "health CLI rejects an invalid --now",
    cliBadNow.status === 2 && cliBadNow.stderr.includes("--now must be an ISO timestamp"),
    cliBadNow.stderr,
  )
  const cliDangling = spawnSync(
    process.execPath,
    ["scripts/check-worker-health.mjs", "--json", JSON.stringify(healthyWorker), "--environment"],
    { encoding: "utf8" },
  )
  check(
    "health CLI rejects a dangling flag value",
    cliDangling.status === 2 && cliDangling.stderr.includes("requires a value"),
    cliDangling.stderr,
  )
  const cliEmptySha = spawnSync(
    process.execPath,
    [
      "scripts/check-worker-health.mjs",
      "--json",
      JSON.stringify(healthyWorker),
      "--expect-sha",
      "",
    ],
    { encoding: "utf8" },
  )
  check(
    "health CLI rejects an empty expected release SHA",
    cliEmptySha.status === 2 && cliEmptySha.stderr.includes("must not be empty"),
    cliEmptySha.stderr,
  )

  const probe = buildWorkerHealthProbeCommand()
  const probeMatch = /^node -e '(.+)'$/.exec(probe)
  check(
    "worker health probe command wraps JavaScript in a POSIX single-quoted argument",
    Boolean(probeMatch),
  )
  try {
    new Function(probeMatch?.[1] ?? "")
    check("worker health probe JavaScript compiles", Boolean(probeMatch))
  } catch (error) {
    check("worker health probe JavaScript compiles", false, String(error))
  }

  const productionWorkflow = readFileSync(
    ".github/workflows/deploy-production.yml",
    "utf8",
  ).replace(/\r\n/g, "\n")
  const productionWorkerIndex = productionWorkflow.indexOf("  deploy-worker:")
  const productionApiIndex = productionWorkflow.indexOf("  deploy-api:")
  check("production workflow declares a worker deploy job", productionWorkerIndex > -1)
  check(
    "production API job depends on the worker deploy job",
    productionApiIndex > productionWorkerIndex,
  )
  const workerJobBlock = productionWorkflow.slice(productionWorkerIndex, productionApiIndex)
  const apiJobBlock = productionWorkflow.slice(productionApiIndex)
  check(
    "production worker job depends on promote-release",
    /needs:\s*\n\s*-\s*promote-release\s*\n/.test(workerJobBlock),
  )
  check(
    "production API job declares needs promote-release and deploy-worker",
    /needs:\s*\n\s*-\s*promote-release\s*\n\s*-\s*deploy-worker\s*\n/.test(apiJobBlock),
  )
  check(
    "production worker deploy is gated by token and verifies release identity",
    productionWorkflow.includes("FLY_API_TOKEN_WORKER") &&
      productionWorkflow.includes("check-worker-health.mjs") &&
      productionWorkflow.includes('--expect-sha "$RELEASE_SHA"'),
  )
  check(
    "production promotion verifies applied migrations and Paystack key/mode",
    productionWorkflow.includes("verify-migration-history.mjs") &&
      productionWorkflow.includes("verify-paystack-key-mode.mjs"),
  )
  const promoteStart = productionWorkflow.indexOf("  promote-release:")
  const installIndex = productionWorkflow.indexOf("pnpm install --frozen-lockfile", promoteStart)
  const migrationPreflightIndex = productionWorkflow.indexOf(
    "verify-migration-history.mjs",
    promoteStart,
  )
  const paystackPreflightIndex = productionWorkflow.indexOf(
    "verify-paystack-key-mode.mjs",
    promoteStart,
  )
  check(
    "production promotion installs dependencies before pg-based migration/key preflights",
    installIndex > promoteStart &&
      installIndex < migrationPreflightIndex &&
      migrationPreflightIndex < productionWorkerIndex &&
      paystackPreflightIndex > installIndex &&
      paystackPreflightIndex < productionWorkerIndex,
  )
  check(
    "production deploy captures the worker probe through the tested helper",
    productionWorkflow.includes("node scripts/worker-health-probe.mjs") &&
      !productionWorkflow.includes("probe='node -e"),
  )
  check(
    "production API release-identity restore runs after a failed deploy step",
    productionWorkflow.includes("if: failure() && steps.deploy.outcome == 'failure'"),
  )
  const stagingWorkflow = readFileSync(".github/workflows/deploy-fly-staging.yml", "utf8")
  const stagingWorkerDeployIndex = stagingWorkflow.indexOf("- name: Deploy the worker")
  const stagingWorkerSmokeIndex = stagingWorkflow.indexOf(
    "Smoke test the worker queue health and release identity",
  )
  check(
    "staging deploy smokes the worker queue health with release identity after deploy and before scaling down",
    stagingWorkerDeployIndex > -1 &&
      stagingWorkerSmokeIndex > stagingWorkerDeployIndex &&
      stagingWorkerSmokeIndex < stagingWorkflow.indexOf("Scale staging to its idle shape"),
  )
  check(
    "staging worker smoke uses the tested probe helper",
    stagingWorkflow.includes("node scripts/worker-health-probe.mjs") &&
      !stagingWorkflow.includes("probe='node -e"),
  )
  const monitorWorkflow = readFileSync(
    ".github/workflows/monitor-production-worker.yml",
    "utf8",
  ).replace(/\r\n/g, "\n")
  check(
    "production worker monitor runs on schedule and checks release/backlog/dead letters",
    monitorWorkflow.includes('cron: "*/15 * * * *"') &&
      monitorWorkflow.includes("workflow_dispatch:") &&
      monitorWorkflow.includes("check-worker-health.mjs") &&
      monitorWorkflow.includes("--max-oldest-pending-minutes") &&
      monitorWorkflow.includes('--expect-sha "$expected"') &&
      monitorWorkflow.includes("/v1/health/live"),
  )
  check(
    "production worker monitor uses the tested probe helper",
    monitorWorkflow.includes("node scripts/worker-health-probe.mjs") &&
      !monitorWorkflow.includes("probe='node -e"),
  )
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error))
  failures.push("test harness")
} finally {
  rmSync(temp, { recursive: true, force: true })
}

if (failures.length) {
  console.error(`\n${failures.length} release-pipeline check(s) failed.`)
  process.exit(1)
}

console.log("\nAll release-pipeline checks passed.")
