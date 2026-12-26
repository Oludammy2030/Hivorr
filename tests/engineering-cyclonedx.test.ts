import { describe, expect, it } from "vitest"

import { normalizeCycloneDxSbom, SbomParseError } from "../scripts/lib/cyclonedx.mjs"

const validSbom = {
  bomFormat: "CycloneDX",
  specVersion: "1.6",
  components: [
    {
      type: "library",
      name: "picomatch",
      version: "4.0.7",
      purl: "pkg:npm/picomatch@4.0.7",
      externalReferences: [{ type: "vcs", url: "https://github.com/micromatch/picomatch" }],
    },
    {
      type: "framework",
      name: "React",
      version: "18.3.1",
      purl: "pkg:npm/react@18.3.1",
    },
    { type: "library", name: "no-version" },
    {
      type: "library",
      name: "picomatch",
      version: "4.0.7",
      purl: "pkg:npm/picomatch@4.0.7",
    },
    {
      type: "operating-system",
      name: "Debian",
      version: "12",
      purl: "pkg:deb/debian/debian@12",
    },
  ],
}

describe("CycloneDX SBOM normalisation", () => {
  it("extracts stable inventory rows and deduplicates package versions", () => {
    const result = normalizeCycloneDxSbom(validSbom)
    expect(result.format).toBe("cyclonedx-json")
    expect(result.specVersion).toBe("1.6")
    expect(result.componentCount).toBe(3)
    expect(result.components[0]).toEqual({
      key: "npm:picomatch",
      name: "picomatch",
      version: "4.0.7",
      ecosystem: "npm",
      category: "library",
      repositoryUrl: "https://github.com/micromatch/picomatch",
    })
    expect(result.components[1].category).toBe("framework")
    expect(result.components[2]).toMatchObject({
      key: "deb:debian",
      ecosystem: "deb",
      category: "infrastructure",
    })
  })

  it("keeps multiple resolved versions of the same package", () => {
    const result = normalizeCycloneDxSbom({
      bomFormat: "CycloneDX",
      specVersion: "1.6",
      components: [
        { type: "library", name: "pkg", version: "1.0.0", purl: "pkg:npm/pkg@1.0.0" },
        { type: "library", name: "pkg", version: "2.0.0", purl: "pkg:npm/pkg@2.0.0" },
      ],
    })
    expect(
      result.components.map((component: { key: string; version: string }) => [
        component.key,
        component.version,
      ]),
    ).toEqual([
      ["npm:pkg", "1.0.0"],
      ["npm:pkg", "2.0.0"],
    ])
  })

  it("rejects non-CycloneDX or malformed documents with stable error codes", () => {
    expect(() => normalizeCycloneDxSbom({})).toThrowError(SbomParseError)
    try {
      normalizeCycloneDxSbom({ bomFormat: "SPDX" })
    } catch (error) {
      expect(error).toBeInstanceOf(SbomParseError)
      expect((error as SbomParseError).code).toBe("engineering_sbom_format_invalid")
    }
    expect(() =>
      normalizeCycloneDxSbom({ bomFormat: "CycloneDX", specVersion: "1.6", components: {} }),
    ).toThrowError("engineering_sbom_components_invalid")
  })
})
