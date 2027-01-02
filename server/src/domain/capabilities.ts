import {
  CAPABILITY_IDS,
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  isCapabilityId,
  type ActivityId,
  type CapabilityId,
  type EnvironmentId,
  type GrantId,
  type KycTier,
  type ModuleId,
  type PortalId,
  type VerificationLane,
  type VerificationState,
} from "@hivorr/shared"

/**
 * Capability identifiers are owned by `@hivorr/shared` so the API and every
 * client cannot drift. This module owns only the authoritative computation and
 * the requirement table.
 */
export { CAPABILITY_IDS } from "@hivorr/shared"
export type { CapabilityId, GrantId } from "@hivorr/shared"

export const CAPABILITY_DENY_REASONS = [
  "UNAUTHENTICATED",
  "WRONG_AUDIENCE",
  "MISSING_GRANT",
  "MISSING_PERMISSION",
  "EXPLICIT_DENY",
  "MISSING_ADMIN_ROLE",
  "MEMBERSHIP_REQUIRED",
  "BUSINESS_STATE",
  "ACTIVITY_INACTIVE",
  "VERIFICATION_REQUIRED",
  "KYC_REQUIRED",
  "PAYOUT_ACCOUNT_REQUIRED",
  "MODULE_NOT_ACTIVE",
  "UNKNOWN_CAPABILITY",
] as const

export type CapabilityDenyReason = (typeof CAPABILITY_DENY_REASONS)[number]

export type CapabilityDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false
      readonly reason: CapabilityDenyReason
    }

export type AdminRole =
  | "verification.review"
  | "payment.review"
  | "dispute.resolve"
  | "account.manage"
  | "configuration.write"

export interface AccessContext {
  readonly authenticated: boolean
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly grants: readonly GrantId[]
  /** Activities whose state is ACTIVE, RESTRICTED or SUSPENDED. */
  readonly activities?: readonly ActivityId[]
  /** Top-level modules the account may act in (module activation/eligibility). */
  readonly modules?: readonly ModuleId[]
  readonly verification?: Partial<Record<VerificationLane, VerificationState>>
  readonly kycTier?: KycTier
  /** Effective governance permissions composed from roles and individual grants. */
  readonly adminPermissions?: readonly string[]
  /** Explicit governance denials. An active denial always overrides an allow. */
  readonly deniedPermissions?: readonly string[]
  /** @deprecated Roles are collections of permissions; use `adminPermissions`. */
  readonly adminRoles?: readonly AdminRole[]
  readonly member?: boolean
  /** True once the business verification is approved; updates are frozen. */
  readonly businessApproved?: boolean
  readonly payoutAccountBound?: boolean
}

export interface CapabilityRule {
  readonly audience: readonly PortalId[] | "any"
  readonly activity?: ActivityId
  /** Top-level module activation required for this capability. */
  readonly module?: ModuleId
  readonly verification?: VerificationLane
  /**
   * Every lane here must be APPROVED. Used where the matrix requires more than
   * one lane (for example Offer services: identity + trade).
   */
  readonly verifications?: readonly VerificationLane[]
  readonly kyc?: boolean
  readonly grant?: GrantId
  /** Governance permission required by the capability. */
  readonly permission?: string
  /** @deprecated Use `permission`; roles are collections, not capability gates. */
  readonly adminRole?: AdminRole
  readonly requiresMember?: boolean
  readonly requiresBusinessUnapproved?: boolean
  readonly requiresPayoutAccount?: boolean
}

const ANY = "any" as const
const APP = ["app"] as const
const CONTROL = ["control"] as const
const STAFF = ["staff"] as const
const PARTNER = ["partner"] as const

/**
 * The full matrix (`matrix` §9.3). A rule is evaluated only from the typed
 * context; no request body can add a capability.
 */
