import { describe, expect, it } from "vitest"

import {
  FORBIDDEN_LAUNCH_QUERY_KEYS,
  MODULE_CONTRACT_VERSION,
  MODULE_LAUNCH_INTENTS,
  MODULE_LAUNCH_POLICIES,
  MODULE_LAUNCH_SCOPES,
  MODULE_LAUNCH_SOURCE_MODULES,
  assetPublishedEventSchema,
  brandKitRefSchema,
  buildModuleLaunchHref,
  campaignCreativeRequestSchema,
  creativeAssetRefSchema,
  isModuleLaunchAllowed,
  moduleLaunchDescriptorSchema,
  productCreativeContextSchema,
  professionalPortfolioContextSchema,
} from "@hivorr/shared"

const UUID = "11111111-1111-4111-8111-111111111111"
const UUID2 = "22222222-2222-4222-8222-222222222222"
const NOW = "2027-01-01T10:00:00.000Z"

const launch = {
  version: MODULE_CONTRACT_VERSION,
  module: "lab" as const,
  intent: "product_creative" as const,
  sourceModule: "market" as const,
  sourceEntityId: UUID,
  scope: "owner" as const,
}

describe("contextual launch descriptor", () => {
  it("builds an IDs-only launch path for an allowed module/intent/source", () => {
    const href = buildModuleLaunchHref(launch)
    const url = new URL(href, "https://hivorr.test")
    expect(url.pathname).toBe("/lab/new")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      intent: "product_creative",
      source: "market",
      sourceId: UUID,
      scope: "owner",
    })
    for (const key of FORBIDDEN_LAUNCH_QUERY_KEYS) {
      expect(url.searchParams.has(key)).toBe(false)
    }
    expect(href.length).toBeLessThan(300)
  })

  it("supports each allowed Grow business-growth source", () => {
    for (const sourceModule of ["profile", "market", "services"] as const) {
      const href = buildModuleLaunchHref({
        ...launch,
        module: "grow",
        intent: "business_growth",
        sourceModule,
        scope: "business",
      })
      expect(href.startsWith("/grow/new?")).toBe(true)
    }
    expect(
      buildModuleLaunchHref({
        ...launch,
        module: "lab",
        intent: "campaign_creative",
        sourceModule: "grow",
      }).startsWith("/lab/new?"),
    ).toBe(true)
  })

  it("rejects disallowed module/intent/source combinations", () => {
    expect(isModuleLaunchAllowed("lab", "business_growth", "profile")).toBe(false)
    expect(isModuleLaunchAllowed("grow", "product_creative", "market")).toBe(false)
    expect(() =>
      buildModuleLaunchHref({
        ...launch,
        module: "lab",
        intent: "business_growth",
        sourceModule: "profile",
      }),
    ).toThrow(/not allowed/)
    expect(() =>
      buildModuleLaunchHref({
        ...launch,
        intent: "portfolio_creative",
        sourceModule: "market",
      }),
    ).toThrow(/not allowed/)
  })

  it("rejects unknown modules, intents, sources, scopes, malformed ids and extra payload fields", () => {
    expect(moduleLaunchDescriptorSchema.safeParse({ ...launch, module: "shop" }).success).toBe(
      false,
    )
    expect(moduleLaunchDescriptorSchema.safeParse({ ...launch, intent: "anything" }).success).toBe(
      false,
    )
    expect(
      moduleLaunchDescriptorSchema.safeParse({ ...launch, sourceModule: "admin" }).success,
    ).toBe(false)
    expect(moduleLaunchDescriptorSchema.safeParse({ ...launch, scope: "public" }).success).toBe(
      false,
    )
    expect(
      moduleLaunchDescriptorSchema.safeParse({ ...launch, sourceEntityId: "not-a-uuid" }).success,
    ).toBe(false)
    expect(
      moduleLaunchDescriptorSchema.safeParse({ ...launch, content: "secret product text" }).success,
    ).toBe(false)
    expect(moduleLaunchDescriptorSchema.safeParse({ ...launch, token: "abc" }).success).toBe(false)
    expect(moduleLaunchDescriptorSchema.safeParse({ ...launch, version: 2 }).success).toBe(false)
    expect(
      moduleLaunchDescriptorSchema.safeParse({ ...launch, sourceEntityId: "a".repeat(100) })
        .success,
    ).toBe(false)
  })

  it("keeps the allow-list closed and enumerable", () => {
    expect(MODULE_LAUNCH_INTENTS.length).toBe(5)
    expect(MODULE_LAUNCH_SOURCE_MODULES).not.toContain("admin")
    expect(MODULE_LAUNCH_SCOPES).toEqual(["owner", "business"])
    expect(Object.keys(MODULE_LAUNCH_POLICIES).sort()).toEqual(["grow", "lab"])
  })
})

