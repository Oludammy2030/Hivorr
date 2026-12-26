import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import {
  ERRAND_ROUTES,
  LOGISTICS_ROUTES,
  MARKET_ROUTES,
  SELLER_ROUTES,
} from "../src/app/route-manifest"
import {
  EP04_CAPTURES,
  EP04_SCREENS,
  EP04_WIDTHS,
} from "../scripts/fixtures/ep04-visual-captures.mjs"

const BASELINE = path.resolve("visual", "slice-baseline")
const manifest = JSON.parse(readFileSync(path.join(BASELINE, "manifest.json"), "utf8")) as {
  readonly widths: readonly number[]
  readonly screens: readonly string[]
  readonly viewportHeight: number
  readonly platform: string
  readonly chromium: string
  readonly playwright: string
}

const PRIOR_SCREENS = [
  "wallet",
  "verification",
  "denial",
  "client-dashboard",
  "client-discover",
  "client-post-job",
  "client-jobs",
  "client-applications",
  "client-messages",
  "client-payments",
  "client-profile",
  "client-contract-overview",
  "client-contract-milestones",
  "client-contract-escrow",
  "client-contract-scheduling",
  "client-contract-reviews",
  "client-contract-disputes",
  "client-contract-denial",
  "pro-dashboard",
  "pro-discover",
  "pro-jobs",
  "pro-messages",
  "pro-earnings",
  "pro-earnings-tier0",
  "pro-analysis",
  "pro-profile",
  "pro-contract-overview",
  "pro-contract-milestones",
  "pro-contract-escrow",
  "pro-contract-scheduling",
  "pro-contract-reviews",
  "pro-contract-disputes",
]

const PRIMARY_CAPTURE_FOR_ROUTE: Readonly<Record<string, string>> = {
  "/explore/market": "market-home",
  "/explore/market/browse": "market-browse",
  "/explore/market/saved": "market-saved",
  "/explore/market/products/:productId": "market-product",
  "/explore/market/cart": "market-cart",
  "/explore/market/checkout": "market-checkout",
  "/explore/market/orders/:orderId/confirmation": "market-order-confirmation",
  "/explore/market/orders": "market-orders",
  "/explore/market/orders/:orderId": "market-order-detail",
  "/explore/market/payments": "market-payments",
  "/explore/market/profile": "market-profile",
  "/earn/sell": "seller-home",
  "/earn/sell/products": "seller-products",
  "/earn/sell/products/new": "seller-listing",
  "/earn/sell/orders": "seller-orders",
  "/earn/sell/inventory": "seller-inventory",
  "/earn/sell/invoices": "seller-invoices",
  "/earn/sell/analysis": "seller-analytics",
  "/earn/sell/earnings": "seller-earnings",
  "/earn/sell/profile": "seller-profile",
  "/explore/errands": "errand-home",
  "/explore/errands/new": "errand-create",
  "/explore/errands/:errandId/review": "errand-review",
  "/explore/errands/history": "errand-history",
  "/explore/errands/tracking": "errand-tracking",
  "/explore/errands/:errandId/tracking": "errand-tracking-detail",
  "/explore/errands/payments": "errand-payments",
  "/explore/errands/profile": "errand-profile",
  "/earn/logistics": "logistics-home",
  "/earn/logistics/requests": "logistics-requests",
  "/earn/logistics/active": "logistics-active",
  "/earn/logistics/history": "logistics-history",
  "/earn/logistics/history/:assignmentId": "logistics-delivery-detail",
  "/earn/logistics/earnings": "logistics-earnings",
  "/earn/logistics/analysis": "logistics-analysis",
  "/earn/logistics/profile": "logistics-profile",
  "/earn/logistics/provider": "logistics-provider",
}

