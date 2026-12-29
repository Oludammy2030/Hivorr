#!/usr/bin/env node
// Seeded-failure proofs for a documented subset of blocking gates (EP-01-004;
// G4-008 L-04 scope correction).
//
// A gate that has never failed is not evidence. This script runs each covered
// gate against a deliberately bad fixture and asserts a non-zero exit, then
// against a good fixture and asserts zero. Covered proofs are exactly the
// `check(...)` cases enumerated below: secret scan, configuration contract,
// migration lint, OpenAPI contract, visual/slice identity, bundle,
// typecheck, shared contract vocabulary, module/frontend/shared boundary rule
// scripts and agent-governance validation. It does NOT claim to cover every
// blocking gate: database migrations/probes (`test:db`), PostgreSQL
// integration suites, worker suites, docs:check, format:check, the separate
// lint command, dependency audit and API smoke are exercised by their own CI
// steps rather than seeded-failure fixtures here.
//
// The fixtures are created under the OS temp directory and removed afterwards.
// The contract fixture needs Vitest's root resolution, so it is created inside
// `tests/` with a unique name and removed in `finally`.
//
// Usage:
//   node scripts/test-ci-gates.mjs

import { randomBytes } from "node:crypto"
import { spawnSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { decodePng, encodePng } from "./lib/png.mjs"

const root = process.cwd()
const temp = mkdtempSync(path.join(tmpdir(), "hivorr-gates-"))
const contractFixture = path.join(root, "tests", `__gate_selftest_${process.pid}.test.ts`)

const results = []

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    ...options,
  })
}

function nodeRun(script, args, options) {
  return run(process.execPath, [path.join(root, script), ...args], options)
}

function tscRun(args, options) {
  return run(
    process.execPath,
    [path.join(root, "node_modules", "typescript", "bin", "tsc"), ...args],
    options,
  )
}

