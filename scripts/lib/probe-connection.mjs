/**
 * Builds an explicit `pg` Client configuration for the G4-001 runtime probe.
 *
 * The probe must not pass `connectionString` to `pg`: `pg-connection-string`
 * copies URL query parameters into the parsed config and those values override
 * explicit Client options, including `ssl` and `user`. Requiring a strict URL
 * with no query/fragment and passing explicit connection fields keeps the
 * probe's TLS certificate verification and target role non-overridable.
 */

const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"])
const INVALID_PERCENT_ESCAPE = /%(?![0-9a-f]{2})/i

function decodePart(value, label) {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error(`probe database URL has an invalid percent escape in ${label}`)
  }
}

/**
 * @param {string | undefined} raw
 * @param {{ databaseSslCa?: string }} [options]
 */
export function buildProbeClientConfig(raw, { databaseSslCa } = {}) {
  if (typeof raw !== "string" || raw.length === 0) {
    throw new Error("probe database URL is required")
  }
  if (/\s/.test(raw)) {
    throw new Error("probe database URL must not contain whitespace")
  }
  if (INVALID_PERCENT_ESCAPE.test(raw)) {
    throw new Error("probe database URL contains an invalid percent escape")
  }
  if (raw.includes("?") || raw.includes("#")) {
    throw new Error("probe database URL must not contain query parameters or a fragment")
  }

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error("probe database URL is not a valid URL")
  }
  if (!POSTGRES_PROTOCOLS.has(url.protocol)) {
    throw new Error("probe database URL must use a postgres:// or postgresql:// scheme")
  }
  if (url.search || url.hash) {
    throw new Error("probe database URL must not contain query parameters or a fragment")
  }

  const user = decodePart(url.username, "username")
  if (!user) throw new Error("probe database URL must include a username")
  const password = decodePart(url.password, "password")
  const database = decodePart(url.pathname.replace(/^\//, ""), "database name")
  const port = Number(url.port || "5432")
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("probe database URL has an invalid port")
  }

  const ca = typeof databaseSslCa === "string" ? databaseSslCa.replace(/\\n/g, "\n") : undefined
  return {
    config: {
      host: url.hostname,
      port,
      user,
      password,
      ...(database ? { database } : {}),
      ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      connectionTimeoutMillis: 15_000,
      application_name: "hivorr-g4-001-rls-probe",
    },
    provenance: {
      caSource: ca ? "DATABASE_SSL_CA" : "system",
    },
  }
}

/**
 * Derive the probe's TLS evidence from the effective client configuration and
 * the connected socket rather than a literal.
 *
 * A Supabase Session Pooler terminates client TLS and connects to Postgres
 * internally, so `pg_stat_ssl` describes the pooler-to-Postgres link and can
 * report `ssl=false` even when the probe connection itself is TLS-verified.
 * Both observed states are recorded. Certificate verification is true only
 * when the effective `ConnectionParameters.ssl.rejectUnauthorized` is true,
 * the connected socket is an authorized TLS stream, and its protocol is TLS.
 */
export function evaluateProbeTls({ effectiveSsl, stream, backendSsl } = {}) {
  const verificationConfigured =
    Boolean(effectiveSsl) &&
    typeof effectiveSsl === "object" &&
    effectiveSsl.rejectUnauthorized === true
  const cipher = stream && typeof stream.getCipher === "function" ? stream.getCipher() : null
  const client = {
    encrypted: stream?.encrypted === true,
    authorized: stream?.authorized === true,
    protocol: stream && typeof stream.getProtocol === "function" ? stream.getProtocol() : null,
    cipher: cipher?.name ?? null,
    cipherVersion: cipher?.version ?? null,
  }
  const backend = {
    ssl: backendSsl?.ssl === true,
    version: backendSsl?.version ?? null,
    cipher: backendSsl?.cipher ?? null,
    bits: backendSsl?.bits ?? null,
  }
  const certificateVerification =
    verificationConfigured &&
    client.encrypted &&
    client.authorized &&
    typeof client.protocol === "string" &&
    client.protocol.startsWith("TLS")
  return {
    certificateVerification,
    verificationConfigured,
    observed: { client, backend },
  }
}
