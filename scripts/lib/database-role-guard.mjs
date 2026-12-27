/**
 * Strict staging runtime database-role guard.
 *
 * `pg` merges a connection URL's query parameters over explicit Client/Pool
 * options, so a URL like `...?user=postgres` can authenticate as a different
 * role than the URL username. These guards therefore accept only a strict
 * `postgres://`/`postgresql://` URL with no query or fragment, on a Supabase
 * Session Pooler host, with the exact tenant-qualified username
 * `<expectedRole>.<SUPABASE_PROJECT_REF>`.
 *
 * Diagnostics never include the password, the raw URL or a decoded credential;
 * only a safe parsed host and role are returned for refusal output.
 */

const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"])
const ROLE_PATTERN = /^[a-z][a-z0-9_]*$/
const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/
const POOLER_HOST_PATTERN = /^[a-z0-9-]+\.pooler\.supabase\.com$/
const SAFE_ROLE_DIAGNOSTIC_PATTERN = /^[a-z0-9_.]{1,100}$/
const INVALID_PERCENT_ESCAPE = /%(?![0-9a-f]{2})/i

function decodePart(value) {
  try {
    return { ok: true, value: decodeURIComponent(value) }
  } catch {
    return { ok: false, value: null }
  }
}

/**
 * @param {string | undefined} raw
 * @param {{ expectedRole: string, expectedProjectRef: string | undefined }} options
 */
export function verifyDatabaseRoleConnection(raw, { expectedRole, expectedProjectRef }) {
  const issues = []
  const result = { ok: false, issues, host: null, role: null }

  if (typeof raw !== "string" || raw.length === 0) {
    issues.push("is missing")
    return result
  }
  if (/\s/.test(raw)) issues.push("must not contain whitespace")
  if (INVALID_PERCENT_ESCAPE.test(raw)) issues.push("contains an invalid percent escape")
  if (raw.includes("?") || raw.includes("#")) {
    issues.push("must not contain query parameters or a fragment")
  }
  if (issues.length > 0) return result

  let url
  try {
    url = new URL(raw)
  } catch {
    issues.push("is not a valid URL")
    return result
  }

  if (!POSTGRES_PROTOCOLS.has(url.protocol)) {
    issues.push("must use a postgres:// or postgresql:// scheme")
  }
  if (url.search || url.hash) {
    issues.push("must not contain query parameters or a fragment")
  }

  const roleNameValid = typeof expectedRole === "string" && ROLE_PATTERN.test(expectedRole)
  if (!roleNameValid) issues.push("the expected runtime role is not configured")
  const projectRef = typeof expectedProjectRef === "string" ? expectedProjectRef : ""
  const projectRefValid = PROJECT_REF_PATTERN.test(projectRef)
  if (!projectRefValid) {
    issues.push("SUPABASE_PROJECT_REF must be a 20-character lowercase project reference")
  }

  const username = decodePart(url.username)
  if (!username.ok) {
    issues.push("the username contains an invalid percent escape")
  } else if (roleNameValid && projectRefValid) {
    const expectedUsername = `${expectedRole}.${projectRef}`
    if (username.value !== expectedUsername) {
      issues.push(`the username must be exactly ${expectedUsername}`)
    }
    if (SAFE_ROLE_DIAGNOSTIC_PATTERN.test(username.value)) {
      result.role = username.value
    }
  }

  const hostname = url.hostname.toLowerCase()
  if (!POOLER_HOST_PATTERN.test(hostname)) {
    issues.push("the host must be a Supabase Session Pooler host (*.pooler.supabase.com)")
  } else {
    result.host = hostname
  }

  if (url.port && url.port !== "5432") {
    issues.push("the port must be 5432 when specified")
  }

  result.ok = issues.length === 0
  return result
}
