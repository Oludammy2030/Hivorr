import { describe, expect, it } from "vitest"

import { ConfigurationError, databaseUrlMatchesProjectRef, parseConfig } from "../server/src/config"

const MFA_KEY = `${"A".repeat(43)}=`
const PAYOUT_KEY = `${"B".repeat(43)}=`
const PAYOUT_FINGERPRINT_KEY = `${"C".repeat(43)}=`
const POD_CONFIRMATION_KEY = `${"D".repeat(43)}=`

describe("API configuration", () => {
  it("parses a test environment with development defaults", () => {
    const config = parseConfig({ HIVORR_ENV: "test" })
    expect(config.environment).toBe("test")
    expect(config.port).toBe(3000)
    expect(config.host).toBe("0.0.0.0")
    expect(config.sessionIssuer).toBe("hivorr-test")
    expect(config.databaseUrl).toBeUndefined()
    expect(config.releaseSha).toBeNull()
    expect(config.releaseDigest).toBeNull()
    expect(config.auth).toEqual({
      rateLimitWindowMs: 60_000,
      identifierMax: 10,
      ipMax: 30,
      lockoutAttempts: 5,
      lockoutMs: 15 * 60 * 1_000,
    })
  })

  it("records the release identity when injected", () => {
    const releaseSha = "a".repeat(40)
    const releaseDigest = `sha256:${"b".repeat(64)}`
    const config = parseConfig({
      HIVORR_ENV: "test",
      RELEASE_SHA: releaseSha,
      RELEASE_DIGEST: releaseDigest,
    })
    expect(config.releaseSha).toBe(releaseSha)
    expect(config.releaseDigest).toBe(releaseDigest)
  })

  it("rejects a malformed release identity", () => {
    expect(() => parseConfig({ HIVORR_ENV: "test", RELEASE_SHA: "not-a-sha" })).toThrow(
      ConfigurationError,
    )
    expect(() =>
      parseConfig({
        HIVORR_ENV: "test",
        RELEASE_DIGEST: "sha256:short",
      }),
    ).toThrow(ConfigurationError)
  })

  it("requires a database and issuer in staging and production", () => {
    expect(() => parseConfig({ HIVORR_ENV: "staging" })).toThrow(ConfigurationError)
    try {
      parseConfig({ HIVORR_ENV: "production" })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError)
      expect(String(error)).toContain("DATABASE_URL")
      expect(String(error)).toContain("SESSION_ISSUER")
      expect(String(error)).toContain("MFA_ENCRYPTION_KEY")
    }
  })

  it("rejects an MFA key that is not 32 bytes", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "staging",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
        MFA_ENCRYPTION_KEY: Buffer.from("too-short").toString("base64"),
        PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
        PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(ConfigurationError)
  })

  it("accepts an explicit production configuration", () => {
    const config = parseConfig({
      HIVORR_ENV: "production",
      BACKEND_ENVIRONMENT: "production",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      DATABASE_SSL_CA: "-----BEGIN CERTIFICATE-----fake-----END CERTIFICATE-----",
      SESSION_ISSUER: "hivorr-production",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      ZEPTOMAIL_TOKEN: "send-mail-token",
      MAIL_FROM_ADDRESS: "no-reply@mail.hivorr.com",
      API_PORT: "8080",
      CORS_ALLOWED_ORIGINS: "https://hivorr.com, https://control.hivorr.com",
    })
    expect(config.port).toBe(8080)
    expect(config.backendEnvironment).toBe("production")
    expect(config.supabaseProjectRef).toBe("abcdefghijklmnopqrst")
    expect(config.corsAllowedOrigins).toEqual(["https://hivorr.com", "https://control.hivorr.com"])
  })

  it("refuses a production configuration without transactional email settings", () => {
    const base = {
      HIVORR_ENV: "production",
      BACKEND_ENVIRONMENT: "production",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      DATABASE_SSL_CA: "-----BEGIN CERTIFICATE-----fake-----END CERTIFICATE-----",
      SESSION_ISSUER: "hivorr-production",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
    }
    expect(() => parseConfig(base)).toThrow(/ZEPTOMAIL_TOKEN/)
    expect(() => parseConfig(base)).toThrow(/MAIL_FROM_ADDRESS/)
    expect(() =>
      parseConfig({
        ...base,
        ZEPTOMAIL_TOKEN: "send-mail-token",
        MAIL_FROM_ADDRESS: "no-reply@mail.hivorr.com",
      }),
    ).not.toThrow()
  })

  it("refuses a production configuration without a database CA", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "production",
        BACKEND_ENVIRONMENT: "production",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-production",
        MFA_ENCRYPTION_KEY: MFA_KEY,
        PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
        PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(/DATABASE_SSL_CA/)
  })

  it("still allows staging without a database CA", () => {
    const config = parseConfig({
      HIVORR_ENV: "staging",
      BACKEND_ENVIRONMENT: "staging",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      SESSION_ISSUER: "hivorr-staging",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
    })
    expect(config.databaseSslCa).toBeUndefined()
  })

  it("rejects a backend environment that does not match the deployment", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "production",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
      }),
    ).toThrow(ConfigurationError)
  })

  it("rejects a database URL that belongs to another project", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "staging",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.zyxwvutsrqponmlkjihg.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
      }),
    ).toThrow(ConfigurationError)
  })

  it("never echoes a supplied value in a configuration error", () => {
    const secret = "postgres://user:super-secret@db.example/hivorr"
    try {
      parseConfig({ HIVORR_ENV: "staging", DATABASE_URL: secret })
    } catch (error) {
      expect(String(error)).not.toContain("super-secret")
    }
  })

  it("matches direct and pooler database URLs to their project reference", () => {
    expect(
      databaseUrlMatchesProjectRef(
        "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        "abcdefghijklmnopqrst",
      ),
    ).toBe(true)
    expect(
      databaseUrlMatchesProjectRef(
        "postgresql://postgres.abcdefghijklmnopqrst:fake@aws-0-eu-west-1.pooler.supabase.com:6543/postgres",
        "abcdefghijklmnopqrst",
      ),
    ).toBe(true)
    expect(
      databaseUrlMatchesProjectRef(
        "postgresql://postgres:fake@db.zyxwvutsrqponmlkjihg.supabase.co:5432/postgres",
        "abcdefghijklmnopqrst",
      ),
    ).toBe(false)
  })

  it("provides safe worker defaults and falls back to the API database URL", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      DATABASE_URL: "postgresql://postgres:fake@127.0.0.1:54322/postgres",
    })
    expect(config.worker.databaseUrl).toBe(config.databaseUrl)
    expect(config.worker.batchSize).toBe(20)
    expect(config.worker.maxAttempts).toBe(5)
    expect(config.worker.leaseMs).toBe(60_000)
    expect(config.worker.retryBaseMs).toBe(5_000)
    expect(config.worker.pollIntervalMs).toBe(1_000)
    expect(config.worker.healthPort).toBe(3001)
    expect(config.worker.workerId).toContain("hivorr-worker-test-")
  })

  it("uses a dedicated worker URL and rejects one from another project", () => {
    const workerUrl =
      "postgresql://postgres.abcdefghijklmnopqrst:fake@aws-0-eu-west-1.pooler.supabase.com:6543/postgres"
    const config = parseConfig({
      HIVORR_ENV: "staging",
      BACKEND_ENVIRONMENT: "staging",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      WORKER_DATABASE_URL: workerUrl,
      SESSION_ISSUER: "hivorr-staging",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
    })
    expect(config.worker.databaseUrl).toBe(workerUrl)

    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "staging",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        WORKER_DATABASE_URL:
          "postgresql://postgres:fake@db.zyxwvutsrqponmlkjihg.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
        MFA_ENCRYPTION_KEY: MFA_KEY,
        PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
        PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(ConfigurationError)
  })

  it("requires WORKER_DATABASE_URL for the staging worker and rejects an API credential on the worker", () => {
    const apiUrl = "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres"
    const workerUrl =
      "postgresql://hivorr_worker_login.abcdefghijklmnopqrst:fake@aws-0-eu-west-1.pooler.supabase.com:5432/postgres"
    const base = {
      HIVORR_ENV: "staging",
      BACKEND_ENVIRONMENT: "staging",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      SESSION_ISSUER: "hivorr-staging",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
    }

    expect(() => parseConfig({ ...base, DATABASE_URL: apiUrl }, { role: "worker" })).toThrow(
      "WORKER_DATABASE_URL",
    )
    const workerOnly = parseConfig(
      { ...base, DATABASE_URL: undefined, WORKER_DATABASE_URL: workerUrl },
      { role: "worker" },
    )
    expect(workerOnly.worker.databaseUrl).toBe(workerUrl)
    expect(workerOnly.databaseUrl).toBeUndefined()
    const sameWorkerCredential = parseConfig(
      { ...base, DATABASE_URL: workerUrl, WORKER_DATABASE_URL: workerUrl },
      { role: "worker" },
    )
    expect(sameWorkerCredential.worker.databaseUrl).toBe(workerUrl)
    expect(() =>
      parseConfig(
        { ...base, DATABASE_URL: apiUrl, WORKER_DATABASE_URL: workerUrl },
        { role: "worker" },
      ),
    ).toThrow(ConfigurationError)
  })
})

