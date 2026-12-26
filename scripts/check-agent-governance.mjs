#!/usr/bin/env node
// Agent Governance Layer static validation gate (AGL-D07 / EP-04-071).
//
// Read-only, report-only validation of the ten registered specialist
// subagents against the Founder-approved AGL baseline:
// - mandatory-four and additional-six agent files exist with no extras;
// - registry rows, classifications, approval references, SHA-256 and lengths
//   match the actual `.opencode/agents/*.md` files;
// - frontmatter keeps the read-only baseline (`mode: subagent`, `steps: 30`,
//   `edit` deny, `shell` ask, only allowed deny/ask permission entries);
// - approval/evidence artefacts and the five AGL baseline documents resolve.
//
// Usage:
//   node scripts/check-agent-governance.mjs
//   node scripts/check-agent-governance.mjs --root <fixture>

import { createHash } from "node:crypto"
import { lstatSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const args = process.argv.slice(2)
const rootArgument = args.indexOf("--root")
if (rootArgument >= 0 && (!args[rootArgument + 1] || args[rootArgument + 1].startsWith("--"))) {
  console.error("agent governance: FAIL")
  console.error("  - --root requires a directory path")
  process.exit(2)
}
const root =
  rootArgument >= 0
    ? path.resolve(args[rootArgument + 1])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const BASELINE_APPROVAL_REF = "FOUNDER-EP-04-070-2026-12-26"
const APPROVED_MARKER = "FOUNDER-APPROVED BASELINE"
const MANDATORY_APPROVAL_REF = "FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25"
const AGL_DOCUMENTS = [
  "README.md",
  "AGENT_GOVERNANCE_LAYER.md",
  "SPECIALIST_REGISTRY.md",
  "SPECIALIST_ROUTING_AND_OVERLAP.md",
  "EVIDENCE_AND_APPROVAL_MODEL.md",
]
const EXPECTED_AGENTS = [
  {
    id: "code-reviewer",
    classification: "Mandatory",
    approvalRef: MANDATORY_APPROVAL_REF,
    evidence:
      "documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md",
  },
  {
    id: "security-auditor",
    classification: "Mandatory",
    approvalRef: MANDATORY_APPROVAL_REF,
    evidence:
      "documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md",
  },
  {
    id: "architecture-reviewer",
    classification: "Mandatory",
    approvalRef: MANDATORY_APPROVAL_REF,
    evidence:
      "documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md",
  },
  {
    id: "test-reviewer",
    classification: "Mandatory",
    approvalRef: MANDATORY_APPROVAL_REF,
    evidence:
      "documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md",
  },
  {
    id: "financial-systems-reviewer",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-064-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-064.md",
  },
  {
    id: "database-reviewer",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-065-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-065.md",
  },
  {
    id: "devops-platform-engineer",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-066-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-066.md",
  },
  {
    id: "ai-systems-reviewer",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-067-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-067.md",
  },
  {
    id: "ui-ux-product-experience-specialist",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-068-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-068.md",
  },
  {
    id: "business-domain-reviewer",
    classification: "Additional §17 reviewer",
    approvalRef: "FOUNDER-EP-04-069-2026-12-25",
    evidence: "documents/Task-Implementation/EP-04/execution-records/EP-04-069.md",
  },
]
const EXPECTED_BY_ID = new Map(EXPECTED_AGENTS.map((agent) => [agent.id, agent]))
const REQUIRED_PERMISSIONS = ["edit|*|deny", "shell|*|ask"]
const ALLOWED_PERMISSIONS = new Set([
  "edit|*|deny",
  "shell|*|ask",
  "browser|*|deny",
  "skill|browser|deny",
])

const errors = []

function fail(message) {
  errors.push(message)
}

function unquote(value) {
  return value.trim().replace(/^["']|["']$/g, "")
}

function backtickValue(cell) {
  const match = /`([^`]+)`/.exec(cell)
  return match ? match[1].trim() : null
}

function readRequired(relativePath, label) {
  const file = path.join(root, relativePath)
  try {
    const stats = lstatSync(file)
    if (stats.isSymbolicLink() || !stats.isFile()) {
      fail(`${label}: must be a regular file, not a symlink (${relativePath})`)
      return null
    }
    return readFileSync(file, "utf8")
  } catch {
    fail(`${label}: missing or unreadable (${relativePath})`)
    return null
  }
}

const ALLOWED_FRONTMATTER_KEYS = new Set(["description", "mode", "steps", "hidden", "permissions"])

function parseAgentFrontmatter(content, relPath) {
  const lines = content.replaceAll("\r\n", "\n").split("\n")
  if (lines[0] !== "---") {
    fail(`${relPath}: missing opening frontmatter delimiter`)
    return
  }
  const closing = lines.indexOf("---", 1)
  if (closing < 0) {
    fail(`${relPath}: missing closing frontmatter delimiter`)
    return
  }
  const frontmatter = lines.slice(1, closing)
  const seenKeys = new Set()
  let permissionsStart = -1
  let inPermissions = false

  for (let index = 0; index < frontmatter.length; index += 1) {
    const line = frontmatter[index]
    if (!line.trim()) continue
    if (/^\s/.test(line)) {
      if (!inPermissions) {
        fail(`${relPath}: unexpected indented frontmatter line at line ${index + 2}`)
      }
      continue
    }
    inPermissions = false
    const keyMatch = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(line)
    if (!keyMatch) {
      fail(`${relPath}: malformed frontmatter line at line ${index + 2}`)
      continue
    }
    const key = keyMatch[1]
    const inlineValue = (keyMatch[2] ?? "").trim()
    if (!ALLOWED_FRONTMATTER_KEYS.has(key)) {
      fail(`${relPath}: unknown frontmatter key '${key}'`)
    }
    if (seenKeys.has(key)) {
      fail(`${relPath}: duplicate frontmatter key '${key}'`)
    }
    seenKeys.add(key)
    if (key === "permissions") {
      if (inlineValue !== "") {
        fail(`${relPath}: permissions must be a block list, not an inline value`)
      }
      permissionsStart = index
      inPermissions = true
    }
  }

  const field = (key) => {
    const prefix = `${key}:`
    const line = frontmatter.find((item) => item.startsWith(prefix))
    return line === undefined ? undefined : unquote(line.slice(prefix.length))
  }

  if (field("mode") !== "subagent") {
    fail(`${relPath}: frontmatter mode must be subagent`)
  }
  if (field("steps") !== "30") {
    fail(`${relPath}: frontmatter steps must be 30`)
  }
  const hidden = field("hidden")
  if (hidden !== undefined && hidden !== "false") {
    fail(`${relPath}: frontmatter hidden must be false when declared`)
  }

  if (permissionsStart < 0) {
    fail(`${relPath}: frontmatter permissions block is missing`)
    return
  }

  const entries = []
  let current = null
  for (let index = permissionsStart + 1; index < frontmatter.length; index += 1) {
    const line = frontmatter[index]
    if (!line.trim()) continue
    if (!/^\s/.test(line)) break
    const action = /^\s*-\s*action:\s*(.+?)\s*$/.exec(line)
    if (action) {
      current = { action: unquote(action[1]) }
      entries.push(current)
      continue
    }
    const property = /^\s+(resource|effect):\s*(.+?)\s*$/.exec(line)
    if (property && current) {
      current[property[1]] = unquote(property[2])
      continue
    }
    fail(`${relPath}: malformed permission entry at frontmatter line ${index + 2}`)
  }

  if (entries.length === 0) {
    fail(`${relPath}: frontmatter permissions block has no entries`)
    return
  }

  const seen = new Set()
  for (const entry of entries) {
    if (!entry.action || !entry.resource || !entry.effect) {
      fail(`${relPath}: incomplete permission entry`)
      continue
    }
    const key = `${entry.action}|${entry.resource}|${entry.effect}`
    if (!ALLOWED_PERMISSIONS.has(key)) {
      fail(`${relPath}: permission entry not allowed by read-only baseline: ${key}`)
    }
    if (seen.has(key)) {
      fail(`${relPath}: duplicate permission entry: ${key}`)
    }
    seen.add(key)
  }
  for (const required of REQUIRED_PERMISSIONS) {
    if (!seen.has(required)) {
      fail(`${relPath}: missing required permission entry: ${required}`)
    }
  }
}

function extractSection(content, heading) {
  const start = content.indexOf(heading)
  if (start < 0) return null
  const after = content.slice(start + heading.length)
  const next = after.search(/\r?\n## /)
  return next >= 0 ? after.slice(0, next) : after
}

function tableRows(section) {
  return section
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith("|"))
    .map((line) =>
      line
        .trim()
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    )
    .filter(
      (cells) =>
        cells.length > 1 &&
        !cells.every((cell) => /^:?-+:?$/.test(cell)) &&
        !/^Agent (ID|file)$/.test(cells[0]),
    )
}

function validateRegistry(content, agentStates) {
  const summary = extractSection(content, "## 1. Registry summary")
  if (!summary) {
    fail("SPECIALIST_REGISTRY.md: §1 Registry summary heading is missing")
  } else {
    const seen = new Set()
    for (const row of tableRows(summary)) {
      const id = backtickValue(row[0])
      const expected = id ? EXPECTED_BY_ID.get(id) : undefined
      if (!id || !expected) {
        fail("SPECIALIST_REGISTRY.md: unexpected registry summary row")
        continue
      }
      if (seen.has(id)) fail(`SPECIALIST_REGISTRY.md: duplicate registry summary row for ${id}`)
      seen.add(id)
      const pathValue = backtickValue(row[1])
      if (pathValue !== `.opencode/agents/${id}.md`) {
        fail(`SPECIALIST_REGISTRY.md: path mismatch for ${id}`)
      }
      if (!row[2]?.includes(expected.classification)) {
        fail(`SPECIALIST_REGISTRY.md: classification mismatch for ${id}`)
      }
      if (!row[3]?.includes(expected.approvalRef)) {
        fail(`SPECIALIST_REGISTRY.md: approval reference missing for ${id}`)
      }
      if (!row[4]?.includes("Active read-only specialist")) {
        fail(`SPECIALIST_REGISTRY.md: active read-only status missing for ${id}`)
      }
    }
    for (const agent of EXPECTED_AGENTS) {
      if (!seen.has(agent.id)) fail(`SPECIALIST_REGISTRY.md: registry summary missing ${agent.id}`)
    }
  }

  const baseline = extractSection(content, "## 3. Permission and file baseline")
  if (!baseline) {
    fail("SPECIALIST_REGISTRY.md: §3 Permission and file baseline heading is missing")
  } else {
    const seen = new Set()
    for (const row of tableRows(baseline)) {
      const pathValue = backtickValue(row[0]) ?? row[0]
      const match = /^\.opencode\/agents\/([a-z0-9-]+)\.md$/.exec(pathValue)
      if (!match) {
        fail("SPECIALIST_REGISTRY.md: unexpected registry file row")
        continue
      }
      const id = match[1]
      const expected = EXPECTED_BY_ID.get(id)
      if (!expected) {
        fail(`SPECIALIST_REGISTRY.md: unregistered agent in file baseline: ${id}`)
        continue
      }
      if (seen.has(id)) fail(`SPECIALIST_REGISTRY.md: duplicate file baseline row for ${id}`)
      seen.add(id)
      const recordedHash = (backtickValue(row[1]) ?? "").toUpperCase()
      const recordedLength = Number(row[2])
      if (!/^[0-9A-F]{64}$/.test(recordedHash)) {
        fail(`SPECIALIST_REGISTRY.md: invalid SHA-256 for ${id}`)
      }
      if (!Number.isInteger(recordedLength) || recordedLength <= 0) {
        fail(`SPECIALIST_REGISTRY.md: invalid length for ${id}`)
      }
      const effective = row[5] ?? ""
      for (const term of ["edit deny", "shell ask", "browser deny", "skill browser deny"]) {
        if (!effective.includes(term)) {
          fail(`SPECIALIST_REGISTRY.md: effective permission baseline missing '${term}' for ${id}`)
        }
      }
      const state = agentStates.get(id)
      if (state) {
        if (state.hash !== recordedHash) {
          fail(
            `SPECIALIST_REGISTRY.md: SHA-256 drift for ${id} (recorded ${recordedHash || "missing"}, actual ${state.hash})`,
          )
        }
        if (state.length !== recordedLength) {
          fail(
            `SPECIALIST_REGISTRY.md: length drift for ${id} (recorded ${recordedLength}, actual ${state.length})`,
          )
        }
      }
    }
    for (const agent of EXPECTED_AGENTS) {
      if (!seen.has(agent.id)) fail(`SPECIALIST_REGISTRY.md: file baseline missing ${agent.id}`)
    }
  }
}

const agentDirectory = path.join(root, ".opencode/agents")
const agentStates = new Map()
let actualAgentIds = new Set()
try {
  const directoryStats = lstatSync(agentDirectory)
  if (directoryStats.isSymbolicLink() || !directoryStats.isDirectory()) {
    fail(".opencode/agents must be a regular directory, not a symlink")
  } else {
    actualAgentIds = new Set(
      readdirSync(agentDirectory)
        .filter((name) => name.endsWith(".md"))
        .map((name) => name.slice(0, -3)),
    )
  }
} catch {
  fail("agent governance: .opencode/agents directory is missing or unreadable")
}

for (const agent of EXPECTED_AGENTS) {
  if (!actualAgentIds.has(agent.id)) {
    fail(`.opencode/agents: missing registered specialist ${agent.id}.md`)
    continue
  }
  const relPath = `.opencode/agents/${agent.id}.md`
  const file = path.join(root, relPath)
  try {
    const fileStats = lstatSync(file)
    if (fileStats.isSymbolicLink() || !fileStats.isFile()) {
      fail(`${relPath}: must be a regular file, not a symlink`)
      continue
    }
    const bytes = readFileSync(file)
    const hash = createHash("sha256").update(bytes).digest("hex").toUpperCase()
    const length = bytes.length
    agentStates.set(agent.id, { hash, length })
    parseAgentFrontmatter(bytes.toString("utf8"), relPath)
  } catch {
    fail(`${relPath}: unreadable`)
  }
}
for (const actualId of actualAgentIds) {
  if (!EXPECTED_BY_ID.has(actualId)) {
    fail(`.opencode/agents: unregistered specialist agent file ${actualId}.md`)
  }
}

const registryContent = readRequired(
  "documents/Engineering-Execution/Agent-Governance-Layer/SPECIALIST_REGISTRY.md",
  "SPECIALIST_REGISTRY.md",
)
if (registryContent) validateRegistry(registryContent, agentStates)

for (const document of AGL_DOCUMENTS) {
  const content = readRequired(
    `documents/Engineering-Execution/Agent-Governance-Layer/${document}`,
    `AGL document ${document}`,
  )
  if (!content) continue
  const statusLine = content.split(/\r?\n/).find((line) => line.startsWith("| **Status** |"))
  if (!statusLine || !statusLine.includes(`**${APPROVED_MARKER}`)) {
    fail(`AGL document ${document}: Status row missing Founder-approved baseline marker`)
  }
  if (!content.includes(BASELINE_APPROVAL_REF)) {
    fail(`AGL document ${document}: missing baseline approval reference ${BASELINE_APPROVAL_REF}`)
  }
  if (
    (document === "README.md" || document === "AGENT_GOVERNANCE_LAYER.md") &&
    !content.includes("pnpm agents:check")
  ) {
    fail(`AGL document ${document}: missing pnpm agents:check tooling reference`)
  }
}

for (const agent of EXPECTED_AGENTS) {
  const evidence = readRequired(agent.evidence, `${agent.id} approval evidence`)
  if (evidence && !evidence.includes(agent.approvalRef)) {
    fail(`${agent.id}: approval evidence does not contain ${agent.approvalRef}`)
  }
}

const baselineRecord = readRequired(
  "documents/Task-Implementation/EP-04/execution-records/EP-04-070.md",
  "AGL baseline approval record",
)
if (baselineRecord && !baselineRecord.includes(BASELINE_APPROVAL_REF)) {
  fail(`AGL baseline approval record does not contain ${BASELINE_APPROVAL_REF}`)
}
const finalChecks = readRequired(
  "documents/Task-Implementation/EP-04/execution-records/EP-04-070-final-checks.txt",
  "AGL baseline final-checks evidence",
)
if (finalChecks !== null && finalChecks.trim().length === 0) {
  fail("AGL baseline final-checks evidence is empty")
}

if (errors.length) {
  console.error("agent governance: FAIL")
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}

console.log(
  `agent governance: PASS (${EXPECTED_AGENTS.length} specialists, ${AGL_DOCUMENTS.length} AGL documents; registry/frontmatter/permissions/evidence aligned)`,
)
