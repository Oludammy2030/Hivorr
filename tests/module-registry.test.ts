import { describe, expect, it } from "vitest"

import { can, evaluateCapability, type AccessContext } from "../server/src/domain/capabilities"
import {
  evaluateModuleAvailability,
  listModuleHubEntries,
  type ModuleRegistryEntry,
} from "../server/src/domain/module-registry"

const base: AccessContext = {
  authenticated: true,
  audience: "app",
  environment: "staging",
  grants: [],
}

const lab: ModuleRegistryEntry = {
  id: "lab",
  kind: "module",
  displayName: "Hivorr Lab",
  description: "Create flyers, graphics, promo videos, and business documents with AI.",
  iconToken: "palette",
  accentToken: "brand",
  routeBase: "/lab",
  requiredCapability: "lab.access",
  eligibility: "authenticated",
  availabilityState: "available",
  surface: "contextual_only",
  sortOrder: 1,
  enabled: true,
}

const grow: ModuleRegistryEntry = {
  ...lab,
  id: "grow",
  displayName: "Hivorr Grow",
  description: "AI-powered insights to help your business grow.",
  iconToken: "trending-up",
  accentToken: "success",
  routeBase: "/grow",
  requiredCapability: "grow.access",
  eligibility: "business_verified",
  surface: "contextual_only",
  sortOrder: 2,
}

describe("module capability rules", () => {
  it("grants lab module access/read to an authenticated app session only", () => {
    expect(can(base, "lab.access")).toBe(true)
    expect(can(base, "lab.project.read")).toBe(true)
    expect(can({ ...base, audience: "control" }, "lab.access")).toBe(false)
    expect(can({ ...base, authenticated: false }, "lab.access")).toBe(false)
  })

  it("denies lab write/publish/manage until the module activation input is supplied", () => {
    expect(can(base, "lab.project.write")).toBe(false)
    expect(can(base, "lab.asset.publish")).toBe(false)
    expect(can(base, "lab.template.manage")).toBe(false)
    expect(evaluateCapability(base, "lab.project.write")).toEqual({
      allowed: false,
      reason: "MODULE_NOT_ACTIVE",
    })
    expect(can({ ...base, modules: ["lab"] }, "lab.project.write")).toBe(true)
    expect(can({ ...base, modules: ["grow"] }, "lab.project.write")).toBe(false)
  })

  it("requires the approved business lane and module activation for grow write capabilities", () => {
    expect(can(base, "grow.access")).toBe(false)
    expect(can({ ...base, verification: { business: "SUBMITTED" } }, "grow.access")).toBe(false)
    expect(can({ ...base, verification: { business: "APPROVED" } }, "grow.access")).toBe(true)
    expect(can({ ...base, verification: { business: "APPROVED" } }, "grow.connection.manage")).toBe(
      false,
    )
    expect(
      can(
        { ...base, verification: { business: "APPROVED" }, modules: ["grow"] },
        "grow.connection.manage",
      ),
    ).toBe(true)
  })
})

describe("module registry availability", () => {
  it("returns hidden for unreleased/disabled descriptors regardless of caller", () => {
    const unreleased: ModuleRegistryEntry = {
      ...lab,
      availabilityState: "hidden",
      enabled: false,
    }
    expect(evaluateModuleAvailability(unreleased, base)).toBe("hidden")
    expect(evaluateModuleAvailability({ ...lab, enabled: false }, base)).toBe("hidden")
    expect(evaluateModuleAvailability({ ...lab, availabilityState: "hidden" }, base)).toBe("hidden")
    expect(evaluateModuleAvailability({ ...unreleased, enabled: true }, base)).toBe("hidden")
  })

  it("omits hidden modules from the Hub projection", () => {
    const entries = [lab, grow].map((entry) => ({
      ...entry,
      availabilityState: "hidden" as const,
      enabled: false,
    }))
    expect(listModuleHubEntries(entries, base)).toEqual([])
  })

  it("reports available/ineligible truthfully for released modules", () => {
    expect(evaluateModuleAvailability(lab, base)).toBe("available")
    expect(evaluateModuleAvailability(grow, base)).toBe("ineligible")
    expect(
      evaluateModuleAvailability(grow, { ...base, verification: { business: "APPROVED" } }),
    ).toBe("available")
  })

  it("enforces the descriptor eligibility baseline even when the capability would allow", () => {
    const gatedLab: ModuleRegistryEntry = {
      ...lab,
      eligibility: "business_verified",
    }
    expect(evaluateModuleAvailability(gatedLab, base)).toBe("ineligible")
    expect(
      evaluateModuleAvailability(gatedLab, { ...base, verification: { business: "APPROVED" } }),
    ).toBe("available")
  })

  it("reports needs_activation when a released module action requires module activation", () => {
    const activationGated: ModuleRegistryEntry = {
      ...lab,
      requiredCapability: "lab.project.write",
    }
    expect(evaluateModuleAvailability(activationGated, base)).toBe("needs_activation")
    expect(evaluateModuleAvailability(activationGated, { ...base, modules: ["lab"] })).toBe(
      "available",
    )
  })

  it("returns ordered public projections without internal capability fields", () => {
    const views = listModuleHubEntries([grow, lab], {
      ...base,
      verification: { business: "APPROVED" },
    })
    expect(views.map((entry) => entry.id)).toEqual(["lab", "grow"])
    expect(views[0]).not.toHaveProperty("requiredCapability")
    expect(views[0]).not.toHaveProperty("enabled")
  })

  it("denies an unauthenticated caller", () => {
    expect(evaluateModuleAvailability(lab, { ...base, authenticated: false })).toBe("hidden")
  })
})
