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

  it("scopes the staging worker runtime credential to the worker role", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    expect(stagingDeploy).toContain("node scripts/verify-worker-database-role.mjs")
    expect(stagingDeploy).toContain("SUPABASE_PROJECT_REF: ${{ vars.SUPABASE_PROJECT_REF }}")
    expect(stagingDeploy).toContain('worker_db="$WORKER_DATABASE_URL"')
    expect(stagingDeploy).not.toContain('worker_db="${WORKER_DATABASE_URL:-$DATABASE_URL}"')
    expect(stagingDeploy).toMatch(
      /--app hivorr-staging-worker --stage \\\n\s+DATABASE_URL="\$worker_db" \\\n\s+WORKER_DATABASE_URL="\$worker_db" \\/,
    )
  })

  it("stages optional Telegram secrets only on the staging worker after pair/syntax preflight", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    const productionDeploy = read(".github/workflows/deploy-production.yml")
    expect(stagingDeploy).toContain(
      "ENGINEERING_TELEGRAM_BOT_TOKEN and ENGINEERING_TELEGRAM_CHAT_ID must be supplied as a pair.",
    )
    expect(stagingDeploy).toContain("ENGINEERING_TELEGRAM_BOT_TOKEN has invalid syntax.")
    expect(stagingDeploy).toContain("ENGINEERING_TELEGRAM_CHAT_ID has invalid syntax.")
    for (const key of [
      "ENGINEERING_TELEGRAM_POLL_INTERVAL_MS",
      "ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS",
      "ENGINEERING_TELEGRAM_MAX_ATTEMPTS",
      "ENGINEERING_TELEGRAM_QUIET_START_HOUR",
      "ENGINEERING_TELEGRAM_QUIET_END_HOUR",
      "ENGINEERING_TELEGRAM_DIGEST_HOUR",
    ]) {
      expect(stagingDeploy).toContain(`check_telegram_range ${key}`)
    }
    expect(stagingDeploy).toContain(
      "ENGINEERING_TELEGRAM_DIGEST_HOUR must be outside the configured quiet-hours window.",
    )
    expect(productionDeploy).not.toContain("ENGINEERING_TELEGRAM")

    const preflightStart = stagingDeploy.indexOf(
      "- name: Preflight the staging runtime configuration",
    )
    const preflightEnd = stagingDeploy.indexOf("- name: Frozen install")
    expect(preflightStart).toBeGreaterThan(-1)
    const preflight = stagingDeploy.slice(preflightStart, preflightEnd)
    expect(preflight).toContain(
      "ENGINEERING_TELEGRAM_BOT_TOKEN: ${{ secrets.ENGINEERING_TELEGRAM_BOT_TOKEN }}",
    )
    expect(preflight).toContain(
      "ENGINEERING_TELEGRAM_CHAT_ID: ${{ secrets.ENGINEERING_TELEGRAM_CHAT_ID }}",
    )

    const stageStart = stagingDeploy.indexOf("- name: Stage runtime secrets on Fly")
    const stageEnd = stagingDeploy.indexOf("- name: Build the image once")
    const stageBlock = stagingDeploy.slice(stageStart, stageEnd)
    const telegramBlockStart = stageBlock.indexOf('if [ -n "${ENGINEERING_TELEGRAM_BOT_TOKEN:-}" ]')
    expect(telegramBlockStart).toBeGreaterThan(-1)
    const telegramBlock = stageBlock.slice(telegramBlockStart)
    expect(telegramBlock).toContain("--app hivorr-staging-worker --stage")
    expect(telegramBlock).not.toContain("hivorr-staging-api")
    expect(telegramBlock).toContain(
      'ENGINEERING_TELEGRAM_BOT_TOKEN="$ENGINEERING_TELEGRAM_BOT_TOKEN"',
    )
    expect(telegramBlock).toContain('ENGINEERING_TELEGRAM_CHAT_ID="$ENGINEERING_TELEGRAM_CHAT_ID"')
    expect(telegramBlock).not.toMatch(
      /echo[^\n]*\$(ENGINEERING_TELEGRAM_BOT_TOKEN|ENGINEERING_TELEGRAM_CHAT_ID)/,
    )

    const apiStart = stageBlock.indexOf("--app hivorr-staging-api --stage")
    const apiEnd = stageBlock.indexOf('if [ -n "${ZEPTOMAIL_TOKEN')
    expect(apiStart).toBeGreaterThan(-1)
    expect(stageBlock.slice(apiStart, apiEnd)).not.toContain("ENGINEERING_TELEGRAM")
  })

  it("stages optional read-only GitHub release-evidence configuration only on the staging worker after fail-closed preflight", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    const productionDeploy = read(".github/workflows/deploy-production.yml")
    expect(stagingDeploy).toContain(
      "ENGINEERING_GITHUB_REPOSITORY, ENGINEERING_GITHUB_TOKEN and ENGINEERING_GITHUB_FOUNDER_LOGIN must be supplied together.",
    )
    expect(stagingDeploy).toContain("ENGINEERING_GITHUB_REPOSITORY has invalid syntax.")
    expect(stagingDeploy).toContain("ENGINEERING_GITHUB_TOKEN has invalid syntax.")
    expect(stagingDeploy).toContain("ENGINEERING_GITHUB_FOUNDER_LOGIN has invalid syntax.")
    expect(stagingDeploy).toContain(
      "Engineering GitHub evidence secrets are not set; staging release-evidence capture stays disabled.",
    )
    expect(productionDeploy).not.toContain("ENGINEERING_GITHUB")

    const preflightStart = stagingDeploy.indexOf(
      "- name: Preflight the staging runtime configuration",
    )
    const preflightEnd = stagingDeploy.indexOf("- name: Frozen install")
    expect(preflightStart).toBeGreaterThan(-1)
    const preflight = stagingDeploy.slice(preflightStart, preflightEnd)
    for (const mapping of [
      "ENGINEERING_GITHUB_REPOSITORY: ${{ vars.ENGINEERING_GITHUB_REPOSITORY }}",
      "ENGINEERING_GITHUB_TOKEN: ${{ secrets.ENGINEERING_GITHUB_TOKEN }}",
      "ENGINEERING_GITHUB_FOUNDER_LOGIN: ${{ vars.ENGINEERING_GITHUB_FOUNDER_LOGIN }}",
      "ENGINEERING_GITHUB_POLL_INTERVAL_MS: ${{ vars.ENGINEERING_GITHUB_POLL_INTERVAL_MS || '900000' }}",
      "ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS: ${{ vars.ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS || '10000' }}",
      "ENGINEERING_GITHUB_RUNS_LIMIT: ${{ vars.ENGINEERING_GITHUB_RUNS_LIMIT || '20' }}",
    ]) {
      expect(preflight).toContain(mapping)
    }
    expect(preflight).toContain(
      'if [ -n "$gh_repo" ] || [ -n "$gh_token" ] || [ -n "$gh_founder" ]; then',
    )
    expect(preflight).toContain(
      'if [ -z "$gh_repo" ] || [ -z "$gh_token" ] || [ -z "$gh_founder" ]; then',
    )
    expect(preflight).toContain(
      'if ! [[ "$gh_repo" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,39}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$ ]] || [[ "$gh_repo" == *..* ]] || [[ "$gh_repo" == *. || "$gh_repo" == *./* ]]; then',
    )
    expect(preflight).toContain('if ! [[ "$gh_token" =~ ^[^[:space:]]{1,500}$ ]]; then')
    expect(preflight).toContain('if ! [[ "$gh_founder" =~ ^[A-Za-z0-9][A-Za-z0-9-]{0,38}$ ]]; then')
    for (const line of [
      'check_github_range ENGINEERING_GITHUB_POLL_INTERVAL_MS "${ENGINEERING_GITHUB_POLL_INTERVAL_MS:-900000}" 60000 3600000',
      'check_github_range ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS "${ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS:-10000}" 500 30000',
      'check_github_range ENGINEERING_GITHUB_RUNS_LIMIT "${ENGINEERING_GITHUB_RUNS_LIMIT:-20}" 1 50',
    ]) {
      expect(preflight).toContain(line)
    }
    const runsLimitCheck = preflight.indexOf("check_github_range ENGINEERING_GITHUB_RUNS_LIMIT")
    const backendTargetCheck = preflight.indexOf("node scripts/verify-backend-target.mjs")
    expect(runsLimitCheck).toBeGreaterThan(-1)
    expect(backendTargetCheck).toBeGreaterThan(runsLimitCheck)
    expect(preflight).not.toContain("set -x")
    expect(preflight).not.toMatch(
      /\b(echo|printf)[^\n]*\$\{?(?:ENGINEERING_GITHUB_(?:TOKEN|REPOSITORY|FOUNDER_LOGIN)|gh_token|gh_repo|gh_founder)\b/,
    )

    const stageStart = stagingDeploy.indexOf("- name: Stage runtime secrets on Fly")
    const stageEnd = stagingDeploy.indexOf("- name: Build the image once")
    expect(stageStart).toBeGreaterThan(preflightStart)
    const stageBlock = stagingDeploy.slice(stageStart, stageEnd)
    const stageEnv = stageBlock.slice(0, stageBlock.indexOf("run: |"))
    const stageScript = stageBlock.slice(stageBlock.indexOf("run: |"))
    for (const mapping of [
      "ENGINEERING_GITHUB_REPOSITORY: ${{ vars.ENGINEERING_GITHUB_REPOSITORY }}",
      "ENGINEERING_GITHUB_TOKEN: ${{ secrets.ENGINEERING_GITHUB_TOKEN }}",
      "ENGINEERING_GITHUB_FOUNDER_LOGIN: ${{ vars.ENGINEERING_GITHUB_FOUNDER_LOGIN }}",
      "ENGINEERING_GITHUB_POLL_INTERVAL_MS: ${{ vars.ENGINEERING_GITHUB_POLL_INTERVAL_MS || '900000' }}",
      "ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS: ${{ vars.ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS || '10000' }}",
      "ENGINEERING_GITHUB_RUNS_LIMIT: ${{ vars.ENGINEERING_GITHUB_RUNS_LIMIT || '20' }}",
    ]) {
      expect(stageEnv).toContain(mapping)
    }

    const githubCondition =
      'if [ -n "${ENGINEERING_GITHUB_REPOSITORY:-}" ] && [ -n "${ENGINEERING_GITHUB_TOKEN:-}" ] && [ -n "${ENGINEERING_GITHUB_FOUNDER_LOGIN:-}" ]; then'
    const githubBlockStart = stageScript.indexOf(githubCondition)
    expect(githubBlockStart).toBeGreaterThan(-1)
    expect(stageScript.slice(0, githubBlockStart)).not.toContain("ENGINEERING_GITHUB")
    const githubBlock = stageScript.slice(githubBlockStart)
    expect(githubBlock).toMatch(
      /if \[ -n "\$\{ENGINEERING_GITHUB_REPOSITORY:-\}" \] && \[ -n "\$\{ENGINEERING_GITHUB_TOKEN:-\}" \] && \[ -n "\$\{ENGINEERING_GITHUB_FOUNDER_LOGIN:-\}" \]; then\n\s+bash scripts\/flyctl-ci\.sh secrets set --app hivorr-staging-worker --stage \\/,
    )
    expect(githubBlock).not.toContain("hivorr-staging-api")
    for (const assignment of [
      'ENGINEERING_GITHUB_REPOSITORY="$ENGINEERING_GITHUB_REPOSITORY"',
      'ENGINEERING_GITHUB_TOKEN="$ENGINEERING_GITHUB_TOKEN"',
      'ENGINEERING_GITHUB_FOUNDER_LOGIN="$ENGINEERING_GITHUB_FOUNDER_LOGIN"',
      'ENGINEERING_GITHUB_POLL_INTERVAL_MS="$ENGINEERING_GITHUB_POLL_INTERVAL_MS"',
      'ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS="$ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS"',
      'ENGINEERING_GITHUB_RUNS_LIMIT="$ENGINEERING_GITHUB_RUNS_LIMIT"',
    ]) {
      expect(githubBlock).toContain(assignment)
    }
    expect(githubBlock).not.toContain("set -x")
    expect(githubBlock).not.toMatch(
      /\b(echo|printf)[^\n]*\$\{?(?:ENGINEERING_GITHUB_(?:TOKEN|REPOSITORY|FOUNDER_LOGIN)|gh_token|gh_repo|gh_founder)\b/,
    )
  })

  it("guards the staging API runtime credential as the constrained API role before deploy", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    const deployStart = stagingDeploy.indexOf("\n  deploy:\n")
    const deployEnd = stagingDeploy.indexOf("\n  import-sbom:\n")
    expect(deployStart).toBeGreaterThan(-1)
    expect(deployEnd).toBeGreaterThan(deployStart)
    const deployBlock = stagingDeploy.slice(deployStart, deployEnd)
    const backendTarget = deployBlock.indexOf("node scripts/verify-backend-target.mjs")
    const workerGuard = deployBlock.indexOf("node scripts/verify-worker-database-role.mjs")
    const apiGuard = deployBlock.indexOf("node scripts/verify-api-database-role.mjs")
    const distinctGuard = deployBlock.indexOf('if [ "$DATABASE_URL" = "$WORKER_DATABASE_URL" ]')
    const secretStage = deployBlock.indexOf("Stage runtime secrets on Fly")
    expect(backendTarget).toBeGreaterThan(-1)
    expect(workerGuard).toBeGreaterThan(backendTarget)
    expect(apiGuard).toBeGreaterThan(workerGuard)
    expect(distinctGuard).toBeGreaterThan(apiGuard)
    expect(secretStage).toBeGreaterThan(distinctGuard)
    expect(deployBlock).toContain("SUPABASE_PROJECT_REF: ${{ vars.SUPABASE_PROJECT_REF }}")
  })

  it("keeps the staging SBOM import manual, import-only, staging-only and pinned", () => {
    const stagingDeploy = read(".github/workflows/deploy-fly-staging.yml")
    const inputStart = stagingDeploy.indexOf("  workflow_dispatch:")
    const permissionsStart = stagingDeploy.indexOf("\npermissions:")
    expect(inputStart).toBeGreaterThan(-1)
    const inputBlock = stagingDeploy.slice(inputStart, permissionsStart)
    expect(inputBlock).toContain("import_sbom:")
    expect(inputBlock).toContain("required: false")
    expect(inputBlock).toContain("default: false")
    expect(inputBlock).toContain("type: boolean")

    const jobsStart = stagingDeploy.indexOf("\njobs:\n")
    const jobsText = stagingDeploy.slice(jobsStart + "\njobs:\n".length)
    const blocks = jobsText.split(/\n(?= {2}[a-z][a-z0-9-]*:\n)/)
    const jobBlock = (name: string) =>
      blocks.find((block) => block.startsWith(`  ${name}:\n`)) ?? ""
    const verifyPrBlock = jobBlock("verify-pr")
    const deployBlock = jobBlock("deploy")
    const importBlock = jobBlock("import-sbom")
    expect(verifyPrBlock).not.toBe("")
    expect(deployBlock).not.toBe("")
    expect(importBlock).not.toBe("")
    const jobGuard =
      "github.ref == 'refs/heads/staging' && (github.event_name != 'workflow_dispatch' || inputs.import_sbom != true)"
    expect(verifyPrBlock).toContain(`if: ${jobGuard}`)
    expect(deployBlock).toContain(`if: ${jobGuard}`)
    expect(importBlock).toContain(
      "if: github.event_name == 'workflow_dispatch' && inputs.import_sbom == true && github.ref == 'refs/heads/staging'",
    )
    expect(importBlock).toContain("environment: staging")
    expect(importBlock).toContain("permissions:\n      contents: read")
    expect(importBlock).toContain("persist-credentials: false")
    expect(importBlock).not.toContain("needs: deploy")
    expect(importBlock).not.toContain("environment: production")
    expect(importBlock).not.toContain("--environment production")
    expect(importBlock).not.toContain("secrets.DATABASE_URL")
    expect(importBlock).not.toContain("secrets.MIGRATOR_DATABASE_URL")
    expect(importBlock).not.toContain("secrets.FLY_API_TOKEN")

    const verifyIndex = importBlock.indexOf("node scripts/verify-backend-target.mjs")
    const roleIndex = importBlock.indexOf("node scripts/verify-worker-database-role.mjs")
    const syftIndex = importBlock.indexOf("anchore/syft:v1.58.0@")
    const cliIndex = importBlock.indexOf("pnpm engineering:sbom-import")
    expect(verifyIndex).toBeGreaterThan(-1)
    expect(roleIndex).toBeGreaterThan(verifyIndex)
    expect(syftIndex).toBeGreaterThan(roleIndex)
    expect(cliIndex).toBeGreaterThan(syftIndex)

    expect(importBlock).toContain("HIVORR_ENV: staging")
    expect(importBlock).toContain("BACKEND_ENVIRONMENT: staging")
    expect(importBlock).toContain("SUPABASE_PROJECT_REF: ${{ vars.SUPABASE_PROJECT_REF }}")
    expect(importBlock).toContain("DATABASE_URL: ${{ secrets.WORKER_DATABASE_URL }}")
    expect(importBlock).toContain("WORKER_DATABASE_URL: ${{ secrets.WORKER_DATABASE_URL }}")
    expect(importBlock).toContain("set -euo pipefail")
    expect(importBlock).toContain("WORKER_DATABASE_URL:-")
    expect(importBlock).toContain("--network none")
    expect(importBlock).toContain("SYFT_CHECK_FOR_APP_UPDATE=false")
    expect(importBlock).toContain("--security-opt=no-new-privileges")
    expect(importBlock).toContain("--cap-drop=ALL")
    expect(importBlock).toContain('-v "$PWD:/src:ro"')
    expect(importBlock).toContain('-v "$PWD/artifacts:/out"')
    expect(importBlock).toContain("chmod 0777 artifacts")
    const syftImage = ci.match(/anchore\/syft:v1\.58\.0@sha256:[0-9a-f]{64}/)?.[0]
    expect(syftImage).toBeTruthy()
    expect(importBlock).toContain(syftImage!)
    expect(importBlock).toContain("--file artifacts/engineering-sbom.cdx.json")
    expect(importBlock).toContain("--environment staging")
    expect(importBlock).toContain('--release-sha "$GITHUB_SHA"')
    expect(importBlock).toContain('--source-ref "github-actions:${GITHUB_RUN_ID}"')
    expect(importBlock).toContain('--imported-by "staging-sbom-workflow"')
    expect(importBlock).toContain("engineering-staging-sbom-${{ github.sha }}")
    expect(importBlock).toContain("retention-days: 30")
  })
})
