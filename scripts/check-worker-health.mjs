#!/usr/bin/env node
// Evaluate a worker /health/queue JSON payload against release/inbox/alert
// thresholds (G4-009 EP-02-044 P-4). Reads from --file, --url, or --json.
// Never prints raw payloads or identifiers beyond worker metadata/counts.
import { readFileSync } from "node:fs"

import { evaluateWorkerHealth } from "./lib/worker-health-policy.mjs"

const args = process.argv.slice(2)
const valueFlags = [
  "--file",
  "--url",
  "--json",
  "--expect-sha",
  "--environment",
  "--max-oldest-pending-minutes",
  "--max-dead-lettered",
  "--max-pending",
  "--now",
]
for (const flag of valueFlags) {
  const index = args.indexOf(flag)
  if (index < 0) continue
  const value = args[index + 1]
  if (value === undefined || value.startsWith("--")) {
    console.error(`check-worker-health: ${flag} requires a value`)
    process.exit(2)
  }
}

function valueOf(flag, fallback) {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : fallback
}

const file = valueOf("--file", undefined)
const url = valueOf("--url", undefined)
const inline = valueOf("--json", undefined)
const expectReleaseSha = valueOf("--expect-sha", undefined)
const environment = valueOf("--environment", undefined)
const maxOldestRaw = valueOf("--max-oldest-pending-minutes", "10")
const maxDeadLetteredRaw = valueOf("--max-dead-lettered", "0")
const maxPendingRaw = valueOf("--max-pending", undefined)
const now = valueOf("--now", new Date().toISOString())

if (expectReleaseSha !== undefined && expectReleaseSha.trim() === "") {
  console.error("check-worker-health: --expect-sha must not be empty")
  process.exit(2)
}
if (environment !== undefined && environment.trim() === "") {
  console.error("check-worker-health: --environment must not be empty")
  process.exit(2)
}
if (Number.isNaN(Date.parse(now))) {
  console.error("check-worker-health: --now must be an ISO timestamp")
  process.exit(2)
}
for (const [flag, value] of [
  ["--file", file],
  ["--url", url],
]) {
  if (value !== undefined && value.trim() === "") {
    console.error(`check-worker-health: ${flag} must not be empty`)
    process.exit(2)
  }
}

const maxOldestPendingMinutes = maxOldestRaw === "none" ? undefined : Number(maxOldestRaw)
const maxDeadLettered = Number(maxDeadLetteredRaw)
const maxPending = maxPendingRaw === undefined ? undefined : Number(maxPendingRaw)
if (
  (maxOldestPendingMinutes !== undefined &&
    (!Number.isFinite(maxOldestPendingMinutes) || maxOldestPendingMinutes <= 0)) ||
  !Number.isInteger(maxDeadLettered) ||
  maxDeadLettered < 0 ||
  (maxPending !== undefined && (!Number.isInteger(maxPending) || maxPending < 0))
) {
  console.error("check-worker-health: thresholds must be non-negative numbers")
  process.exit(2)
}

let text
try {
  if (inline !== undefined) text = inline
  else if (file) text = readFileSync(file, "utf8")
  else if (url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`health endpoint returned HTTP ${response.status}`)
    text = await response.text()
  } else {
    throw new Error("one of --file, --url or --json is required")
  }
} catch (error) {
  console.error(
    `check-worker-health: FAILED — ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(1)
}

let health
try {
  health = JSON.parse(text)
} catch {
  console.error("check-worker-health: FAILED — health payload is not valid JSON")
  process.exit(1)
}

const verdict = evaluateWorkerHealth(health, {
  expectReleaseSha,
  environment,
  maxDeadLettered,
  maxPending,
  maxOldestPendingMinutes,
  now,
})
if (!verdict.ok) {
  console.error("check-worker-health: REFUSED")
  for (const issue of verdict.issues) console.error(`- ${issue}`)
  process.exit(1)
}
console.log(
  `check-worker-health: OK — environment=${verdict.summary.environment} releaseSha=${verdict.summary.releaseSha ?? "unknown"} workerId=${verdict.summary.workerId ?? "unknown"} pending=${verdict.summary.webhookInbox?.pending} deadLettered=${verdict.summary.webhookInbox?.deadLettered} ignored=${verdict.summary.webhookInbox?.ignored}`,
)
