/**
 * Pure Hivorr Lab domain validation (EP-09-002).
 * No rendering, provider, network or UI logic.
 */
export const LAB_PROJECT_STATUSES = ["draft", "approved", "published", "archived"] as const
export type LabProjectStatus = (typeof LAB_PROJECT_STATUSES)[number]

export const LAB_TEMPLATE_CATEGORIES = [
  "flyer",
  "graphic",
  "document",
  "presentation",
  "report",
  "other",
] as const
export type LabTemplateCategory = (typeof LAB_TEMPLATE_CATEGORIES)[number]

export const LAB_ASSET_KINDS = ["image", "video", "audio", "document"] as const
export const LAB_ASSET_FORMATS = ["png", "jpg", "pdf", "svg", "mp4"] as const
export const LAB_EXPORT_FORMATS = ["png", "jpg", "pdf", "svg"] as const
export const LAB_SOURCE_MODULES = ["market", "services", "profile", "grow"] as const
export type LabSourceModule = (typeof LAB_SOURCE_MODULES)[number]

export function isLabProjectStatus(value: string): value is LabProjectStatus {
  return (LAB_PROJECT_STATUSES as readonly string[]).includes(value)
}

export function isLabTemplateCategory(value: string): value is LabTemplateCategory {
  return (LAB_TEMPLATE_CATEGORIES as readonly string[]).includes(value)
}

/** Deterministic project status transition table. */
const PROJECT_TRANSITIONS: Readonly<Record<LabProjectStatus, readonly LabProjectStatus[]>> = {
  draft: ["approved", "archived"],
  approved: ["published", "archived"],
  published: ["archived"],
  archived: [],
}

export function canTransitionLabProject(from: LabProjectStatus, to: LabProjectStatus): boolean {
  return PROJECT_TRANSITIONS[from].includes(to)
}

export function assertLabText(value: string, field: string, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new RangeError(`${field} must be between 1 and ${max} characters.`)
  }
  return trimmed
}

export function validateLabProjectInput(input: {
  readonly title: string
  readonly sourceModule?: string | null
  readonly sourceEntityId?: string | null
  readonly templateId?: string | null
}): { readonly title: string } {
  const title = assertLabText(input.title, "Project title", 200)
  const hasModule = input.sourceModule != null
  const hasEntity = input.sourceEntityId != null
  if (hasModule !== hasEntity) {
    throw new RangeError("sourceModule and sourceEntityId must be provided together.")
  }
  if (hasModule && !(LAB_SOURCE_MODULES as readonly string[]).includes(input.sourceModule!)) {
    throw new RangeError("Unknown Lab source module.")
  }
  return { title }
}

export function validateLabTemplateInput(input: {
  readonly name: string
  readonly category: string
}): { readonly name: string; readonly category: LabTemplateCategory } {
  const name = assertLabText(input.name, "Template name", 160)
  if (!isLabTemplateCategory(input.category)) {
    throw new RangeError("Unknown Lab template category.")
  }
  return { name, category: input.category }
}

export function validateLabBrandKitInput(input: { readonly name: string }): {
  readonly name: string
} {
  return { name: assertLabText(input.name, "Brand kit name", 120) }
}

export function validateLabAssetInput(input: {
  readonly kind: string
  readonly format: string
  readonly storageKey: string
  readonly sha256?: string
  readonly versionNumber?: number
}): { readonly storageKey: string } {
  if (!(LAB_ASSET_KINDS as readonly string[]).includes(input.kind)) {
    throw new RangeError("Unknown Lab asset kind.")
  }
  if (!(LAB_ASSET_FORMATS as readonly string[]).includes(input.format)) {
    throw new RangeError("Unknown Lab asset format.")
  }
  if (input.kind === "image" && !["png", "jpg", "svg"].includes(input.format)) {
    throw new RangeError("Image assets require png, jpg or svg format.")
  }
  const storageKey = assertLabText(input.storageKey, "Asset storage key", 500)
  if (!/^lab\/[a-z0-9][a-z0-9/_.-]*$/i.test(storageKey) || storageKey.includes("..")) {
    throw new RangeError("Asset storage key must be a canonical lab/ path.")
  }
  if (input.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(input.sha256)) {
    throw new RangeError("Asset sha256 must be 64 lowercase hex characters.")
  }
  if (
    input.versionNumber !== undefined &&
    (!Number.isSafeInteger(input.versionNumber) || input.versionNumber < 1)
  ) {
    throw new RangeError("Asset version must be a positive integer.")
  }
  return { storageKey }
}

export function validateLabExportInput(input: {
  readonly format: string
  readonly idempotencyKey: string
}): void {
  if (!(LAB_EXPORT_FORMATS as readonly string[]).includes(input.format)) {
    throw new RangeError("Unknown Lab export format.")
  }
  if (input.idempotencyKey.trim().length < 8 || input.idempotencyKey.trim().length > 120) {
    throw new RangeError("Export idempotency key must be between 8 and 120 characters.")
  }
}

/** Creative assets are never verification/dispute/financial evidence. */
export function isLabAssetEvidenceAdmissible(): false {
  return false
}
