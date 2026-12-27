import { spawnSync } from "node:child_process"

import { describe, expect, it } from "vitest"

const password = "S3NT1NEL-API-PW-DO-NOT-ECHO"

function run(value: string | undefined) {
  const env = { ...process.env }
  if (value === undefined) delete env.DATABASE_URL
  else env.DATABASE_URL = value
  return spawnSync(process.execPath, ["scripts/verify-api-database-role.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env,
  })
}

describe("staging API database role guard", () => {
  it("accepts the constrained API login role on the session pooler", () => {
    const result = run(
      `postgresql://hivorr_api_login.hkswhaltyqfqkgswukfs:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(result.status).toBe(0)
    expect(result.stdout).toContain("verify-api-role: OK")
    expect(result.stdout).toContain("hivorr_api_login.hkswhaltyqfqkgswukfs")
    expect(`${result.stdout}${result.stderr}`).not.toContain(password)
    expect(`${result.stdout}${result.stderr}`).not.toContain("postgres")
  })

  it("refuses a missing URL and non-API roles without echoing secrets", () => {
    for (const [value, label] of [
      [undefined, "missing"],
      [
        `postgresql://postgres.hkswhaltyqfqkgswukfs:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
        "owner",
      ],
      [
        `postgresql://hivorr_worker_login.hkswhaltyqfqkgswukfs:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
        "worker",
      ],
      [
        `postgresql://hivorr_api:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
        "group-role",
      ],
    ] as const) {
      const result = run(value)
      expect(result.status, label).toBe(1)
      expect(result.stderr).toContain("verify-api-role: REFUSED")
      expect(`${result.stdout}${result.stderr}`).not.toContain(password)
    }
  })
})