describe("cross-module contract schemas", () => {
  it("validates product and professional creative contexts with references only", () => {
    const product = productCreativeContextSchema.parse({
      version: MODULE_CONTRACT_VERSION,
      productId: UUID,
      storeId: UUID2,
      ownerAccountId: UUID,
      name: "Weekend jollof special",
      price: "4500.00",
      currency: "NGN",
      media: [{ version: MODULE_CONTRACT_VERSION, assetId: UUID2, kind: "image" }],
      brandKit: {
        version: MODULE_CONTRACT_VERSION,
        brandKitId: UUID,
        ownerAccountId: UUID,
        name: "Restaurant brand",
      },
    })
    expect(product.media).toHaveLength(1)

    const portfolio = professionalPortfolioContextSchema.parse({
      version: MODULE_CONTRACT_VERSION,
      professionalAccountId: UUID,
      displayName: "Amara Diallo",
      verifiedBadge: true,
      serviceListingIds: [UUID2],
      portfolioAssetIds: [],
    })
    expect(portfolio.verifiedBadge).toBe(true)
  })

  it("rejects context payloads with extra/secret fields or malformed values", () => {
    expect(
      productCreativeContextSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        productId: UUID,
        storeId: UUID2,
        ownerAccountId: UUID,
        name: "x",
        accessToken: "secret",
      }).success,
    ).toBe(false)
    expect(
      brandKitRefSchema.safeParse({
        version: 2,
        brandKitId: UUID,
        ownerAccountId: UUID,
        name: "Brand",
      }).success,
    ).toBe(false)
    for (const invalidProduct of [
      { price: "9".repeat(100) },
      { price: "00004500" },
      { currency: "!!!" },
      { currency: "ngn" },
    ]) {
      expect(
        productCreativeContextSchema.safeParse({
          version: MODULE_CONTRACT_VERSION,
          productId: UUID,
          storeId: UUID2,
          ownerAccountId: UUID,
          name: "Product",
          ...invalidProduct,
        }).success,
      ).toBe(false)
    }
    expect(
      professionalPortfolioContextSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        professionalAccountId: "bad",
        displayName: "A",
        verifiedBadge: true,
      }).success,
    ).toBe(false)
  })

  it("validates creative asset refs, published events and campaign requests", () => {
    const asset = creativeAssetRefSchema.parse({
      version: MODULE_CONTRACT_VERSION,
      assetId: UUID,
      ownerAccountId: UUID2,
      module: "lab",
      format: "pdf",
      versionNumber: 1,
      width: 2480,
      height: 3508,
      label: "Weekend promotion flyer",
      sha256: "a".repeat(64),
      createdAt: NOW,
    })
    const event = assetPublishedEventSchema.parse({
      version: MODULE_CONTRACT_VERSION,
      eventType: "asset.published",
      asset,
      approvedByAccountId: UUID2,
      shareWithModules: ["grow"],
      publishedAt: NOW,
    })
    expect(event.shareWithModules).toEqual(["grow"])

    const request = campaignCreativeRequestSchema.parse({
      version: MODULE_CONTRACT_VERSION,
      campaignId: UUID,
      businessAccountId: UUID2,
      requestedByUserId: UUID,
      objective: "Increase weekend restaurant sales",
      formats: ["pdf"],
      productIds: [UUID2],
      targetDate: NOW,
    })
    expect(request.formats).toEqual(["pdf"])
  })

  it("rejects invalid asset/campaign/event payloads", () => {
    expect(
      creativeAssetRefSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        assetId: UUID,
        ownerAccountId: UUID,
        module: "lab",
        format: "exe",
        versionNumber: 1,
        label: "x",
        createdAt: NOW,
      }).success,
    ).toBe(false)
    expect(
      assetPublishedEventSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        eventType: "asset.published",
        asset: {
          version: MODULE_CONTRACT_VERSION,
          assetId: UUID,
          ownerAccountId: UUID,
          module: "lab",
          format: "png",
          versionNumber: 1,
          label: "x",
          createdAt: NOW,
        },
        approvedByAccountId: UUID,
        shareWithModules: ["admin"],
        publishedAt: NOW,
      }).success,
    ).toBe(false)
    expect(
      campaignCreativeRequestSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        campaignId: UUID,
        businessAccountId: UUID,
        requestedByUserId: UUID,
        objective: "x",
        formats: [],
      }).success,
    ).toBe(false)
  })

  it("keeps media arrays bounded", () => {
    const media = Array.from({ length: 21 }, () => ({
      version: MODULE_CONTRACT_VERSION,
      assetId: UUID,
      kind: "image" as const,
    }))
    expect(
      productCreativeContextSchema.safeParse({
        version: MODULE_CONTRACT_VERSION,
        productId: UUID,
        storeId: UUID,
        ownerAccountId: UUID,
        name: "Product",
        media,
      }).success,
    ).toBe(false)
  })
})
