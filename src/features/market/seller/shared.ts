import type { SessionResponse } from "@hivorr/api-client"
import {
  PRODUCT_MEDIA_CONTENT_TYPES,
  PRODUCT_MEDIA_MAX_BYTES,
  denialFor,
  type ActivityActivationState,
  type ActivityId,
  type DenialCopy,
  type EarningsWithdrawalReasonCode,
  type LaneStatus,
  type Order,
  type Product,
  type ProductAttributes,
  type ProductMedia,
  type SellerEarningsEntry,
  type TaxonomyAttribute,
  type TaxonomyRegistry,
  type VerificationState,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

/**
 * Shared Seller (Sell) helpers (EP-04-051).
 *
 * These helpers only shape server-returned values for presentation and build
 * strict request payloads. No price, fee, earnings, stock, eligibility or
 * ranking arithmetic lives here; the server remains authoritative.
 */
export interface SellerActivityEntry {
  readonly id: ActivityId
  readonly state: ActivityActivationState | "INACTIVE"
}

export interface SellerPayoutAccount {
  readonly id: string
  readonly bankCode: string
  readonly bankName: string
  readonly accountName: string
  readonly accountNumberMasked: string
  readonly state: "pending" | "verified" | "rejected" | "disabled"
  readonly boundAt: string | null
  readonly createdAt: string
}

export interface SellerAccess {
  readonly activityState: ActivityActivationState | "INACTIVE"
  readonly activityActive: boolean
  readonly sellerLaneState: VerificationState | undefined
  readonly sellerLaneApproved: boolean
  readonly canDraft: boolean
  readonly canPublish: boolean
  readonly canInventory: boolean
  readonly canFulfil: boolean
  readonly canInvoice: boolean
  readonly canEarnings: boolean
  /** G0-09: existing orders/invoices remain operable after Sell deactivation. */
  readonly canContinueObligations: boolean
}

export function sellerAccessFrom(
  session: SessionResponse,
  sellerLane?: Pick<LaneStatus, "state">,
): SellerAccess {
  const activity = session.activities.find((entry) => entry.id === "market.sell")
  const activityState = activity?.state ?? "INACTIVE"
  const sellerLaneState = sellerLane?.state
  const sellerLaneApproved = sellerLaneState === "APPROVED"
  return {
    activityState,
    activityActive: activityState === "ACTIVE",
    sellerLaneState,
    sellerLaneApproved,
    canDraft: session.capabilities.includes("market.product.draft"),
    canPublish: session.capabilities.includes("market.product.publish"),
    canInventory: session.capabilities.includes("market.inventory.manage"),
    canFulfil: session.capabilities.includes("market.order.fulfil"),
    canInvoice: session.capabilities.includes("market.invoice.issue"),
    canEarnings: session.capabilities.includes("market.earnings.receive"),
    canContinueObligations: sellerLaneApproved,
  }
}

export const SELLER_CANCELLABLE_ORDER_STATUSES: readonly Order["status"][] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
]

export const INVOICE_ISSUABLE_ORDER_STATUSES: readonly Order["status"][] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
  "DISPUTED",
]

export const OPEN_ORDER_STATUSES: readonly Order["status"][] = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
  "DISPUTED",
]

export function canSellerCancelOrderStatus(status: Order["status"]): boolean {
  return SELLER_CANCELLABLE_ORDER_STATUSES.includes(status)
}

export function canIssueOrderInvoiceStatus(status: Order["status"]): boolean {
  return INVOICE_ISSUABLE_ORDER_STATUSES.includes(status)
}

export function orderReference(order: Pick<Order, "id" | "invoiceReference">): string {
  return order.invoiceReference ?? order.id
}

/** Strong ETag header for seller order/invoice actions; matches server entityEtag. */
export function sellerOrderIfMatchHeaders(updatedAt: string): { readonly "If-Match": string } {
  return { "If-Match": `"${updatedAt}"` }
}

/**
 * Reuse the idempotency key only for an unchanged retry; edits/close reset the
 * caller's ref so a changed withdrawal cannot reuse the previous request key.
 */
export function nextWithdrawalKey(existing: string | null, generate: () => string): string {
  return existing ?? generate()
}

export function earningsNextCursor(
  entries: readonly SellerEarningsEntry[],
  pageSize = 50,
): { readonly before: string; readonly beforeId: string } | undefined {
  if (entries.length < pageSize) return undefined
  const last = entries[entries.length - 1]
  return last ? { before: last.releasedAt, beforeId: last.settlementId } : undefined
}

export function payoutAccountLabel(account: SellerPayoutAccount): string {
  return `${account.bankName} · ${account.accountNumberMasked}`
}

