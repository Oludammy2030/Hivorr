import {
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  dispatchCandidateInputSchema,
  type AssignmentContextType,
  type DispatchCandidateInput,
  type DispatchResult,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import type { TransactionContext } from "../../db/transaction"
import { Ep04DispatchError, rankDispatch } from "../../domain/ep04-dispatch"
import type { GeoService } from "../platform"
import { getErrandDispatchContext } from "../errands"
import { listAccountKycTiers, listActiveAccountIds } from "../identity"
import { listVerifiedPayoutAccountIds } from "../finance"
import { getOrderDispatchContext } from "../market"
import { listAccountLogisticsEligibility } from "../profile"
import {
  isRequestDispatchEligible,
  providerServiceAreaMatches,
  providerTransportMatches,
} from "./domain/logistics"
import {
  listActiveAssignmentProviderIds,
  listDispatchProviderProfiles,
  type DispatchProviderProfileRecord,
} from "./dispatch-store"

/**
 * Server-side dispatch candidate evaluation (EP-04-020).
 *
 * Loads request/context and provider inputs only from owning module public
 * read models; computes provider/request coordinates through the platform
 * `GeoService` (never direct Mapbox), applies the deterministic `ep04-v1`
 * pure engine and fails closed on geo/config errors. No client score, weight,
 * distance, radius, eligibility or priority input exists.
 */
export interface DispatchRequestContext {
  readonly contextType: AssignmentContextType
  readonly contextId: string
  /** Buyer for an order; requester for an errand. */
  readonly ownerAccountId: string
  /** Order seller (null for errands); also excluded from provider candidates. */
  readonly sellerAccountId: string | null
  readonly status: string
  readonly assignedProviderAccountId: string | null
  readonly pickupArea: string
  readonly dropoffArea: string
  readonly locationArea: string
}

export const MAXIMUM_DISPATCH_CANDIDATES = 500

export async function loadDispatchRequestContext(
  transaction: TransactionContext,
  contextType: AssignmentContextType,
  contextId: string,
): Promise<DispatchRequestContext | null> {
  if (contextType === "order") {
    const order = await getOrderDispatchContext(transaction, { orderId: contextId })
    if (!order) return null
    return {
      contextType,
      contextId: order.id,
      ownerAccountId: order.ownerAccountId,
      sellerAccountId: order.sellerAccountId,
      status: order.status,
      assignedProviderAccountId: order.assignedProviderAccountId,
      pickupArea: order.pickupArea,
      dropoffArea: order.dropoffArea,
      locationArea: order.locationArea,
    }
  }
  const errand = await getErrandDispatchContext(transaction, { errandId: contextId })
  if (!errand) return null
  return {
    contextType,
    contextId: errand.id,
    ownerAccountId: errand.ownerAccountId,
    sellerAccountId: null,
    status: errand.status,
    assignedProviderAccountId: errand.assignedProviderAccountId,
    pickupArea: errand.pickupArea,
    dropoffArea: errand.dropoffArea,
    locationArea: errand.locationArea,
  }
}

interface ProviderSnapshot {
  readonly accountId: string
  readonly hasProfile: boolean
  readonly serviceAreaText: string | null
  readonly transportType: string | null
  readonly availability: string | null
  readonly active: boolean
}

function snapshotFromProfile(profile: DispatchProviderProfileRecord): ProviderSnapshot {
  return {
    accountId: profile.accountId,
    hasProfile: true,
    serviceAreaText: profile.serviceAreaText,
    transportType: profile.transportType,
    availability: profile.availability,
    active: profile.active,
  }
}

function missingProfileSnapshot(accountId: string): ProviderSnapshot {
  return {
    accountId,
    hasProfile: false,
    serviceAreaText: null,
    transportType: null,
    availability: null,
    active: false,
  }
}

export interface DispatchEvaluation {
  readonly request: DispatchRequestContext
  readonly candidates: readonly DispatchCandidateInput[]
  readonly result: DispatchResult
}

export interface DispatchEvaluationOptions {
  /** Acceptance revalidation evaluates the accepting provider only. */
  readonly onlyProviderAccountId?: string | undefined
}

async function geocodeRequired(geo: GeoService, address: string, label: string) {
  try {
    const response = await geo.geocode({ address })
    const first = response.results[0]
    if (!first) {
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        `The ${label} location could not be resolved.`,
        503,
      )
    }
    return first.coordinate
  } catch {
    throw new ApiError(
      "GEO_PROVIDER_UNAVAILABLE",
      `The ${label} location could not be resolved.`,
      503,
    )
  }
}

async function geocodeOptional(geo: GeoService, address: string) {
  if (address.trim().length < 3) return null
  try {
    const response = await geo.geocode({ address })
    return response.results[0]?.coordinate ?? null
  } catch {
    throw new ApiError(
      "GEO_PROVIDER_UNAVAILABLE",
      "A provider service area could not be resolved.",
      503,
    )
  }
}

