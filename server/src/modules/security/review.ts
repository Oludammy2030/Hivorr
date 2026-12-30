import { createHash } from "node:crypto"

import { z } from "zod"

import { canonicalSecurityJson, securitySensitiveValueError } from "./security"

/**
 * HSI Phase 5 ÒYE (`oye`) independent review foundation.
 *
 * Strict structured review contract, deterministic decision/cycle rules and
 * canonical digest. No AI execution, external call or write capability beyond
 * the validated review record is present here.
 */
export const OYE_AGENT_IDENTITY = "oye" as const
export type OyeAgentIdentity = typeof OYE_AGENT_IDENTITY

export const OYE_DECISIONS = ["ACCEPTED", "NEEDS REVISION", "REJECTED"] as const
export type OyeDecision = (typeof OYE_DECISIONS)[number]

export const OYE_MAX_REVIEW_ROUNDS = 3

export const OYE_ATTACKER_ASSESSMENT_REVIEW_OUTCOMES = [
  "validated",
  "challenged",
  "insufficient_evidence",
] as const
export type OyeAttackerAssessmentReviewOutcome =
  (typeof OYE_ATTACKER_ASSESSMENT_REVIEW_OUTCOMES)[number]

const decisionSchema = z.enum(OYE_DECISIONS)
const attackerAssessmentReviewOutcomeSchema = z.enum(OYE_ATTACKER_ASSESSMENT_REVIEW_OUTCOMES)
const nestedEvidenceRefsSchema = z.array(z.string().uuid()).min(1).max(20)

/**
 * Strict structured ÒYE review contract. Any future model/provider output is
 * untrusted data and must parse through this schema (and the semantic checks
 * below) before it can be stored as a validated independent review. Reviewers
 * cannot modify the primary report or evidence; they can only append a review.
 */
export const oyeReviewSchema = z.strictObject({
  summary: z.string().min(5).max(2000),
  decision: decisionSchema,
  attackerAssessmentReview: z.strictObject({
    assessment: attackerAssessmentReviewOutcomeSchema,
    commentary: z.string().min(5).max(2000),
    evidenceRefs: nestedEvidenceRefsSchema,
  }),
  validatedFindings: z
    .array(
      z.strictObject({
        statement: z.string().min(5).max(1000),
        evidenceRefs: nestedEvidenceRefsSchema,
      }),
    )
    .max(50),
  challengedConclusions: z
    .array(
      z.strictObject({
        statement: z.string().min(5).max(1000),
        reason: z.string().min(5).max(1000),
        evidenceRefs: nestedEvidenceRefsSchema,
      }),
    )
    .max(50),
  missingEvidence: z.array(z.string().min(1).max(1000)).max(50),
  unsupportedConclusions: z.array(z.string().min(1).max(1000)).max(50),
  additionalRisks: z.array(z.string().min(1).max(1000)).max(50),
  remediationAssessment: z.string().min(5).max(2000),
  requiredCorrections: z.array(z.string().min(1).max(1000)).max(50),
  residualRisks: z.array(z.string().min(1).max(1000)).max(50),
  evidenceRefs: z.array(z.string().uuid()).min(1).max(100),
})

export interface OyeReviewAttackerAssessmentReview {
  readonly assessment: OyeAttackerAssessmentReviewOutcome
  readonly commentary: string
  readonly evidenceRefs: readonly string[]
}

export interface OyeReviewValidatedFinding {
  readonly statement: string
  readonly evidenceRefs: readonly string[]
}

export interface OyeReviewChallengedConclusion {
  readonly statement: string
  readonly reason: string
  readonly evidenceRefs: readonly string[]
}

export interface OyeReviewContent {
  readonly summary: string
  readonly decision: OyeDecision
  readonly attackerAssessmentReview: OyeReviewAttackerAssessmentReview
  readonly validatedFindings: readonly OyeReviewValidatedFinding[]
  readonly challengedConclusions: readonly OyeReviewChallengedConclusion[]
  readonly missingEvidence: readonly string[]
  readonly unsupportedConclusions: readonly string[]
  readonly additionalRisks: readonly string[]
  readonly remediationAssessment: string
  readonly requiredCorrections: readonly string[]
  readonly residualRisks: readonly string[]
  readonly evidenceRefs: readonly string[]
}

export interface InvestigationReviewView {
  readonly id: string
  readonly runId: string
  readonly reportId: string
  readonly reviewRound: number
  readonly reviewerIdentity: OyeAgentIdentity
  readonly decision: OyeDecision
  readonly review: OyeReviewContent
  readonly evidenceRefs: readonly string[]
  readonly reviewDigest: string
  readonly escalationRequired: boolean
  readonly validationStatus: "validated"
  readonly submittedBy: string
  readonly submittedAt: string
}

export interface InvestigationReviewListResult {
  readonly generatedAt: string
  readonly investigationId: string
  readonly reviews: readonly InvestigationReviewView[]
}

export interface SubmitOyeReviewInput {
  readonly reportId: string
  readonly review: unknown
}

/** Sorted, deduplicated evidence references cited anywhere in a review. */
export function collectReviewEvidenceRefs(review: OyeReviewContent): readonly string[] {
  const refs = new Set<string>(review.evidenceRefs)
  for (const id of review.attackerAssessmentReview.evidenceRefs) refs.add(id)
  for (const finding of review.validatedFindings) {
    for (const id of finding.evidenceRefs) refs.add(id)
  }
  for (const challenge of review.challengedConclusions) {
    for (const id of challenge.evidenceRefs) refs.add(id)
  }
  return [...refs].sort()
}

/**
 * Deterministic semantic checks beyond structural Zod validation:
 * nested evidence references must be included in top-level evidenceRefs,
 * decision rules must hold, and free-text values must not contain secrets,
 * raw IPv4 identifiers or email addresses.
 */
export function oyeReviewSemanticError(review: OyeReviewContent): string | null {
  if (review.evidenceRefs.length < 1) return "At least one evidence reference is required."
  const allowed = new Set(review.evidenceRefs)
  for (const id of review.attackerAssessmentReview.evidenceRefs) {
    if (!allowed.has(id)) {
      return "Attacker assessment review evidence references must be included in evidenceRefs."
    }
  }
  for (const finding of review.validatedFindings) {
    for (const id of finding.evidenceRefs) {
      if (!allowed.has(id)) {
        return "Validated finding evidence references must be included in evidenceRefs."
      }
    }
  }
  for (const challenge of review.challengedConclusions) {
    for (const id of challenge.evidenceRefs) {
      if (!allowed.has(id)) {
        return "Challenged conclusion evidence references must be included in evidenceRefs."
      }
    }
  }
  if (review.decision === "ACCEPTED" && review.requiredCorrections.length > 0) {
    return "An accepted review must not require corrections."
  }
  if (review.decision === "NEEDS REVISION" && review.requiredCorrections.length < 1) {
    return "A review that needs revision must list at least one required correction."
  }
  return securitySensitiveValueError(review)
}

export function oyeReviewDigest(review: OyeReviewContent): string {
  return createHash("sha256").update(canonicalSecurityJson(review), "utf8").digest("hex")
}
