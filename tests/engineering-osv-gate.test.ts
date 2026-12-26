import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { afterEach, describe, expect, it } from "vitest"

const tempDirs: string[] = []

function writeReport(value: unknown): string {
  const directory = mkdtempSync(path.join(tmpdir(), "hivorr-osv-gate-"))
  tempDirs.push(directory)
  const file = path.join(directory, "report.json")
  writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value))
  return file
}

function runGate(file: string) {
  return spawnSync(process.execPath, ["scripts/check-engineering-osv.mjs", file], {
    cwd: process.cwd(),
    encoding: "utf8",
  })
}

afterEach(() => {
  for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe("engineering OSV gate", () => {
  it("passes Medium findings but reports them", () => {
    const result = runGate(
      writeReport({
        results: [
          {
            packages: [
              {
                package: { name: "semver", version: "7.8.5" },
                groups: [{ ids: ["GHSA-test-medium"], max_severity: "6.2" }],
              },
            ],
          },
        ],
      }),
    )
    expect(result.status).toBe(0)
    expect(result.stdout).toContain("groups=1 high_or_critical=0 result=PASS")
  })

  it("fails closed on High/Critical findings", () => {
    const result = runGate(
      writeReport({
        results: [
          {
            packages: [
              {
                package: { name: "example", version: "1.0.0" },
                groups: [{ ids: ["GHSA-test-high"], max_severity: "8.1" }],
              },
            ],
          },
        ],
      }),
    )
    expect(result.status).toBe(1)
    expect(result.stdout).toContain("high_or_critical=1 result=FAIL")
  })

  it("fails when scanner output is missing or malformed", () => {
    expect(runGate(writeReport("not json")).status).toBe(1)
    expect(runGate(writeReport({ unexpected: true })).status).toBe(1)
  })
})
