import { spawnSync } from "node:child_process"

import { describe, expect, it } from "vitest"

const password = "S3NT1NEL-API-PW-DO-NOT-ECHO"
const projectRef = "hkswhaltyqfqkgswukfs"
const host = "aws-1-eu-west-3.pooler.supabase.com"

function run(value: string | undefined, expectedProjectRef: string | null = projectRef) {
  const env = { ...process.env }
  if (value === undefined) delete env.DATABASE_URL
  else env.DATABASE_URL = value
  if (expectedProjectRef === null) delete env.SUPABASE_PROJECT_REF
  else env.SUPABASE_PROJECT_REF = expectedProjectRef
  return spawnSync(process.execPath, ["scripts/verify-api-database-role.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env,
  })
}

describe("staging API database role guard", () => {
  it("accepts the exact tenant-qualified constrained API login role on the session pooler", () => {
    for (const scheme of ["postgresql", "postgres"]) {
      const result = run(
        `${scheme}://hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`,
      )
      expect(result.status).toBe(0)
      expect(result.stdout).toContain("verify-api-role: OK")
      expect(result.stdout).toContain(`role=hivorr_api_login.${projectRef}`)
      expect(result.stdout).toContain(`host=${host}`)
      expect(`${result.stdout}${result.stderr}`).not.toContain(password)
      expect(`${result.stdout}${result.stderr}`).not.toContain("postgresql://")
      expect(`${result.stdout}${result.stderr}`).not.toContain("postgres://")
    }
  })

  it("refuses missing, non-API, bare, wrong-project, wrong-host, wrong-scheme and malformed values without echoing secrets", () => {
    const prefix = `postgresql://`
    const base = `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`
    const cases: Array<[string | undefined, string]> = [
      [undefined, "missing"],
      [`${prefix}postgres.${projectRef}:${password}@${host}:5432/postgres`, "owner"],
      [`${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres`, "worker"],
      [`${prefix}hivorr_api:${password}@${host}:5432/postgres`, "group-role"],
      [`${prefix}hivorr_api_login:${password}@${host}:5432/postgres`, "bare-role"],
      [
        `${prefix}hivorr_api_login.aaaaaaaaaaaaaaaaaaaa:${password}@${host}:5432/postgres`,
        "wrong-project-ref",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@evil.example.com:5432/postgres`,
        "non-pooler-host",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@db.${projectRef}.supabase.co:5432/postgres`,
        "direct-host-not-pooler",
      ],
      [`http://hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`, "http-scheme"],
      [`${prefix}hivorr_api_login.${projectRef}:${password}@${host}:6543/postgres`, "wrong-port"],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?user=postgres`,
        "query-user",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?user=postgres.${projectRef}`,
        "query-tenant-user",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?host=evil.example.com`,
        "query-host",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?password=other`,
        "query-password",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?sslmode=disable`,
        "query-sslmode",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres?ssl=false`,
        "query-ssl",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres#fragment`,
        "fragment",
      ],
      [
        `${prefix}hivorr_api_login.%FF.${projectRef}:${password}@${host}:5432/postgres`,
        "invalid-utf8",
      ],
      [
        `${prefix}hivorr_api_login.%0A.${projectRef}:${password}@${host}:5432/postgres`,
        "newline-role",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres\n`,
        "trailing-newline",
      ],
      [
        `${prefix}hivorr_api_login.${projectRef}:bad%ZZpw@${host}:5432/postgres`,
        "invalid-percent-escape",
      ],
    ]
    for (const [value, label] of cases) {
      const result = run(value)
      expect(result.status, label).toBe(1)
      expect(result.stderr, label).toContain("verify-api-role: REFUSED")
      expect(`${result.stdout}${result.stderr}`, label).not.toContain(password)
      expect(`${result.stdout}${result.stderr}`, label).not.toContain(base)
    }
  })

  it("refuses when the expected staging project reference is missing or invalid", () => {
    const value = `postgresql://hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`
    for (const expected of [null, "short", "HKSWHALTYQFQKGSWUKFS", "hkswhaltyqfqkgswukf-"]) {
      const result = run(value, expected)
      expect(result.status).toBe(1)
      expect(result.stderr).toContain("verify-api-role: REFUSED")
      expect(result.stderr).toContain("SUPABASE_PROJECT_REF")
      expect(`${result.stdout}${result.stderr}`).not.toContain(password)
    }
  })
})
