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

/**
 * Local Market (Buy) screens (EP-04-050). They live under the approved
 * `/explore/market` route family; the shared route vocabulary is unchanged.
 */
export const MARKET_ROUTE_IDS = [
  "market-home",
  "market-browse",
  "market-saved",
  "market-product",
  "market-cart",
  "market-checkout",
  "market-order-confirmation",
  "market-orders",
  "market-order-detail",
  "market-payments",
  "market-profile",
] as const

export type MarketRouteId = (typeof MARKET_ROUTE_IDS)[number]

export interface MarketRouteDefinition {
  readonly id: MarketRouteId
  readonly path: string
  readonly title: string
}

export const MARKET_ROUTES: readonly MarketRouteDefinition[] = [
  { id: "market-home", path: "/explore/market", title: "Local Market" },
  { id: "market-browse", path: "/explore/market/browse", title: "Browse Products" },
  { id: "market-saved", path: "/explore/market/saved", title: "Saved Products" },
  {
    id: "market-product",
    path: "/explore/market/products/:productId",
    title: "Product Details",
  },
  { id: "market-cart", path: "/explore/market/cart", title: "Cart" },
  { id: "market-checkout", path: "/explore/market/checkout", title: "Checkout" },
  {
    id: "market-order-confirmation",
    path: "/explore/market/orders/:orderId/confirmation",
    title: "Order Confirmation",
  },
  { id: "market-orders", path: "/explore/market/orders", title: "Orders" },
  {
    id: "market-order-detail",
    path: "/explore/market/orders/:orderId",
    title: "Order Details",
  },
  { id: "market-payments", path: "/explore/market/payments", title: "Payments" },
  { id: "market-profile", path: "/explore/market/profile", title: "Profile" },
]

/**
 * Errand requester screens (EP-04-052). They live under the approved
 * `/explore/errands` route family; the shared route vocabulary is unchanged.
 */
export const ERRAND_ROUTE_IDS = [
  "errand-home",
  "errand-create",
  "errand-review",
  "errand-history",
  "errand-tracking",
  "errand-tracking-detail",
  "errand-payments",
  "errand-profile",
] as const

export type ErrandRouteId = (typeof ERRAND_ROUTE_IDS)[number]

export interface ErrandRouteDefinition {
  readonly id: ErrandRouteId
  readonly path: string
  readonly title: string
}

export const ERRAND_ROUTES: readonly ErrandRouteDefinition[] = [
  { id: "errand-home", path: "/explore/errands", title: "Errand Dashboard" },
  { id: "errand-create", path: "/explore/errands/new", title: "Send an Errand" },
  {
    id: "errand-review",
    path: "/explore/errands/:errandId/review",
    title: "Review Errand",
  },
  { id: "errand-history", path: "/explore/errands/history", title: "My Errands" },
  { id: "errand-tracking", path: "/explore/errands/tracking", title: "Active Tracking" },
  {
    id: "errand-tracking-detail",
    path: "/explore/errands/:errandId/tracking",
    title: "Track Errand",
  },
  { id: "errand-payments", path: "/explore/errands/payments", title: "Payments" },
  { id: "errand-profile", path: "/explore/errands/profile", title: "Profile" },
]

/**
 * Seller (Sell) screens (EP-04-051). They live under the approved `/earn/sell`
 * route family; the shared route vocabulary is unchanged.
 */
export const SELLER_ROUTE_IDS = [
  "seller-home",
  "seller-products",
  "seller-listing",
  "seller-orders",
  "seller-inventory",
  "seller-invoices",
  "seller-analytics",
  "seller-earnings",
  "seller-profile",
] as const

export type SellerRouteId = (typeof SELLER_ROUTE_IDS)[number]

export interface SellerRouteDefinition {
  readonly id: SellerRouteId
  readonly path: string
  readonly title: string
}

export const SELLER_ROUTES: readonly SellerRouteDefinition[] = [
  { id: "seller-home", path: "/earn/sell", title: "Seller Workspace" },
  { id: "seller-products", path: "/earn/sell/products", title: "Products" },
  { id: "seller-listing", path: "/earn/sell/products/new", title: "Create Listing" },
  { id: "seller-orders", path: "/earn/sell/orders", title: "Seller Orders" },
  { id: "seller-inventory", path: "/earn/sell/inventory", title: "Inventory" },
  { id: "seller-invoices", path: "/earn/sell/invoices", title: "Invoices" },
  { id: "seller-analytics", path: "/earn/sell/analysis", title: "Sales Analysis" },
  { id: "seller-earnings", path: "/earn/sell/earnings", title: "Earnings" },
  { id: "seller-profile", path: "/earn/sell/profile", title: "Profile" },
]

