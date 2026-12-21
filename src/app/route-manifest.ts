/**
 * Typed route manifest for the EP-01 slice (EP-01-052).
 *
 * `@hivorr/shared` owns the approved route vocabulary and paths. This module
 * selects the slice subset: the only paths the EP-01 frontend may reach. Every
 * other approved family stays declared in the contract but is not registered
 * yet, so it cannot be reached by accident.
 */

import { ROUTES, ROUTE_IDS, type RouteDefinition, type RouteId } from "@hivorr/shared"

/** Every approved route family, for coverage checks and the future shells. */
export const APPROVED_ROUTE_IDS = ROUTE_IDS
export type ApprovedRouteId = RouteId

/** The EP-01 slice: auth, onboarding, session bootstrap and activity switch. */
export const SLICE_ROUTE_IDS = [
  "home",
  "login",
  "signup",
  "onboarding",
  "forgot-password",
  "reset-password",
  "verify-email",
  "activities",
  "wallet",
  "verification",
] as const

export type SliceRouteId = (typeof SLICE_ROUTE_IDS)[number]

export const SLICE_ROUTES: readonly RouteDefinition[] = SLICE_ROUTE_IDS.map((id) => ROUTES[id])

const SLICE_BY_PATH = new Map<string, RouteDefinition>(
  SLICE_ROUTES.map((route) => [route.path, route]),
)

export function isSliceRouteId(value: string): value is SliceRouteId {
  return (SLICE_ROUTE_IDS as readonly string[]).includes(value)
}

/**
 * Client (Hire) screens (EP-03-050). They live under the approved
 * `/explore/hire` route family plus the shared `/messages` and `/profile`
 * paths; the shared route vocabulary is unchanged.
 */
export const CLIENT_ROUTE_IDS = [
  "client-dashboard",
  "client-discover",
  "client-post-job",
  "client-jobs",
  "client-applications",
  "client-messages",
  "client-payments",
  "client-profile",
  "client-contracts",
] as const

export type ClientRouteId = (typeof CLIENT_ROUTE_IDS)[number]

export interface ClientRouteDefinition {
  readonly id: ClientRouteId
  readonly path: string
  readonly title: string
}

export const CLIENT_ROUTES: readonly ClientRouteDefinition[] = [
  { id: "client-dashboard", path: "/explore/hire", title: "Dashboard" },
  { id: "client-discover", path: "/explore/hire/services", title: "Find Services" },
  { id: "client-post-job", path: "/explore/hire/post-job", title: "Post a Job" },
  { id: "client-jobs", path: "/explore/hire/jobs", title: "My Jobs" },
  { id: "client-applications", path: "/explore/hire/applications", title: "Applications" },
  { id: "client-messages", path: "/messages", title: "Messages" },
  { id: "client-payments", path: "/explore/hire/payments", title: "Payments" },
  { id: "client-profile", path: "/profile", title: "Profile & Settings" },
  { id: "client-contracts", path: "/explore/hire/contracts", title: "Contracts" },
]

const CLIENT_BY_PATH = new Map<string, ClientRouteDefinition>(
  CLIENT_ROUTES.map((route) => [route.path, route]),
)

export function isClientRouteId(value: string): value is ClientRouteId {
  return (CLIENT_ROUTE_IDS as readonly string[]).includes(value)
}

/**
 * Professional (Offer services) screens (EP-03-051). They live under the
 * approved `/earn/services` route family; the shared route vocabulary is
 * unchanged. Dedicated subpaths keep the Client `/messages` and `/profile`
 * screens distinct while each role keeps its own shell.
 */
export const PROFESSIONAL_ROUTE_IDS = [
  "pro-dashboard",
  "pro-discover",
  "pro-jobs",
  "pro-messages",
  "pro-earnings",
  "pro-analysis",
  "pro-profile",
  "pro-contracts",
] as const

export type ProfessionalRouteId = (typeof PROFESSIONAL_ROUTE_IDS)[number]

export interface ProfessionalRouteDefinition {
  readonly id: ProfessionalRouteId
  readonly path: string
  readonly title: string
}

export const PROFESSIONAL_ROUTES: readonly ProfessionalRouteDefinition[] = [
  { id: "pro-dashboard", path: "/earn/services", title: "Dashboard" },
  { id: "pro-discover", path: "/earn/services/find-work", title: "Find Work" },
  { id: "pro-jobs", path: "/earn/services/jobs", title: "My Jobs" },
  { id: "pro-messages", path: "/earn/services/messages", title: "Messages" },
  { id: "pro-earnings", path: "/earn/services/earnings", title: "Earnings" },
  { id: "pro-analysis", path: "/earn/services/analysis", title: "Earnings Analysis" },
  { id: "pro-profile", path: "/earn/services/profile", title: "Profile & Settings" },
  { id: "pro-contracts", path: "/earn/services/contracts", title: "Contracts" },
]

const PROFESSIONAL_BY_PATH = new Map<string, ProfessionalRouteDefinition>(
  PROFESSIONAL_ROUTES.map((route) => [route.path, route]),
)

export function isProfessionalRouteId(value: string): value is ProfessionalRouteId {
  return (PROFESSIONAL_ROUTE_IDS as readonly string[]).includes(value)
}

function normalizePath(pathname: string): string {
  return pathname === "/" ? "/" : pathname.replace(/\/+$/, "") || "/"
}

/**
 * Resolve a pathname to a slice route. Query strings and fragments are the
 * caller's responsibility; this accepts a pathname only. Trailing slashes are
 * ignored, except for `/` itself.
 */
export function matchSlicePath(pathname: string): RouteDefinition | undefined {
  return SLICE_BY_PATH.get(normalizePath(pathname))
}

/** Resolve a pathname to a registered Client (Hire) route. */
export function matchClientPath(pathname: string): ClientRouteDefinition | undefined {
  return CLIENT_BY_PATH.get(normalizePath(pathname))
}

/** Resolve a pathname to a registered Professional (Offer services) route. */
export function matchProfessionalPath(pathname: string): ProfessionalRouteDefinition | undefined {
  return PROFESSIONAL_BY_PATH.get(normalizePath(pathname))
}

/** True when the path is a declared route family outside the registered routes. */
export function isApprovedButUnreachable(pathname: string): boolean {
  const normalized = normalizePath(pathname)
  if (
    SLICE_BY_PATH.has(normalized) ||
    CLIENT_BY_PATH.has(normalized) ||
    PROFESSIONAL_BY_PATH.has(normalized)
  ) {
    return false
  }
  return APPROVED_ROUTE_IDS.some((id) => {
    const pattern = ROUTES[id].path
    if (!pattern.includes(":")) return pattern === normalized
    const prefix = pattern.slice(0, pattern.indexOf(":"))
    return normalized.startsWith(prefix)
  })
}