function vitestRun(args) {
  return run(process.execPath, [
    path.join(root, "node_modules", "vitest", "vitest.mjs"),
    "run",
    ...args,
  ])
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function expectExit(result, expected, label) {
  const detail =
    `${label}: expected exit ${expected}, got ${result.status}` +
    (result.error ? ` (${result.error.message})` : "")
  assert(result.status === expected, detail)
}

function check(name, fn) {
  try {
    fn()
    results.push({ name, ok: true })
    console.log(`PASS  ${name}`)
  } catch (error) {
    results.push({
      name,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
    console.error(`FAIL  ${name}`)
    console.error(`      ${error instanceof Error ? error.message : error}`)
  }
}

function write(file, contents) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, contents)
}

// --- Secret scan -----------------------------------------------------------

check("secret gate blocks a committed token", () => {
  const clean = path.join(temp, "secret-clean.txt")
  const leak = path.join(temp, "secret-leak.txt")
  write(clean, "nothing sensitive here\n")
  write(leak, `token = ghp_${"A".repeat(36)}\n`)
  expectExit(nodeRun("scripts/secret-scan.mjs", [clean]), 0, "secret scan on clean file")
  expectExit(nodeRun("scripts/secret-scan.mjs", [leak]), 1, "secret scan on leaked token")
})

// --- Configuration contract ------------------------------------------------

function configurationContractFixture(name, secretPlaceholder) {
  const directory = path.join(temp, name)
  write(
    path.join(directory, "config", "configuration-contract.json"),
    JSON.stringify({
      schemaVersion: 1,
      keys: [
        {
          name: "HIVORR_ENV",
          source: "config",
          classification: "public",
          requiredIn: [],
          description: "The deployment environment.",
        },
        {
          name: "DATABASE_URL",
          source: "config",
          classification: "secret",
          requiredIn: [],
          description: "The runtime database connection.",
        },
      ],
    }),
  )
  write(
    path.join(directory, ".env.example"),
    `HIVORR_ENV=development\nDATABASE_URL=${secretPlaceholder}\n`,
  )
  write(
    path.join(directory, "config", "environments.json"),
    JSON.stringify({
      environments: { staging: { requiredSecrets: ["DATABASE_URL"] } },
    }),
  )
  return directory
}

check("configuration contract accepts a clean template", () => {
  expectExit(
    nodeRun("scripts/check-configuration-contract.mjs", [
      "--root",
      configurationContractFixture("config-contract-good", ""),
    ]),
    0,
    "clean configuration contract",
  )
})

check("configuration contract blocks a secret value in the template", () => {
  expectExit(
    nodeRun("scripts/check-configuration-contract.mjs", [
      "--root",
      configurationContractFixture(
        "config-contract-leak",
        "postgres://user:password@example.test/hivorr",
      ),
    ]),
    1,
    "secret value in .env.example",
  )
})

// --- Migration lint --------------------------------------------------------

check("migration lint blocks a malformed filename", () => {
  const directory = path.join(temp, "migrations-name")
  write(
    path.join(directory, "20260101000000_widget.sql"),
    "create table platform.widget (id uuid primary key);\n" +
      "alter table platform.widget enable row level security;\n",
  )
  expectExit(
    nodeRun("scripts/lint-migrations.mjs", ["--dir", directory]),
    1,
    "malformed migration name",
  )
})

check("migration lint blocks an unapproved destructive statement", () => {
  const directory = path.join(temp, "migrations-destructive")
  write(
    path.join(directory, "20260101000100_platform_drop_widget.sql"),
    "drop table platform.widget;\n",
  )
  expectExit(
    nodeRun("scripts/lint-migrations.mjs", ["--dir", directory]),
    1,
    "destructive migration",
  )
})

check("migration lint blocks a new table without RLS", () => {
  const directory = path.join(temp, "migrations-rls")
  write(
    path.join(directory, "20260101000200_platform_create_gadget.sql"),
    "create table platform.gadget (id uuid primary key);\n",
  )
  expectExit(nodeRun("scripts/lint-migrations.mjs", ["--dir", directory]), 1, "table without RLS")
})

check("migration lint accepts a compliant migration", () => {
  const directory = path.join(temp, "migrations-good")
  write(
    path.join(directory, "20260101000300_platform_create_widget.sql"),
    "create table platform.widget (id uuid primary key);\n" +
      "alter table platform.widget enable row level security;\n",
  )
  expectExit(nodeRun("scripts/lint-migrations.mjs", ["--dir", directory]), 0, "compliant migration")
})

// --- OpenAPI diff ----------------------------------------------------------

const baseSpec = {
  openapi: "3.1.0",
  info: { title: "Fixture", version: "1.0.0" },
  paths: {
    "/v1/things": {
      get: {
        responses: { 200: { description: "ok" } },
      },
    },
  },
}

check("OpenAPI gate blocks a removed operation", () => {
  const base = path.join(temp, "openapi-base.json")
  const head = path.join(temp, "openapi-breaking.json")
  write(base, JSON.stringify(baseSpec))
  write(
    head,
    JSON.stringify({
      ...baseSpec,
      paths: {},
    }),
  )
  expectExit(
    nodeRun("scripts/openapi-diff.mjs", ["--base", base, "--head", head, "--fail-on-breaking"]),
    1,
    "removed operation",
  )
})

check("OpenAPI gate accepts an additive change", () => {
  const base = path.join(temp, "openapi-base-2.json")
  const head = path.join(temp, "openapi-additive.json")
  write(base, JSON.stringify(baseSpec))
  write(
    head,
    JSON.stringify({
      ...baseSpec,
      paths: {
        ...baseSpec.paths,
        "/v1/other": {
          get: { responses: { 200: { description: "ok" } } },
        },
      },
    }),
  )
  expectExit(
    nodeRun("scripts/openapi-diff.mjs", ["--base", base, "--head", head, "--fail-on-breaking"]),
    0,
    "additive operation",
  )
})

const requiredHeaderHead = {
  ...baseSpec,
  paths: {
    "/v1/things": {
      get: {
        responses: { 200: { description: "ok" } },
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: { type: "string" },
          },
        ],
      },
    },
  },
}

check("OpenAPI gate blocks an unapproved required header", () => {
  const base = path.join(temp, "openapi-base-3.json")
  const head = path.join(temp, "openapi-required-header.json")
  write(base, JSON.stringify(baseSpec))
  write(head, JSON.stringify(requiredHeaderHead))
  expectExit(
    nodeRun("scripts/openapi-diff.mjs", ["--base", base, "--head", head, "--fail-on-breaking"]),
    1,
    "unapproved required header",
  )
})

