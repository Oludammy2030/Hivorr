/**
 * Shared client runtime helpers for the main application.
 *
 * One API client instance per bundle; the base URL is injected at build time
 * and defaults to the same-origin `/api` edge rewrite. Feature modules import
 * these helpers from here rather than creating their own client or duplicating
 * refusal handling.
 */
export { apiClient } from "./api-client"
export { denialFrom } from "./denial-from"
export { expectResult } from "./expect-result"
