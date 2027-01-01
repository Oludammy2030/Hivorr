import { z } from "zod"

import { MODULE_IDS, type ModuleId } from "./capabilities.js"
import { moneyAmountSchema } from "./finance.js"

/**
 * Cross-module contracts and contextual launch descriptors (FND-002).
 *
 * Contracts carry identifiers and bounded metadata only; binary assets remain in
 * private storage. Contextual launch links carry an allow-listed module, intent,
 * source module, source entity id and scope only. The receiving module must
 * resolve the source entity server-side through the owning module's public
 * contract under the caller's session and re-check capability, ownership and
 * consent. A launch link is never proof of authorisation.
 */
export const MODULE_CONTRACT_VERSION = 1 as const

export const MODULE_LAUNCH_INTENTS = [
  "product_creative",
  "portfolio_creative",
  "proposal_draft",
  "campaign_creative",
  "business_growth",
] as const
export type ModuleLaunchIntent = (typeof MODULE_LAUNCH_INTENTS)[number]

export const MODULE_LAUNCH_SOURCE_MODULES = ["market", "services", "profile", "grow"] as const
export type ModuleLaunchSourceModule = (typeof MODULE_LAUNCH_SOURCE_MODULES)[number]

export const MODULE_LAUNCH_SCOPES = ["owner", "business"] as const
export type ModuleLaunchScope = (typeof MODULE_LAUNCH_SCOPES)[number]

/** Closed allow-list: a module may only be launched with intents defined for it. */
export const MODULE_LAUNCH_POLICIES: Readonly<
  Record<
    ModuleId,
    Readonly<Partial<Record<ModuleLaunchIntent, readonly ModuleLaunchSourceModule[]>>>
  >
> = {
  lab: {
    product_creative: ["market"],
    portfolio_creative: ["services"],
    proposal_draft: ["services"],
    campaign_creative: ["grow"],
  },
  grow: {
    business_growth: ["profile", "market", "services"],
  },
}

export const MODULE_LAUNCH_BASE_PATHS: Readonly<Record<ModuleId, string>> = {
  lab: "/lab",
  grow: "/grow",
}

export const moduleLaunchIntentSchema = z.enum(MODULE_LAUNCH_INTENTS)
export const moduleLaunchSourceModuleSchema = z.enum(MODULE_LAUNCH_SOURCE_MODULES)
export const moduleLaunchScopeSchema = z.enum(MODULE_LAUNCH_SCOPES)

const uuidSchema = z.string().uuid()
const boundedText = (max: number) => z.string().trim().min(1).max(max)

export const moduleLaunchDescriptorSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    module: z.enum(MODULE_IDS),
    intent: moduleLaunchIntentSchema,
    sourceModule: moduleLaunchSourceModuleSchema,
    sourceEntityId: uuidSchema,
    scope: moduleLaunchScopeSchema,
  })
  .strict()

export type ModuleLaunchDescriptor = z.infer<typeof moduleLaunchDescriptorSchema>

export function isModuleLaunchAllowed(
  module: ModuleId,
  intent: ModuleLaunchIntent,
  sourceModule: ModuleLaunchSourceModule,
): boolean {
  return MODULE_LAUNCH_POLICIES[module]?.[intent]?.includes(sourceModule) === true
}

/**
 * Builds a contextual launch path containing only allow-listed identifiers.
 * Unknown modules/intents/sources and any extra payload field are rejected.
 */
export function buildModuleLaunchHref(input: ModuleLaunchDescriptor): string {
  const descriptor = moduleLaunchDescriptorSchema.parse(input)
  if (!isModuleLaunchAllowed(descriptor.module, descriptor.intent, descriptor.sourceModule)) {
    throw new Error(
      `Launch intent ${descriptor.intent} from ${descriptor.sourceModule} is not allowed for ${descriptor.module}.`,
    )
  }
  const base = MODULE_LAUNCH_BASE_PATHS[descriptor.module]
  // Framework-free package: no DOM/Node URLSearchParams dependency.
  const query = [
    ["intent", descriptor.intent],
    ["source", descriptor.sourceModule],
    ["sourceId", descriptor.sourceEntityId],
    ["scope", descriptor.scope],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&")
  return `${base}/new?${query}`
}

export const brandKitRefSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    brandKitId: uuidSchema,
    ownerAccountId: uuidSchema,
    name: boundedText(120),
  })
  .strict()