export const CAPABILITY_RULES: Readonly<Record<CapabilityId, CapabilityRule>> = {
  "session.read": { audience: ANY },
  "profile.read.self": { audience: ANY },
  "profile.update.self": { audience: ANY },
  "activity.activate": { audience: APP },
  "activity.deactivate": { audience: APP },

  "market.catalog.browse": { audience: ANY },
  "market.cart.manage": { audience: APP, activity: "market.buy" },
  "market.order.place": {
    audience: APP,
    activity: "market.buy",
    // Matrix §9.3 requires KYC above threshold at placement; the capability
    // carries the financially eligible tier floor and the finance-limit
    // threshold is evaluated by EP-04-012 at placement time.
    kyc: true,
  },
  "market.order.cancel": { audience: APP, activity: "market.buy" },
  "market.order.dispute": { audience: APP, activity: "market.buy" },

  "services.job.post": { audience: APP, activity: "services.hire" },
  "services.job.post.business": {
    audience: APP,
    activity: "services.hire",
    verification: "business",
    requiresMember: true,
  },
  "services.application.review": {
    audience: APP,
    activity: "services.hire",
  },
  "services.engagement.fund": {
    audience: APP,
    activity: "services.hire",
    // Threshold gating is a finance-limit decision at funding time (matrix §9.3).
    kyc: true,
  },
  "services.job.apply": {
    audience: APP,
    activity: "services.offer",
    verifications: ["identity", "trade"],
  },
  "services.service.publish": {
    audience: APP,
    activity: "services.offer",
    verifications: ["identity", "trade"],
  },
  "services.engagement.deliver": {
    audience: APP,
    activity: "services.offer",
    verifications: ["identity", "trade"],
  },
  "services.earnings.receive": {
    audience: APP,
    activity: "services.offer",
    verifications: ["identity", "trade"],
    kyc: true,
  },

  "errands.request.create": { audience: APP, activity: "errands.request" },
  "errands.request.cancel": { audience: APP, activity: "errands.request" },
  "errands.request.track": { audience: APP, activity: "errands.request" },

  "market.product.draft": { audience: APP, activity: "market.sell" },
  "market.product.publish": {
    audience: APP,
    activity: "market.sell",
    verification: "seller",
  },
  "market.inventory.manage": {
    audience: APP,
    activity: "market.sell",
    verification: "seller",
  },
  "market.order.fulfil": {
    audience: APP,
    activity: "market.sell",
    verification: "seller",
  },
  "market.invoice.issue": {
    audience: APP,
    activity: "market.sell",
    verification: "seller",
  },
  "market.earnings.receive": {
    audience: APP,
    activity: "market.sell",
    verification: "seller",
    kyc: true,
  },

  "logistics.pool.browse": {
    audience: APP,
    activity: "logistics.provide",
    // Matrix §9.3 keeps pool browse activity-only; the request-pool
    // projection adds the server eligibility checks (identity + logistics lane
    // + KYC) before showing dispatch data. A verified payout destination is
    // enforced at acceptance, not pool visibility.
  },
  "logistics.assignment.accept": {
    audience: APP,
    activity: "logistics.provide",
    verifications: ["identity", "logistics"],
    kyc: true,
    // TG-03: a provider without a verified bound payout destination cannot
    // accept a dispatch or receive a payout.
    requiresPayoutAccount: true,
  },
  "logistics.delivery.progress": {
    audience: APP,
    activity: "logistics.provide",
    verifications: ["identity", "logistics"],
  },
  "logistics.delivery.complete": {
    audience: APP,
    activity: "logistics.provide",
    verifications: ["identity", "logistics"],
  },
  "logistics.earnings.receive": {
    audience: APP,
    activity: "logistics.provide",
    verifications: ["identity", "logistics"],
    kyc: true,
  },

  "business.create": { audience: ANY },
  "business.verification.submit": { audience: ANY, requiresMember: true },
  "business.update": {
    audience: ANY,
    requiresMember: true,
    requiresBusinessUnapproved: true,
  },

  "wallet.read": { audience: ANY },
  "wallet.withdraw": {
    audience: ANY,
    kyc: true,
    requiresPayoutAccount: true,
  },
  "wallet.payout_account.bind": { audience: ANY, kyc: true },
  "wallet.convert": { audience: ANY, kyc: true },

  "messaging.thread.read": { audience: ANY },
  "messaging.message.send": { audience: ANY },
  "notification.read": { audience: ANY },

  "admin.verification.review": {
    audience: CONTROL,
    permission: "admin.verification.review",
  },
  "admin.payment.review": {
    audience: CONTROL,
    permission: "admin.payment.review",
  },
  "admin.dispute.resolve": {
    audience: CONTROL,
    permission: "admin.dispute.resolve",
  },
  "admin.account.suspend": {
    audience: CONTROL,
    permission: "admin.account.suspend",
  },
  "admin.configuration.write": {
    audience: CONTROL,
    permission: "admin.configuration.write",
  },
  "admin.configuration.read": {
    audience: CONTROL,
    permission: "admin.configuration.read",
  },
  "admin.audit.read": {
    audience: CONTROL,
    grant: "admin.audit.read",
  },
  "admin.grant.read": {
    audience: CONTROL,
    grant: "admin.grant.read",
  },
  "admin.grant.manage": {
    audience: CONTROL,
    grant: "admin.grant.manage",
  },
  "admin.user.read": {
    audience: CONTROL,
    permission: "admin.user.read",
  },
  "admin.user.manage": {
    audience: CONTROL,
    permission: "admin.user.manage",
  },
  "admin.role.read": {
    audience: CONTROL,
    permission: "admin.role.read",
  },
  "admin.role.manage": {
    audience: CONTROL,
    permission: "admin.role.manage",
  },
  "admin.case.read": {
    audience: CONTROL,
    permission: "admin.case.read",
  },
  "admin.case.assign": {
    audience: CONTROL,
    permission: "admin.case.assign",
  },
  "admin.case.investigate": {
    audience: CONTROL,
    permission: "admin.case.investigate",
  },
  "admin.case.recommend": {
    audience: CONTROL,
    permission: "admin.case.recommend",
  },
  "admin.case.approve": {
    audience: CONTROL,
    permission: "admin.case.approve",
  },
  "admin.evidence.read": {
    audience: CONTROL,
    permission: "admin.evidence.read",
  },
  "admin.report.read": {
    audience: CONTROL,
    permission: "admin.report.read",
  },
  "admin.report.export": {
    audience: CONTROL,
    permission: "admin.report.export",
  },
  "admin.engineering.read": {
    audience: CONTROL,
    permission: "admin.engineering.read",
  },
  "admin.engineering.request": {
    audience: CONTROL,
    permission: "admin.engineering.request",
  },
  "admin.engineering.decide": {
    audience: CONTROL,
    permission: "admin.engineering.decide",
  },
  "admin.security.read": {
    audience: CONTROL,
    permission: "admin.security.read",
  },
  "admin.security.manage": {
    audience: CONTROL,
    permission: "admin.security.manage",
  },
  "admin.security.investigate": {
    audience: CONTROL,
    permission: "admin.security.investigate",
  },
  "admin.security.review": {
    audience: CONTROL,
    permission: "admin.security.review",
  },
  "admin.security.workflow": {
    audience: CONTROL,
    permission: "admin.security.workflow",
  },
  "admin.security.remediation": {
    audience: CONTROL,
    permission: "admin.security.remediation",
  },
  "admin.partner.read": {
    audience: CONTROL,
    permission: "admin.partner.read",
  },
  "admin.partner.manage": {
    audience: CONTROL,
    permission: "admin.partner.manage",
  },
  "staff.support.handle": {
    audience: STAFF,
    grant: "staff.support.handle",
  },
  "partner.referral.read": {
    audience: PARTNER,
    grant: "partner.referral.read",
  },
  "platform.engineering.access": {
    audience: CONTROL,
    grant: "platform.engineering",
  },

  // Top-level module capabilities (matrix §9.6, FND-001). They are not
  // activities and do not require one of the six activities. Grow's business
  // lane gate is a placeholder baseline pending founder confirmation; the
  // descriptor remains hidden/disabled until that policy is approved.
  "lab.access": { audience: APP },
  "lab.project.read": { audience: APP },
  "lab.project.write": { audience: APP, module: "lab" },
  "lab.asset.publish": { audience: APP, module: "lab" },
  "lab.template.manage": { audience: APP, module: "lab" },
  "grow.access": { audience: APP, verification: "business" },
  "grow.research.run": { audience: APP, verification: "business", module: "grow" },
  "grow.campaign.manage": { audience: APP, verification: "business", module: "grow" },
  "grow.connection.manage": { audience: APP, verification: "business", module: "grow" },
}

