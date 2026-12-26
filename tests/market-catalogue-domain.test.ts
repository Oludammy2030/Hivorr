import { describe, expect, it } from "vitest"

import {
  MarketValidationError,
  PRODUCT_TRANSITIONS,
  buildProductMediaKey,
  canTransitionProduct,
  encodeProductCatalogueCursor,
  encodeStoreCatalogueCursor,
  normaliseProductDescription,
  normaliseProductSku,
  normaliseProductTitle,
  normaliseStoreDescription,
  normaliseStoreName,
  parseProductCatalogueCursor,
  parseStoreCatalogueCursor,
  publicMediaObjectKey,
  publicProductMediaKey,
  validateProductMediaKey,
  validateProductMediaUpload,
  validateProductTaxonomyBinding,
  validateStoreCategoryNode,
  type TaxonomySnapshot,
} from "../server/src/modules/market/domain/catalogue"

const UUID_A = "01900000-0000-7000-8000-00000000a001"
const UUID_B = "01900000-0000-7000-8000-00000000a002"
const UUID_C = "01900000-0000-7000-8000-00000000a003"
const UUID_D = "01900000-0000-7000-8000-00000000a004"
const UUID_E = "01900000-0000-7000-8000-00000000a005"
const UUID_F = "01900000-0000-7000-8000-00000000a006"

const registry: TaxonomySnapshot = {
  nodes: [
    { id: UUID_A, taxonomy: "product", level: "vertical", parentId: null },
    { id: UUID_B, taxonomy: "product", level: "category", parentId: UUID_A },
    { id: UUID_C, taxonomy: "product", level: "category", parentId: UUID_A },
    { id: UUID_D, taxonomy: "product", level: "subcategory", parentId: UUID_B },
    { id: UUID_E, taxonomy: "product", level: "subcategory", parentId: UUID_C },
    { id: UUID_F, taxonomy: "product", level: "product_type", parentId: UUID_D },
    {
      id: "01900000-0000-7000-8000-00000000a007",
      taxonomy: "product",
      level: "product_type",
      parentId: UUID_E,
    },
    {
      id: "01900000-0000-7000-8000-00000000a008",
      taxonomy: "profession",
      level: "category",
      parentId: null,
    },
  ],
  attributes: [
    {
      nodeId: UUID_F,
      key: "material",
      dataType: "enum",
      isRequired: true,
      enumValues: ["cotton", "leather"],
    },
    {
      nodeId: UUID_F,
      key: "weight",
      dataType: "number",
      isRequired: false,
      enumValues: null,
    },
    {
      nodeId: UUID_F,
      key: "handmade",
      dataType: "boolean",
      isRequired: false,
      enumValues: null,
    },
    {
      nodeId: UUID_F,
      key: "care",
      dataType: "text",
      isRequired: false,
      enumValues: null,
    },
    {
      nodeId: UUID_F,
      key: "made_on",
      dataType: "date",
      isRequired: false,
      enumValues: null,
    },
  ],
}

const validBinding = {
  categoryId: UUID_B,
  subcategoryId: UUID_D,
  productTypeId: UUID_F,
  attributes: { material: "cotton" },
}

