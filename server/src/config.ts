import { hostname } from "node:os"

import { z } from "zod"

import { isValidRepositoryName } from "./integrations/github/github.adapter"

export const DEPLOYMENT_ENVIRONMENTS = ["development", "test", "staging", "production"] as const

export type DeploymentEnvironment = (typeof DEPLOYMENT_ENVIRONMENTS)[number]

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const

const baseConfigSchema = z.object({
  HIVORR_ENV: z.enum(DEPLOYMENT_ENVIRONMENTS),
  BACKEND_ENVIRONMENT: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  SUPABASE_PROJECT_REF: z
    .string()
    .regex(/^[a-z0-9]{10,40}$/)
    .optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_HOST: z.string().min(1).default("0.0.0.0"),
  LOG_LEVEL: z.enum(logLevels).default("info"),
  SESSION_ISSUER: z.string().min(1).optional(),
  MFA_ENCRYPTION_KEY: z.string().min(1).optional(),
  RELEASE_SHA: z
    .string()
    .regex(/^[0-9a-f]{40}$/)
    .optional(),
  RELEASE_DIGEST: z
    .string()
    .regex(/^sha256:[0-9a-f]{64}$/)
    .optional(),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL_CA: z.string().min(1).optional(),
  EDGE_SHARED_SECRET: z.string().min(1).optional(),
  WORKER_DATABASE_URL: z.string().min(1).optional(),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(50).max(60_000).default(1_000),
  WORKER_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
  WORKER_LEASE_MS: z.coerce.number().int().min(5_000).max(3_600_000).default(60_000),
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(5),
  WORKER_RETRY_BASE_MS: z.coerce.number().int().min(100).default(5_000),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  WORKER_HEALTH_HOST: z.string().min(1).default("0.0.0.0"),
  WORKER_ID: z.string().min(1).max(120).optional(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  // Sentry DSN. Optional: without it errors stay in memory and nothing is sent.
  SENTRY_DSN: z
    .string()
    .regex(/^https:\/\/[0-9a-f]+@[^/]+\/\d+$/)
    .optional(),
  ZEPTOMAIL_TOKEN: z.string().min(1).optional(),
  ZEPTOMAIL_API_URL: z
    .string()
    .regex(/^https:\/\/\S+$/)
    .default("https://cpaas.zoho.com/v1.1/email"),
  MAIL_FROM_ADDRESS: z.string().min(3).max(254).optional(),
  MAIL_FROM_NAME: z.string().min(1).max(120).default("Hivorr"),
  PUBLIC_APP_ORIGIN: z
    .string()
    .regex(/^https?:\/\/\S+$/)
    .optional(),
  STAFF_EMAIL_DOMAIN: z
    .string()
    .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i)
    .default("hivorr.com"),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
  AUTH_RATE_LIMIT_IDENTIFIER_MAX: z.coerce.number().int().min(1).max(10_000).default(10),
  AUTH_RATE_LIMIT_IP_MAX: z.coerce.number().int().min(1).max(100_000).default(30),
  AUTH_LOCKOUT_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(5),
  AUTH_LOCKOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(86_400_000)
    .default(15 * 60 * 1_000),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  // VFD provider. Test is the default everywhere; live requires production and
  // a real credential pair. A non-expiring token is never requested.
  VFD_MODE: z.enum(["test", "live"]).default("test"),
  VFD_CONSUMER_KEY: z.string().min(1).optional(),
  VFD_CONSUMER_SECRET: z.string().min(1).optional(),
  VFD_TOKEN_VALIDITY_MINUTES: z.coerce.number().int().min(5).max(60).default(30),
  VFD_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
  VFD_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  VFD_RETRY_BASE_MS: z.coerce.number().int().min(50).max(5_000).default(250),
  /**
   * Paystack is the active provider for fast integration. Test and live keys
   * are separate; the provider adapter fails closed when the key for the
   * active mode is absent. Only the secret key is needed server-side.
   */
  PAYSTACK_BASE_URL: z
    .string()
    .regex(/^https:\/\/\S+$/)
    .default("https://api.paystack.co"),
  PAYSTACK_SECRET_KEY_TEST: z.string().min(1).optional(),
  PAYSTACK_SECRET_KEY_LIVE: z.string().min(1).optional(),
  PAYSTACK_DVA_BANK: z.string().min(1).max(40).default("titan-paystack"),
  /**
   * Mapbox geo provider (EP-04-013, D-04-03, entry record §4A). The access
   * token is optional at boot so the API/worker still start; geo calls fail
   * closed while it is unset. It is classified secret, supplied by the
   * deployment secret store only and never returned to clients or logs.
   */
  MAPBOX_ACCESS_TOKEN: z.preprocess((value) => {
    if (typeof value !== "string") return value
    const trimmed = value.trim()
    return trimmed.length === 0 ? undefined : trimmed
  }, z.string().min(1).optional()),
  MAPBOX_BASE_URL: z
    .string()
    .regex(/^https:\/\/\S+$/)
    .default("https://api.mapbox.com"),
  MAPBOX_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
  MAPBOX_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  /**
   * Logistics dispatch (EP-04-020). The radius is a public, server-owned
   * whole-metre buffer around the request location; the offer TTL is the
   * offer expiry window in whole seconds. Client radius/TTL fields are never
   * accepted.
   */
  DISPATCH_RADIUS_METRES: z.coerce.number().int().min(100).max(100_000).default(5_000),
  DISPATCH_OFFER_TTL_SECONDS: z.coerce.number().int().min(1).max(3_600).default(120),
  /**
   * Proof-of-delivery confirmation-code keyed hash (EP-04-053, D-04-11).
   * Dedicated 32-byte base64 HMAC key; required in staging/production and
   * fail-closed elsewhere when a code must be generated or verified. Never
   * logged, echoed in errors or returned to clients.
   */
  LOGISTICS_POD_CONFIRMATION_KEY: z.string().min(1).optional(),
  LOGISTICS_POD_CONFIRMATION_KEY_ID: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .default("v1"),
  /**
   * Private evidence storage (EP-02-012). Every value is optional so the API
   * boots without a bucket; the upload endpoint then refuses with a clear cause.
   * The secret is classified secret in the configuration contract and never
   * leaves the deployment secret store.
   */
  R2_ACCOUNT_ID: z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .optional(),
  R2_ACCESS_KEY_ID: z.string().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  R2_BUCKET_PRIVATE: z.string().min(1).max(80).optional(),
  R2_BUCKET_PUBLIC: z.string().min(1).max(80).optional(),
  R2_PUBLIC_MEDIA_BASE_URL: z
    .string()
    .regex(/^https:\/\/\S+$/)
    .optional(),
  /**
   * Malware scanning (EP-02-012). clamd speaks INSTREAM over TCP. Without a host
   * the worker leaves evidence `PENDING`, which is already unusable, instead of
   * guessing a verdict.
   */
  CLAMAV_HOST: z.string().min(1).max(255).optional(),
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(30_000),
  EVIDENCE_SCAN_LEASE_MS: z.coerce.number().int().min(10_000).max(3_600_000).default(120_000),
  EVIDENCE_SCAN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(500).default(50),
  /**
   * Scheduled provider-versus-ledger reconciliation (EP-02-055). The loop is on
   * by default; it disables itself when the active provider or its key is
   * missing. The owner is the finance control user a mismatch is assigned to;
   * unset records the run with a system actor and an explicit unassigned note.
   */
  RECONCILIATION_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  RECONCILIATION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(604_800_000)
    .default(86_400_000),
  RECONCILIATION_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .max(2_678_400_000)
    .default(86_400_000),
  RECONCILIATION_CURRENCY: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default("NGN"),
  RECONCILIATION_OWNER_USER_ID: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.string().uuid().optional(),
  ),
  RECONCILIATION_INITIAL_DELAY_MS: z.coerce.number().int().min(0).max(3_600_000).default(0),
  /**
   * The wallet account that funds a payout. Optional: the adapter refuses to
   * send while it is unset. Never a credential, but financial data, so it is
   * classified secret in the configuration contract.
   */
  VFD_SOURCE_ACCOUNT: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z
      .string()
      .regex(/^[0-9]{10}$/)
      .optional(),
  ),
  // Payout-account encryption. The account number is encrypted with AES-256-GCM
  // under a managed key; the fingerprint uses a separate HMAC key. Neither key
  // may be the other, and neither is ever logged or projected.
  PAYOUT_ENCRYPTION_KEY: z.string().min(1).optional(),
  PAYOUT_ENCRYPTION_KEY_ID: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .default("v1"),
  PAYOUT_FINGERPRINT_KEY: z.string().min(1).optional(),
  // The approved number of destinations is not decided. Unset means binding is
  // refused rather than a number being invented in code. An empty template
  // value is treated as unset.
  PAYOUT_ACCOUNT_MAX_ACTIVE: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).max(100).optional(),
  ),
})

