import type { ProductMediaContentType, ProductStatus } from "@hivorr/shared"

import { decodeCursor, encodeCursor } from "../../../common/pagination"

/**
 * Local Market catalogue domain rules (EP-04-011).
 *
 * Pure validation for store/product text, taxonomy bindings, catalogue state
 * transitions, public-media keys and cursor positions. Persistence, capability
 * checks and transaction boundaries live in the services; this module performs
 * no I/O.
 */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PRIVATE_REFERENCE_PATTERNS: readonly RegExp[] = [
  /private-documents/i,
  /X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i,
]

export class MarketValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MarketValidationError"
  }
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export function containsPrivateReference(text: string): boolean {
  return PRIVATE_REFERENCE_PATTERNS.some((pattern) => pattern.test(text))
}

export function containsControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      return true
    }
  }
  return false
}

function checkPublicText(value: string, label: string, min: number, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new MarketValidationError(`The ${label} must be between ${min} and ${max} characters.`)
  }
  if (containsControlCharacters(trimmed)) {
    throw new MarketValidationError(`The ${label} contains unsupported characters.`)
  }
  if (containsPrivateReference(trimmed)) {
    throw new MarketValidationError(
      `The ${label} must not contain private evidence references or signed storage links.`,
    )
  }
  return trimmed
}

export function normaliseStoreName(value: string): string {
  return checkPublicText(value, "store name", 3, 160)
}

export function normaliseStoreDescription(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  return checkPublicText(trimmed, "store description", 1, 2000)
}

export function normaliseStoreCategoryId(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (!isUuid(trimmed)) {
    throw new MarketValidationError("The store category must be a valid identifier.")
  }
  return trimmed
}

export function normaliseProductTitle(value: string): string {
  return checkPublicText(value, "product title", 3, 160)
}

export function normaliseProductDescription(value: string): string {
  return checkPublicText(value, "product description", 1, 4000)
}

export function normaliseProductSku(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  return checkPublicText(trimmed, "SKU", 1, 80)
}

export function normaliseOptionalUuid(
  value: string | null | undefined,
  label: string,
): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (!isUuid(trimmed)) {
    throw new MarketValidationError(`The ${label} must be a valid identifier.`)
  }
  return trimmed
}

// --- Taxonomy bindings ------------------------------------------------------

export interface TaxonomyNodeSnapshot {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly parentId: string | null
}

export interface TaxonomyAttributeSnapshot {
  readonly nodeId: string
  readonly key: string
  readonly dataType: string
  readonly isRequired: boolean
  readonly enumValues: readonly string[] | null
}

export interface TaxonomySnapshot {
  readonly nodes: readonly TaxonomyNodeSnapshot[]
  readonly attributes: readonly TaxonomyAttributeSnapshot[]
}

export type ProductAttributeValue = string | number | boolean
export type ProductAttributeMap = Readonly<Record<string, ProductAttributeValue>>

export interface ProductTaxonomyBindingInput {
  readonly categoryId: string
  readonly subcategoryId: string | null
  readonly productTypeId: string | null
  readonly attributes: Readonly<Record<string, unknown>>
}

export interface NormalisedProductTaxonomyBinding {
  readonly categoryId: string
  readonly subcategoryId: string | null
  readonly productTypeId: string | null
  readonly attributes: ProductAttributeMap
}

function activeProductNode(
  registry: TaxonomySnapshot,
  id: string,
  level: string,
): TaxonomyNodeSnapshot | undefined {
  return registry.nodes.find(
    (node) => node.id === id && node.taxonomy === "product" && node.level === level,
  )
}

export function validateStoreCategoryNode(categoryId: string, registry: TaxonomySnapshot): string {
  if (!isUuid(categoryId)) {
    throw new MarketValidationError("The store category must be a valid identifier.")
  }
  if (!activeProductNode(registry, categoryId, "category")) {
    throw new MarketValidationError("The store category is not active in the product taxonomy.")
  }
  return categoryId
}

