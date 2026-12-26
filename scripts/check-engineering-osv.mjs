#!/usr/bin/env node
// Parse OSV-Scanner JSON and fail only on High or Critical groups. Medium and
// lower findings are reported but do not fail this gate; pnpm audit remains an
// independent registry audit. Missing, empty or malformed scanner output fails
// closed.

import { readFileSync } from "node:fs"

const file = process.argv[2]
if (!file) {
  console.error("engineering-osv-gate: report path is required")
  process.exit(2)
}

let report
try {
  report = JSON.parse(readFileSync(file, "utf8"))
} catch {
  console.error("engineering-osv-gate: scanner report is missing or invalid")
  process.exit(1)
}
if (
  !report ||
  typeof report !== "object" ||
  !Array.isArray(report.results) ||
  report.results.length === 0
) {
  console.error("engineering-osv-gate: scanner report has an unexpected shape")
  process.exit(1)
}

let total = 0
let highCritical = 0
let invalid = 0
const blockers = []
for (const result of report.results) {
  if (!result || typeof result !== "object" || !Array.isArray(result.packages)) {
    invalid += 1
    blockers.push("malformed result")
    continue
  }
  for (const pkg of result.packages) {
    if (!pkg || typeof pkg !== "object" || !Array.isArray(pkg.groups)) {
      invalid += 1
      blockers.push("malformed package")
      continue
    }
    for (const group of pkg.groups) {
      if (!group || typeof group !== "object") {
        invalid += 1
        blockers.push("malformed group")
        continue
      }
      const ids = Array.isArray(group.ids) ? group.ids.join(",") : "unknown"
      const rawScore = group.max_severity
      const score = typeof rawScore === "string" && rawScore.trim() !== "" ? Number(rawScore) : NaN
      const hasNumericScore = Number.isFinite(score) && score >= 0
      const severity = typeof group.severity === "string" ? group.severity.toLowerCase() : ""
      // Unknown or empty severity is never treated as low: it fails closed.
      const blocking =
        !hasNumericScore || score >= 7 || severity === "high" || severity === "critical"
      total += 1
      if (blocking) {
        highCritical += 1
        blockers.push(
          `${pkg?.package?.name ?? "package"}@${pkg?.package?.version ?? "?"} ${ids} severity=${Number.isFinite(score) ? score : severity || "unknown"}`,
        )
      }
    }
  }
}

const failed = highCritical > 0 || invalid > 0
console.log(
  `engineering-osv-gate: groups=${total} high_or_critical=${highCritical} invalid=${invalid} result=${failed ? "FAIL" : "PASS"}`,
)
for (const blocker of blockers.slice(0, 50)) console.log(`  - ${blocker}`)
process.exit(failed ? 1 : 0)