/**
 * Phase 3 founder Telegram alerting (EP-UPD-005) is parsed separately from the
 * shared core schema so an optional, malformed or partial notification setting
 * cannot stop the API or the unrelated worker services from booting. Only the
 * worker role receives the values; API configuration never carries the token.
 */
function telegramNumber(min: number, max: number, fallback: number) {
  return z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().min(min).max(max).default(fallback),
  )
}

const engineeringTelegramEnvSchema = z.object({
  ENGINEERING_TELEGRAM_BOT_TOKEN: z.preprocess(
    (value) => {
      if (typeof value !== "string") return value
      const trimmed = value.trim()
      return trimmed.length === 0 ? undefined : trimmed
    },
    z
      .string()
      .regex(/^[0-9]{1,20}:[A-Za-z0-9_-]{1,200}$/)
      .optional(),
  ),
  ENGINEERING_TELEGRAM_CHAT_ID: z.preprocess(
    (value) => {
      if (typeof value !== "string") return value
      const trimmed = value.trim()
      return trimmed.length === 0 ? undefined : trimmed
    },
    z
      .string()
      .regex(/^(?:-?[0-9]{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/)
      .optional(),
  ),
  ENGINEERING_TELEGRAM_POLL_INTERVAL_MS: telegramNumber(10_000, 3_600_000, 60_000),
  ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS: telegramNumber(500, 30_000, 5_000),
  ENGINEERING_TELEGRAM_MAX_ATTEMPTS: telegramNumber(1, 50, 5),
  ENGINEERING_TELEGRAM_QUIET_START_HOUR: telegramNumber(0, 23, 22),
  ENGINEERING_TELEGRAM_QUIET_END_HOUR: telegramNumber(0, 23, 7),
  ENGINEERING_TELEGRAM_DIGEST_HOUR: telegramNumber(0, 23, 7),
})

const engineeringGithubEnvSchema = z.object({
  ENGINEERING_GITHUB_REPOSITORY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .refine(isValidRepositoryName, { message: "Invalid GitHub repository name." })
      .optional(),
  ),
  ENGINEERING_GITHUB_TOKEN: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).max(500).regex(/^\S+$/).optional(),
  ),
  ENGINEERING_GITHUB_FOUNDER_LOGIN: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/)
      .optional(),
  ),
  ENGINEERING_GITHUB_POLL_INTERVAL_MS: telegramNumber(60_000, 3_600_000, 900_000),
  ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS: telegramNumber(500, 30_000, 10_000),
  ENGINEERING_GITHUB_RUNS_LIMIT: telegramNumber(1, 50, 20),
})

