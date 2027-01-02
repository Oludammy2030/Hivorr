/**
 * Public interface of the Hivorr Lab module (EP-09-002).
 * Other modules import from this file only. No HTTP controller or UI exists in
 * this foundation task; rendering/export, uploads, contextual entry and AI are
 * separate later tasks.
 */
export { LabService } from "./lab.service"
export type { LabProjectView } from "./lab.service"