describe("Mapbox configuration", () => {
  it("defaults to the public Mapbox origin with bounded timeout and retries and no token", () => {
    const config = parseConfig({ HIVORR_ENV: "test" })
    expect(config.mapbox).toEqual({
      accessToken: undefined,
      baseUrl: "https://api.mapbox.com",
      requestTimeoutMs: 5_000,
      maxRetries: 1,
    })
  })

  it("treats an empty or blank Mapbox token placeholder as unset", () => {
    for (const MAPBOX_ACCESS_TOKEN of ["", "   "]) {
      expect(
        parseConfig({ HIVORR_ENV: "test", MAPBOX_ACCESS_TOKEN }).mapbox.accessToken,
      ).toBeUndefined()
    }
  })

  it("accepts the entry-record ranges and an injected token", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      MAPBOX_ACCESS_TOKEN: "mapbox-fake-token-for-tests",
      MAPBOX_BASE_URL: "https://geo.example.test",
      MAPBOX_REQUEST_TIMEOUT_MS: "30000",
      MAPBOX_MAX_RETRIES: "3",
    })
    expect(config.mapbox).toEqual({
      accessToken: "mapbox-fake-token-for-tests",
      baseUrl: "https://geo.example.test",
      requestTimeoutMs: 30_000,
      maxRetries: 3,
    })
    expect(
      parseConfig({
        HIVORR_ENV: "test",
        MAPBOX_REQUEST_TIMEOUT_MS: "500",
        MAPBOX_MAX_RETRIES: "0",
      }).mapbox,
    ).toMatchObject({ requestTimeoutMs: 500, maxRetries: 0 })
  })

  it("rejects non-https base URLs and out-of-range timeout or retry values without echoing a token", () => {
    const token = "mapbox-fake-secret-never-echo"
    for (const bad of [
      { MAPBOX_BASE_URL: "http://api.mapbox.com" },
      { MAPBOX_BASE_URL: "api.mapbox.com" },
      { MAPBOX_REQUEST_TIMEOUT_MS: "499" },
      { MAPBOX_REQUEST_TIMEOUT_MS: "30001" },
      { MAPBOX_REQUEST_TIMEOUT_MS: "1.5" },
      { MAPBOX_MAX_RETRIES: "-1" },
      { MAPBOX_MAX_RETRIES: "4" },
    ]) {
      try {
        parseConfig({ HIVORR_ENV: "test", MAPBOX_ACCESS_TOKEN: token, ...bad })
        throw new Error("expected configuration failure")
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigurationError)
        expect(String(error)).not.toContain(token)
      }
    }
  })
})

