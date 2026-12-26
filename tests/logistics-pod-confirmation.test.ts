import { describe, expect, it } from "vitest"

import {
  PodConfirmationConfigurationError,
  assertPodConfirmationKey,
  derivePodConfirmationCode,
  hashPodConfirmationCode,
  podConfirmationCodeFingerprint,
  verifyPodConfirmationCode,
} from "../server/src/modules/logistics/pod-confirmation"

const KEY = `${"D".repeat(43)}=`
const OTHER_KEY = `${"E".repeat(43)}=`
const DELIVERY_ID = "01900000-0000-7000-8000-00000000e201"
const OTHER_DELIVERY_ID = "01900000-0000-7000-8000-00000000e202"

describe("logistics proof-of-delivery confirmation cryptography", () => {
  it("derives deterministic 6-digit codes per delivery with leading zeros preserved", () => {
    const code = derivePodConfirmationCode(KEY, DELIVERY_ID)
    expect(code).toMatch(/^\d{6}$/)
    expect(derivePodConfirmationCode(KEY, DELIVERY_ID)).toBe(code)
    expect(derivePodConfirmationCode(KEY, OTHER_DELIVERY_ID)).not.toBe(code)
    expect(derivePodConfirmationCode(OTHER_KEY, DELIVERY_ID)).not.toBe(code)
  })

  it("stores only a keyed hash bound to the delivery and verifies in constant time", () => {
    const code = derivePodConfirmationCode(KEY, DELIVERY_ID)
    const hash = hashPodConfirmationCode(KEY, DELIVERY_ID, code)
    expect(hash).toMatch(/^[a-f0-9]{64}$/)
    expect(hash).not.toContain(code)
    expect(verifyPodConfirmationCode(KEY, DELIVERY_ID, code, hash)).toBe(true)
    expect(verifyPodConfirmationCode(KEY, DELIVERY_ID, "000000", hash)).toBe(false)
    expect(verifyPodConfirmationCode(KEY, OTHER_DELIVERY_ID, code, hash)).toBe(false)
    expect(verifyPodConfirmationCode(OTHER_KEY, DELIVERY_ID, code, hash)).toBe(false)
    expect(verifyPodConfirmationCode(KEY, DELIVERY_ID, "12345", hash)).toBe(false)
    expect(verifyPodConfirmationCode(KEY, DELIVERY_ID, "abcdef", hash)).toBe(false)
    expect(verifyPodConfirmationCode(KEY, DELIVERY_ID, code, "not-a-hash")).toBe(false)
  })

  it("keys the idempotency fingerprint so the low-entropy code cannot be brute-forced from a plain hash", () => {
    const code = derivePodConfirmationCode(KEY, DELIVERY_ID)
    const fingerprint = podConfirmationCodeFingerprint(KEY, DELIVERY_ID, code)
    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(fingerprint).not.toContain(code)
    expect(podConfirmationCodeFingerprint(KEY, DELIVERY_ID, code)).toBe(fingerprint)
    expect(podConfirmationCodeFingerprint(KEY, DELIVERY_ID, "000000")).not.toBe(fingerprint)
    expect(podConfirmationCodeFingerprint(OTHER_KEY, DELIVERY_ID, code)).not.toBe(fingerprint)
  })

  it("fails closed when the dedicated key is missing or malformed", () => {
    for (const bad of [undefined, "", "not-base64", `${"D".repeat(42)}=`, `${"D".repeat(44)}`]) {
      expect(() => derivePodConfirmationCode(bad, DELIVERY_ID)).toThrow(
        PodConfirmationConfigurationError,
      )
      expect(() => assertPodConfirmationKey(bad)).toThrow(PodConfirmationConfigurationError)
    }
    expect(() => assertPodConfirmationKey(KEY)).not.toThrow()
  })
})