check("OpenAPI gate accepts a founder-approved breaking change", () => {
  const base = path.join(temp, "openapi-base-4.json")
  const head = path.join(temp, "openapi-required-header-2.json")
  const allow = path.join(temp, "openapi-approvals.json")
  write(base, JSON.stringify(baseSpec))
  write(head, JSON.stringify(requiredHeaderHead))
  write(
    allow,
    JSON.stringify([
      {
        where: "GET /v1/things",
        message: "required parameter `header:Idempotency-Key` was added",
        decision: "Fixture approval for the gate proof.",
        approvedBy: "founder",
        approvedAt: "2026-12-14",
      },
    ]),
  )
  expectExit(
    nodeRun("scripts/openapi-diff.mjs", [
      "--base",
      base,
      "--head",
      head,
      "--allow",
      allow,
      "--fail-on-breaking",
    ]),
    0,
    "approved breaking change",
  )
})

check("OpenAPI gate still fails when the approval names another change", () => {
  const base = path.join(temp, "openapi-base-5.json")
  const head = path.join(temp, "openapi-required-header-3.json")
  const allow = path.join(temp, "openapi-approvals-2.json")
  write(base, JSON.stringify(baseSpec))
  write(head, JSON.stringify(requiredHeaderHead))
  write(
    allow,
    JSON.stringify([
      {
        where: "GET /v1/things",
        message: "required parameter `header:Something-Else` was added",
        decision: "Approval for a different header; must not match.",
        approvedBy: "founder",
        approvedAt: "2026-12-14",
      },
    ]),
  )
  expectExit(
    nodeRun("scripts/openapi-diff.mjs", [
      "--base",
      base,
      "--head",
      head,
      "--allow",
      allow,
      "--fail-on-breaking",
    ]),
    1,
    "mismatched approval",
  )
})

// --- Visual diff -----------------------------------------------------------

function image(pixel) {
  return encodePng({
    width: 2,
    height: 2,
    channels: 4,
    data: new Uint8Array([...pixel, ...pixel, ...pixel, ...pixel]),
  })
}

check("visual gate blocks a changed pixel", () => {
  const baseline = path.join(temp, "visual-baseline")
  const same = path.join(temp, "visual-same")
  const changed = path.join(temp, "visual-changed")
  write(path.join(baseline, "page.png"), image([255, 0, 0, 255]))
  write(path.join(same, "page.png"), image([255, 0, 0, 255]))
  write(path.join(changed, "page.png"), image([0, 0, 255, 255]))

  expectExit(
    nodeRun("scripts/visual-diff.mjs", [
      "--baseline",
      baseline,
      "--current",
      same,
      "--fail-on-diff",
    ]),
    0,
    "identical screenshots",
  )
  expectExit(
    nodeRun("scripts/visual-diff.mjs", [
      "--baseline",
      baseline,
      "--current",
      changed,
      "--fail-on-diff",
    ]),
    1,
    "changed screenshot",
  )
})

check("visual gate blocks a single changed pixel", () => {
  const size = 40
  const baseline = path.join(temp, "pixel-baseline")
  const current = path.join(temp, "pixel-current")
  const data = new Uint8Array(size * size * 4).fill(255)
  const changedData = new Uint8Array(data)
  changedData[0] = 0
  changedData[1] = 0
  changedData[2] = 0
  write(
    path.join(baseline, "page.png"),
    encodePng({ width: size, height: size, channels: 4, data }),
  )
  write(
    path.join(current, "page.png"),
    encodePng({ width: size, height: size, channels: 4, data: changedData }),
  )

  expectExit(
    nodeRun("scripts/visual-diff.mjs", [
      "--baseline",
      baseline,
      "--current",
      current,
      "--threshold",
      "0",
      "--pixel-tolerance",
      "0",
      "--fail-on-diff",
    ]),
    1,
    "one changed pixel at zero tolerance",
  )
})

