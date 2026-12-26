#!/usr/bin/env node
// Parse OSV-Scanner JSON and fail only on High or Critical groups. Medium and
// lower findings are reported but do not fail this gate; pnpm audit remains an
// independent registry audit. Missing or malformed scanner output fails closed.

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
if (!report || typeof report !== "object" || !Array.isArray(report.results)) {
  console.error("engineering-osv-gate: scanner report has an unexpected shape")
  process.exit(1)
}

let total = 0
let highCritical = 0
const blockers = []
for (const result of report.results) {
  const packages = Array.isArray(result?.packages) ? result.packages : []
  for (const pkg of packages) {
    const groups = Array.isArray(pkg?.groups) ? pkg.groups : []
    for (const group of groups) {
      const ids = Array.isArray(group?.ids) ? group.ids.join(",") : "unknown"
      const score = Number(group?.max_severity)
      const severity = typeof group?.severity === "string" ? group.severity.toLowerCase() : ""
      const blocking =
        severity === "high" || severity === "critical" || (Number.isFinite(score) && score >= 7)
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

console.log(
  `engineering-osv-gate: groups=${total} high_or_critical=${highCritical} result=${highCritical > 0 ? "FAIL" : "PASS"}`,
)
for (const blocker of blockers.slice(0, 50)) console.log(`  - ${blocker}`)
process.exit(highCritical > 0 ? 1 : 0)