function deny(reason: CapabilityDenyReason): CapabilityDecision {
  return { allowed: false, reason }
}

/**
 * Pure, default-deny evaluation. The order is stable so a deny reason is
 * predictable and testable.
 */
export function evaluateCapability(context: AccessContext, capability: string): CapabilityDecision {
  if (!isCapabilityId(capability)) return deny("UNKNOWN_CAPABILITY")
  const rule = CAPABILITY_RULES[capability]

  if (!context.authenticated) return deny("UNAUTHENTICATED")
  if (rule.audience !== ANY && !rule.audience.includes(context.audience)) {
    return deny("WRONG_AUDIENCE")
  }
  if (rule.grant && !context.grants.includes(rule.grant)) {
    return deny("MISSING_GRANT")
  }
  if (rule.permission && (context.deniedPermissions ?? []).includes(rule.permission)) {
    return deny("EXPLICIT_DENY")
  }
  if (rule.permission && !(context.adminPermissions ?? []).includes(rule.permission)) {
    return deny("MISSING_PERMISSION")
  }
  if (rule.adminRole && !(context.adminRoles ?? []).includes(rule.adminRole)) {
    return deny("MISSING_ADMIN_ROLE")
  }
  if (rule.requiresMember && context.member !== true) {
    return deny("MEMBERSHIP_REQUIRED")
  }
  if (rule.requiresBusinessUnapproved && context.businessApproved !== false) {
    return deny("BUSINESS_STATE")
  }
  if (rule.activity && !(context.activities ?? []).includes(rule.activity)) {
    return deny("ACTIVITY_INACTIVE")
  }
  if (rule.module && !(context.modules ?? []).includes(rule.module)) {
    return deny("MODULE_NOT_ACTIVE")
  }
  const requiredLanes = [
    ...(rule.verification ? [rule.verification] : []),
    ...(rule.verifications ?? []),
  ]
  for (const lane of requiredLanes) {
    if (context.verification?.[lane] !== "APPROVED") {
      return deny("VERIFICATION_REQUIRED")
    }
  }
  if (
    rule.kyc &&
    !(
      context.kycTier &&
      (FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(context.kycTier)
    )
  ) {
    return deny("KYC_REQUIRED")
  }
  if (rule.requiresPayoutAccount && context.payoutAccountBound !== true) {
    return deny("PAYOUT_ACCOUNT_REQUIRED")
  }

  return { allowed: true }
}

export function computeCapabilities(context: AccessContext): ReadonlySet<CapabilityId> {
  const capabilities = new Set<CapabilityId>()
  for (const capability of CAPABILITY_IDS) {
    if (evaluateCapability(context, capability).allowed) {
      capabilities.add(capability)
    }
  }
  return capabilities
}

export function can(context: AccessContext, capability: CapabilityId): boolean {
  return evaluateCapability(context, capability).allowed
}
