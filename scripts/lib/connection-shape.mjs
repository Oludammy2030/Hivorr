/**
 * Reports the *shape* of a connection string so that a refusal can be acted on.
 *
 * This module is diagnostics only. It never decides whether a deployment is
 * acceptable — `lib/backend-target-policy.mjs` does that, and keeps doing it with
 * the strict parser, because a guard that guesses is not a guard. The purpose
 * here is to answer one question that a strict refusal cannot: what does the
 * driver think this string is?
 *
 * The driver matters because `pg` and the WHATWG URL parser do not agree. Before
 * parsing, `pg-connection-string` rewrites the value:
 *
 *     if (/ |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(str)) {
 *       str = encodeURI(str).replace(/%25(\d\d)/g, '%$1')
 *     }
 *     result = new URL(str, 'postgres://base')
 *
 * So a space or an invalid percent escape that makes `new URL` throw is repaired
 * first, and a value with no scheme is read as a database name on host `base`
 * rather than rejected. Reproducing that ladder is what separates "the secret is
 * wrong" from "the guard is stricter than the runtime".
 *
 * Nothing secret is ever returned: no password, no query string, no path, no
 * database name. A value without a scheme is reported as such and its content is
 * never echoed, because in that case `pg` treats the entire value as the database
 * name.
 */

const SCHEME_AND_AUTHORITY = /^[a-z][a-z0-9+.-]*:\/\//i
const NEEDS_DRIVER_REPAIR = / |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i
const INVALID_PERCENT_ESCAPE = /%(?![0-9a-f]{2})/i

/** The value the driver actually parses, after `pg-connection-string`'s repair. */
function asDriverSeesIt(value) {
  if (!NEEDS_DRIVER_REPAIR.test(value)) return value
  try {
    return encodeURI(value).replace(/%25(\d\d)/g, "%$1")
  } catch {
    // A lone surrogate makes encodeURI throw. Report on the raw value instead.
    return value
  }
}

/** Decoding can throw on a lone `%`: that is itself a reportable finding. */
function decodeOutcome(value) {
  try {
    return { decoded: decodeURIComponent(value), ok: true }
  } catch {
    return { decoded: value, ok: false }
  }
}

/**
 * @param {string | undefined} raw
 * @returns {{
 *   length: number,
 *   claimsUrl: boolean,
 *   whitespace: boolean,
 *   invalidPercentEscape: boolean,
 *   strictParse: "accepted" | "rejected",
 *   form: "url" | "unparseable" | "not-a-connection-string",
 *   host: string | null,
 *   port: string | null,
 *   role: string | null,
 *   finding: string | null,
 * }}
 */
export function describeConnectionShape(raw) {
  const value = typeof raw === "string" ? raw : ""

  const shape = {
    length: value.length,
    claimsUrl: SCHEME_AND_AUTHORITY.test(value.trimStart()),
    whitespace: /\s/.test(value),
    invalidPercentEscape: INVALID_PERCENT_ESCAPE.test(value),
    strictParse: "rejected",
    form: "not-a-connection-string",
    host: null,
    port: null,
    role: null,
    finding: null,
  }

  let strict = null
  try {
    strict = new URL(value)
    shape.strictParse = "accepted"
  } catch {
    // expected for the shapes this module exists to describe
  }

  if (strict) {
    const role = decodeOutcome(strict.username)
    shape.form = "url"
    shape.host = strict.hostname || null
    shape.port = strict.port || "5432"
    shape.role = role.decoded || null
    if (strict.username && !role.ok) {
      shape.finding =
        "the role contains a percent escape that is not valid UTF-8, so the policy cannot decode it and refuses; the host and role above are undecoded"
    }
    return shape
  }

  // The strict parser refused. Report what the driver would do with the same
  // value, because that is what decides whether the credential works at all.
  let driven = null
  try {
    driven = new URL(asDriverSeesIt(value), "postgres://base")
  } catch {
    // fall through to the finding below
  }

  if (!shape.claimsUrl) {
    shape.finding =
      "no scheme: the driver reads the whole value as a database name on host base, so it is not a connection string"
    return shape
  }

  if (!driven || driven.hostname === "base" || !driven.hostname) {
    shape.form = "unparseable"
    shape.finding = "the driver cannot parse this value either"
    return shape
  }

  shape.form = "url"
  shape.host = decodeOutcome(driven.hostname).decoded
  shape.port = driven.port || "5432"
  shape.role = decodeOutcome(driven.username).decoded || null
  shape.finding =
    "the driver accepts this value but the strict WHATWG parser rejects it, so the guard is stricter than the runtime"
  return shape
}
