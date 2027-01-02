/**
 * Paystack key/mode deployment policy (G4-009 EP-02-044 P-2).
 *
 * Pure evaluator: receives environment/key values only in memory, never logs
 * them, and reports only booleans and deployment identities. Production must
 * never carry the test key; an active live mode must have a live key present on
 * both API and worker (the deploy workflow stages the same secret to both).
 * Staging must never carry the live key.
 */
export function evaluatePaystackKeyPreflight(env = {}) {
  const issues = []
  const environment = env.HIVORR_ENV
  const provider = env.ACTIVE_PROVIDER ?? "paystack"
  const mode = env.ACTIVE_MODE ?? "test"
  const testKey = String(env.PAYSTACK_SECRET_KEY_TEST ?? "").trim()
  const liveKey = String(env.PAYSTACK_SECRET_KEY_LIVE ?? "").trim()

  if (environment !== "staging" && environment !== "production") {
    issues.push("HIVORR_ENV must be staging or production")
  }
  if (provider !== "paystack" && provider !== "vfd") {
    issues.push("ACTIVE_PROVIDER must be paystack or vfd")
  }
  if (mode !== "test" && mode !== "live") {
    issues.push("ACTIVE_MODE must be test or live")
  }
  if (testKey && !testKey.startsWith("sk_test_")) {
    issues.push("PAYSTACK_SECRET_KEY_TEST must be a Paystack test key (sk_test_)")
  }
  if (liveKey && !liveKey.startsWith("sk_live_")) {
    issues.push("PAYSTACK_SECRET_KEY_LIVE must be a Paystack live key (sk_live_)")
  }
  if (environment === "production" && testKey) {
    issues.push("PAYSTACK_SECRET_KEY_TEST is forbidden in production")
  }
  if (environment === "production" && provider === "paystack" && mode === "live" && !liveKey) {
    issues.push(
      "active Paystack live mode requires PAYSTACK_SECRET_KEY_LIVE in production on both API and worker",
    )
  }
  // In production, paying/test mode remains fail-closed with no test key; a live
  // key may be staged on both apps before the founder switches the provider
  // mode, so its presence while mode is still test is allowed.
  if (environment === "staging" && liveKey) {
    issues.push("PAYSTACK_SECRET_KEY_LIVE is forbidden in staging")
  }
  if (environment === "staging" && mode === "live") {
    issues.push("active live mode is forbidden in staging")
  }

  return {
    ok: issues.length === 0,
    environment,
    provider,
    mode,
    keys: { testConfigured: Boolean(testKey), liveConfigured: Boolean(liveKey) },
    issues,
  }
}
