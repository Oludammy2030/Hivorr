import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const root = process.cwd()
const read = (relative: string) =>
  readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n")

const ci = read(".github/workflows/ci.yml")
const manifest = JSON.parse(read("package.json")) as {
  scripts: Record<string, string>
}

const GATE_JOBS = [
  "install",
  "lint",
  "typecheck",
  "test",
  "gates",
  "openapi",
  "visual",
  "database",
  "build",
  "security",
]

const REQUIRED_COMMANDS = [
  "pnpm install --frozen-lockfile",
  "pnpm check:toolchain",
  "pnpm lint",
  "pnpm lint:boundaries",
  "pnpm lint:migrations",
  "pnpm format:check",
  "pnpm typecheck",
  "pnpm test",
  "pnpm test:contracts",
  "pnpm test:push-protection",
  "pnpm test:release",
  "pnpm test:topology",
  "pnpm test:gates",
  "pnpm migrations:apply",
  "pnpm migrations:verify",
  "pnpm db:snapshot",
  "pnpm db:diff",
  "pnpm db:check",
  "pnpm openapi:check",
  "pnpm openapi:diff",
  "pnpm visual:check",
  "pnpm security:secrets",
  "pnpm security:deps",
  "pnpm build:all",
  "pnpm build:server",
  "pnpm test:api",
  "pnpm test:worker-smoke",
]

describe("CI pipeline contract", () => {
  it("declares every required gate job", () => {
    for (const job of [...GATE_JOBS, "ci-complete"]) {
      expect(ci).toMatch(new RegExp(`^  ${job}:`, "m"))
    }
  })

  it("runs every required command", () => {
    for (const command of REQUIRED_COMMANDS) {
      expect(ci).toContain(command)
    }
  })

  it("keeps the gate scripts wired to their implementations", () => {
    expect(manifest.scripts["test:contracts"]).toBe("vitest run tests/workspace-contracts.test.ts")
    expect(manifest.scripts["lint:migrations"]).toBe("node scripts/lint-migrations.mjs")
    expect(manifest.scripts["db:snapshot"]).toBe("node scripts/db-schema-snapshot.mjs")
    expect(manifest.scripts["db:diff"]).toBe("node scripts/db-schema-diff.mjs")
    expect(manifest.scripts["openapi:diff"]).toBe("node scripts/openapi-diff.mjs")
    expect(manifest.scripts["visual:check"]).toBe("node scripts/visual-diff.mjs")
    expect(manifest.scripts["test:gates"]).toBe("node scripts/test-ci-gates.mjs")
  })

  it("makes ci-complete depend on every gate job", () => {
    const block = ci.split("  ci-complete:")[1] ?? ""
    const needs = block.split("needs:")[1]?.split("runs-on:")[0] ?? ""
    for (const job of GATE_JOBS) {
      expect(needs).toContain(`- ${job}`)
    }
  })

  it("stays read-only and introduces no new unpinned action", () => {
    expect(ci).toContain("permissions:\n  contents: read")
    expect(ci).not.toMatch(/permissions:[\s\S]*?\bwrite\b/)

    const actions = [...ci.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1])
    expect(actions.length).toBeGreaterThan(0)
    for (const action of actions) {
      expect(action).toMatch(
        /^(?:actions\/(?:checkout|setup-node|upload-artifact)|pnpm\/action-setup)@[0-9a-f]{40}$/,
      )
    }
  })

  it("runs the pipeline on pull requests and both protected branches", () => {
    expect(ci).toContain("pull_request:")
    expect(ci).toContain("      - main")
    expect(ci).toContain("      - staging")
  })

  it("proves the migration gate against a real Postgres service", () => {
    expect(ci).toContain("image: postgres:17")
    expect(ci).toContain('--health-cmd "pg_isready -U postgres"')
  })

  it("keeps the engineering tools digest-pinned and fail-gated", () => {
    for (const image of [
      "anchore/syft:v1.58.0",
      "ghcr.io/google/osv-scanner:v2.8.1",
      "ghcr.io/gitleaks/gitleaks:v8.30.1",
      "aquasec/trivy:0.77.0",
    ]) {
      expect(ci).toMatch(
        new RegExp(`${image.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}@sha256:[0-9a-f]{64}`),
      )
    }
    expect(ci).toContain("node scripts/check-engineering-osv.mjs artifacts/osv-results.json")
    expect(ci).toContain("--config /repo/.gitleaks.toml")
    expect(ci).toContain("if-no-files-found: error")
  })

  it("keeps the withdrawn picomatch ignore removed and its exact pin intact", () => {
    const pkg = JSON.parse(read("package.json")) as {
      pnpm?: { auditConfig?: { ignoreGhsas?: string[] }; overrides?: Record<string, string> }
    }
    expect(pkg.pnpm?.auditConfig?.ignoreGhsas ?? []).not.toContain("GHSA-fc5q-39xc-vjpf")
    expect(pkg.pnpm?.overrides?.picomatch).toBe("4.0.7")
  })

  it("keeps the staging SBOM import manual, staging-only and pinned", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    expect(stagingDeploy).toContain("import_sbom:")
    expect(stagingDeploy).toContain(
      "if: github.event_name == 'workflow_dispatch' && inputs.import_sbom == true",
    )
    expect(stagingDeploy).toContain("environment: staging")
    expect(stagingDeploy).toContain("node scripts/verify-backend-target.mjs")
    expect(stagingDeploy).toMatch(/anchore\/syft:v1\.58\.0@sha256:[0-9a-f]{64}/)
    expect(stagingDeploy).toContain("WORKER_DATABASE_URL: ${{ secrets.WORKER_DATABASE_URL }}")
    expect(stagingDeploy).toContain("pnpm engineering:sbom-import")
    expect(stagingDeploy).toContain("--environment staging")
    expect(stagingDeploy).not.toContain("environment: production")
    expect(stagingDeploy).not.toContain("--environment production")
  })
})
