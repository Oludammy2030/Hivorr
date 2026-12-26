#!/usr/bin/env node
// Import a CycloneDX JSON SBOM into engineering inventory using the worker
// database role. Does not install, update, approve or deploy anything.
//
// Usage:
//   WORKER_DATABASE_URL=... node scripts/engineering-sbom-import.mjs \
//     --file <sbom.cdx.json> --environment staging --release-sha <40-hex> \
//     --source-ref "github-actions:<run-id>" [--imported-by engineering-monitor]

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"

import { normalizeCycloneDxSbom, SbomParseError } from "./lib/cyclonedx.mjs"

function fail(message) {
  console.error(`engineering-sbom-import: ${message}`)
  process.exit(2)
}

const args = process.argv.slice(2)
const options = {
  file: "",
  environment: "",
  releaseSha: "",
  sourceRef: "",
  importedBy: "engineering-monitor",
}
for (let index = 0; index < args.length; index += 1) {
  const key = args[index]
  const value = args[index + 1]
  if (key === "--file" && value) {
    options.file = value
    index += 1
  } else if (key === "--environment" && value) {
    options.environment = value
    index += 1
  } else if (key === "--release-sha" && value) {
    options.releaseSha = value
    index += 1
  } else if (key === "--source-ref" && value) {
    options.sourceRef = value
    index += 1
  } else if (key === "--imported-by" && value) {
    options.importedBy = value
    index += 1
  }
}

if (!options.file) fail("--file is required")
if (!["development", "test", "staging", "production"].includes(options.environment)) {
  fail("--environment must be development, test, staging or production")
}
if (!/^[0-9a-f]{40}$/.test(options.releaseSha)) fail("--release-sha must be a 40-hex commit SHA")
if (!options.sourceRef) options.sourceRef = `file:${path.basename(options.file)}`
const connectionString = process.env.WORKER_DATABASE_URL ?? process.env.DATABASE_URL
if (!connectionString) fail("WORKER_DATABASE_URL or DATABASE_URL is required")

let normalised
let digest
try {
  const raw = readFileSync(options.file)
  digest = createHash("sha256").update(raw).digest("hex")
  normalised = normalizeCycloneDxSbom(JSON.parse(raw.toString("utf8")))
} catch (error) {
  if (error instanceof SbomParseError) fail(error.code)
  fail("SBOM file could not be read or parsed")
}

const client = new Client({ connectionString })
try {
  await client.connect()
  const result = await client.query(
    `select import_id, component_count
       from engineering.import_sbom($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      options.environment,
      options.releaseSha,
      options.sourceRef,
      normalised.format,
      normalised.specVersion,
      digest,
      options.importedBy,
      JSON.stringify(normalised.components),
    ],
  )
  const row = result.rows[0]
  console.log(
    `engineering-sbom-import: OK — import=${row?.import_id ?? "unknown"} components=${row?.component_count ?? 0}`,
  )
} catch (error) {
  const code =
    error && typeof error === "object" && "code" in error ? String(error.code) : "import_failed"
  fail(`database refused the SBOM (${code})`)
} finally {
  await client.end().catch(() => undefined)
}