export function taxonomyNodesForLevel(
  registry: TaxonomyRegistry,
  level: "category" | "subcategory" | "product_type",
  parentId?: string,
) {
  return registry.nodes.filter(
    (node) =>
      node.taxonomy === "product" &&
      node.level === level &&
      node.isActive &&
      (parentId === undefined ? node.parentId === null : node.parentId === parentId),
  )
}

export function taxonomySubcategories(registry: TaxonomyRegistry, categoryId: string) {
  return registry.nodes.filter(
    (node) =>
      node.taxonomy === "product" &&
      node.level === "subcategory" &&
      node.isActive &&
      node.parentId === categoryId,
  )
}

export function taxonomyProductTypes(registry: TaxonomyRegistry, subcategoryId: string) {
  return registry.nodes.filter(
    (node) =>
      node.taxonomy === "product" &&
      node.level === "product_type" &&
      node.isActive &&
      node.parentId === subcategoryId,
  )
}

export function taxonomyAttributes(
  registry: TaxonomyRegistry,
  productTypeId: string,
): readonly TaxonomyAttribute[] {
  return registry.attributes.filter((attribute) => attribute.nodeId === productTypeId)
}

export function taxonomyNodeName(registry: TaxonomyRegistry, nodeId: string | null): string {
  if (!nodeId) return "Not selected"
  return registry.nodes.find((node) => node.id === nodeId)?.name ?? nodeId
}

export function attributeFormFromProduct(product: Product): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(product.attributes)) {
    if (typeof value === "boolean") values[key] = value ? "true" : "false"
    else values[key] = String(value)
  }
  return values
}

const NUMBER_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/

export function buildProductAttributes(
  definitions: readonly TaxonomyAttribute[],
  values: Readonly<Record<string, string>>,
): { readonly attributes?: ProductAttributes; readonly error?: string } {
  const attributes: ProductAttributes = {}
  for (const definition of definitions) {
    const raw = (values[definition.key] ?? "").trim()
    if (raw.length === 0) {
      if (definition.isRequired) {
        return { error: `Enter ${definition.label}.` }
      }
      continue
    }
    switch (definition.dataType) {
      case "number": {
        if (!NUMBER_PATTERN.test(raw)) {
          return { error: `${definition.label} must be a number.` }
        }
        attributes[definition.key] = +raw
        break
      }
      case "boolean": {
        if (raw !== "true" && raw !== "false") {
          return { error: `Choose a value for ${definition.label}.` }
        }
        attributes[definition.key] = raw === "true"
        break
      }
      case "enum": {
        if (definition.enumValues && !definition.enumValues.includes(raw)) {
          return { error: `Choose a supported value for ${definition.label}.` }
        }
        attributes[definition.key] = raw
        break
      }
      default:
        attributes[definition.key] = raw
        break
    }
  }
  return { attributes }
}

export const PRODUCT_MEDIA_MAX_COUNT = 10

/**
 * Build the update attributes payload without wiping existing attributes when
 * the active taxonomy registry has not loaded definitions for an unchanged
 * product type. Returning no `attributes` key preserves the server's row.
 */
export function productUpdateAttributes(input: {
  readonly productTypeId: string
  readonly originalProductTypeId: string
  readonly definitions: readonly TaxonomyAttribute[]
  readonly values: Readonly<Record<string, string>>
  readonly existingAttributes: ProductAttributes
}): { readonly attributes?: ProductAttributes; readonly error?: string } {
  if (
    input.productTypeId.length > 0 &&
    input.definitions.length === 0 &&
    input.productTypeId === input.originalProductTypeId &&
    Object.keys(input.existingAttributes).length > 0
  ) {
    return {}
  }
  return buildProductAttributes(input.definitions, input.values)
}