describe("market catalogue domain — taxonomy bindings", () => {
  it("accepts and normalises a valid category → subcategory → product type binding", () => {
    expect(
      validateProductTaxonomyBinding(
        {
          ...validBinding,
          attributes: {
            material: "leather",
            weight: 2.5,
            handmade: true,
            care: "  hand wash  ",
            made_on: "2026-12-21",
          },
        },
        registry,
      ),
    ).toEqual({
      categoryId: UUID_B,
      subcategoryId: UUID_D,
      productTypeId: UUID_F,
      attributes: {
        material: "leather",
        weight: 2.5,
        handmade: true,
        care: "hand wash",
        made_on: "2026-12-21",
      },
    })
  })

  it("accepts category-only bindings and rejects attributes without a product type", () => {
    expect(
      validateProductTaxonomyBinding(
        {
          categoryId: UUID_B,
          subcategoryId: null,
          productTypeId: null,
          attributes: {},
        },
        registry,
      ),
    ).toEqual({
      categoryId: UUID_B,
      subcategoryId: null,
      productTypeId: null,
      attributes: {},
    })
    expect(() =>
      validateProductTaxonomyBinding(
        {
          categoryId: UUID_B,
          subcategoryId: null,
          productTypeId: null,
          attributes: { material: "cotton" },
        },
        registry,
      ),
    ).toThrow(/require a selected product type/i)
  })

  it("rejects inactive/unknown, cross-taxonomy and wrong-hierarchy nodes", () => {
    for (const bad of [
      { categoryId: UUID_A, subcategoryId: null, productTypeId: null },
      {
        categoryId: "01900000-0000-7000-8000-00000000a008",
        subcategoryId: null,
        productTypeId: null,
      },
      { categoryId: "not-a-uuid", subcategoryId: null, productTypeId: null },
      { categoryId: UUID_B, subcategoryId: UUID_E, productTypeId: null },
      {
        categoryId: UUID_B,
        subcategoryId: UUID_D,
        productTypeId: "01900000-0000-7000-8000-00000000a007",
      },
      { categoryId: UUID_B, subcategoryId: null, productTypeId: UUID_F },
    ]) {
      expect(() => validateProductTaxonomyBinding({ ...bad, attributes: {} }, registry)).toThrow(
        MarketValidationError,
      )
    }
    expect(() => validateStoreCategoryNode(UUID_A, registry)).toThrow(/not active/i)
    expect(validateStoreCategoryNode(UUID_B, registry)).toBe(UUID_B)
  })

  it("validates required attributes, definitions, enum membership and value types", () => {
    for (const attributes of [
      {},
      { material: "cotton", colour: "blue" },
      { material: "silk" },
      { material: "cotton", weight: "heavy" },
      { material: "cotton", weight: Number.NaN },
      { material: "cotton", handmade: "yes" },
      { material: "cotton", care: "   " },
      { material: "cotton", care: "private-documents/kyc/1.pdf" },
      { material: "cotton", care: "x".repeat(201) },
      { material: "cotton", made_on: "21-12-2026" },
      { material: "cotton", made_on: "2026-02-31" },
    ]) {
      expect(() =>
        validateProductTaxonomyBinding({ ...validBinding, attributes }, registry),
      ).toThrow(MarketValidationError)
    }
  })
})