/**
 * Logistics provider screens (EP-04-053) and the EP-04-054 rider
 * delivery-detail route. They live under the approved `/earn/logistics` route
 * family; the shared route vocabulary is unchanged.
 */
export const LOGISTICS_ROUTE_IDS = [
  "logistics-home",
  "logistics-requests",
  "logistics-active",
  "logistics-history",
  "logistics-earnings",
  "logistics-analysis",
  "logistics-profile",
  "logistics-provider",
  "logistics-delivery-detail",
] as const

export type LogisticsRouteId = (typeof LOGISTICS_ROUTE_IDS)[number]

export interface LogisticsRouteDefinition {
  readonly id: LogisticsRouteId
  readonly path: string
  readonly title: string
}

export const LOGISTICS_ROUTES: readonly LogisticsRouteDefinition[] = [
  { id: "logistics-home", path: "/earn/logistics", title: "Logistics Provider" },
  { id: "logistics-requests", path: "/earn/logistics/requests", title: "Available Requests" },
  { id: "logistics-active", path: "/earn/logistics/active", title: "Active Assignments" },
  { id: "logistics-history", path: "/earn/logistics/history", title: "Delivery History" },
  { id: "logistics-earnings", path: "/earn/logistics/earnings", title: "Earnings" },
  { id: "logistics-analysis", path: "/earn/logistics/analysis", title: "Analysis" },
  { id: "logistics-profile", path: "/earn/logistics/profile", title: "Profile" },
  { id: "logistics-provider", path: "/earn/logistics/provider", title: "Provider Details" },
  {
    id: "logistics-delivery-detail",
    path: "/earn/logistics/history/:assignmentId",
    title: "Delivery Details",
  },
]

function pathSegments(value: string): string[] {
  return normalizePath(value).split("/").filter(Boolean)
}

function routeMatches(route: { readonly path: string }, pathname: string): boolean {
  const pattern = pathSegments(route.path)
  const candidate = pathSegments(pathname)
  if (pattern.length !== candidate.length) return false
  return pattern.every((segment, index) =>
    segment.startsWith(":") ? Boolean(candidate[index]) : segment === candidate[index],
  )
}

/** Resolve a pathname to a registered Local Market (Buy) route. */
export function matchMarketPath(pathname: string): MarketRouteDefinition | undefined {
  return MARKET_ROUTES.find((route) => routeMatches(route, pathname))
}

/** Extract the path parameter for a matched market route (for example `productId`). */
export function marketRouteParam(
  route: MarketRouteDefinition,
  pathname: string,
  name: string,
): string | undefined {
  return routeParamFor(route.path, pathname, name)
}

/** Resolve a pathname to a registered Errand requester route. */
export function matchErrandPath(pathname: string): ErrandRouteDefinition | undefined {
  return ERRAND_ROUTES.find((route) => routeMatches(route, pathname))
}

/** Extract the path parameter for a matched errand route (for example `errandId`). */
export function errandRouteParam(
  route: ErrandRouteDefinition,
  pathname: string,
  name: string,
): string | undefined {
  return routeParamFor(route.path, pathname, name)
}

/** Resolve a pathname to a registered Seller (Sell) route. */
export function matchSellerPath(pathname: string): SellerRouteDefinition | undefined {
  return SELLER_ROUTES.find((route) => routeMatches(route, pathname))
}

/** Extract the path parameter for a matched seller route (currently none). */
export function sellerRouteParam(
  route: SellerRouteDefinition,
  pathname: string,
  name: string,
): string | undefined {
  return routeParamFor(route.path, pathname, name)
}

/** Resolve a pathname to a registered Logistics provider route. */
export function matchLogisticsPath(pathname: string): LogisticsRouteDefinition | undefined {
  return LOGISTICS_ROUTES.find((route) => routeMatches(route, pathname))
}

/** Extract the path parameter (for example `:assignmentId`) for a matched logistics route. */
export function logisticsRouteParam(
  route: LogisticsRouteDefinition,
  pathname: string,
  name: string,
): string | undefined {
  return routeParamFor(route.path, pathname, name)
}

function routeParamFor(patternPath: string, pathname: string, name: string): string | undefined {
  const pattern = pathSegments(patternPath)
  const candidate = pathSegments(pathname)
  if (pattern.length !== candidate.length) return undefined
  const index = pattern.indexOf(`:${name}`)
  if (index < 0) return undefined
  return candidate[index]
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
    PROFESSIONAL_BY_PATH.has(normalized) ||
    matchMarketPath(normalized) ||
    matchErrandPath(normalized) ||
    matchSellerPath(normalized) ||
    matchLogisticsPath(normalized)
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
