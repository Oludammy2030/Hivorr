#!/usr/bin/env node
// Byte-identity determinism gate for the slice visual baseline (EP-04-054).
//
// The threshold-0 visual diff allows a tiny per-channel pixel tolerance by
// design; this gate proves the stronger determinism requirement: repeated
// full captures produce byte-identical PNGs and identical manifest catalogues.
// Usage:
//   node scripts/verify-slice-identity.mjs --baseline visual/slice-baseline --current visual/slice-current

import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"

const args = process.argv.slice(2)
function arg(name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? path.resolve(args[index + 1]) : fallback
}
const baselineDirectory = arg("--baseline", path.resolve("visual", "slice-baseline"))
const currentDirectory = arg("--current", path.resolve("visual", "slice-current"))

for (const directory of [baselineDirectory, currentDirectory]) {
  if (!existsSync(directory)) {
    console.error(`visual:identity: missing directory ${directory}`)
    process.exit(2)
  }
}

function pngFiles(directory) {
  return readdirSync(directory)
    .filter((entry) => entry.toLowerCase().endsWith(".png"))
    .sort()
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex")
}

const baselineFiles = pngFiles(baselineDirectory)
const currentFiles = pngFiles(currentDirectory)
const baselineSet = new Set(baselineFiles)
const currentSet = new Set(currentFiles)
const missing = baselineFiles.filter((name) => !currentSet.has(name))
const added = currentFiles.filter((name) => !baselineSet.has(name))
const changed = []
for (const name of baselineFiles) {
  if (!currentSet.has(name)) continue
  const left = readFileSync(path.join(baselineDirectory, name))
  const right = readFileSync(path.join(currentDirectory, name))
  if (!left.equals(right)) {
    changed.push({ name, baseline: sha256(left), current: sha256(right) })
  }
}

function manifestSummary(directory) {
  const manifestPath = path.join(directory, "manifest.json")
  if (!existsSync(manifestPath)) return undefined
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  return {
    widths: JSON.stringify(manifest.widths),
    screens: JSON.stringify(manifest.screens),
    viewportHeight: manifest.viewportHeight,
  }
}

const baselineManifest = manifestSummary(baselineDirectory)
const currentManifest = manifestSummary(currentDirectory)
const manifestDiffers =
  baselineManifest !== undefined &&
  currentManifest !== undefined &&
  (baselineManifest.widths !== currentManifest.widths ||
    baselineManifest.screens !== currentManifest.screens ||
    baselineManifest.viewportHeight !== currentManifest.viewportHeight)

const differences = missing.length + added.length + changed.length + (manifestDiffers ? 1 : 0)
console.log(
  `visual:identity: ${baselineFiles.length} baseline PNG(s), ${currentFiles.length} current PNG(s), ${changed.length} byte difference(s), ${missing.length} missing, ${added.length} added, manifest ${manifestDiffers ? "differs" : "matches"}`,
)
for (const name of missing) console.error(`  missing in current: ${name}`)
for (const name of added) console.error(`  added without baseline: ${name}`)
for (const entry of changed) {
  console.error(`  byte difference: ${entry.name} (${entry.baseline} != ${entry.current})`)
}
if (manifestDiffers) console.error("  manifest catalogue differs (widths/screens/viewportHeight)")

if (differences > 0) {
  console.error(`visual:identity: FAILED — ${differences} difference(s)`)
  process.exit(1)
}
console.log("visual:identity: OK — repeated slice captures are byte-identical")
