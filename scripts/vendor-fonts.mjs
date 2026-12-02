#!/usr/bin/env node
/**
 * Vendor the two webfonts the slice renders with (EP-02-063).
 *
 * Google Fonts serves *different CSS and woff2 builds per request* (two
 * response shapes were observed minutes apart). A threshold-0 visual gate
 * cannot depend on that: different font bytes rasterize subtly differently,
 * which reads as pixel noise on text. The harness therefore serves the fonts
 * itself from `scripts/fixtures/fonts/`, and this script is the only way that
 * directory is ever written.
 *
 * It fetches the css2 stylesheet once with a Chromium user agent, keeps the
 * latin-subset @font-face blocks (the slice renders ASCII only), downloads
 * the referenced woff2 files, and rewrites the CSS to local `/fonts/` paths.
 *
 * Inter and Plus Jakarta Sans are SIL Open Font License 1.1; vendoring them
 * is permitted by the license and the files keep their names so provenance
 * stays traceable to the Google Fonts release they came from.
 *
 * Usage:
 *   node scripts/vendor-fonts.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"

const CSS_URL =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
const OUT = path.join("scripts", "fixtures", "fonts")

const css = await fetch(CSS_URL, { headers: { "User-Agent": USER_AGENT } }).then((r) => {
  if (!r.ok) throw new Error(`css2 responded ${r.status}`)
  return r.text()
})

// The stylesheet groups each face's subsets under comments; keep the plain
// latin block for every family and weight.
const blocks = []
const pattern = /\/\*\s*latin\s*\*\/\s*(@font-face\s*\{[^}]*\})/g
let match
while ((match = pattern.exec(css))) blocks.push(match[1])
if (blocks.length !== 8) {
  // Inter 400/500/600 + Plus Jakarta Sans 400/500/600/700/800.
  throw new Error(`expected 8 latin faces, found ${blocks.length}; the css2 shape changed`)
}

mkdirSync(OUT, { recursive: true })
const rewritten = []
for (const block of blocks) {
  const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/.exec(block)
  if (!url) throw new Error(`no gstatic url in block: ${block.slice(0, 80)}`)
  const name = url[1].split("/").pop().split("?")[0]
  const body = await fetch(url[1]).then((r) => {
    if (!r.ok) throw new Error(`woff2 responded ${r.status} for ${url[1]}`)
    return r.arrayBuffer()
  })
  writeFileSync(path.join(OUT, name), Buffer.from(body))
  rewritten.push(block.replace(url[1], `/fonts/${name}`))
  console.log(`vendored ${name} (${body.byteLength} bytes)`)
}

writeFileSync(
  path.join(OUT, "fonts.css"),
  `/* Vendored by scripts/vendor-fonts.mjs — do not edit by hand.\n * Served by the slice harness instead of fonts.googleapis.com, so a\n * threshold-0 visual baseline never depends on which font build the CDN\n * happened to serve. Inter and Plus Jakarta Sans are SIL OFL 1.1.\n */\n${rewritten.join("\n")}\n`,
)
console.log(`wrote ${rewritten.length} latin faces to ${OUT}`)
