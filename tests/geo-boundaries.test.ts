import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { describe, expect, it } from "vitest"

const ROOT = process.cwd()
const MODULES = [
  "identity",
  "profile",
  "market",
  "services",
  "errands",
  "logistics",
  "finance",
  "messaging",
  "admin",
  "platform",
  "engineering",
  "security",
] as const

function walk(directory: string, output: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(full, output)
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) output.push(full)
  }
  return output
}

function importSpecifiers(contents: string): string[] {
  const specifiers: string[] = []
  for (const pattern of [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\s+["']([^"']+)["']/g,
  ]) {
    for (const match of contents.matchAll(pattern)) {
      if (match[1]) specifiers.push(match[1])
    }
  }
  return specifiers
}

function isMapboxSpecifier(specifier: string, fromFile: string): boolean {
  if (/^(?:@mapbox\/|mapbox(?:-|$))/i.test(specifier)) return true
  if (!specifier.startsWith(".")) return false
  const target = path.resolve(path.dirname(fromFile), specifier)
  const relative = path
    .relative(path.join(ROOT, "server", "src", "integrations", "mapbox"), target)
    .split(path.sep)
    .join("/")
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
}

describe("geo capability boundaries", () => {
  it("exposes the port and service through the platform public interface only", () => {
    const platformRoot = path.join(ROOT, "server", "src", "modules", "platform")
    expect(existsSync(path.join(platformRoot, "geo.ts"))).toBe(true)
    expect(existsSync(path.join(platformRoot, "geo.service.ts"))).toBe(true)
    const index = readFileSync(path.join(platformRoot, "index.ts"), "utf8")
    for (const name of [
      "GEO_PROVIDER",
      "GeoProviderError",
      "GeoProvider",
      "GeoService",
      "computeGeoDistance",
      "computeGeoRadius",
      "eligibleGeoRadiusCandidates",
      "geoDistanceMetres",
    ]) {
      expect(index, name).toContain(name)
    }
    expect(index).not.toContain("Mapbox")
    expect(index).not.toContain("adapters/mapbox")
  })

  it("has no direct Mapbox imports in feature modules or frontend source", () => {
    const violations: string[] = []
    for (const file of walk(path.join(ROOT, "server", "src", "modules"))) {
      const contents = readFileSync(file, "utf8")
      for (const specifier of importSpecifiers(contents)) {
        if (isMapboxSpecifier(specifier, file)) {
          violations.push(`${path.relative(ROOT, file)} -> ${specifier}`)
        }
      }
    }
    for (const file of walk(path.join(ROOT, "src"))) {
      const contents = readFileSync(file, "utf8")
      for (const specifier of importSpecifiers(contents)) {
        if (isMapboxSpecifier(specifier, file)) {
          violations.push(`${path.relative(ROOT, file)} -> ${specifier}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it("keeps the Mapbox implementation in the integrations boundary with a deterministic fake", () => {
    const mapboxRoot = path.join(ROOT, "server", "src", "integrations", "mapbox")
    expect(readdirSync(mapboxRoot).sort()).toEqual([
      "adapter.ts",
      "client.ts",
      "fake.ts",
      "index.ts",
    ])
    const index = readFileSync(path.join(mapboxRoot, "index.ts"), "utf8")
    expect(index).toContain("MapboxGeoProvider")
    expect(index).toContain("DeterministicGeoProvider")
  })

  it("proves the boundary lint rejects a module importing Mapbox directly", () => {
    const fixture = mkdtempSync(path.join(tmpdir(), "hivorr-geo-boundary-"))
    try {
      for (const module of MODULES) {
        const directory = path.join(fixture, "server", "src", "modules", module)
        mkdirSync(directory, { recursive: true })
        writeFileSync(path.join(directory, "index.ts"), "export {}\n")
      }
      writeFileSync(
        path.join(fixture, "server", "src", "modules", "platform", "geo-client.ts"),
        'import { MapboxClient } from "../../integrations/mapbox"\nexport { MapboxClient }\n',
      )
      mkdirSync(path.join(fixture, "server", "src", "integrations", "mapbox"), {
        recursive: true,
      })
      writeFileSync(
        path.join(fixture, "server", "src", "integrations", "mapbox", "index.ts"),
        "export class MapboxClient {}\n",
      )

      let failure: unknown
      try {
        execFileSync(
          process.execPath,
          [path.join(ROOT, "scripts", "lint-boundaries.mjs"), "--root", fixture],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        )
      } catch (error) {
        failure = error
      }
      expect(failure).toBeTruthy()
      const status = (failure as { status?: unknown }).status
      expect(status).toBe(1)
      const stderr = String((failure as { stderr?: unknown }).stderr ?? "")
      expect(stderr).toContain("may not import Mapbox directly")
      expect(stderr).toContain("platform/geo-client.ts")
    } finally {
      rmSync(fixture, { recursive: true, force: true })
    }
  })
})
