import type { ApiConfig } from "../../server/src/config"

/**
 * Boot-time configuration for the database-backed integration tests.
 *
 * `AppModule` builds the VFD, Paystack and object-storage clients from
 * `config.vfd`, `config.paystack` and `config.storage` while the dependency
 * graph is created, so a hand-written `ApiConfig` must carry those sections even
 * when a test never moves money or stores a file.
 *
 * Storage is deliberately unconfigured here: the API must boot without R2 keys
 * and refuse evidence upload with `503`, which is the behaviour under test.
 *
 * The values are obviously fake and never leave the process. No real key,
 * account or secret is used here.
 */
export const testProviderConfig: Pick<
  ApiConfig,
  "vfd" | "paystack" | "payout" | "storage" | "mapbox" | "dispatch" | "podConfirmation"
> = {
  vfd: {
    mode: "test",
    consumerKey: "test-consumer-key",
    consumerSecret: "test-consumer-secret",
    tokenValidityMinutes: 30,
    requestTimeoutMs: 1_000,
    maxRetries: 0,
    retryBaseMs: 10,
    sourceAccount: "0123456789",
  },
  paystack: {
    baseUrl: "https://api.paystack.test",
    secretKeyTest: "sk_test_integration_only",
    secretKeyLive: "sk_live_integration_only",
    preferredBank: "titan-paystack",
  },
  payout: {
    encryptionKey: Buffer.alloc(32, 3).toString("base64"),
    encryptionKeyId: "integration-key-1",
    fingerprintKey: "integration-fingerprint-key",
    maxActiveAccounts: 3,
  },
  storage: {
    accountId: undefined,
    accessKeyId: undefined,
    secretAccessKey: undefined,
    bucket: undefined,
    endpoint: undefined,
  },
  mapbox: {
    accessToken: undefined,
    baseUrl: "https://api.mapbox.test",
    requestTimeoutMs: 1_000,
    maxRetries: 0,
  },
  dispatch: {
    radiusMetres: 5_000,
    offerTtlSeconds: 60,
  },
  podConfirmation: {
    key: undefined,
    keyId: "v1",
  },
}
