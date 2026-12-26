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

function reportWithGroup(group: Record<string, unknown>, resultsLength = 1) {
  return {
    results: Array.from({ length: resultsLength }, () => ({
      packages: [
        {
          package: { name: "example", version: "1.0.0" },
          groups: [group],
        },
      ],
    })),
  }
}

function runGate(args: string[]) {
  return spawnSync(process.execPath, ["scripts/check-engineering-osv.mjs", ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
  })
}

afterEach(() => {
  for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe("engineering OSV gate", () => {
  it("passes Medium findings but reports them", () => {
    const result = runGate([
      writeReport(reportWithGroup({ ids: ["GHSA-test-medium"], max_severity: "6.2" })),
    ])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain("groups=1 high_or_critical=0 invalid=0 result=PASS")
  })

  it("fails closed on High/Critical and the 7.0 boundary", () => {
    for (const score of ["8.1", "7.0"]) {
      const result = runGate([
        writeReport(reportWithGroup({ ids: ["GHSA-test-high"], max_severity: score })),
      ])
      expect(result.status).toBe(1)
      expect(result.stdout).toContain("high_or_critical=1")
      expect(result.stdout).toContain("result=FAIL")
    }
  })

  it("fails closed when a group has empty, missing or malformed severity", () => {
    for (const group of [
      { ids: ["GHSA-unknown"], max_severity: "" },
      { ids: ["GHSA-unknown"] },
      { ids: ["GHSA-unknown"], max_severity: "not-a-score" },
    ]) {
      const result = runGate([writeReport(reportWithGroup(group))])
      expect(result.status).toBe(1)
      expect(result.stdout).toContain("result=FAIL")
    }
    const malformedGroup = runGate([
      writeReport({ results: [{ packages: [{ package: { name: "x" }, groups: ["bad"] }] }] }),
    ])
    expect(malformedGroup.status).toBe(1)
    expect(malformedGroup.stdout).toContain("invalid=1")

    for (const results of [
      [{}],
      [{ packages: {} }],
      [{ packages: ["bad"] }],
      [{ packages: [{}] }],
      [{ packages: [{ groups: "bad" }] }],
    ]) {
      const malformedResult = runGate([writeReport({ results })])
      expect(malformedResult.status).toBe(1)
      expect(malformedResult.stdout).toContain("result=FAIL")
      expect(malformedResult.stdout).toMatch(/invalid=[1-9]/)
    }
  }, 15_000)

  it("passes an empty results array from a clean scan", () => {
    const result = runGate([writeReport({ results: [] })])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain("groups=0 high_or_critical=0 invalid=0 result=PASS")
  })

  it("fails when scanner output is missing or malformed", () => {
    expect(runGate([writeReport("not json")]).status).toBe(1)
    expect(runGate([writeReport({ unexpected: true })]).status).toBe(1)
    expect(runGate([writeReport({ results: "bad" })]).status).toBe(1)
    expect(runGate([]).status).toBe(2)
  }, 15_000)
})
