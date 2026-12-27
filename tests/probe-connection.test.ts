import { Client } from "pg"
import { describe, expect, it } from "vitest"

import { buildProbeClientConfig, evaluateProbeTls } from "../scripts/lib/probe-connection.mjs"

const password = "S3NT1NEL-PROBE-PW-DO-NOT-ECHO"
const projectRef = "hkswhaltyqfqkgswukfs"
const host = "aws-1-eu-west-3.pooler.supabase.com"
const base = `postgresql://hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`

describe("G4-001 probe client configuration", () => {
  it("builds an explicit TLS-verifying config without a connectionString", () => {
    const ca = "-----BEGIN CERTIFICATE-----\npublic-test-ca\n-----END CERTIFICATE-----"
    const { config, provenance } = buildProbeClientConfig(base, { databaseSslCa: ca })
    expect(provenance).toEqual({ caSource: "DATABASE_SSL_CA" })
    expect(config).not.toHaveProperty("connectionString")
    expect(config).toMatchObject({
      host,
      port: 5432,
      user: `hivorr_api_login.${projectRef}`,
      password,
      database: "postgres",
      application_name: "hivorr-g4-001-rls-probe",
      ssl: { rejectUnauthorized: true, ca },
    })

    const client = new Client(config)
    expect(client.connectionParameters.user).toBe(`hivorr_api_login.${projectRef}`)
    expect(client.connectionParameters.host).toBe(host)
    expect(client.connectionParameters.ssl.rejectUnauthorized).toBe(true)
    expect(client.connectionParameters.ssl.ca).toBe(ca)
  })

  it("uses the system trust store when no CA is supplied", () => {
    const { config, provenance } = buildProbeClientConfig(base)
    expect(provenance).toEqual({ caSource: "system" })
    expect(config.ssl).toEqual({ rejectUnauthorized: true })
  })

  it("refuses query parameters and fragments that could override role or TLS config", () => {
    for (const suffix of [
      "?user=postgres",
      "?host=evil.example.com",
      "?password=other",
      "?ssl=false",
      "?sslmode=disable",
      "?sslmode=no-verify",
      "?sslrootcert=/tmp/other-ca.pem",
      "#fragment",
    ]) {
      expect(() => buildProbeClientConfig(`${base}${suffix}`)).toThrow(
        /query parameters or a fragment/,
      )
    }
  })

  it("refuses missing, wrong-scheme, whitespace, invalid-percent and malformed values", () => {
    for (const value of [
      undefined,
      "",
      `http://hivorr_api_login.${projectRef}:${password}@${host}:5432/postgres`,
      `${base}\n`,
      `${base.replace(password, "bad%ZZpw")}`,
      "not-a-url",
    ]) {
      expect(() => buildProbeClientConfig(value)).toThrow()
    }
  })
})

describe("G4-001 probe TLS evidence", () => {
  const verifiedStream = {
    encrypted: true,
    authorized: true,
    getProtocol: () => "TLSv1.3",
    getCipher: () => ({ name: "TLS_AES_256_GCM_SHA384", version: "TLSv1.3" }),
  }
  const poolerBackend = { ssl: false, version: null, cipher: null, bits: null }

  it("derives certificate verification from effective ssl and the connected socket", () => {
    const result = evaluateProbeTls({
      effectiveSsl: { rejectUnauthorized: true },
      stream: verifiedStream,
      backendSsl: poolerBackend,
    })
    expect(result.certificateVerification).toBe(true)
    expect(result.verificationConfigured).toBe(true)
    expect(result.observed).toEqual({
      client: {
        encrypted: true,
        authorized: true,
        protocol: "TLSv1.3",
        cipher: "TLS_AES_256_GCM_SHA384",
        cipherVersion: "TLSv1.3",
      },
      backend: { ssl: false, version: null, cipher: null, bits: null },
    })
  })

  it("does not claim verification when effective ssl disables it or the socket is not verified TLS", () => {
    for (const input of [
      {
        effectiveSsl: { rejectUnauthorized: false },
        stream: verifiedStream,
        backendSsl: poolerBackend,
      },
      {
        effectiveSsl: true,
        stream: verifiedStream,
        backendSsl: poolerBackend,
      },
      {
        effectiveSsl: { rejectUnauthorized: true },
        stream: { ...verifiedStream, encrypted: false },
        backendSsl: poolerBackend,
      },
      {
        effectiveSsl: { rejectUnauthorized: true },
        stream: { ...verifiedStream, authorized: false },
        backendSsl: poolerBackend,
      },
      {
        effectiveSsl: { rejectUnauthorized: true },
        stream: { ...verifiedStream, getProtocol: () => null },
        backendSsl: poolerBackend,
      },
      {
        effectiveSsl: { rejectUnauthorized: true },
        stream: { ...verifiedStream, getProtocol: () => "SSLv3" },
        backendSsl: poolerBackend,
      },
    ]) {
      expect(evaluateProbeTls(input).certificateVerification).toBe(false)
    }
  })

  it("records observed backend pg_stat_ssl state without substituting it for client verification", () => {
    const result = evaluateProbeTls({
      effectiveSsl: { rejectUnauthorized: true },
      stream: verifiedStream,
      backendSsl: { ssl: true, version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", bits: 128 },
    })
    expect(result.certificateVerification).toBe(true)
    expect(result.observed.backend).toEqual({
      ssl: true,
      version: "TLSv1.3",
      cipher: "TLS_AES_128_GCM_SHA256",
      bits: 128,
    })
  })
})
