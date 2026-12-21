import { z } from "zod"

/**
 * Deterministic ranking contract (EP-03).
 *
 * The approved inputs, ordering, tie-breakers and exclusions were recorded by
 * the founder on 2026-12-20 (EP-03 entry record §3.1 and §4A). The engine is
 * pure and server-side: no AI, no paid promotion, and no client-supplied score,
 * weight, eligibility or ordering parameter. The specification and fixture set
 * are written by EP-03-003; the engine is implemented by EP-03-013.
 */
export const RANKING_VERSION = "ep03-v1" as const

export const RANKING_KINDS = ["services", "jobs"] as const

export type RankingKind = (typeof RANKING_KINDS)[number]

/**
 * Deterministic exclusion and match-filter reasons. A candidate is excluded by
 * the first rule that matches in the specification's precedence order.
 */
export const RANKING_EXCLUSION_REASONS = [
  "OUT_OF_SCOPE_ACTIVITY",
  "ACCOUNT_INACTIVE",
  "ACTIVITY_INACTIVE",
  "IDENTITY_NOT_APPROVED",
  "TRADE_NOT_APPROVED",
  "NOT_PUBLISHED",
  "SELF_RECORD",
  "EXPIRED",
  "SKILLS_MISMATCH",
  "LOCATION_MISMATCH",
] as const

export type RankingExclusionReason = (typeof RANKING_EXCLUSION_REASONS)[number]

/**
 * Approved ordering. Every key is a server input; `id` is the final stable
 * tie-breaker so identical inputs always produce the same order.
 */
export const RANKING_ORDER = [
  "exactProfessionMatch",
  "available",
  "revealedRating",
  "completedEngagements",
  "recencyAt",
  "id",
] as const

export type RankingOrderKey = (typeof RANKING_ORDER)[number]

export const rankingKindSchema = z.enum(RANKING_KINDS)
export const rankingExclusionReasonSchema = z.enum(RANKING_EXCLUSION_REASONS)

/**
 * Strict query: any score, weight, eligibility or boost field is rejected.
 * `skills` and `locationText` are deterministic matching filters; they do not
 * add ordering keys.
 */
export const rankingQuerySchema = z.strictObject({
  kind: rankingKindSchema,
  professionId: z.string().uuid().optional(),
  skills: z.array(z.string().min(1).max(80)).max(20).optional(),
  locationText: z.string().min(1).max(200).optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

export type RankingQuery = z.infer<typeof rankingQuerySchema>

/**
 * One server-loaded candidate. `revealedRating` is null until a revealed
 * review exists; the rating scale is fixed by G0-04 and bounded by the engine.
 */
export const rankingInputSchema = z.strictObject({
  id: z.string().uuid(),
  kind: rankingKindSchema,
  exactProfessionMatch: z.boolean(),
  available: z.boolean(),
  revealedRating: z.number().nonnegative().nullable(),
  completedEngagements: z.number().int().nonnegative(),
  recencyAt: z.string().datetime(),
})

export type RankingInput = z.infer<typeof rankingInputSchema>

/** Input to the pure engine after server-side eligibility and filtering. */
export const rankingEngineInputSchema = z.strictObject({
  kind: rankingKindSchema,
  candidates: z.array(rankingInputSchema).max(500),
})

export type RankingEngineInput = z.infer<typeof rankingEngineInputSchema>

export const rankedItemSchema = z.strictObject({
  id: z.string().uuid(),
  position: z.number().int().positive(),
})

export type RankedItem = z.infer<typeof rankedItemSchema>

export const rankingResultSchema = z.strictObject({
  rankingVersion: z.literal(RANKING_VERSION),
  kind: rankingKindSchema,
  items: z.array(rankedItemSchema),
})

export type RankingResult = z.infer<typeof rankingResultSchema>
