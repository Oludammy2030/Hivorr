/**
 * Normalise CycloneDX JSON produced by the pinned SBOM tool into the rows
 * accepted by `engineering.import_sbom`. Pure and deterministic: no network,
 * no filesystem, no command execution.
 */

export class SbomParseError extends Error {
  constructor(code) {
    super(code)
    this.name = "SbomParseError"
    this.code = code
  }
}

const MAX_COMPONENTS = 10_000
const ECOSYSTEM_BY_PURL = new Map([
  ["npm", "npm"],
  ["pypi", "pypi"],
  ["golang", "go"],
  ["cargo", "cargo"],
  ["deb", "deb"],
  ["apk", "apk"],
  ["rpm", "rpm"],
  ["oci", "oci"],
  ["nuget", "nuget"],
  ["maven", "maven"],
])

function text(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

function ecosystemOf(component) {
  const purl = text(component.purl, 1000)
  if (purl.startsWith("pkg:")) {
    const kind = purl.slice(4).split("/")[0].split("@")[0].toLowerCase()
    if (ECOSYSTEM_BY_PURL.has(kind)) return ECOSYSTEM_BY_PURL.get(kind)
  }
  const type = text(component.type, 60).toLowerCase()
  if (type === "operating-system" || type === "container") return "os"
  return "generic"
}

function categoryOf(component, ecosystem) {
  const type = text(component.type, 60).toLowerCase()
  if (type === "framework") return "framework"
  if (type === "container" || type === "operating-system" || type === "platform") {
    return "infrastructure"
  }
  if (
    ecosystem === "npm" ||
    ecosystem === "pypi" ||
    ecosystem === "go" ||
    ecosystem === "cargo" ||
    ecosystem === "nuget" ||
    ecosystem === "maven"
  ) {
    return "library"
  }
  if (ecosystem === "oci") return "infrastructure"
  return "unknown"
}

function safeKey(ecosystem, name) {
  const raw = `${ecosystem}:${name}`.toLowerCase().replace(/[^a-z0-9._:/@+-]+/g, "-")
  return raw.slice(0, 200).replace(/^[^a-z0-9]+/, "") || null
}

function repositoryUrlOf(component) {
  if (!Array.isArray(component.externalReferences)) return null
  for (const reference of component.externalReferences) {
    if (!reference || typeof reference !== "object") continue
    if (reference.type !== "vcs" && reference.type !== "website") continue
    const url = text(reference.url, 1000)
    if (url.startsWith("https://")) return url
  }
  return null
}

export function normalizeCycloneDxSbom(document) {
  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new SbomParseError("engineering_sbom_document_invalid")
  }
  if (document.bomFormat !== "CycloneDX") {
    throw new SbomParseError("engineering_sbom_format_invalid")
  }
  const specVersion = text(document.specVersion, 40)
  if (!specVersion) throw new SbomParseError("engineering_sbom_spec_invalid")
  if (!Array.isArray(document.components)) {
    throw new SbomParseError("engineering_sbom_components_invalid")
  }
  if (document.components.length > MAX_COMPONENTS) {
    throw new SbomParseError("engineering_sbom_components_invalid")
  }

  const components = []
  const seen = new Set()
  for (const component of document.components) {
    if (!component || typeof component !== "object" || Array.isArray(component)) continue
    const name = text(component.name, 200)
    const version = text(component.version, 200)
    if (!name || !version) continue
    const ecosystem = ecosystemOf(component)
    const key = safeKey(ecosystem, name)
    if (!key || seen.has(`${key}@${version}`)) continue
    seen.add(`${key}@${version}`)
    components.push({
      key,
      name,
      version,
      ecosystem,
      category: categoryOf(component, ecosystem),
      repositoryUrl: repositoryUrlOf(component),
    })
  }
  if (!Array.isArray(document.components))
    throw new SbomParseError("engineering_sbom_components_invalid")
  return {
    format: "cyclonedx-json",
    specVersion,
    componentCount: components.length,
    components,
  }
}