function validateAttributeValue(
  key: string,
  value: unknown,
  attribute: TaxonomyAttributeSnapshot,
): ProductAttributeValue {
  switch (attribute.dataType) {
    case "text": {
      if (typeof value !== "string") {
        throw new MarketValidationError(`The product attribute "${key}" must be text.`)
      }
      const trimmed = value.trim()
      if (trimmed.length === 0 || trimmed.length > 200) {
        throw new MarketValidationError(`The product attribute "${key}" is invalid.`)
      }
      if (containsControlCharacters(trimmed) || containsPrivateReference(trimmed)) {
        throw new MarketValidationError(`The product attribute "${key}" is not allowed.`)
      }
      return trimmed
    }
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new MarketValidationError(`The product attribute "${key}" must be a number.`)
      }
      return value
    case "boolean":
      if (typeof value !== "boolean") {
        throw new MarketValidationError(`The product attribute "${key}" must be a boolean.`)
      }
      return value
    case "enum": {
      if (
        typeof value !== "string" ||
        !attribute.enumValues ||
        !attribute.enumValues.includes(value)
      ) {
        throw new MarketValidationError(
          `The product attribute "${key}" must be one of the allowed values.`,
        )
      }
      return value
    }
    case "date": {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new MarketValidationError(`The product attribute "${key}" must be an ISO date.`)
      }
      const parsed = new Date(`${value}T00:00:00.000Z`)
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        throw new MarketValidationError(`The product attribute "${key}" must be a valid date.`)
      }
      return value
    }
    default:
      throw new MarketValidationError(
        `The product attribute "${key}" has an unsupported taxonomy type.`,
      )
  }
}

export function validateProductTaxonomyBinding(
  input: ProductTaxonomyBindingInput,
  registry: TaxonomySnapshot,
): NormalisedProductTaxonomyBinding {
  if (!isUuid(input.categoryId)) {
    throw new MarketValidationError("The product category must be a valid identifier.")
  }
  const category = activeProductNode(registry, input.categoryId, "category")
  if (!category) {
    throw new MarketValidationError("The product category is not active in the product taxonomy.")
  }

  const subcategoryId =
    input.subcategoryId === null
      ? null
      : normaliseOptionalUuid(input.subcategoryId, "product subcategory")
  const productTypeId =
    input.productTypeId === null ? null : normaliseOptionalUuid(input.productTypeId, "product type")

  if (subcategoryId !== null) {
    const subcategory = activeProductNode(registry, subcategoryId, "subcategory")
    if (!subcategory || subcategory.parentId !== category.id) {
      throw new MarketValidationError(
        "The product subcategory does not belong to the selected category.",
      )
    }
  } else if (productTypeId !== null) {
    throw new MarketValidationError("A product type requires a selected subcategory.")
  }

  if (productTypeId !== null) {
    const productType = activeProductNode(registry, productTypeId, "product_type")
    if (!productType || productType.parentId !== subcategoryId) {
      throw new MarketValidationError(
        "The product type does not belong to the selected subcategory.",
      )
    }
  }

  const inputAttributes = input.attributes
  if (
    typeof inputAttributes !== "object" ||
    inputAttributes === null ||
    Array.isArray(inputAttributes)
  ) {
    throw new MarketValidationError("Product attributes must be an object.")
  }

  const definitions =
    productTypeId === null
      ? []
      : registry.attributes.filter((attribute) => attribute.nodeId === productTypeId)

  if (productTypeId === null && Object.keys(inputAttributes).length > 0) {
    throw new MarketValidationError("Product attributes require a selected product type.")
  }

  const definitionsByKey = new Map(definitions.map((definition) => [definition.key, definition]))
  const attributes: Record<string, ProductAttributeValue> = {}
  for (const [key, value] of Object.entries(inputAttributes)) {
    if (key.length === 0 || key.length > 80 || containsControlCharacters(key)) {
      throw new MarketValidationError("The product attribute key is invalid.")
    }
    const definition = definitionsByKey.get(key)
    if (!definition) {
      throw new MarketValidationError(
        `The product attribute "${key}" is not defined for the selected product type.`,
      )
    }
    attributes[key] = validateAttributeValue(key, value, definition)
  }

  for (const definition of definitions) {
    if (definition.isRequired && !(definition.key in attributes)) {
      throw new MarketValidationError(
        `The required product attribute "${definition.key}" is missing.`,
      )
    }
  }

  return {
    categoryId: category.id,
    subcategoryId,
    productTypeId,
    attributes,
  }
}

// --- Product lifecycle ------------------------------------------------------

export const PRODUCT_TRANSITIONS: Readonly<Record<ProductStatus, readonly ProductStatus[]>> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["PAUSED", "DRAFT", "ARCHIVED"],
  PAUSED: ["PUBLISHED", "DRAFT", "ARCHIVED"],
  ARCHIVED: [],
}

export function canTransitionProduct(from: ProductStatus, to: ProductStatus): boolean {
  return from === to || PRODUCT_TRANSITIONS[from].includes(to)
}

// --- Public product media ---------------------------------------------------

export const PRODUCT_MEDIA_UPLOAD_TTL_SECONDS = 600
export const PRODUCT_MEDIA_KEY_MAX_LENGTH = 512

const PRODUCT_MEDIA_KEY_PATTERN =
  /^public-media\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i

