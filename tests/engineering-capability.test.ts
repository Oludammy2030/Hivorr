import { describe, expect, it } from "vitest"

import { can, computeCapabilities, type AccessContext } from "../server/src/domain/capabilities"

const base: AccessContext = {
  authenticated: true,
  audience: "control",
  environment: "staging",
  grants: [],
}

describe("engineering governance capability", () => {
  it("requires control audience, governance permission and no explicit denial", () => {
    expect(can(base, "admin.engineering.read")).toBe(false)
    expect(
      can({ ...base, adminPermissions: ["admin.engineering.read"] }, "admin.engineering.read"),
    ).toBe(true)
    expect(
      can(
        {
          ...base,
          adminPermissions: ["admin.engineering.read"],
          deniedPermissions: ["admin.engineering.read"],
        },
        "admin.engineering.read",
      ),
    ).toBe(false)
    expect(
      can(
        { ...base, audience: "app", adminPermissions: ["admin.engineering.read"] },
        "admin.engineering.read",
      ),
    ).toBe(false)
  })

  it("is granted from the platform governance permission set", () => {
    const capabilities = computeCapabilities({
      ...base,
      adminPermissions: [
        "admin.engineering.read",
        "admin.engineering.request",
        "admin.engineering.decide",
      ],
    })
    expect(capabilities.has("admin.engineering.read")).toBe(true)
    expect(capabilities.has("admin.engineering.request")).toBe(true)
    expect(capabilities.has("admin.engineering.decide")).toBe(true)
    expect(capabilities.has("admin.audit.read")).toBe(false)
  })

  it("denies engineering request and decide capabilities without permission, on denial or outside control", () => {
    for (const capability of ["admin.engineering.request", "admin.engineering.decide"] as const) {
      expect(can(base, capability)).toBe(false)
      expect(
        can(
          {
            ...base,
            adminPermissions: [capability],
            deniedPermissions: [capability],
          },
          capability,
        ),
      ).toBe(false)
      expect(can({ ...base, audience: "app", adminPermissions: [capability] }, capability)).toBe(
        false,
      )
      expect(can({ ...base, adminPermissions: [capability] }, capability)).toBe(true)
    }
  })
})