check("slice gate blocks a single changed pixel at its wired tolerance", () => {
  // The slice gate runs at --threshold 0 --pixel-tolerance 2 (EP-02-063, R-07),
  // so its failure proof must use those settings: one pixel moved hard fails,
  // and a near-invisible shift inside the per-channel tolerance is allowed.
  const size = 40
  const baseline = path.join(temp, "slice-pixel-baseline")
  const changed = path.join(temp, "slice-pixel-changed")
  const within = path.join(temp, "slice-pixel-within")
  const data = new Uint8Array(size * size * 4).fill(255)
  const changedData = new Uint8Array(data)
  changedData[0] = 0
  const withinData = new Uint8Array(data)
  withinData[0] = 254
  write(
    path.join(baseline, "page.png"),
    encodePng({ width: size, height: size, channels: 4, data }),
  )
  write(
    path.join(changed, "page.png"),
    encodePng({ width: size, height: size, channels: 4, data: changedData }),
  )
  write(
    path.join(within, "page.png"),
    encodePng({ width: size, height: size, channels: 4, data: withinData }),
  )

  expectExit(
    nodeRun("scripts/visual-diff.mjs", [
      "--baseline",
      baseline,
      "--current",
      changed,
      "--threshold",
      "0",
      "--pixel-tolerance",
      "2",
      "--fail-on-diff",
    ]),
    1,
    "one hard-changed pixel at the slice gate settings",
  )
  expectExit(
    nodeRun("scripts/visual-diff.mjs", [
      "--baseline",
      baseline,
      "--current",
      within,
      "--threshold",
      "0",
      "--pixel-tolerance",
      "2",
      "--fail-on-diff",
    ]),
    0,
    "a shift inside the per-channel tolerance",
  )
})

check("slice gate passes a clean copy and fails a 1 px mutation of the real baseline", () => {
  const realBaseline = path.join(root, "visual", "slice-baseline")
  assert(existsSync(realBaseline), "real slice baseline directory is missing")
  const baselineCopy = path.join(temp, "real-slice-baseline")
  const currentCopy = path.join(temp, "real-slice-current")
  const mutatedCopy = path.join(temp, "real-slice-mutated")
  cpSync(realBaseline, baselineCopy, { recursive: true })
  cpSync(realBaseline, currentCopy, { recursive: true })
  cpSync(realBaseline, mutatedCopy, { recursive: true })

  const target = "market-home-768.png"
  const targetFile = path.join(mutatedCopy, target)
  assert(existsSync(targetFile), `real baseline image ${target} is missing`)
  const image = decodePng(readFileSync(targetFile))
  const mutated = new Uint8Array(image.data)
  mutated[0] = mutated[0] > 127 ? 0 : 255
  writeFileSync(
    targetFile,
    encodePng({
      width: image.width,
      height: image.height,
      channels: image.channels,
      data: mutated,
    }),
  )

  const cleanDiffOut = path.join(temp, "real-clean-diff.md")
  const clean = nodeRun("scripts/visual-diff.mjs", [
    "--baseline",
    baselineCopy,
    "--current",
    currentCopy,
    "--threshold",
    "0",
    "--pixel-tolerance",
    "2",
    "--fail-on-diff",
    "--out",
    cleanDiffOut,
  ])
  expectExit(clean, 0, "clean copy of the real slice baseline")
  assert(clean.stdout.includes("no visual change"), "clean real baseline reported a visual change")
  assert(existsSync(cleanDiffOut), "clean diff report was not written")

  const seededDiffOut = path.join(temp, "real-seeded-diff.md")
  const seeded = nodeRun("scripts/visual-diff.mjs", [
    "--baseline",
    baselineCopy,
    "--current",
    mutatedCopy,
    "--threshold",
    "0",
    "--pixel-tolerance",
    "2",
    "--fail-on-diff",
    "--out",
    seededDiffOut,
  ])
  expectExit(seeded, 1, "seeded 1 px mutation of the real slice baseline")
  assert(
    seeded.stdout.includes(target) && seeded.stdout.includes("Differences: **1**"),
    "seeded proof did not name exactly the mutated image",
  )

  const identityClean = nodeRun("scripts/verify-slice-identity.mjs", [
    "--baseline",
    baselineCopy,
    "--current",
    currentCopy,
  ])
  expectExit(identityClean, 0, "clean real baseline byte identity")
  assert(
    identityClean.stdout.includes("byte-identical"),
    "clean identity proof did not report byte identity",
  )
  const identityMutated = nodeRun("scripts/verify-slice-identity.mjs", [
    "--baseline",
    baselineCopy,
    "--current",
    mutatedCopy,
  ])
  expectExit(identityMutated, 1, "seeded 1 px mutation byte identity")
  assert(
    identityMutated.stderr.includes(target) || identityMutated.stdout.includes(target),
    "identity proof did not name the mutated image",
  )
})

// --- Bundle targets --------------------------------------------------------