const securityGithubEnvSchema = z.object({
  SECURITY_GITHUB_REPOSITORY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .refine(isValidRepositoryName, { message: "Invalid GitHub repository name." })
      .optional(),
  ),
  SECURITY_GITHUB_TOKEN: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).max(500).regex(/^\S+$/).optional(),
  ),
  SECURITY_GITHUB_POLL_INTERVAL_MS: telegramNumber(10_000, 3_600_000, 60_000),
  SECURITY_GITHUB_REQUEST_TIMEOUT_MS: telegramNumber(500, 30_000, 10_000),
})

/**
 * Every environment key the API reads. This is the single source of truth for
 * the configuration contract (EP-01-043); `pnpm config:check` fails when the
 * committed contract and this list drift apart.
 */
export const CONFIG_ENV_KEYS: readonly string[] = Object.freeze([
  ...Object.keys(baseConfigSchema.shape),
  ...Object.keys(engineeringTelegramEnvSchema.shape),
  ...Object.keys(engineeringGithubEnvSchema.shape),
  ...Object.keys(securityGithubEnvSchema.shape),
])

const STRICT_BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=$/

function refineConfig(
  value: z.infer<typeof baseConfigSchema>,
  context: z.RefinementCtx,
  role: "api" | "worker",
): void {
  if (value.BACKEND_ENVIRONMENT && value.BACKEND_ENVIRONMENT !== value.HIVORR_ENV) {
    context.addIssue({
      code: "custom",
      path: ["BACKEND_ENVIRONMENT"],
      message: "BACKEND_ENVIRONMENT must match HIVORR_ENV",
    })
  }

  if (value.VFD_MODE === "live") {
    if (value.HIVORR_ENV !== "production") {
      context.addIssue({
        code: "custom",
        path: ["VFD_MODE"],
        message: "VFD live mode is permitted only in production",
      })
    }
    if (!value.VFD_CONSUMER_KEY || !value.VFD_CONSUMER_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["VFD_CONSUMER_KEY"],
        message: "VFD live mode requires a consumer key and secret",
      })
    }
  } else if (Boolean(value.VFD_CONSUMER_KEY) !== Boolean(value.VFD_CONSUMER_SECRET)) {
    context.addIssue({
      code: "custom",
      path: ["VFD_CONSUMER_KEY"],
      message: "VFD credentials are supplied as a key and secret pair",
    })
  }

  if (
    value.LOGISTICS_POD_CONFIRMATION_KEY &&
    !isStrictBase64Key32(value.LOGISTICS_POD_CONFIRMATION_KEY)
  ) {
    context.addIssue({
      code: "custom",
      path: ["LOGISTICS_POD_CONFIRMATION_KEY"],
      message: "LOGISTICS_POD_CONFIRMATION_KEY must be 32 bytes encoded as base64",
    })
  }

  if (value.HIVORR_ENV !== "staging" && value.HIVORR_ENV !== "production") return

  if (!value.BACKEND_ENVIRONMENT) {
    context.addIssue({
      code: "custom",
      path: ["BACKEND_ENVIRONMENT"],
      message: "BACKEND_ENVIRONMENT is required in staging and production",
    })
  }
  if (!value.SUPABASE_PROJECT_REF) {
    context.addIssue({
      code: "custom",
      path: ["SUPABASE_PROJECT_REF"],
      message: "SUPABASE_PROJECT_REF is required in staging and production",
    })
  }
  if (role === "api" && !value.DATABASE_URL) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "DATABASE_URL is required in staging and production",
    })
  }
  if (role === "worker" && !value.WORKER_DATABASE_URL) {
    context.addIssue({
      code: "custom",
      path: ["WORKER_DATABASE_URL"],
      message: "WORKER_DATABASE_URL is required for the worker in staging and production",
    })
  }
  if (
    role === "worker" &&
    value.DATABASE_URL &&
    value.WORKER_DATABASE_URL &&
    value.DATABASE_URL !== value.WORKER_DATABASE_URL
  ) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message:
        "worker DATABASE_URL must not use a different credential; use WORKER_DATABASE_URL only",
    })
  }
  if (!value.SESSION_ISSUER) {
    context.addIssue({
      code: "custom",
      path: ["SESSION_ISSUER"],
      message: "SESSION_ISSUER is required in staging and production",
    })
  }
  if (!value.MFA_ENCRYPTION_KEY) {
    context.addIssue({
      code: "custom",
      path: ["MFA_ENCRYPTION_KEY"],
      message: "MFA_ENCRYPTION_KEY is required in staging and production",
    })
  } else if (base64KeyLength(value.MFA_ENCRYPTION_KEY) !== 32) {
    context.addIssue({
      code: "custom",
      path: ["MFA_ENCRYPTION_KEY"],
      message: "MFA_ENCRYPTION_KEY must be 32 bytes encoded as base64",
    })
  }

  if (!value.PAYOUT_ENCRYPTION_KEY) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_ENCRYPTION_KEY"],
      message: "PAYOUT_ENCRYPTION_KEY is required in staging and production",
    })
  } else if (base64KeyLength(value.PAYOUT_ENCRYPTION_KEY) !== 32) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_ENCRYPTION_KEY"],
      message: "PAYOUT_ENCRYPTION_KEY must be 32 bytes encoded as base64",
    })
  }
  if (!value.PAYOUT_FINGERPRINT_KEY) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_FINGERPRINT_KEY"],
      message: "PAYOUT_FINGERPRINT_KEY is required in staging and production",
    })
  } else if (base64KeyLength(value.PAYOUT_FINGERPRINT_KEY) !== 32) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_FINGERPRINT_KEY"],
      message: "PAYOUT_FINGERPRINT_KEY must be 32 bytes encoded as base64",
    })
  }
  // Payout keys are a pair: the encryption key protects the account number and
  // the fingerprint key protects uniqueness. Supplying one without the other is
  // a configuration error, not a mode.
  if (Boolean(value.PAYOUT_ENCRYPTION_KEY) !== Boolean(value.PAYOUT_FINGERPRINT_KEY)) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_ENCRYPTION_KEY"],
      message: "Payout encryption and fingerprint keys are supplied as a pair",
    })
  }
  if (value.PAYOUT_ENCRYPTION_KEY && base64KeyLength(value.PAYOUT_ENCRYPTION_KEY) !== 32) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_ENCRYPTION_KEY"],
      message: "PAYOUT_ENCRYPTION_KEY must be 32 bytes encoded as base64",
    })
  }
  if (value.PAYOUT_FINGERPRINT_KEY && base64KeyLength(value.PAYOUT_FINGERPRINT_KEY) !== 32) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_FINGERPRINT_KEY"],
      message: "PAYOUT_FINGERPRINT_KEY must be 32 bytes encoded as base64",
    })
  }
  if (
    value.PAYOUT_ENCRYPTION_KEY &&
    value.PAYOUT_FINGERPRINT_KEY &&
    value.PAYOUT_ENCRYPTION_KEY === value.PAYOUT_FINGERPRINT_KEY
  ) {
    context.addIssue({
      code: "custom",
      path: ["PAYOUT_FINGERPRINT_KEY"],
      message: "The payout encryption and fingerprint keys must be different",
    })
  }

  if (role === "api" && !value.LOGISTICS_POD_CONFIRMATION_KEY) {
    context.addIssue({
      code: "custom",
      path: ["LOGISTICS_POD_CONFIRMATION_KEY"],
      message: "LOGISTICS_POD_CONFIRMATION_KEY is required in staging and production",
    })
  } else if (
    value.LOGISTICS_POD_CONFIRMATION_KEY &&
    !isStrictBase64Key32(value.LOGISTICS_POD_CONFIRMATION_KEY)
  ) {
    context.addIssue({
      code: "custom",
      path: ["LOGISTICS_POD_CONFIRMATION_KEY"],
      message: "LOGISTICS_POD_CONFIRMATION_KEY must be 32 bytes encoded as base64",
    })
  }
  if (
    value.LOGISTICS_POD_CONFIRMATION_KEY &&
    (value.LOGISTICS_POD_CONFIRMATION_KEY === value.MFA_ENCRYPTION_KEY ||
      value.LOGISTICS_POD_CONFIRMATION_KEY === value.PAYOUT_ENCRYPTION_KEY ||
      value.LOGISTICS_POD_CONFIRMATION_KEY === value.PAYOUT_FINGERPRINT_KEY)
  ) {
    context.addIssue({
      code: "custom",
      path: ["LOGISTICS_POD_CONFIRMATION_KEY"],
      message: "LOGISTICS_POD_CONFIRMATION_KEY must be distinct from other managed keys",
    })
  }
  // Production must verify the database certificate. Without the CA the driver
  // connects successfully and silently skips verification, which is worse than
  // failing to boot.
  if (value.HIVORR_ENV === "production" && !value.DATABASE_SSL_CA) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_SSL_CA"],
      message: "DATABASE_SSL_CA is required in production: the API must verify database TLS",
    })
  }
  // Production must not silently fall back to the in-memory capture adapter:
  // password resets and invitations would be dropped. Staging may keep the
  // documented copy-link fallback while mail is not configured.
  if (value.HIVORR_ENV === "production" && !value.ZEPTOMAIL_TOKEN) {
    context.addIssue({
      code: "custom",
      path: ["ZEPTOMAIL_TOKEN"],
      message:
        "ZEPTOMAIL_TOKEN is required in production: transactional email must not fall back to capture",
    })
  }
  if (value.HIVORR_ENV === "production" && !value.MAIL_FROM_ADDRESS) {
    context.addIssue({
      code: "custom",
      path: ["MAIL_FROM_ADDRESS"],
      message:
        "MAIL_FROM_ADDRESS is required in production: transactional email must not fall back to capture",
    })
  }
  if (
    value.WORKER_DATABASE_URL &&
    value.SUPABASE_PROJECT_REF &&
    !databaseUrlMatchesProjectRef(value.WORKER_DATABASE_URL, value.SUPABASE_PROJECT_REF)
  ) {
    context.addIssue({
      code: "custom",
      path: ["WORKER_DATABASE_URL"],
      message:
        "WORKER_DATABASE_URL does not belong to SUPABASE_PROJECT_REF; backend environments must not be mixed",
    })
  }
  if (
    value.DATABASE_URL &&
    value.SUPABASE_PROJECT_REF &&
    !databaseUrlMatchesProjectRef(value.DATABASE_URL, value.SUPABASE_PROJECT_REF)
  ) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message:
        "DATABASE_URL does not belong to SUPABASE_PROJECT_REF; backend environments must not be mixed",
    })
  }
}

