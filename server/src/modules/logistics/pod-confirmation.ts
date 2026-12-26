import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * Proof-of-delivery confirmation-code cryptography (EP-04-053, D-04-11).
 *
 * D-04-11 requires a server-generated single-use 6-digit code stored only as a
 * keyed hash, shown only to the recipient account and never returned to the
 * rider API. To support the recipient-only view without storing plaintext or
 * reversible ciphertext, the code is derived with HMAC-SHA256 under the
 * dedicated POD key from the delivery id (domain-separated, versioned), while
 * the database stores only a separate keyed hash of the code bound to the same
 * delivery id. The key never leaves the server runtime and is never logged.
 */
export const POD_CONFIRMATION_CODE_PATTERN = /^\d{6}$/
export const POD_CONFIRMATION_HASH_PATTERN = /^[a-f0-9]{64}$/
const STRICT_BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=$/
const CODE_DOMAIN = "hivorr:logistics:pod-confirmation:code:v1\0"
const HASH_DOMAIN = "hivorr:logistics:pod-confirmation:hash:v1\0"
const FINGERPRINT_DOMAIN = "hivorr:logistics:pod-confirmation:idempotency:v1\0"
const CODE_SPACE = 1_000_000
const REJECTION_LIMIT = Math.floor(0x1_0000_0000 / CODE_SPACE) * CODE_SPACE

export class PodConfirmationConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PodConfirmationConfigurationError"
  }
}

function decodeKey(keyBase64: string | undefined): Buffer {
  if (!keyBase64 || !STRICT_BASE64_32_BYTES.test(keyBase64)) {
    throw new PodConfirmationConfigurationError(
      "The proof-of-delivery confirmation key is not configured.",
    )
  }
  const key = Buffer.from(keyBase64, "base64")
  if (key.length !== 32) {
    throw new PodConfirmationConfigurationError(
      "The proof-of-delivery confirmation key is not configured.",
    )
  }
  return key
}

function hmac(key: Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest()
}

/** Validates the configured key without exposing it. */
export function assertPodConfirmationKey(keyBase64: string | undefined): void {
  decodeKey(keyBase64)
}

/** Deterministic keyed 6-digit code for one delivery; leading zeros preserved. */
export function derivePodConfirmationCode(
  keyBase64: string | undefined,
  deliveryId: string,
): string {
  const digest = hmac(decodeKey(keyBase64), `${CODE_DOMAIN}${deliveryId}`)
  for (let offset = 0; offset <= 28; offset += 4) {
    const value = digest.readUInt32BE(offset)
    if (value < REJECTION_LIMIT) {
      return String(value % CODE_SPACE).padStart(6, "0")
    }
  }
  return String(digest.readUInt32BE(0) % CODE_SPACE).padStart(6, "0")
}

/** Keyed hash bound to the delivery id; the only code-derived value stored. */
export function hashPodConfirmationCode(
  keyBase64: string | undefined,
  deliveryId: string,
  code: string,
): string {
  if (!POD_CONFIRMATION_CODE_PATTERN.test(code)) {
    throw new PodConfirmationConfigurationError("The confirmation code is malformed.")
  }
  return hmac(decodeKey(keyBase64), `${HASH_DOMAIN}${deliveryId}\0${code}`).toString("hex")
}

/** Constant-time verification against the stored keyed hash. */
export function verifyPodConfirmationCode(
  keyBase64: string | undefined,
  deliveryId: string,
  code: string,
  expectedHash: string,
): boolean {
  if (
    !POD_CONFIRMATION_CODE_PATTERN.test(code) ||
    !POD_CONFIRMATION_HASH_PATTERN.test(expectedHash)
  ) {
    return false
  }
  const actual = Buffer.from(hashPodConfirmationCode(keyBase64, deliveryId, code), "hex")
  const expected = Buffer.from(expectedHash, "hex")
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/**
 * Keyed fingerprint of the low-entropy code for the idempotency request hash,
 * so a plain SHA-256 over the request body cannot be brute-forced offline.
 */
export function podConfirmationCodeFingerprint(
  keyBase64: string | undefined,
  deliveryId: string,
  code: string,
): string {
  return hmac(decodeKey(keyBase64), `${FINGERPRINT_DOMAIN}${deliveryId}\0${code}`).toString("hex")
}