const SAFE_PUBLIC_MEDIA_KEY_PATTERN = /^public-media\/[A-Za-z0-9][A-Za-z0-9._/-]{0,510}$/

const CONTENT_TYPE_EXTENSIONS: Readonly<Record<ProductMediaContentType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

export function validateProductMediaUpload(input: {
  readonly contentType: string
  readonly sizeBytes: number
}): {
  readonly contentType: ProductMediaContentType
  readonly extension: string
  readonly sizeBytes: number
} {
  const contentType = input.contentType.trim().toLowerCase()
  if (!(contentType in CONTENT_TYPE_EXTENSIONS)) {
    throw new MarketValidationError("Product media must be image/jpeg, image/png or image/webp.")
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > 10 * 1024 * 1024
  ) {
    throw new MarketValidationError(`Product media must be between 1 byte and ${10 * 1024 * 1024}.`)
  }
  const typed = contentType as ProductMediaContentType
  return {
    contentType: typed,
    extension: CONTENT_TYPE_EXTENSIONS[typed],
    sizeBytes: input.sizeBytes,
  }
}

export function validateProductMediaKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (
    trimmed.length === 0 ||
    trimmed.length > PRODUCT_MEDIA_KEY_MAX_LENGTH ||
    !PRODUCT_MEDIA_KEY_PATTERN.test(trimmed) ||
    trimmed.includes("..") ||
    trimmed.includes("//") ||
    trimmed.includes("\\") ||
    /private-documents/i.test(trimmed)
  ) {
    throw new MarketValidationError(
      "The product media key must be a public-media/products image owned by this account.",
    )
  }
  return trimmed
}

export function buildProductMediaKey(
  uploadId: string,
  contentType: ProductMediaContentType,
): string {
  if (!isUuid(uploadId)) {
    throw new MarketValidationError("The product media key could not be constructed.")
  }
  const key = `public-media/products/${uploadId}.${CONTENT_TYPE_EXTENSIONS[contentType]}`
  return validateProductMediaKey(key)!
}

export function isSafePublicMediaKey(value: string): boolean {
  if (value.length === 0 || value.length > PRODUCT_MEDIA_KEY_MAX_LENGTH) return false
  if (!SAFE_PUBLIC_MEDIA_KEY_PATTERN.test(value)) return false
  if (value.includes("..") || value.includes("//") || value.includes("\\")) return false
  if (/private-documents/i.test(value)) return false
  return true
}

/** Returns a safe public-media key or null; private/non-public keys never project. */
export function publicProductMediaKey(value: string | null): string | null {
  if (value === null) return null
  return isSafePublicMediaKey(value) ? value : null
}

/** Object key inside the public-media bucket (prefix stripped). */
export function publicMediaObjectKey(mediaKey: string): string {
  if (!isSafePublicMediaKey(mediaKey) || !mediaKey.startsWith("public-media/")) {
    throw new MarketValidationError("The product media key is not a public-media key.")
  }
  return mediaKey.slice("public-media/".length)
}

// --- Discovery cursors ------------------------------------------------------

export interface ProductCatalogueCursor {
  readonly publishedAtKey: string
  readonly id: string
}

export interface StoreCatalogueCursor {
  readonly id: string
}

const CURSOR_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

export function encodeProductCatalogueCursor(cursor: ProductCatalogueCursor): string {
  return encodeCursor(JSON.stringify({ p: cursor.publishedAtKey, id: cursor.id }))
}

export function parseProductCatalogueCursor(cursor: string): ProductCatalogueCursor {
  const invalid = (): never => {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  let decoded: string
  try {
    decoded = decodeCursor(cursor)
  } catch {
    return invalid()
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    return invalid()
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid()
  const record = parsed as Record<string, unknown>
  const keys = Object.keys(record)
  if (
    keys.length !== 2 ||
    typeof record.p !== "string" ||
    !CURSOR_TIMESTAMP_PATTERN.test(record.p) ||
    Number.isNaN(Date.parse(record.p)) ||
    typeof record.id !== "string" ||
    !isUuid(record.id)
  ) {
    return invalid()
  }
  return { publishedAtKey: record.p, id: record.id }
}

export function encodeStoreCatalogueCursor(cursor: StoreCatalogueCursor): string {
  return encodeCursor(JSON.stringify({ id: cursor.id }))
}

export function parseStoreCatalogueCursor(cursor: string): StoreCatalogueCursor {
  let decoded: string
  try {
    decoded = decodeCursor(cursor)
  } catch {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  const record = parsed as Record<string, unknown>
  if (Object.keys(record).length !== 1 || typeof record.id !== "string" || !isUuid(record.id)) {
    throw new MarketValidationError("The pagination cursor is invalid.")
  }
  return { id: record.id }
}