function bundleFixture(name, { noindexControl = true, payload } = {}) {
  const dist = path.join(temp, name)
  for (const app of ["main", "control", "staff", "partner"]) {
    const directory = app === "main" ? dist : path.join(dist, "portals", app)
    const noindex = app !== "main" && (app !== "control" || noindexControl)
    write(
      path.join(directory, "index.html"),
      `<html><head>${
        noindex ? '<meta name="robots" content="noindex, nofollow">' : ""
      }</head><body><script type="module" src="/assets/index.js"></script></body></html>`,
    )
    write(path.join(directory, "assets", "index.js"), payload ?? `console.log("${app}")`)
  }
  return dist
}

check("bundle gate accepts four bundles", () => {
  expectExit(
    nodeRun("scripts/verify-bundles.mjs", ["--dist", bundleFixture("bundles-good")]),
    0,
    "four verified bundles",
  )
})

check("bundle gate blocks a privileged bundle without noindex", () => {
  expectExit(
    nodeRun("scripts/verify-bundles.mjs", [
      "--dist",
      bundleFixture("bundles-noindex", { noindexControl: false }),
    ]),
    1,
    "control bundle without noindex",
  )
})

check("bundle gate blocks an over-budget initial bundle", () => {
  expectExit(
    nodeRun("scripts/verify-bundles.mjs", [
      "--dist",
      bundleFixture("bundles-budget", {
        payload: randomBytes(260 * 1024),
      }),
    ]),
    1,
    "bundle over the gzip budget",
  )
})

// --- Typecheck -------------------------------------------------------------

check("typecheck gate blocks a type error", () => {
  const good = path.join(temp, "types-good")
  const bad = path.join(temp, "types-bad")
  write(path.join(good, "good.ts"), "const value: number = 1\nexport default value\n")
  write(path.join(bad, "bad.ts"), 'const value: number = "not a number"\nexport default value\n')

  expectExit(
    tscRun(["--noEmit", "--strict", "--skipLibCheck", "good.ts"], {
      cwd: good,
    }),
    0,
    "valid TypeScript",
  )
  expectExit(
    tscRun(["--noEmit", "--strict", "--skipLibCheck", "bad.ts"], {
      cwd: bad,
    }),
    2,
    "invalid TypeScript",
  )
})

// --- Contract --------------------------------------------------------------

check("contract gate blocks drifted vocabulary", () => {
  write(
    contractFixture,
    [
      'import { expect, it } from "vitest"',
      'import { ACTIVITY_IDS } from "../packages/shared/src/index"',
      "",
      'it("seeded drift", () => {',
      "  expect(ACTIVITY_IDS.length).toBe(7)",
      "})",
      "",
    ].join("\n"),
  )
  try {
    expectExit(vitestRun([path.relative(root, contractFixture)]), 1, "drifted contract test")
  } finally {
    rmSync(contractFixture, { force: true })
  }
})

check("contract gate accepts the real vocabulary", () => {
  expectExit(vitestRun(["tests/workspace-contracts.test.ts"]), 0, "real contract suite")
})

// --- Module boundaries -----------------------------------------------------

const BOUNDARY_MODULES = [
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
]

function boundaryFixture(name) {
  const directory = path.join(temp, name)
  for (const module of BOUNDARY_MODULES) {
    write(path.join(directory, "server", "src", "modules", module, "index.ts"), "export {}\n")
  }
  return directory
}

function modulePath(directory, module, file = "index.ts") {
  return path.join(directory, "server", "src", "modules", module, file)
}

function frontendBoundaryFixture(name) {
  const directory = boundaryFixture(name)
  for (const module of BOUNDARY_MODULES.filter(
    (item) => item !== "platform" && item !== "engineering" && item !== "security",
  )) {
    write(path.join(directory, "src", "features", module, "index.ts"), "export {}\n")
  }
  write(path.join(directory, "src", "app", "shells", "index.ts"), "export {}\n")
  write(path.join(directory, "src", "app", "routes.tsx"), "export {}\n")
  write(path.join(directory, "src", "components", "index.ts"), "export {}\n")
  return directory
}

check("module boundary accepts the twelve-module skeleton", () => {
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", boundaryFixture("boundary-good")]),
    0,
    "twelve skeleton modules",
  )
})