describe("VFD configuration", () => {
  it("defaults to test mode with a bounded token lifetime", () => {
    const config = parseConfig({ HIVORR_ENV: "test" })
    expect(config.vfd).toEqual({
      mode: "test",
      consumerKey: undefined,
      consumerSecret: undefined,
      tokenValidityMinutes: 30,
      requestTimeoutMs: 5_000,
      maxRetries: 2,
      retryBaseMs: 250,
      sourceAccount: undefined,
    })
  })

  it("accepts a ten-digit source wallet account", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      VFD_SOURCE_ACCOUNT: "1000000001",
    })
    expect(config.vfd.sourceAccount).toBe("1000000001")

    expect(() => parseConfig({ HIVORR_ENV: "test", VFD_SOURCE_ACCOUNT: "123" })).toThrow(
      ConfigurationError,
    )
  })

  it("treats an empty source account placeholder as unset", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      VFD_SOURCE_ACCOUNT: "",
    })
    expect(config.vfd.sourceAccount).toBeUndefined()
  })

  it("refuses live mode outside production", () => {
    try {
      parseConfig({
        HIVORR_ENV: "staging",
        VFD_MODE: "live",
        VFD_CONSUMER_KEY: "key",
        VFD_CONSUMER_SECRET: "secret",
      })
      throw new Error("expected a configuration failure")
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError)
      expect(String(error)).toContain("VFD_MODE")
    }
  })

  it("requires a key and secret pair", () => {
    try {
      parseConfig({ HIVORR_ENV: "test", VFD_CONSUMER_KEY: "key" })
      throw new Error("expected a configuration failure")
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError)
      expect(String(error)).toContain("VFD_CONSUMER_KEY")
    }
  })

  it("never accepts a non-expiring validity", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "test",
        VFD_TOKEN_VALIDITY_MINUTES: "-1",
      }),
    ).toThrow(ConfigurationError)
  })
})

