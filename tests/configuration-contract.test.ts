import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { CONFIG_ENV_KEYS, ConfigurationError, parseConfig } from "../server/src/config"
import {
  parseEnvTemplate,
  verifyConfigurationContract,
} from "../scripts/lib/configuration-contract.mjs"

function readJson(relative: string): unknown {
  return JSON.parse(readFileSync(new URL(`../${relative}`, import.meta.url), "utf8"))
}

interface ContractKey {
  name: string
  source: string
  classification: string
  requiredIn: string[]
}

interface ConfigurationContract {
  keys: ContractKey[]
}

const contract = readJson("config/configuration-contract.json") as ConfigurationContract
const environments = readJson("config/environments.json")
const envExample = readFileSync(new URL("../.env.example", import.meta.url), "utf8")

const validStaging = {
  HIVORR_ENV: "staging",
  BACKEND_ENVIRONMENT: "staging",
  SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
  DATABASE_URL: "postgresql://postgres:fake@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
  SESSION_ISSUER: "hivorr-staging",
  MFA_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  PAYOUT_ENCRYPTION_KEY: "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=",
  PAYOUT_FINGERPRINT_KEY: "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC=",
  LOGISTICS_POD_CONFIRMATION_KEY: "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD=",
} as Record<string, string>

function keysOf(source: string) {
  return contract.keys.filter((entry) => entry.source === source).map((entry) => entry.name)
}

describe("configuration contract", () => {
  it("declares every key the API schema reads, and no other", () => {
    expect([...keysOf("config")].sort()).toEqual([...CONFIG_ENV_KEYS].sort())
  })

  it("passes the committed contract against the template and topology", () => {
    const result = verifyConfigurationContract({
      contract,
      envExample,
      environments,
      clientSource: readFileSync(new URL("../src/app/api-client.ts", import.meta.url), "utf8"),
    })
    expect(result.issues).toEqual([])
    expect(result.ok).toBe(true)
  })

  it("records the Mapbox geo keys with the token optional and server-only", () => {
    const byName = new Map(contract.keys.map((entry) => [entry.name, entry]))
    expect(byName.get("MAPBOX_ACCESS_TOKEN")).toMatchObject({
      source: "config",
      classification: "secret",
      requiredIn: [],
    })
    for (const name of ["MAPBOX_BASE_URL", "MAPBOX_REQUEST_TIMEOUT_MS", "MAPBOX_MAX_RETRIES"]) {
      expect(byName.get(name)).toMatchObject({
        source: "config",
        classification: "public",
        requiredIn: [],
      })
    }
    expect(byName.get("MAPBOX_BASE_URL")?.description).toContain("https://api.mapbox.com")
    expect(byName.get("MAPBOX_REQUEST_TIMEOUT_MS")?.description).toContain("500-30000")
    expect(byName.get("MAPBOX_MAX_RETRIES")?.description).toContain("0-3")
  })

  it("records the read-only GitHub release-evidence keys with the token optional and server-only", () => {
    const byName = new Map(contract.keys.map((entry) => [entry.name, entry]))
    expect(byName.get("ENGINEERING_GITHUB_TOKEN")).toMatchObject({
      source: "config",
      classification: "secret",
      requiredIn: [],
    })
    for (const name of [
      "ENGINEERING_GITHUB_REPOSITORY",
      "ENGINEERING_GITHUB_FOUNDER_LOGIN",
      "ENGINEERING_GITHUB_POLL_INTERVAL_MS",
      "ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS",
      "ENGINEERING_GITHUB_RUNS_LIMIT",
    ]) {
      expect(byName.get(name)).toMatchObject({
        source: "config",
        classification: "public",
        requiredIn: [],
      })
    }
    expect(parseEnvTemplate(envExample).get("ENGINEERING_GITHUB_TOKEN")).toBe("")
    const clientSources = [
      readFileSync(new URL("../src/app/api-client.ts", import.meta.url), "utf8"),
      readFileSync(new URL("../apps/control/src/api.ts", import.meta.url), "utf8"),
    ].join("\n")
    expect(clientSources).not.toContain("ENGINEERING_GITHUB_TOKEN")
  })

  it("leaves every secret placeholder empty", () => {
    const template = parseEnvTemplate(envExample)
    for (const entry of contract.keys) {
      if (entry.classification === "secret" && template.has(entry.name)) {
        expect(template.get(entry.name)).toBe("")
      }
    }
  })

  it("requires transactional email settings in production but not staging", () => {
    const byName = new Map(contract.keys.map((entry) => [entry.name, entry]))
    expect(byName.get("ZEPTOMAIL_TOKEN")).toMatchObject({
      source: "config",
      classification: "secret",
      requiredIn: ["production"],
    })
    expect(byName.get("MAIL_FROM_ADDRESS")).toMatchObject({
      source: "config",
      classification: "public",
      requiredIn: ["production"],
    })
    const production = (
      environments as {
        environments: { production: { requiredSecrets: string[] } }
      }
    ).environments.production
    expect(production.requiredSecrets).toContain("ZEPTOMAIL_TOKEN")
    expect(() => parseConfig(validStaging)).not.toThrow()
  })

  it("starts up with a complete staging configuration", () => {
    expect(() => parseConfig(validStaging)).not.toThrow()
  })

  it("fails startup when a staging secret is missing", () => {
    for (const name of [
      "DATABASE_URL",
      "MFA_ENCRYPTION_KEY",
      "PAYOUT_ENCRYPTION_KEY",
      "PAYOUT_FINGERPRINT_KEY",
      "LOGISTICS_POD_CONFIRMATION_KEY",
    ]) {
      const incomplete = { ...validStaging }
      delete incomplete[name]
      expect(() => parseConfig(incomplete)).toThrow(ConfigurationError)
      try {
        parseConfig(incomplete)
      } catch (error) {
        expect(String(error)).toContain(name)
        expect(String(error)).not.toContain(validStaging.DATABASE_URL)
      }
    }
  })

  it("rejects drift in the contract fixtures", () => {
    expect(
      verifyConfigurationContract({
        contract,
        envExample: envExample.replace(/^API_PORT=.*$/m, ""),
        environments,
      }).issues,
    ).toContain("API_PORT: missing from .env.example")

    expect(
      verifyConfigurationContract({
        contract,
        envExample: envExample.replace(/^MFA_ENCRYPTION_KEY=.*$/m, "MFA_ENCRYPTION_KEY=not-empty"),
        environments,
      }).issues,
    ).toContain("MFA_ENCRYPTION_KEY: a secret placeholder must be empty in .env.example")

    expect(
      verifyConfigurationContract({
        contract,
        envExample,
        environments,
        clientSource: "const key = 'DATABASE_URL'",
      }).issues,
    ).toContain("DATABASE_URL: a secret name appears in client source")

    expect(
      verifyConfigurationContract({
        contract,
        envExample,
        environments: {
          environments: { staging: { requiredSecrets: ["UNKNOWN_KEY"] } },
        },
      }).issues,
    ).toContain("staging.requiredSecrets references UNKNOWN_KEY, which is absent from the contract")
  })
})