describe("market catalogue domain — text, transitions and media", () => {
  it("normalises public text and rejects control/private references", () => {
    expect(normaliseStoreName("  Zuri Craft House  ")).toBe("Zuri Craft House")
    expect(normaliseStoreDescription("   ")).toBeNull()
    expect(normaliseStoreDescription(undefined)).toBeNull()
    expect(normaliseStoreDescription("  Homeware  ")).toBe("Homeware")
    expect(normaliseProductTitle("  Indigo Basket  ")).toBe("Indigo Basket")
    expect(normaliseProductDescription("  Handwoven basket  ")).toBe("Handwoven basket")
    expect(normaliseProductSku("  ZURI-001  ")).toBe("ZURI-001")
    expect(normaliseProductSku("   ")).toBeNull()
    expect(normaliseProductSku(null)).toBeNull()

    for (const bad of ["ab", "x".repeat(161), "bad\u0000name", "see private-documents/kyc"]) {
      expect(() => normaliseStoreName(bad), JSON.stringify(bad)).toThrow(MarketValidationError)
    }
    for (const bad of ["x".repeat(4001), "signed X-Amz-Signature=abc", "private-documents/x"]) {
      expect(() => normaliseProductDescription(bad), bad).toThrow(MarketValidationError)
    }
  })

  it("mirrors the product status transition table with ARCHIVED terminal", () => {
    expect(PRODUCT_TRANSITIONS).toEqual({
      DRAFT: ["PUBLISHED", "ARCHIVED"],
      PUBLISHED: ["PAUSED", "DRAFT", "ARCHIVED"],
      PAUSED: ["PUBLISHED", "DRAFT", "ARCHIVED"],
      ARCHIVED: [],
    })
    expect(canTransitionProduct("DRAFT", "PUBLISHED")).toBe(true)
    expect(canTransitionProduct("PUBLISHED", "PAUSED")).toBe(true)
    expect(canTransitionProduct("PAUSED", "PUBLISHED")).toBe(true)
    expect(canTransitionProduct("ARCHIVED", "DRAFT")).toBe(false)
    expect(canTransitionProduct("DRAFT", "PAUSED")).toBe(false)
  })

  it("accepts only public-media product images and never private keys", () => {
    expect(validateProductMediaUpload({ contentType: "image/jpeg", sizeBytes: 2048 })).toEqual({
      contentType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 2048,
    })
    expect(validateProductMediaUpload({ contentType: "image/png", sizeBytes: 1 }).extension).toBe(
      "png",
    )
    expect(
      validateProductMediaUpload({ contentType: "IMAGE/WEBP", sizeBytes: 1024 }).extension,
    ).toBe("webp")
    for (const bad of [
      { contentType: "image/svg+xml", sizeBytes: 1024 },
      { contentType: "application/pdf", sizeBytes: 1024 },
      { contentType: "image/jpeg", sizeBytes: 0 },
      { contentType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 + 1 },
      { contentType: "image/jpeg", sizeBytes: 1.5 },
    ]) {
      expect(() => validateProductMediaUpload(bad), JSON.stringify(bad)).toThrow(
        MarketValidationError,
      )
    }

    const key = buildProductMediaKey(UUID_A, "image/webp")
    expect(key).toBe(`public-media/products/${UUID_A}.webp`)
    expect(validateProductMediaKey(key)).toBe(key)
    expect(publicMediaObjectKey(key)).toBe(`products/${UUID_A}.webp`)
    expect(publicProductMediaKey(key)).toBe(key)
    expect(publicProductMediaKey("private-documents/products/x.jpg")).toBeNull()

    for (const bad of [
      `public-media/products/${UUID_A}/extra.jpg`,
      `private-documents/products/${UUID_A}.jpg`,
      `public-media/products/../${UUID_A}.jpg`,
      `public-media/products/${UUID_A}.svg`,
      `https://example.test/public-media/products/${UUID_A}.jpg`,
      "public-media/products/indigo-basket.jpg",
    ]) {
      expect(() => validateProductMediaKey(bad), bad).toThrow(MarketValidationError)
    }
    expect(validateProductMediaKey(null)).toBeNull()
  })

  it("round-trips opaque catalogue cursors and rejects tampered values", () => {
    const productCursor = encodeProductCatalogueCursor({
      publishedAtKey: "2026-12-21T10:11:12.123456Z",
      id: UUID_A,
    })
    expect(parseProductCatalogueCursor(productCursor)).toEqual({
      publishedAtKey: "2026-12-21T10:11:12.123456Z",
      id: UUID_A,
    })
    const storeCursor = encodeStoreCatalogueCursor({ id: UUID_B })
    expect(parseStoreCatalogueCursor(storeCursor)).toEqual({ id: UUID_B })

    for (const bad of [
      "not-base64",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ p: "2026-12-21T10:11:12Z", id: "bad" })).toString("base64url"),
      Buffer.from(JSON.stringify({ p: "yesterday", id: UUID_A })).toString("base64url"),
      Buffer.from(JSON.stringify({ p: "2026-12-21T10:11:12Z", id: UUID_A, extra: 1 })).toString(
        "base64url",
      ),
    ]) {
      expect(() => parseProductCatalogueCursor(bad), bad).toThrow(MarketValidationError)
    }
    for (const bad of [
      "not-base64",
      Buffer.from(JSON.stringify({ id: "bad" })).toString("base64url"),
      Buffer.from(JSON.stringify({ id: UUID_A, q: "x" })).toString("base64url"),
    ]) {
      expect(() => parseStoreCatalogueCursor(bad), bad).toThrow(MarketValidationError)
    }
  })
})