export type BrandKitRef = z.infer<typeof brandKitRefSchema>

export const creativeMediaRefSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    assetId: uuidSchema,
    kind: z.enum(["image", "video", "audio", "document"]),
  })
  .strict()
export type CreativeMediaRef = z.infer<typeof creativeMediaRefSchema>

export const productCreativeContextSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    productId: uuidSchema,
    storeId: uuidSchema,
    ownerAccountId: uuidSchema,
    name: boundedText(200),
    description: z.string().max(2000).optional(),
    price: moneyAmountSchema.optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    media: z.array(creativeMediaRefSchema).max(20).default([]),
    brandKit: brandKitRefSchema.optional(),
  })
  .strict()
export type ProductCreativeContext = z.infer<typeof productCreativeContextSchema>

export const professionalPortfolioContextSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    professionalAccountId: uuidSchema,
    displayName: boundedText(160),
    headline: z.string().max(200).optional(),
    verifiedBadge: z.boolean(),
    serviceListingIds: z.array(uuidSchema).max(50).default([]),
    portfolioAssetIds: z.array(uuidSchema).max(50).default([]),
    brandKit: brandKitRefSchema.optional(),
  })
  .strict()
export type ProfessionalPortfolioContext = z.infer<typeof professionalPortfolioContextSchema>

export const creativeAssetFormats = ["png", "jpg", "pdf", "svg", "mp4"] as const

export const creativeAssetRefSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    assetId: uuidSchema,
    ownerAccountId: uuidSchema,
    module: z.literal("lab"),
    projectId: uuidSchema.optional(),
    format: z.enum(creativeAssetFormats),
    versionNumber: z.number().int().positive(),
    width: z.number().int().positive().max(20000).optional(),
    height: z.number().int().positive().max(20000).optional(),
    label: boundedText(160),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    createdAt: z.string().datetime(),
  })
  .strict()
export type CreativeAssetRef = z.infer<typeof creativeAssetRefSchema>

export const assetPublishedEventSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    eventType: z.literal("asset.published"),
    asset: creativeAssetRefSchema,
    approvedByAccountId: uuidSchema,
    shareWithModules: z
      .array(z.enum(["grow", "market", "services", "messaging"]))
      .max(4)
      .default([]),
    publishedAt: z.string().datetime(),
  })
  .strict()
export type AssetPublishedEvent = z.infer<typeof assetPublishedEventSchema>

export const campaignCreativeRequestSchema = z
  .object({
    version: z.literal(MODULE_CONTRACT_VERSION),
    campaignId: uuidSchema,
    businessAccountId: uuidSchema,
    requestedByUserId: uuidSchema,
    objective: boundedText(280),
    brief: z.string().max(4000).optional(),
    formats: z.array(z.enum(creativeAssetFormats)).min(1).max(5),
    productIds: z.array(uuidSchema).max(50).default([]),
    serviceListingIds: z.array(uuidSchema).max(50).default([]),
    brandKit: brandKitRefSchema.optional(),
    targetDate: z.string().datetime().optional(),
  })
  .strict()
export type CampaignCreativeRequest = z.infer<typeof campaignCreativeRequestSchema>

/**
 * Keys that must never appear in a launch URL or context payload. Used by
 * contract tests and future adapters as a deny-list guard.
 */
export const FORBIDDEN_LAUNCH_QUERY_KEYS = [
  "token",
  "accessToken",
  "secret",
  "password",
  "email",
  "phone",
  "content",
  "description",
  "brief",
  "brandKit",
  "payload",
  "data",
] as const
