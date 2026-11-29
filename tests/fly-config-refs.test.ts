import { readFileSync, readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

/**
 * The Fly configs must agree with the committed environment manifests.
 *
 * A transposed character in `SUPABASE_PROJECT_REF` does not fail at boot with a
 * useful message: the API refuses `DATABASE_URL` as belonging to another project,
 * which points at the credential rather than at the config. That cost an evening
 * once, so the values are compared here instead of by eye.
 */
const root = fileURLToPath(new URL("../", import.meta.url))

function readJson<T>(relative: string): T {
  return JSON.parse(
    readFileSync(new URL(relative, `file://${root.replace(/\\/g, "/")}`), "utf8"),
  ) as T
}

interface Environments {
  environments: Record<string, { supabaseProjectRef: string }>
}

interface BackendProjects {
  staging: { projectRef: string }
  production: { projectRef: string }
}

const environments = readJson<Environments>("config/environments.json")
const backendProjects = readJson<BackendProjects>("config/backend-projects.json")

/** `fly.staging.api.toml` → staging / api */
const flyConfigs = readdirSync(root)
  .map((name) => /^fly\.(staging|production)\.([a-z]+)\.toml$/.exec(name))
  .filter((match): match is RegExpExecArray => match !== null)
  .map((match) => ({ file: match[0], environment: match[1], role: match[2] }))

function refIn(file: string): string | undefined {
  const contents = readFileSync(new URL(file, `file://${root.replace(/\\/g, "/")}`), "utf8")
  return /^\s*SUPABASE_PROJECT_REF\s*=\s*"([^"]+)"\s*$/m.exec(contents)?.[1]
}

/** The roles that connect to Postgres. The engine has no database. */
const DATABASE_ROLES = new Set(["api", "worker"])

describe("Fly configuration references", () => {
  it("finds at least the staging and production configs", () => {
    expect(flyConfigs.length).toBeGreaterThanOrEqual(2)
  })

  it("keeps the two manifests in agreement", () => {
    for (const [name, environment] of Object.entries(environments.environments)) {
      const manifest = backendProjects[name as "staging" | "production"]
      if (!manifest) continue
      expect(environment.supabaseProjectRef).toBe(manifest.projectRef)
    }
  })

  it("points every database-facing Fly config at its own environment's project", () => {
    const checked = flyConfigs.filter((config) => DATABASE_ROLES.has(config.role))
    expect(checked.length).toBeGreaterThanOrEqual(2)

    for (const config of checked) {
      const expected = environments.environments[config.environment]?.supabaseProjectRef
      expect(expected, `${config.environment} is not in environments.json`).toBeTruthy()
      expect(refIn(config.file), `${config.file} SUPABASE_PROJECT_REF`).toBe(expected)
    }
  })

  it("names every Fly app for its own environment", () => {
    for (const config of flyConfigs) {
      const contents = readFileSync(
        new URL(config.file, `file://${root.replace(/\\/g, "/")}`),
        "utf8",
      )
      const app = /^app\s*=\s*"([^"]+)"/m.exec(contents)?.[1]
      expect(app?.startsWith(`hivorr-${config.environment}-`), `${config.file} app name`).toBe(true)
    }
  })
})
