import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"

import { CAPABILITY_IDS } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { requiresReason } from "../server/src/modules/platform"
import {
  EP02_AUDIT_ACTION_LIST,
  EP02_AUDIT_ACTION_NAMES,
} from "../server/src/modules/platform/audit-actions"

/**
 * Audit coverage (EP-02-056), enforced from the source rather than from a list
 * someone remembers to update.
 *
 * The declared catalogue is the contract. This suite reads every server source
 * file and collects the strings that live in the EP-02 audit namespaces, then
 * compares both directions:
 *
 * - an EP-02 action emitted without a declaration fails;
 * - a declaration with no emit site fails.
 *
 * That makes it impossible to add a financial or verification mutation without
 * an audit record, and impossible to keep a stale declaration after the emit
 * site is removed.
 */

const SOURCE_ROOT = path.join(process.cwd(), "server", "src")
const CATALOGUE = path.join(SOURCE_ROOT, "modules", "platform", "audit-actions.ts")

/**
 * Strings that look like EP-02 actions but are not emitted audit actions:
 *
 * - `finance.ledger.post` and `profile.verification.submit` are idempotency
 *   scopes, deliberately namespaced like the action they accompany;
 * - `verification.review` is the capability id whose permission key is
 *   `admin.verification.review`; it is an authority name, not an event.
 */
const NON_ACTION_STRINGS: ReadonlySet<string> = new Set([
  "finance.ledger.post",
  "profile.verification.submit",
  "verification.review",
])

const QUOTED_STRING = /"([^"\n]+)"/g
const EP02_PREFIXES = [
  "finance.",
  "commerce.dispute_",
  "commerce.rating_",
  "verification.",
  "profile.verification_",
  "services.listing_",
  "services.job_",
  "services.application_",
  "services.engagement_",
  "services.deliverable_",
  "services.milestone_",
  "services.evidence_",
  "services.review_",
  "services.earnings_",
  "services.dispute_",
  "services.appointment_",
  "services.availability_",
  "services.portfolio_",
  "messaging.thread_",
  "messaging.message_",
  "messaging.attachment_",
  "notification.read_",
]

function isEp02Candidate(value: string): boolean {
  if (value === "identity.kyc_tier_changed") return true
  return EP02_PREFIXES.some((prefix) => value.startsWith(prefix))
}

function sourceFiles(directory: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(directory)) {
    const full = path.join(directory, entry)
    if (statSync(full).isDirectory()) {
      files.push(...sourceFiles(full))
    } else if (full.endsWith(".ts")) {
      files.push(full)
    }
  }
  return files
}

function emittedActions(): Map<string, string[]> {
  const emitted = new Map<string, string[]>()
  for (const file of sourceFiles(SOURCE_ROOT)) {
    if (path.resolve(file) === path.resolve(CATALOGUE)) continue
    const text = readFileSync(file, "utf8")
    for (const match of text.matchAll(QUOTED_STRING)) {
      const value = match[1]
      if (!isEp02Candidate(value) || NON_ACTION_STRINGS.has(value)) continue
      const relative = path.relative(process.cwd(), file).replaceAll("\\", "/")
      const sites = emitted.get(value) ?? []
      if (!sites.includes(relative)) sites.push(relative)
      emitted.set(value, sites)
    }
  }
  return emitted
}

function sorted(values: Iterable<string>): string[] {
  return [...values].sort()
}

describe("EP-02 audit coverage", () => {
  const emitted = emittedActions()
  const declared = new Set(EP02_AUDIT_ACTION_NAMES)

  it("emits no EP-02 action that the catalogue does not declare", () => {
    const undeclared = sorted([...emitted.keys()].filter((action) => !declared.has(action)))
    expect(undeclared).toEqual([])
  })

  it("declares no EP-02 action without an emit site", () => {
    const unemitted = sorted([...declared].filter((action) => !emitted.has(action)))
    expect(unemitted).toEqual([])
  })

  it("declares every action once", () => {
    expect(sorted(EP02_AUDIT_ACTION_NAMES)).toHaveLength(declared.size)
  })

  it("gives every action a target and a valid reason and prior-state posture", () => {
    for (const entry of EP02_AUDIT_ACTION_LIST) {
      expect(entry.targetType.trim(), entry.action).not.toBe("")
      expect(entry.targetType, entry.action).not.toContain(" ")
      expect(["required", "not_applicable"], entry.action).toContain(entry.reason)
      expect(["required", "not_applicable"], entry.action).toContain(entry.beforeSummary)
    }
  })

  it("declares a real capability for every capability-authorised action", () => {
    for (const entry of EP02_AUDIT_ACTION_LIST) {
      if (entry.authority.kind !== "capability") continue
      expect(entry.authority.capability.trim(), entry.action).not.toBe("")
      expect(CAPABILITY_IDS, entry.action).toContain(entry.authority.capability)
    }
  })

  it("explains every self-service or system action that carries no permission", () => {
    for (const entry of EP02_AUDIT_ACTION_LIST) {
      if (entry.authority.kind === "capability") continue
      expect(entry.authority.note.trim().length, entry.action).toBeGreaterThanOrEqual(20)
    }
  })

  it("agrees with the reason guard for every declared action", () => {
    for (const entry of EP02_AUDIT_ACTION_LIST) {
      expect(requiresReason(entry.action), entry.action).toBe(entry.reason === "required")
    }
  })
})
