import { describe, expect, it } from "vitest"

import { isUpdateAvailable, normalizeSeverity } from "../server/src/modules/engineering"

describe("engineering version observations", () => {
  it("reports an update only when both stable versions are understood", () => {
    expect(isUpdateAvailable("1.2.3", "1.2.4")).toBe(true)
    expect(isUpdateAvailable("1.2.3", "1.3.0")).toBe(true)
    expect(isUpdateAvailable("1.2.3", "1.2.3")).toBe(false)
    expect(isUpdateAvailable("1.2.4", "1.2.3")).toBe(false)
  })

  it("keeps unknown or prerelease update states unknown rather than up to date", () => {
    expect(isUpdateAvailable("not-a-version", "1.2.3")).toBeNull()
    expect(isUpdateAvailable("1.2.3", "2.0.0-rc.1")).toBeNull()
    expect(isUpdateAvailable(null, "1.2.3")).toBeNull()
    expect(isUpdateAvailable("1.2.3", null)).toBeNull()
  })

  it("normalises advisory severities without upgrading unknown values", () => {
    expect(normalizeSeverity("MODERATE")).toBe("medium")
    expect(normalizeSeverity("High")).toBe("high")
    expect(normalizeSeverity("INFO")).toBe("informational")
    expect(normalizeSeverity("unexpected")).toBe("unknown")
    expect(normalizeSeverity(undefined)).toBe("unknown")
  })
})