export async function evaluateDispatchCandidates(
  transaction: TransactionContext,
  geo: GeoService,
  config: { readonly radiusMetres: number },
  request: DispatchRequestContext,
  options: DispatchEvaluationOptions = {},
): Promise<DispatchEvaluation> {
  const allProfiles = await listDispatchProviderProfiles(
    transaction,
    request.contextType,
    request.contextId,
  )
  let snapshots: ProviderSnapshot[]
  if (options.onlyProviderAccountId !== undefined) {
    const profile = allProfiles.find((entry) => entry.accountId === options.onlyProviderAccountId)
    snapshots = [
      profile
        ? snapshotFromProfile(profile)
        : missingProfileSnapshot(options.onlyProviderAccountId),
    ]
  } else {
    snapshots = allProfiles.slice(0, MAXIMUM_DISPATCH_CANDIDATES).map(snapshotFromProfile)
  }

  const accountIds = snapshots.map((snapshot) => snapshot.accountId)
  const activeAccounts = await listActiveAccountIds(transaction.client, accountIds)
  const kycTiers = await listAccountKycTiers(transaction.client, accountIds)
  const logisticsEligibility = await listAccountLogisticsEligibility(transaction.client, accountIds)
  const payoutAccounts = await listVerifiedPayoutAccountIds(transaction.client, accountIds)
  const activeAssignmentProviders = await listActiveAssignmentProviderIds(
    transaction,
    request.contextType,
    request.contextId,
    accountIds,
  )
  const requestCoordinate = await geocodeRequired(geo, request.locationArea, "request")
  const requestEligible = isRequestDispatchEligible(
    request.contextType,
    request.status,
    request.assignedProviderAccountId,
  )

  const coordinates = new Map<string, { latitude: number; longitude: number }>()
  if (snapshots.length > 0) {
    for (const snapshot of snapshots) {
      if (!snapshot.hasProfile || !snapshot.serviceAreaText) continue
      const coordinate = await geocodeOptional(geo, snapshot.serviceAreaText)
      if (coordinate) coordinates.set(snapshot.accountId, coordinate)
    }
  }

  const radiusByProvider = new Map<string, { distanceMetres: number; withinRadius: boolean }>()
  if (coordinates.size > 0) {
    try {
      const radius = await geo.radius({
        origin: requestCoordinate,
        radiusMetres: config.radiusMetres,
        candidates: snapshots
          .filter((snapshot) => coordinates.has(snapshot.accountId))
          .map((snapshot) => ({
            id: snapshot.accountId,
            coordinate: coordinates.get(snapshot.accountId)!,
          })),
      })
      for (const candidate of radius.candidates) {
        radiusByProvider.set(candidate.id, {
          distanceMetres: candidate.distanceMetres,
          withinRadius: candidate.withinRadius,
        })
      }
    } catch {
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        "The dispatch radius could not be computed.",
        503,
      )
    }
  }

  const candidates: DispatchCandidateInput[] = snapshots.map((snapshot) => {
    const radius = radiusByProvider.get(snapshot.accountId) ?? {
      distanceMetres: config.radiusMetres + 1,
      withinRadius: false,
    }
    const eligibility = logisticsEligibility.get(snapshot.accountId)
    const kycTier = kycTiers.get(snapshot.accountId) ?? "tier_0"
    const parsed = dispatchCandidateInputSchema.parse({
      providerAccountId: snapshot.accountId,
      distanceMetres: radius.distanceMetres,
      withinRadius: radius.withinRadius === true,
      serviceAreaMatch:
        snapshot.hasProfile &&
        providerServiceAreaMatches(snapshot.serviceAreaText, [
          request.pickupArea,
          request.dropoffArea,
          request.locationArea,
        ]),
      transportMatch: snapshot.hasProfile && providerTransportMatches(snapshot.transportType),
      providerProfileActive: snapshot.hasProfile && snapshot.active,
      providerAvailable: snapshot.hasProfile && snapshot.availability === "AVAILABLE",
      accountActive: activeAccounts.has(snapshot.accountId),
      activityActive: eligibility?.logisticsActive === true,
      identityApproved: eligibility?.identityApproved === true,
      logisticsApproved: eligibility?.logisticsApproved === true,
      kycEligible: (FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(kycTier),
      payoutDestinationVerified: payoutAccounts.has(snapshot.accountId),
      hasActiveAssignment: activeAssignmentProviders.has(snapshot.accountId),
      isRequesterAccount:
        snapshot.accountId === request.ownerAccountId ||
        snapshot.accountId === request.sellerAccountId,
      requestEligible,
    })
    return parsed
  })

  try {
    const result = rankDispatch({ candidates })
    return { request, candidates, result }
  } catch (error) {
    if (error instanceof Ep04DispatchError) {
      throw new ApiError("VALIDATION_FAILED", error.message, 400)
    }
    throw error
  }
}