check("module boundary blocks a cross-module internal import", () => {
  const directory = boundaryFixture("boundary-internal")
  write(modulePath(directory, "platform", "internal.ts"), "export const internal = 1\n")
  write(modulePath(directory, "identity"), 'export { internal } from "../platform/internal"\n')
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "cross-module internal import",
  )
})

check("module boundary blocks a cross-module repository import", () => {
  const directory = boundaryFixture("boundary-repository")
  write(modulePath(directory, "platform", "repository/audit.ts"), "export const audit = 1\n")
  write(modulePath(directory, "identity"), 'export { audit } from "../platform/repository/audit"\n')
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "cross-module repository import",
  )
})

check("module boundary blocks a dependency cycle", () => {
  const directory = boundaryFixture("boundary-cycle")
  write(
    modulePath(directory, "identity"),
    'export { platformValue } from "../platform"\nexport const identityValue = 1\n',
  )
  write(
    modulePath(directory, "platform"),
    'export const platformValue = 1\nexport { identityValue } from "../identity"\n',
  )
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "module dependency cycle",
  )
})

check("module boundary blocks code outside a registered module", () => {
  const directory = boundaryFixture("boundary-activity")
  write(modulePath(directory, "analytics", "service.ts"), "export const analytics = 1\n")
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "unregistered module code",
  )
})

check("module boundary blocks direct access to another module's table", () => {
  const directory = boundaryFixture("boundary-table")
  write(
    modulePath(directory, "identity", "service.ts"),
    'export const sql = "select * from market.orders"\n',
  )
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "cross-module table access",
  )
})

check("frontend boundary accepts the nine-feature architecture map", () => {
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", frontendBoundaryFixture("frontend-good")]),
    0,
    "frontend feature boundaries",
  )
})

check("frontend boundary blocks a cross-feature internal import", () => {
  const directory = frontendBoundaryFixture("frontend-cross-feature")
  write(
    path.join(directory, "src", "features", "services", "internal.ts"),
    "export const service = 1\n",
  )
  write(
    path.join(directory, "src", "features", "identity", "screens.tsx"),
    'import { service } from "../services/internal"\nexport const screen = service\n',
  )
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "cross-feature internal import",
  )
})

check("frontend boundary blocks an extra workspace package", () => {
  const directory = frontendBoundaryFixture("frontend-extra-package")
  write(path.join(directory, "packages", "app-shell", "package.json"), "{}\n")
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "extra workspace package",
  )
})

check("shared commerce boundary blocks feature internals and the dormant kit", () => {
  const directory = frontendBoundaryFixture("commerce-boundary")
  write(
    path.join(directory, "src", "components", "commerce", "index.ts"),
    'export { market } from "../../features/market/index"\n' +
      'export { button } from "../ui/button"\n',
  )
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "shared commerce boundary violation",
  )
})

check("frontend boundary blocks deep imports of shared commerce internals", () => {
  const directory = frontendBoundaryFixture("commerce-deep-import")
  write(
    path.join(directory, "src", "components", "commerce", "index.ts"),
    "export const commerceValue = 1\n",
  )
  write(
    path.join(directory, "src", "features", "market", "index.ts"),
    'export { commerceValue } from "../../components/commerce/index"\n' +
      'export { deep } from "../../components/commerce/ratings-panel"\n',
  )
  expectExit(
    nodeRun("scripts/lint-boundaries.mjs", ["--root", directory]),
    1,
    "deep shared commerce import violation",
  )
})

// --- Agent governance ------------------------------------------------------

const AGENT_GOVERNANCE_FIXTURE_PATHS = [
  ".opencode/agents",
  "documents/Engineering-Execution/Agent-Governance-Layer",
  "documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-064.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-065.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-066.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-067.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-068.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-069.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-070.md",
  "documents/Task-Implementation/EP-04/execution-records/EP-04-070-final-checks.txt",
]

function agentGovernanceFixture(name) {
  const directory = path.join(temp, name)
  for (const relativePath of AGENT_GOVERNANCE_FIXTURE_PATHS) {
    const destination = path.join(directory, relativePath)
    mkdirSync(path.dirname(destination), { recursive: true })
    cpSync(path.join(root, relativePath), destination, { recursive: true })
  }
  return directory
}

check("agent governance accepts the approved baseline", () => {
  const fixture = agentGovernanceFixture("agent-governance-good")
  expectExit(
    nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture]),
    0,
    "clean AGL baseline",
  )
})