function pngDimensions(bytes: Buffer): { width: number; height: number } {
  const signature = bytes.subarray(0, 8)
  expect(signature.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true)
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe("EP-04 visual baseline manifest and deterministic catalogue", () => {
  it("preserves the prior EP-01/02/03 32-screen baseline exactly with persisted hashes", () => {
    expect(manifest.widths).toEqual([375, 768, 1280])
    expect(manifest.viewportHeight).toBe(900)
    expect(manifest.screens.slice(0, PRIOR_SCREENS.length)).toEqual(PRIOR_SCREENS)
    expect(EP04_WIDTHS).toEqual([375, 768, 1280])
    const priorHashes = JSON.parse(
      readFileSync(path.join(BASELINE, "prior-sha256.json"), "utf8"),
    ) as {
      readonly algorithm: string
      readonly pngCount: number
      readonly files: Readonly<Record<string, string>>
    }
    expect(priorHashes.algorithm).toBe("sha256")
    expect(priorHashes.pngCount).toBe(96)
    expect(Object.keys(priorHashes.files)).toHaveLength(96)
    for (const screen of PRIOR_SCREENS) {
      for (const width of EP04_WIDTHS) {
        const filename = `${screen}-${width}.png`
        const file = path.join(BASELINE, filename)
        expect(existsSync(file), filename).toBe(true)
        const digest = createHash("sha256").update(readFileSync(file)).digest("hex")
        expect(digest, filename).toBe(priorHashes.files[filename])
      }
    }
  })

  it("catalogues every EP-04 route screen and the exact shared states at all widths", () => {
    expect(EP04_SCREENS).toEqual(EP04_CAPTURES.map((capture) => capture.name))
    expect(new Set(EP04_SCREENS).size).toBe(EP04_SCREENS.length)
    expect(EP04_CAPTURES).toHaveLength(47)
    const roles = new Set(["buyer", "seller", "errand", "rider"])
    for (const capture of EP04_CAPTURES) {
      expect(roles.has(capture.role), capture.name).toBe(true)
      expect(capture.path.startsWith("/"), capture.name).toBe(true)
      expect(capture.wait.length, capture.name).toBeGreaterThan(0)
      const waits = Array.isArray(capture.waitAfter)
        ? capture.waitAfter
        : capture.waitAfter
          ? [capture.waitAfter]
          : []
      for (const wait of waits) expect(wait.length, capture.name).toBeGreaterThan(0)
    }
    function patternMatches(pattern: string, candidate: string): boolean {
      const patternSegments = pattern.split("/").filter(Boolean)
      const candidateSegments = candidate.split("?")[0].split("/").filter(Boolean)
      if (patternSegments.length !== candidateSegments.length) return false
      return patternSegments.every((segment, index) =>
        segment.startsWith(":")
          ? Boolean(candidateSegments[index])
          : segment === candidateSegments[index],
      )
    }
    const routePaths = [
      ...MARKET_ROUTES.map((route) => route.path),
      ...SELLER_ROUTES.map((route) => route.path),
      ...ERRAND_ROUTES.map((route) => route.path),
      ...LOGISTICS_ROUTES.map((route) => route.path),
    ]
    expect(routePaths).toHaveLength(37)
    expect(Object.keys(PRIMARY_CAPTURE_FOR_ROUTE).sort()).toEqual([...routePaths].sort())
    const primaryNames = Object.values(PRIMARY_CAPTURE_FOR_ROUTE)
    expect(new Set(primaryNames).size).toBe(routePaths.length)
    for (const [routePath, captureName] of Object.entries(PRIMARY_CAPTURE_FOR_ROUTE)) {
      const matches = EP04_CAPTURES.filter((capture) => capture.name === captureName)
      expect(matches, routePath).toHaveLength(1)
      const capture = matches[0]
      expect(patternMatches(routePath, capture.path), routePath).toBe(true)
      expect(capture.actions ?? [], captureName).toHaveLength(0)
    }
    for (const capture of EP04_CAPTURES) {
      expect(
        routePaths.some((routePath) => patternMatches(routePath, capture.path)),
        capture.name,
      ).toBe(true)
    }
    const sharedStates = [
      "market-order-dialog",
      "market-order-dialog-refusal",
      "market-completed-order-ratings",
      "market-completed-order-disputes",
      "seller-order-ratings",
      "seller-order-disputes",
      "errand-tracking-disputes",
      "errand-completed-ratings",
      "logistics-delivery-ratings",
      "logistics-delivery-disputes",
    ]
    for (const shared of sharedStates) {
      expect(EP04_SCREENS, shared).toContain(shared)
    }
  })

  it("records every EP-04 screen at 375/768/1280 with real non-trivial PNGs", () => {
    expect(manifest.screens).toEqual([...PRIOR_SCREENS, ...EP04_SCREENS])
    const expectedPngs = new Set<string>()
    for (const screen of manifest.screens) {
      for (const width of EP04_WIDTHS) {
        const filename = `${screen}-${width}.png`
        expectedPngs.add(filename)
        const file = path.join(BASELINE, filename)
        expect(existsSync(file), filename).toBe(true)
        const bytes = readFileSync(file)
        expect(bytes.length, filename).toBeGreaterThan(2000)
        const dimensions = pngDimensions(bytes)
        expect(dimensions.width, filename).toBe(width)
        expect(dimensions.height, filename).toBeGreaterThanOrEqual(900)
      }
    }
    const actualPngs = readdirSync(BASELINE).filter((entry) => entry.toLowerCase().endsWith(".png"))
    expect(new Set(actualPngs)).toEqual(expectedPngs)
    expect(actualPngs.length).toBe(manifest.screens.length * 3)
  })

  it("matches the persisted visual evidence aggregate and determinism record", () => {
    const evidence = JSON.parse(
      readFileSync(
        path.resolve(
          "documents",
          "Engineering-Execution",
          "Engineering-Phase-Records",
          "EP-04",
          "evidence",
          "EP-04-054-visual-evidence.json",
        ),
        "utf8",
      ),
    ) as {
      readonly baseline: {
        readonly screens: number
        readonly pngs: number
        readonly priorPngs: number
        readonly ep04Captures: number
        readonly ep04Pngs: number
        readonly priorAggregateSha256: string
        readonly baselineAggregateSha256: string
      }
      readonly repeatCapture: { readonly byteIdentical: boolean; readonly pngs: number }
      readonly visualGate: { readonly threshold: number; readonly pixelTolerance: number }
      readonly seededProof: { readonly target: string }
    }
    const allPngs = readdirSync(BASELINE)
      .filter((entry) => entry.toLowerCase().endsWith(".png"))
      .sort()
    const aggregate = createHash("sha256")
    for (const name of allPngs) {
      aggregate.update(
        `${name}:${createHash("sha256")
          .update(readFileSync(path.join(BASELINE, name)))
          .digest("hex")}\n`,
      )
    }
    expect(evidence.baseline.screens).toBe(79)
    expect(evidence.baseline.pngs).toBe(237)
    expect(evidence.baseline.priorPngs).toBe(96)
    expect(evidence.baseline.ep04Captures).toBe(47)
    expect(evidence.baseline.ep04Pngs).toBe(141)
    expect(evidence.baseline.baselineAggregateSha256).toBe(aggregate.digest("hex"))
    expect(evidence.repeatCapture.byteIdentical).toBe(true)
    expect(evidence.repeatCapture.pngs).toBe(237)
    expect(evidence.visualGate.threshold).toBe(0)
    expect(evidence.visualGate.pixelTolerance).toBe(2)
    expect(evidence.seededProof.target).toBe("market-home-768.png")
  })
})