const configSchema = baseConfigSchema.superRefine((value, context) =>
  refineConfig(value, context, "api"),
)
const workerConfigSchema = baseConfigSchema.superRefine((value, context) =>
  refineConfig(value, context, "worker"),
)

/**
 * A database URL must belong to the declared Supabase project. Supabase direct
 * connections use `db.<ref>.supabase.co`; pooler connections carry the project
 * reference in the username (for example `postgres.<ref>`).
 */
export function base64KeyLength(value: string): number {
  return Buffer.from(value, "base64").length
}

/** Strict 32-byte base64 validation shared by boot config and runtime crypto. */
export function isStrictBase64Key32(value: string): boolean {
  return STRICT_BASE64_32_BYTES.test(value) && Buffer.from(value, "base64").length === 32
}

export function databaseUrlMatchesProjectRef(databaseUrl: string, projectRef: string): boolean {
  try {
    const url = new URL(databaseUrl)
    const ref = projectRef.toLowerCase()
    const host = url.hostname.toLowerCase()
    const username = decodeURIComponent(url.username).toLowerCase()
    return host === `db.${ref}.supabase.co` || username.includes(ref)
  } catch {
    return false
  }
}

function disabledEngineeringTelegramConfig(): EngineeringTelegramConfig {
  return {
    token: undefined,
    chatId: undefined,
    enabled: false,
    pollIntervalMs: 60_000,
    requestTimeoutMs: 5_000,
    maxAttempts: 5,
    quietStartHour: 22,
    quietEndHour: 7,
    digestHour: 7,
  }
}

function hourInQuietWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false
  if (startHour < endHour) return hour >= startHour && hour < endHour
  return hour >= startHour || hour < endHour
}

export function parseEngineeringTelegramConfig(
  environment: NodeJS.ProcessEnv,
  role: "api" | "worker" = "api",
): EngineeringTelegramConfig {
  if (role !== "worker") return disabledEngineeringTelegramConfig()
  const parsed = engineeringTelegramEnvSchema.safeParse(environment)
  if (!parsed.success) return disabledEngineeringTelegramConfig()
  const value = parsed.data
  if (
    hourInQuietWindow(
      value.ENGINEERING_TELEGRAM_DIGEST_HOUR,
      value.ENGINEERING_TELEGRAM_QUIET_START_HOUR,
      value.ENGINEERING_TELEGRAM_QUIET_END_HOUR,
    )
  ) {
    return disabledEngineeringTelegramConfig()
  }
  const token = value.ENGINEERING_TELEGRAM_BOT_TOKEN
  const chatId = value.ENGINEERING_TELEGRAM_CHAT_ID
  const enabled = Boolean(token && chatId)
  return {
    token: enabled ? token : undefined,
    chatId: enabled ? chatId : undefined,
    enabled,
    pollIntervalMs: value.ENGINEERING_TELEGRAM_POLL_INTERVAL_MS,
    requestTimeoutMs: value.ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS,
    maxAttempts: value.ENGINEERING_TELEGRAM_MAX_ATTEMPTS,
    quietStartHour: value.ENGINEERING_TELEGRAM_QUIET_START_HOUR,
    quietEndHour: value.ENGINEERING_TELEGRAM_QUIET_END_HOUR,
    digestHour: value.ENGINEERING_TELEGRAM_DIGEST_HOUR,
  }
}

function disabledEngineeringGithubConfig(): EngineeringGithubConfig {
  return {
    repository: undefined,
    token: undefined,
    founderLogin: undefined,
    enabled: false,
    pollIntervalMs: 900_000,
    requestTimeoutMs: 10_000,
    runsLimit: 20,
  }
}