export function validateProductMediaFiles(files: readonly File[]): string | undefined {
  if (files.length > PRODUCT_MEDIA_MAX_COUNT) return "Choose up to 10 product images."
  for (const file of files) {
    if (!(PRODUCT_MEDIA_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      return "Choose JPEG, PNG or WebP product images only."
    }
    if (file.size > PRODUCT_MEDIA_MAX_BYTES) {
      return "Choose images no larger than 10 MiB."
    }
  }
  return undefined
}

export interface ProductMediaUploadOutcome {
  readonly mediaKey?: string
  readonly denial?: DenialCopy
}

/**
 * Upload one product image through the server-issued signed `public-media`
 * flow only. The browser never constructs a storage key, bucket URL or public
 * URL; it PUTs to the server-issued upload URL and returns the server media key.
 */
export async function uploadProductMediaFile(file: File): Promise<ProductMediaUploadOutcome> {
  if (!(PRODUCT_MEDIA_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    return { denial: denialFor("VALIDATION_FAILED", "Choose a JPEG, PNG or WebP image.") }
  }
  if (file.size > PRODUCT_MEDIA_MAX_BYTES) {
    return { denial: denialFor("VALIDATION_FAILED", "Choose an image no larger than 10 MiB.") }
  }
  try {
    const declared = expectResult(
      await apiClient.beginProductMediaUpload({
        contentType: file.type as (typeof PRODUCT_MEDIA_CONTENT_TYPES)[number],
        sizeBytes: file.size,
      }),
    ) as unknown as {
      readonly mediaKey: string
      readonly bucket: "public-media"
      readonly uploadUrl: string
      readonly headers: Record<string, string>
      readonly expiresAt: string
      readonly publicUrl: string | null
    }
    if (declared.bucket !== "public-media") {
      return {
        denial: denialFor("VALIDATION_FAILED", "Product media upload must use public-media."),
      }
    }
    const response = await fetch(declared.uploadUrl, {
      method: "PUT",
      headers: declared.headers,
      body: file,
    })
    if (!response.ok) {
      return {
        denial: denialFor(
          "VALIDATION_FAILED",
          `Public media storage refused the upload (${response.status}).`,
        ),
      }
    }
    return { mediaKey: declared.mediaKey }
  } catch (error) {
    return { denial: denialFrom(error) }
  }
}

export interface ProductMediaAttachmentResult {
  readonly attached: readonly ProductMedia[]
  readonly remainingFiles: readonly File[]
  readonly denial?: DenialCopy
}

/**
 * Upload and attach product images in selection order. Successful attachments
 * are returned with only the still-pending files so callers can retry a
 * partial failure without re-sending attached files or reusing an occupied
 * position; the server assigns the next free position when omitted.
 */
export async function attachProductMediaFiles(
  productId: string,
  files: readonly File[],
): Promise<ProductMediaAttachmentResult> {
  const attached: ProductMedia[] = []
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]!
    const uploaded = await uploadProductMediaFile(file)
    if (uploaded.denial || !uploaded.mediaKey) {
      return {
        attached,
        remainingFiles: files.slice(index),
        denial:
          uploaded.denial ??
          denialFor("SERVICE_UNAVAILABLE", "The product image upload did not complete."),
      }
    }
    try {
      const media = expectResult(
        await apiClient.addProductMedia({ id: productId }, { mediaKey: uploaded.mediaKey }),
      ) as unknown as ProductMedia
      attached.push(media)
    } catch (error) {
      return { attached, remainingFiles: files.slice(index), denial: denialFrom(error) }
    }
  }
  return { attached, remainingFiles: [] }
}

export type AnalyticsPeriod = "7d" | "30d" | "90d"

export const ANALYTICS_PERIODS: readonly {
  readonly value: AnalyticsPeriod
  readonly label: string
  readonly days: number
}[] = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
]

export function analyticsPeriodBounds(
  period: AnalyticsPeriod,
  anchor: Date,
): { readonly from: string; readonly to: string } {
  const selected =
    ANALYTICS_PERIODS.find((entry) => entry.value === period) ?? ANALYTICS_PERIODS[1]!
  const to = anchor.toISOString()
  const from = new Date(anchor.getTime() - selected.days * 24 * 60 * 60 * 1000).toISOString()
  return { from, to }
}

export const WITHDRAWAL_REASON_COPY: Readonly<Record<EarningsWithdrawalReasonCode, DenialCopy>> = {
  ACCOUNT_INACTIVE: {
    title: "Your account is not active",
    explanation:
      "Withdrawals stay closed while your account is inactive. Contact support for help.",
  },
  ACTIVITY_INACTIVE: {
    title: "Sell activity is not active",
    explanation:
      "Activate Sell before withdrawing seller earnings. Existing earnings stay recorded.",
    action: { label: "Manage activities", to: "/activities" },
  },
  IDENTITY_NOT_APPROVED: {
    title: "Identity verification is not approved",
    explanation: "Approve your identity lane before withdrawing seller earnings.",
    action: { label: "Open verification", to: "/verification" },
  },
  LANE_NOT_APPROVED: {
    title: "Seller verification is not approved",
    explanation: "Approve the seller lane before withdrawing seller earnings.",
    action: { label: "Open verification", to: "/verification" },
  },
  KYC_REQUIRED: {
    title: "Raise your identity tier first",
    explanation: "Seller withdrawals open at tier 1 or higher.",
    action: { label: "Verify your identity", to: "/verification" },
  },
  PAYOUT_ACCOUNT_REQUIRED: {
    title: "Add a verified payout account",
    explanation: "Add and verify a payout account in the shared Wallet before withdrawing.",
    action: { label: "Open wallet", to: "/wallet" },
  },
  INSUFFICIENT_FUNDS: {
    title: "No withdrawable balance yet",
    explanation: "Released seller earnings appear in the withdrawable balance after settlement.",
  },
  LIMIT_NOT_CONFIGURED: {
    title: "Withdrawal limits are not configured",
    explanation:
      "No approved withdrawal limit applies to this account yet, so nothing was requested.",
  },
}
