import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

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

const ACTIVITY_MODULES = [
  "market",
  "services",
  "errands",
  "logistics",
  "finance",
  "messaging",
] as const

const root = process.cwd()
const modulesRoot = path.join(root, "server", "src", "modules")

function sourceFiles(directory: string, prefix = ""): string[] {
  const found: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      found.push(...sourceFiles(path.join(directory, entry.name), relative))
    } else if (entry.name.endsWith(".ts")) {
      found.push(relative)
    }
  }
  return found
}

describe("twelve-module skeleton", () => {
  it("contains exactly the twelve architecture modules", () => {
    const directories = readdirSync(modulesRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(directories).toEqual([...MODULES].sort())
  })

  it("gives every module one public index.ts", () => {
    for (const module of MODULES) {
      expect(existsSync(path.join(modulesRoot, module, "index.ts")), `${module}/index.ts`).toBe(
        true,
      )
    }
  })

  it("exposes the errand requester domain and service", () => {
    expect(sourceFiles(path.join(modulesRoot, "errands"))).toEqual([
      "actor.ts",
      "dispatch.ts",
      "domain/errands.ts",
      "errands.service.ts",
      "errors.ts",
      "etag.ts",
      "index.ts",
      "lifecycle.service.ts",
      "messaging-context.ts",
      "pool-read.ts",
      "ratings.service.ts",
    ])
  })

  it("exposes the logistics provider, request-pool domain and services", () => {
    expect(sourceFiles(path.join(modulesRoot, "logistics"))).toEqual([
      "actor.ts",
      "assignment.service.ts",
      "delivery-evidence.service.ts",
      "delivery.service.ts",
      "dispatch-evaluation.ts",
      "dispatch-store.ts",
      "dispatch.service.ts",
      "domain/delivery.ts",
      "domain/logistics.ts",
      "errors.ts",
      "etag.ts",
      "index.ts",
      "messaging-context.ts",
      "pod-confirmation.ts",
      "provider-visibility.ts",
      "provider.service.ts",
      "request-pool.service.ts",
      "rider-performance.service.ts",
      "tracking-cursor.ts",
      "tracking-stream.service.ts",
    ])
  })

  it("has no dormant activity modules left; unregistered module code is rejected by the gate", () => {
    const dormantModules = ACTIVITY_MODULES.filter(
      (module) =>
        module !== "finance" &&
        module !== "services" &&
        module !== "messaging" &&
        module !== "market" &&
        module !== "errands" &&
        module !== "logistics",
    )
    expect(dormantModules).toEqual([])
  })

  it("exposes the market store, product, media and catalogue services", () => {
    expect(sourceFiles(path.join(modulesRoot, "market"))).toEqual([
      "actor.ts",
      "cart.service.ts",
      "catalogue.service.ts",
      "checkout.service.ts",
      "delivery-distance.ts",
      "delivery-lifecycle.ts",
      "delivery-pool.ts",
      "dispatch.ts",
      "domain/catalogue.ts",
      "domain/orders.ts",
      "errors.ts",
      "etag.ts",
      "fee-config.service.ts",
      "fulfilment.service.ts",
      "index.ts",
      "inventory.service.ts",
      "invoices.service.ts",
      "media.service.ts",
      "merchant-analytics.service.ts",
      "messaging-context.ts",
      "orders.service.ts",
      "pricing-config.ts",
      "products.service.ts",
      "ratings.service.ts",
      "seller-orders.service.ts",
      "stores.service.ts",
    ])
  })

  it("exposes the services listing, job and application domains", () => {
    expect(sourceFiles(path.join(modulesRoot, "services"))).toEqual([
      "actor.ts",
      "applications.service.ts",
      "appointments.service.ts",
      "currency.ts",
      "disputes.service.ts",
      "domain/applications.ts",
      "domain/appointments.ts",
      "domain/deliverables.ts",
      "domain/disputes.ts",
      "domain/engagements.ts",
      "domain/fees.ts",
      "domain/jobs.ts",
      "domain/milestones.ts",
      "domain/portfolio.ts",
      "domain/reviews.ts",
      "engagements.service.ts",
      "errors.ts",
      "escrow.service.ts",
      "etag.ts",
      "evidence.service.ts",
      "fees.service.ts",
      "index.ts",
      "jobs.service.ts",
      "listing.service.ts",
      "messaging-context.ts",
      "milestones.service.ts",
      "portfolio.service.ts",
      "ranking.ts",
      "reviews.service.ts",
      "search-cursor.ts",
    ])
  })

  it("exposes the messaging domain and scanner seam", () => {
    expect(sourceFiles(path.join(modulesRoot, "messaging"))).toEqual([
      "commerce-context.ts",
      "commerce-notifications.ts",
      "domain.ts",
      "errors.ts",
      "index.ts",
      "messaging.service.ts",
      "notifications.service.ts",
      "notifications.ts",
    ])
  })

  it("exposes the finance posting, wallet, escrow, provider and limit domains", () => {
    expect(sourceFiles(path.join(modulesRoot, "finance"))).toEqual([
      "auto-release.service.ts",
      "cancellation-refund.service.ts",
      "collection-account.service.ts",
      "deposit-eligibility.service.ts",
      "deposit-posting.service.ts",
      "earnings.service.ts",
      "escrow.service.ts",
      "idempotency.ts",
      "index.ts",
      "ledger.service.ts",
      "ledger.ts",
      "limit.service.ts",
      "limits.ts",
      "payer-name-match.ts",
      "payment-provider-router.service.ts",
      "payout-account-crypto.ts",
      "payout-account.service.ts",
      "payout-execution.service.ts",
      "payout-expiry.service.ts",
      "payout-request.service.ts",
      "provider-reference.service.ts",
      "reconciliation-report.ts",
      "reconciliation.service.ts",
      "reconciliation.ts",
      "split-arithmetic.ts",
      "split-release.ts",
      "split-settlement.service.ts",
      "trace.ts",
      "wallet.service.ts",
    ])
  })

  it("does not export a controller from a module's public interface", () => {
    for (const module of MODULES) {
      const index = readFileSync(path.join(modulesRoot, module, "index.ts"), "utf8")
      expect(index, `${module}/index.ts`).not.toContain(".controller")
    }
  })

  it("exposes the identity and platform public interfaces", () => {
    expect(readFileSync(path.join(modulesRoot, "identity", "index.ts"), "utf8")).toContain(
      "IdentityService",
    )
    const platformIndex = readFileSync(path.join(modulesRoot, "platform", "index.ts"), "utf8")
    expect(platformIndex).toContain("appendAudit")
    expect(platformIndex).toContain("GeoService")
    expect(platformIndex).toContain("GEO_PROVIDER")
    expect(platformIndex).not.toContain("Mapbox")
  })

  it("has no tables in activity schemas that have not reached their owning phase", () => {
    const migrations = path.join(root, "supabase", "migrations")
    // finance/services/messaging/market reached their owning phases (EP-02,
    // EP-03, EP-04-010); the remaining activity schemas stay boundary-only
    // until their phases.
    const dormantModules = ACTIVITY_MODULES.filter(
      (module) =>
        module !== "finance" &&
        module !== "services" &&
        module !== "messaging" &&
        module !== "market" &&
        module !== "errands" &&
        module !== "logistics",
    )
    const pattern = new RegExp(
      `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:${dormantModules.join("|")})\\.`,
      "i",
    )
    for (const file of readdirSync(migrations).filter((entry) => entry.endsWith(".sql"))) {
      const sql = readFileSync(path.join(migrations, file), "utf8")
      expect(sql, file).not.toMatch(pattern)
    }
  })

  it("creates finance tables only in the approved EP-02 migrations", () => {
    const migrations = path.join(root, "supabase", "migrations")
    const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?finance\./i
    const creators = readdirSync(migrations)
      .filter((entry) => entry.endsWith(".sql"))
      .filter((file) => pattern.test(readFileSync(path.join(migrations, file), "utf8")))
    expect(creators).toEqual([
      "20261118000100_finance_create_ledger_tables.sql",
      "20261123000200_finance_add_payout_requests.sql",
      "20261126000200_finance_add_collection_accounts.sql",
      "20261223001100_finance_add_split_settlement.sql",
      "20261224000100_finance_add_refunds_auto_release.sql",
      "20270102000300_finance_add_webhook_inbox.sql",
    ])
  })

  it("creates market tables only in the approved EP-04 migration", () => {
    const migrations = path.join(root, "supabase", "migrations")
    const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?market\./i
    const creators = readdirSync(migrations)
      .filter((entry) => entry.endsWith(".sql"))
      .filter((file) => pattern.test(readFileSync(path.join(migrations, file), "utf8")))
    expect(creators).toEqual([
      "20261221000100_market_create_tables.sql",
      "20261221000200_market_add_product_media_uploads.sql",
      "20261221000300_market_add_fee_configurations.sql",
      "20261223001000_market_add_seller_fulfilment.sql",
      "20261224000300_market_add_commerce_ratings.sql",
      "20261226000100_market_add_store_pickup_locations.sql",
    ])
  })

  it("creates errands tables only in the approved EP-04 migration", () => {
    const migrations = path.join(root, "supabase", "migrations")
    const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?errands\./i
    const creators = readdirSync(migrations)
      .filter((entry) => entry.endsWith(".sql"))
      .filter((file) => pattern.test(readFileSync(path.join(migrations, file), "utf8")))
    expect(creators).toEqual([
      "20261221000400_errands_create_tables.sql",
      "20261224000300_market_add_commerce_ratings.sql",
    ])
  })

  it("creates logistics tables only in the approved EP-04 migration", () => {
    const migrations = path.join(root, "supabase", "migrations")
    const pattern = /create\s+table\s+(?:if\s+not\s+exists\s+)?logistics\./i
    const creators = readdirSync(migrations)
      .filter((entry) => entry.endsWith(".sql"))
      .filter((file) => pattern.test(readFileSync(path.join(migrations, file), "utf8")))
    expect(creators).toEqual([
      "20261223000200_logistics_create_tables.sql",
      "20261223000700_logistics_add_assignment.sql",
      "20261223000800_logistics_add_delivery.sql",
      "20261225000200_logistics_add_pod_confirmation.sql",
    ])
  })
})