export function parseEngineeringGithubConfig(
  environment: NodeJS.ProcessEnv,
  role: "api" | "worker" = "api",
): EngineeringGithubConfig {
  if (role !== "worker") return disabledEngineeringGithubConfig()
  const parsed = engineeringGithubEnvSchema.safeParse(environment)
  if (!parsed.success) return disabledEngineeringGithubConfig()
  const value = parsed.data
  const repository = value.ENGINEERING_GITHUB_REPOSITORY?.trim()
  const token = value.ENGINEERING_GITHUB_TOKEN?.trim()
  const founderLogin = value.ENGINEERING_GITHUB_FOUNDER_LOGIN?.trim()
  const enabled = Boolean(repository && token && founderLogin)
  return {
    repository: enabled ? repository : undefined,
    token: enabled ? token : undefined,
    founderLogin: enabled ? founderLogin : undefined,
    enabled,
    pollIntervalMs: value.ENGINEERING_GITHUB_POLL_INTERVAL_MS,
    requestTimeoutMs: value.ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS,
    runsLimit: value.ENGINEERING_GITHUB_RUNS_LIMIT,
  }
}

function disabledSecurityGithubConfig(): SecurityGithubConfig {
  return {
    repository: undefined,
    token: undefined,
    enabled: false,
    pollIntervalMs: 60_000,
    requestTimeoutMs: 10_000,
  }
}

export function parseSecurityGithubConfig(
  environment: NodeJS.ProcessEnv,
  role: "api" | "worker" = "api",
): SecurityGithubConfig {
  if (role !== "worker") return disabledSecurityGithubConfig()
  const parsed = securityGithubEnvSchema.safeParse(environment)
  if (!parsed.success) return disabledSecurityGithubConfig()
  const value = parsed.data
  const repository = value.SECURITY_GITHUB_REPOSITORY?.trim()
  const token = value.SECURITY_GITHUB_TOKEN?.trim()
  const enabled = Boolean(repository && token)
  return {
    repository: enabled ? repository : undefined,
    token: enabled ? token : undefined,
    enabled,
    pollIntervalMs: value.SECURITY_GITHUB_POLL_INTERVAL_MS,
    requestTimeoutMs: value.SECURITY_GITHUB_REQUEST_TIMEOUT_MS,
  }
}

export const API_CONFIG = "HIVORR_API_CONFIG" as const

export interface WorkerConfig {
  /** Least-privilege worker role; required in staging/production, local fallback only in dev/test. */
  readonly databaseUrl: string | undefined
  readonly pollIntervalMs: number
  readonly batchSize: number
  readonly leaseMs: number
  readonly maxAttempts: number
  readonly retryBaseMs: number
  readonly healthPort: number
  readonly healthHost: string
  readonly workerId: string
}

export interface AuthAbuseConfig {
  readonly rateLimitWindowMs: number
  readonly identifierMax: number
  readonly ipMax: number
  readonly lockoutAttempts: number
  readonly lockoutMs: number
}

export interface MailConfig {
  /** ZeptoMail send-mail token. Delivery stays off while unset. */
  readonly token: string | undefined
  readonly apiUrl: string
  readonly fromAddress: string | undefined
  readonly fromName: string
  /** Public origin of the main portal, used to build invitation links. */
  readonly appOrigin: string | undefined
  /**
   * Domain of the official addresses Hivorr owns. A staff invitation may only
   * create an account on this domain; the personal address is delivery-only.
   */
  readonly staffEmailDomain: string
}

export interface VfdConfig {
  readonly mode: "test" | "live"
  readonly consumerKey: string | undefined
  readonly consumerSecret: string | undefined
  readonly tokenValidityMinutes: number
  readonly requestTimeoutMs: number
  readonly maxRetries: number
  readonly retryBaseMs: number
  /** Wallet account that funds a payout. Undefined refuses to send. */
  readonly sourceAccount: string | undefined
}

export interface PaystackConfig {
  readonly baseUrl: string
  readonly secretKeyTest: string | undefined
  readonly secretKeyLive: string | undefined
  readonly preferredBank: string
}

/** Mapbox geo provider. An undefined token means "not configured, fail closed". */
export interface MapboxConfig {
  readonly accessToken: string | undefined
  readonly baseUrl: string
  readonly requestTimeoutMs: number
  readonly maxRetries: number
}

/** Server-owned logistics dispatch numeric policy (EP-04-020). */
export interface DispatchConfig {
  readonly radiusMetres: number
  readonly offerTtlSeconds: number
}

export type PaymentProviderKey = "vfd" | "paystack"
export type PaymentMode = "test" | "live"

/**
 * Payout-account protection. The keys are required in staging and production
 * and are never logged, projected, or returned. The active-destination cap is
 * deliberately optional: while it is unset, binding is refused rather than a
 * number being invented.
 */
export interface PayoutConfig {
  readonly encryptionKey: string | undefined
  readonly encryptionKeyId: string
  readonly fingerprintKey: string | undefined
  readonly maxActiveAccounts: number | undefined
}

/** Private object storage. Undefined values mean "not configured". */
export interface StorageConfig {
  readonly accountId: string | undefined
  readonly accessKeyId: string | undefined
  readonly secretAccessKey: string | undefined
  readonly bucket: string | undefined
  readonly publicBucket?: string | undefined
  readonly publicMediaBaseUrl?: string | undefined
  readonly endpoint: string | undefined
}

/** Malware scanning. A missing host means "not configured". */
export interface ScannerConfig {
  readonly host: string | undefined
  readonly port: number
  readonly timeoutMs: number
  readonly leaseMs: number
  readonly maxAttempts: number
}

