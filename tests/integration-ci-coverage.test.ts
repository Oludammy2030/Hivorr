import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

/**
 * EP-04 phase review (EP-04-062) regression guard for TR-01.
 *
 * These PostgreSQL integration suites create their own temporary database
 * from the migrations and skip silently when IDENTITY_TEST_DATABASE_URL is not
 * set. They must therefore be invoked explicitly by a CI database-job step so
 * a green unit-test run cannot stand in for unexecuted financial, dispute,
 * dispatch, tracking, messaging or RLS integration coverage.
 */
const EP04_INTEGRATION_SUITES = [
  "analytics-integration.test.ts",
  "commerce-disputes-integration.test.ts",
  "commerce-ratings-integration.test.ts",
  "errands-integration.test.ts",
  "errands-lifecycle-integration.test.ts",
  "finance-earnings-integration.test.ts",
  "finance-fee-configuration-integration.test.ts",
  "finance-refund-integration.test.ts",
  "finance-split-settlement-integration.test.ts",
  "logistics-delivery-integration.test.ts",
  "logistics-dispatch-integration.test.ts",
  "logistics-integration.test.ts",
  "logistics-tracking-stream-integration.test.ts",
  "market-catalogue-integration.test.ts",
  "market-fulfilment-integration.test.ts",
  "market-orders-integration.test.ts",
  "messaging-commerce-integration.test.ts",
  "notifications-commerce-integration.test.ts",
] as const

describe("EP-04 integration CI coverage", () => {
  const packageJson = JSON.parse(
    readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { readonly scripts?: Readonly<Record<string, string>> }
  const ci = readFileSync(path.join(process.cwd(), ".github", "workflows", "ci.yml"), "utf8")

  it("lists every EP-04 PostgreSQL integration suite in the dedicated script", () => {
    const script = packageJson.scripts?.["test:integration:ep04"] ?? ""
    for (const suite of EP04_INTEGRATION_SUITES) {
      expect(script, suite).toContain(`tests/${suite}`)
    }
  })

  it("keeps the shared rate-limit store integration suite in the CI integration script", () => {
    const script = packageJson.scripts?.["test:integration"] ?? ""
    expect(script).toContain("tests/rate-limit-shared-store-integration.test.ts")
  })

  it("keeps the webhook inbox integration suite in the CI integration script", () => {
    const script = packageJson.scripts?.["test:integration"] ?? ""
    expect(script).toContain("tests/webhook-inbox-integration.test.ts")
  })

  it("executes the EP-04 integration script from the CI database job with an env-scoped step", () => {
    const stepStart = ci.indexOf("- name: EP-04 commerce integration")
    expect(stepStart).toBeGreaterThanOrEqual(0)
    const nextStep = ci.indexOf("\n      - name:", stepStart + 1)
    const step = ci.slice(stepStart, nextStep === -1 ? undefined : nextStep)
    expect(step).toMatch(
      /env:\s*\n\s*IDENTITY_TEST_DATABASE_URL: postgres:\/\/postgres:postgres@localhost:5432\/postgres/,
    )
    expect(step).toMatch(/run:\s*pnpm test:integration:ep04\b/)
  })
})