check("agent governance blocks agent file hash drift", () => {
  const fixture = agentGovernanceFixture("agent-governance-hash")
  const agentFile = path.join(fixture, ".opencode", "agents", "code-reviewer.md")
  writeFileSync(agentFile, `${readFileSync(agentFile, "utf8")}\n`)
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "tampered agent hash")
  assert(result.stderr.includes("SHA-256 drift"), "hash drift proof did not report SHA-256 drift")
})

check("agent governance blocks a missing registered specialist", () => {
  const fixture = agentGovernanceFixture("agent-governance-missing")
  rmSync(path.join(fixture, ".opencode", "agents", "test-reviewer.md"), { force: true })
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "missing specialist file")
  assert(
    result.stderr.includes("missing registered specialist test-reviewer.md"),
    "missing specialist proof did not name the missing agent",
  )
})

check("agent governance blocks an unregistered specialist file", () => {
  const fixture = agentGovernanceFixture("agent-governance-unregistered")
  write(path.join(fixture, ".opencode", "agents", "unregistered-reviewer.md"), "---\n---\n")
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "unregistered specialist file")
  assert(
    result.stderr.includes("unregistered specialist agent file"),
    "unregistered specialist proof did not report the extra file",
  )
})

check("agent governance blocks permission widening", () => {
  const fixture = agentGovernanceFixture("agent-governance-permission")
  const agentFile = path.join(fixture, ".opencode", "agents", "code-reviewer.md")
  writeFileSync(agentFile, readFileSync(agentFile, "utf8").replace("effect: deny", "effect: allow"))
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "widened permission")
  assert(
    result.stderr.includes("permission entry not allowed"),
    "permission proof did not report the disallowed entry",
  )
})

check("agent governance blocks duplicate frontmatter permission blocks", () => {
  const fixture = agentGovernanceFixture("agent-governance-duplicate-permissions")
  const agentFile = path.join(fixture, ".opencode", "agents", "code-reviewer.md")
  const content = readFileSync(agentFile, "utf8")
  const closing = content.indexOf("\n---", 4)
  writeFileSync(
    agentFile,
    `${content.slice(0, closing)}\npermissions:\n  - action: edit\n    resource: "*"\n    effect: allow\n${content.slice(closing)}`,
  )
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "duplicate permission block")
  assert(
    result.stderr.includes("duplicate frontmatter key"),
    "duplicate permission proof did not report the duplicate key",
  )
})

check("agent governance blocks missing AGL baseline approval metadata", () => {
  const fixture = agentGovernanceFixture("agent-governance-approval")
  const readme = path.join(
    fixture,
    "documents",
    "Engineering-Execution",
    "Agent-Governance-Layer",
    "README.md",
  )
  writeFileSync(
    readme,
    readFileSync(readme, "utf8").replaceAll("FOUNDER-EP-04-070-2026-12-26", "REMOVED-APPROVAL"),
  )
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "missing baseline approval metadata")
  assert(
    result.stderr.includes("baseline approval reference"),
    "approval metadata proof did not report the missing approval reference",
  )
})

check("agent governance blocks draft AGL status row", () => {
  const fixture = agentGovernanceFixture("agent-governance-draft-status")
  const readme = path.join(
    fixture,
    "documents",
    "Engineering-Execution",
    "Agent-Governance-Layer",
    "README.md",
  )
  writeFileSync(
    readme,
    readFileSync(readme, "utf8").replace(
      "**FOUNDER-APPROVED BASELINE —",
      "**DRAFT — proposed; not approved;",
    ),
  )
  const result = nodeRun("scripts/check-agent-governance.mjs", ["--root", fixture])
  expectExit(result, 1, "draft status row")
  assert(
    result.stderr.includes("Status row missing Founder-approved baseline marker"),
    "status-row proof did not report the missing baseline status marker",
  )
})

// --- Summary ---------------------------------------------------------------

rmSync(temp, { recursive: true, force: true })

const failed = results.filter((result) => !result.ok)
console.log("")
console.log(`test:gates: ${results.length - failed.length}/${results.length} proof(s) passed`)
if (failed.length) {
  console.error(`test:gates: FAILED — ${failed.length} seeded proof(s) did not behave as intended`)
  process.exit(1)
}
if (existsSync(contractFixture)) {
  console.error("test:gates: temporary contract fixture was not removed")
  process.exit(1)
}