/** Scheduled reconciliation. A missing owner is recorded, never invented. */
export interface ReconciliationConfig {
  readonly enabled: boolean
  readonly intervalMs: number
  readonly windowMs: number
  readonly currency: string
  readonly ownerUserId: string | undefined
  readonly initialDelayMs: number
}

/** Proof-of-delivery confirmation-code keyed hash (EP-04-053, D-04-11). */
export interface PodConfirmationConfig {
  readonly key: string | undefined
  readonly keyId: string
}

/** Phase 3 founder Telegram alerting (EP-UPD-005). Unconfigured means disabled. */
export interface EngineeringTelegramConfig {
  readonly token: string | undefined
  readonly chatId: string | undefined
  readonly enabled: boolean
  readonly pollIntervalMs: number
  readonly requestTimeoutMs: number
  readonly maxAttempts: number
  readonly quietStartHour: number
  readonly quietEndHour: number
  readonly digestHour: number
}

/** Phase 4 read-only GitHub release evidence (EP-UPD-006). Unconfigured means disabled. */
export interface EngineeringGithubConfig {
  readonly repository: string | undefined
  readonly token: string | undefined
  readonly founderLogin: string | undefined
  readonly enabled: boolean
  readonly pollIntervalMs: number
  readonly requestTimeoutMs: number
  readonly runsLimit: number
}

/** Phase 7 least-privilege GitHub remediation issue integration. Unconfigured means disabled. */
export interface SecurityGithubConfig {
  readonly repository: string | undefined
  readonly token: string | undefined
  readonly enabled: boolean
  readonly pollIntervalMs: number
  readonly requestTimeoutMs: number
}

export interface ApiConfig {
  readonly environment: DeploymentEnvironment
  readonly backendEnvironment: DeploymentEnvironment
  readonly supabaseProjectRef: string | undefined
  readonly port: number
  readonly host: string
  readonly logLevel: (typeof logLevels)[number]
  readonly sessionIssuer: string
  readonly mfaEncryptionKey?: string
  /** Commit identity of the running artifact, when the deployment records it. */
  readonly releaseSha: string | null
  /** Release manifest digest of the running artifact, when recorded. */
  readonly releaseDigest: string | null
  readonly databaseUrl: string | undefined
  /** PEM root certificate for the database host, when supplied. */
  readonly databaseSslCa: string | undefined
  /** Sentry DSN for production error reporting. Undefined means capture-only. */
  readonly sentryDsn: string | undefined
  /** Shared secret the edge proxy must present for a forwarded host. */
  readonly edgeSharedSecret: string | undefined
  readonly corsAllowedOrigins: readonly string[]
  readonly trustProxy: boolean
  readonly mail: MailConfig
  readonly auth: AuthAbuseConfig
  readonly worker: WorkerConfig
  readonly vfd: VfdConfig
  readonly paystack: PaystackConfig
  readonly mapbox: MapboxConfig
  readonly dispatch: DispatchConfig
  readonly podConfirmation: PodConfirmationConfig
  readonly payout: PayoutConfig
  readonly storage: StorageConfig
  readonly scanner: ScannerConfig
  readonly reconciliation: ReconciliationConfig
  readonly engineeringTelegram: EngineeringTelegramConfig
  readonly engineeringGithub: EngineeringGithubConfig
  readonly securityGithub: SecurityGithubConfig
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ConfigurationError"
  }
}

/**
 * Parses configuration without ever including a supplied value in the error.
 * A missing or malformed secret must not be echoed to a log or an operator.
 */
