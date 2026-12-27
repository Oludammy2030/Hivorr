import { spawnSync } from "node:child_process"

import { describe, expect, it } from "vitest"

const password = "S3NT1NEL-WORKER-PW-DO-NOT-ECHO"
const projectRef = "hkswhaltyqfqkgswukfs"
const host = "aws-1-eu-west-3.pooler.supabase.com"

function run(value: string | undefined, expectedProjectRef: string | null = projectRef) {
  const env = { ...process.env }
  if (value === undefined) delete env.WORKER_DATABASE_URL
  else env.WORKER_DATABASE_URL = value
  if (expectedProjectRef === null) delete env.SUPABASE_PROJECT_REF
  else env.SUPABASE_PROJECT_REF = expectedProjectRef
  return spawnSync(process.execPath, ["scripts/verify-worker-database-role.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env,
  })
}

describe("staging worker database role guard", () => {
  it("accepts the exact tenant-qualified least-privilege worker login role on the session pooler", () => {
    for (const scheme of ["postgresql", "postgres"]) {
      const result = run(
        `${scheme}://hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres`,
      )
      expect(result.status).toBe(0)
      expect(result.stdout).toContain("verify-worker-role: OK")
      expect(result.stdout).toContain(`role=hivorr_worker_login.${projectRef}`)
      expect(result.stdout).toContain(`host=${host}`)
      expect(`${result.stdout}${result.stderr}`).not.toContain(password)
      expect(`${result.stdout}${result.stderr}`).not.toContain("postgresql://")
      expect(`${result.stdout}${result.stderr}`).not.toContain("postgres://")
    }
  })

  it("refuses non-worker, bare, wrong-project, wrong-host, query-override and malformed values without echoing secrets", () => {
    const prefix = "postgresql://"
    const cases: Array<[string | undefined, string]> = [
      [undefined, "missing"],
      [`${prefix}postgres.${projectRef}:${password}@${host}:5432/postgres`, "owner"],
      [`${prefix}hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`, "api"],
      [`${prefix}hivorr_worker_login:${password}@${host}:5432/postgres`, "bare-role"],
      [
        `${prefix}hivorr_worker_login.aaaaaaaaaaaaaaaaaaaa:${password}@${host}:5432/postgres`,
        "wrong-project-ref",
      ],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@evil.example.com:5432/postgres`,
        "non-pooler-host",
      ],
      [`http://hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres`, "http-scheme"],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres?user=postgres`,
        "query-user",
      ],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres?host=evil.example.com`,
        "query-host",
      ],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres?password=other`,
        "query-password",
      ],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres?sslmode=disable`,
        "query-sslmode",
      ],
      [
        `${prefix}hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres#fragment`,
        "fragment",
      ],
      [
        `${prefix}hivorr_worker_login.%0A.${projectRef}:${password}@${host}:5432/postgres`,
        "newline-role",
      ],
    ]
    for (const [value, label] of cases) {
      const result = run(value)
      expect(result.status, label).toBe(1)
      expect(result.stderr, label).toContain("verify-worker-role: REFUSED")
      expect(`${result.stdout}${result.stderr}`, label).not.toContain(password)
    }
  })

  it("refuses when the expected staging project reference is missing or invalid", () => {
    const value = `postgresql://hivorr_worker_login.${projectRef}:${password}@${host}:5432/postgres`
    const result = run(value, null)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("verify-worker-role: REFUSED")
    expect(result.stderr).toContain("SUPABASE_PROJECT_REF")
    expect(`${result.stdout}${result.stderr}`).not.toContain(password)
  })
})