describe("payout configuration", () => {
  it("leaves payout protection unset outside staging and production", () => {
    const config = parseConfig({ HIVORR_ENV: "test" })
    expect(config.payout).toEqual({
      encryptionKey: undefined,
      encryptionKeyId: "v1",
      fingerprintKey: undefined,
      maxActiveAccounts: undefined,
    })
  })

  it("refuses a payout key that is not 32 bytes", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "staging",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
        MFA_ENCRYPTION_KEY: MFA_KEY,
        PAYOUT_ENCRYPTION_KEY: "not-base64-32-bytes",
        PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(/PAYOUT_ENCRYPTION_KEY/)
  })

  it("refuses to reuse one key for encryption and fingerprinting", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "staging",
        BACKEND_ENVIRONMENT: "staging",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        SESSION_ISSUER: "hivorr-staging",
        MFA_ENCRYPTION_KEY: MFA_KEY,
        PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
        PAYOUT_FINGERPRINT_KEY: PAYOUT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(/PAYOUT_FINGERPRINT_KEY/)
  })

  it("refuses a partial payout key pair", () => {
    expect(() =>
      parseConfig({
        HIVORR_ENV: "production",
        BACKEND_ENVIRONMENT: "production",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DATABASE_URL:
          "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
        DATABASE_SSL_CA: "-----BEGIN CERTIFICATE-----fake-----END CERTIFICATE-----",
        SESSION_ISSUER: "hivorr-production",
        MFA_ENCRYPTION_KEY: MFA_KEY,
        PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
        LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
      }),
    ).toThrow(/PAYOUT_FINGERPRINT_KEY/)
  })

  it("treats an empty destination cap as unset", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      PAYOUT_ACCOUNT_MAX_ACTIVE: "",
    })
    expect(config.payout.maxActiveAccounts).toBeUndefined()
  })

  it("refuses a POD confirmation key that is missing, malformed or reused", () => {
    const base = {
      HIVORR_ENV: "staging",
      BACKEND_ENVIRONMENT: "staging",
      SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
      DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      SESSION_ISSUER: "hivorr-staging",
      MFA_ENCRYPTION_KEY: MFA_KEY,
      PAYOUT_ENCRYPTION_KEY: PAYOUT_KEY,
      PAYOUT_FINGERPRINT_KEY: PAYOUT_FINGERPRINT_KEY,
      LOGISTICS_POD_CONFIRMATION_KEY: POD_CONFIRMATION_KEY,
    }
    expect(() => parseConfig({ ...base, LOGISTICS_POD_CONFIRMATION_KEY: undefined })).toThrow(
      /LOGISTICS_POD_CONFIRMATION_KEY/,
    )
    expect(() =>
      parseConfig({ ...base, LOGISTICS_POD_CONFIRMATION_KEY: "not-base64-32-bytes" }),
    ).toThrow(/LOGISTICS_POD_CONFIRMATION_KEY/)
    expect(() =>
      parseConfig({ ...base, LOGISTICS_POD_CONFIRMATION_KEY: PAYOUT_FINGERPRINT_KEY }),
    ).toThrow(/LOGISTICS_POD_CONFIRMATION_KEY/)
    expect(() => parseConfig({ ...base, LOGISTICS_POD_CONFIRMATION_KEY: "D".repeat(43) })).toThrow(
      /LOGISTICS_POD_CONFIRMATION_KEY/,
    )
    const worker = parseConfig(
      {
        ...base,
        DATABASE_URL: undefined,
        LOGISTICS_POD_CONFIRMATION_KEY: undefined,
        WORKER_DATABASE_URL:
          "postgresql://hivorr_worker_login.abcdefghijklmnopqrst:fake@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
      },
      { role: "worker" },
    )
    expect(worker.podConfirmation.key).toBeUndefined()
    expect(parseConfig(base).podConfirmation.key).toBe(POD_CONFIRMATION_KEY)
  })

  it("accepts a configured destination cap", () => {
    const config = parseConfig({
      HIVORR_ENV: "test",
      PAYOUT_ACCOUNT_MAX_ACTIVE: "3",
    })
    expect(config.payout.maxActiveAccounts).toBe(3)
  })

  it("keeps engineering Telegram disabled by default and isolates optional configuration from core boot", () => {
    const token = "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi"
    const disabled = parseConfig({ HIVORR_ENV: "test" })
    expect(disabled.engineeringTelegram).toEqual({
      token: undefined,
      chatId: undefined,
      enabled: false,
      pollIntervalMs: 60_000,
      requestTimeoutMs: 5_000,
      maxAttempts: 5,
      quietStartHour: 22,
      quietEndHour: 7,
      digestHour: 7,
    })

    const apiWithSecrets = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
      },
      { role: "api" },
    )
    expect(apiWithSecrets.engineeringTelegram).toEqual(disabled.engineeringTelegram)

    const enabled = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
        ENGINEERING_TELEGRAM_DIGEST_HOUR: "8",
      },
      { role: "worker" },
    )
    expect(enabled.engineeringTelegram).toMatchObject({
      enabled: true,
      chatId: "-1001234567890",
      digestHour: 8,
    })

    const blankTuning = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
        ENGINEERING_TELEGRAM_POLL_INTERVAL_MS: "",
        ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS: " ",
        ENGINEERING_TELEGRAM_MAX_ATTEMPTS: "",
        ENGINEERING_TELEGRAM_QUIET_START_HOUR: "",
        ENGINEERING_TELEGRAM_QUIET_END_HOUR: " ",
        ENGINEERING_TELEGRAM_DIGEST_HOUR: "",
      },
      { role: "worker" },
    )
    expect(blankTuning.engineeringTelegram).toMatchObject({
      enabled: true,
      pollIntervalMs: 60_000,
      requestTimeoutMs: 5_000,
      maxAttempts: 5,
      quietStartHour: 22,
      quietEndHour: 7,
      digestHour: 7,
    })

    const invalidEnvironments: readonly Record<string, string>[] = [
      { ENGINEERING_TELEGRAM_BOT_TOKEN: token },
      { ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890" },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: "malformed token/with?chars",
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
      },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "invalid chat id",
      },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
        ENGINEERING_TELEGRAM_QUIET_START_HOUR: "24",
      },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
        ENGINEERING_TELEGRAM_POLL_INTERVAL_MS: "500",
      },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: token,
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
        ENGINEERING_TELEGRAM_DIGEST_HOUR: "23",
      },
      {
        ENGINEERING_TELEGRAM_BOT_TOKEN: "   ",
        ENGINEERING_TELEGRAM_CHAT_ID: "-1001234567890",
      },
    ]
    for (const telegramEnv of invalidEnvironments) {
      const config = parseConfig({ HIVORR_ENV: "test", ...telegramEnv }, { role: "worker" })
      expect(config.engineeringTelegram).toEqual(disabled.engineeringTelegram)
      expect(config.engineeringTelegram.token).toBeUndefined()
      expect(config.engineeringTelegram.chatId).toBeUndefined()
    }
  })

  it("keeps GitHub release evidence disabled by default and isolates worker-only configuration", () => {
    const token = "readonly-github-token-for-tests-1234567890"
    const disabled = parseConfig({ HIVORR_ENV: "test" })
    expect(disabled.engineeringGithub).toEqual({
      repository: undefined,
      token: undefined,
      founderLogin: undefined,
      enabled: false,
      pollIntervalMs: 900_000,
      requestTimeoutMs: 10_000,
      runsLimit: 20,
    })

    const apiWithSecrets = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      { role: "api" },
    )
    expect(apiWithSecrets.engineeringGithub).toEqual(disabled.engineeringGithub)
    expect(JSON.stringify(apiWithSecrets)).not.toContain(token)

    const enabled = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
        ENGINEERING_GITHUB_POLL_INTERVAL_MS: "120000",
        ENGINEERING_GITHUB_RUNS_LIMIT: "10",
      },
      { role: "worker" },
    )
    expect(enabled.engineeringGithub).toMatchObject({
      enabled: true,
      repository: "Oludammy2030/Hivorr",
      founderLogin: "Oludammy2030",
      pollIntervalMs: 120_000,
      runsLimit: 10,
    })
    expect(enabled.engineeringGithub.requestTimeoutMs).toBe(10_000)
    expect(JSON.stringify(enabled)).toContain(token)

    const blankTuning = parseConfig(
      {
        HIVORR_ENV: "test",
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
        ENGINEERING_GITHUB_POLL_INTERVAL_MS: "",
        ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS: " ",
        ENGINEERING_GITHUB_RUNS_LIMIT: "",
      },
      { role: "worker" },
    )
    expect(blankTuning.engineeringGithub).toMatchObject({
      enabled: true,
      pollIntervalMs: 900_000,
      requestTimeoutMs: 10_000,
      runsLimit: 20,
    })

    const incompleteEnvironments: readonly Record<string, string>[] = [
      { ENGINEERING_GITHUB_TOKEN: token },
      { ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr" },
      { ENGINEERING_GITHUB_TOKEN: token, ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030" },
      {
        ENGINEERING_GITHUB_REPOSITORY: "not a repository",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "../..",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/..",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr.",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: "bad token with spaces",
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "bad login!",
      },
      {
        ENGINEERING_GITHUB_REPOSITORY: "Oludammy2030/Hivorr",
        ENGINEERING_GITHUB_TOKEN: token,
        ENGINEERING_GITHUB_FOUNDER_LOGIN: "Oludammy2030",
        ENGINEERING_GITHUB_RUNS_LIMIT: "51",
      },
    ]
    for (const githubEnv of incompleteEnvironments) {
      const config = parseConfig({ HIVORR_ENV: "test", ...githubEnv }, { role: "worker" })
      expect(config.engineeringGithub).toEqual(disabled.engineeringGithub)
      expect(config.engineeringGithub.token).toBeUndefined()
    }
  })
})