export function parseConfig(
  environment: NodeJS.ProcessEnv,
  options: { readonly role?: "api" | "worker" } = {},
): ApiConfig {
  const schema = options.role === "worker" ? workerConfigSchema : configSchema
  const result = schema.safeParse(environment)
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".") || "config")
    throw new ConfigurationError(`Invalid API configuration: ${[...new Set(fields)].join(", ")}`)
  }

  const value = result.data
  const deployedEnvironment = value.HIVORR_ENV === "staging" || value.HIVORR_ENV === "production"
  return {
    environment: value.HIVORR_ENV,
    backendEnvironment: value.BACKEND_ENVIRONMENT ?? value.HIVORR_ENV,
    supabaseProjectRef: value.SUPABASE_PROJECT_REF,
    port: value.API_PORT,
    host: value.API_HOST,
    logLevel: value.LOG_LEVEL,
    sessionIssuer: value.SESSION_ISSUER ?? `hivorr-${value.HIVORR_ENV}`,
    mfaEncryptionKey: value.MFA_ENCRYPTION_KEY,
    releaseSha: value.RELEASE_SHA ?? null,
    releaseDigest: value.RELEASE_DIGEST ?? null,
    databaseUrl: value.DATABASE_URL,
    databaseSslCa: value.DATABASE_SSL_CA,
    sentryDsn: value.SENTRY_DSN,
    edgeSharedSecret: value.EDGE_SHARED_SECRET,
    corsAllowedOrigins: (value.CORS_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    trustProxy: value.TRUST_PROXY,
    mail: {
      token: value.ZEPTOMAIL_TOKEN,
      apiUrl: value.ZEPTOMAIL_API_URL,
      fromAddress: value.MAIL_FROM_ADDRESS,
      fromName: value.MAIL_FROM_NAME,
      appOrigin: value.PUBLIC_APP_ORIGIN,
      staffEmailDomain: value.STAFF_EMAIL_DOMAIN,
    },
    auth: {
      rateLimitWindowMs: value.AUTH_RATE_LIMIT_WINDOW_MS,
      identifierMax: value.AUTH_RATE_LIMIT_IDENTIFIER_MAX,
      ipMax: value.AUTH_RATE_LIMIT_IP_MAX,
      lockoutAttempts: value.AUTH_LOCKOUT_ATTEMPTS,
      lockoutMs: value.AUTH_LOCKOUT_MS,
    },
    worker: {
      databaseUrl:
        value.WORKER_DATABASE_URL ?? (deployedEnvironment ? undefined : value.DATABASE_URL),
      pollIntervalMs: value.WORKER_POLL_INTERVAL_MS,
      batchSize: value.WORKER_BATCH_SIZE,
      leaseMs: value.WORKER_LEASE_MS,
      maxAttempts: value.WORKER_MAX_ATTEMPTS,
      retryBaseMs: value.WORKER_RETRY_BASE_MS,
      healthPort: value.WORKER_HEALTH_PORT,
      healthHost: value.WORKER_HEALTH_HOST,
      workerId: value.WORKER_ID ?? `hivorr-worker-${value.HIVORR_ENV}-${hostname()}-${process.pid}`,
    },
    vfd: {
      mode: value.VFD_MODE,
      consumerKey: value.VFD_CONSUMER_KEY,
      consumerSecret: value.VFD_CONSUMER_SECRET,
      tokenValidityMinutes: value.VFD_TOKEN_VALIDITY_MINUTES,
      requestTimeoutMs: value.VFD_REQUEST_TIMEOUT_MS,
      maxRetries: value.VFD_MAX_RETRIES,
      retryBaseMs: value.VFD_RETRY_BASE_MS,
      sourceAccount: value.VFD_SOURCE_ACCOUNT,
    },
    paystack: {
      baseUrl: value.PAYSTACK_BASE_URL,
      secretKeyTest: value.PAYSTACK_SECRET_KEY_TEST,
      secretKeyLive: value.PAYSTACK_SECRET_KEY_LIVE,
      preferredBank: value.PAYSTACK_DVA_BANK,
    },
    mapbox: {
      accessToken: value.MAPBOX_ACCESS_TOKEN,
      baseUrl: value.MAPBOX_BASE_URL,
      requestTimeoutMs: value.MAPBOX_REQUEST_TIMEOUT_MS,
      maxRetries: value.MAPBOX_MAX_RETRIES,
    },
    dispatch: {
      radiusMetres: value.DISPATCH_RADIUS_METRES,
      offerTtlSeconds: value.DISPATCH_OFFER_TTL_SECONDS,
    },
    podConfirmation: {
      key: value.LOGISTICS_POD_CONFIRMATION_KEY,
      keyId: value.LOGISTICS_POD_CONFIRMATION_KEY_ID,
    },
    payout: {
      encryptionKey: value.PAYOUT_ENCRYPTION_KEY,
      encryptionKeyId: value.PAYOUT_ENCRYPTION_KEY_ID,
      fingerprintKey: value.PAYOUT_FINGERPRINT_KEY,
      maxActiveAccounts: value.PAYOUT_ACCOUNT_MAX_ACTIVE,
    },
    storage: {
      accountId: value.R2_ACCOUNT_ID,
      accessKeyId: value.R2_ACCESS_KEY_ID,
      secretAccessKey: value.R2_SECRET_ACCESS_KEY,
      bucket: value.R2_BUCKET_PRIVATE,
      publicBucket: value.R2_BUCKET_PUBLIC,
      publicMediaBaseUrl: value.R2_PUBLIC_MEDIA_BASE_URL,
      endpoint: value.R2_ACCOUNT_ID
        ? `https://${value.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
        : undefined,
    },
    scanner: {
      host: value.CLAMAV_HOST,
      port: value.CLAMAV_PORT,
      timeoutMs: value.CLAMAV_TIMEOUT_MS,
      leaseMs: value.EVIDENCE_SCAN_LEASE_MS,
      maxAttempts: value.EVIDENCE_SCAN_MAX_ATTEMPTS,
    },
    reconciliation: {
      enabled: value.RECONCILIATION_ENABLED,
      intervalMs: value.RECONCILIATION_INTERVAL_MS,
      windowMs: value.RECONCILIATION_WINDOW_MS,
      currency: value.RECONCILIATION_CURRENCY,
      ownerUserId: value.RECONCILIATION_OWNER_USER_ID,
      initialDelayMs: value.RECONCILIATION_INITIAL_DELAY_MS,
    },
    engineeringTelegram: parseEngineeringTelegramConfig(environment, options.role ?? "api"),
    engineeringGithub: parseEngineeringGithubConfig(environment, options.role ?? "api"),
    securityGithub: parseSecurityGithubConfig(environment, options.role ?? "api"),
  }
}

export function loadConfig(options: { readonly role?: "api" | "worker" } = {}): ApiConfig {
  return parseConfig(process.env, options)
}
