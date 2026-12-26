import { z } from "zod"

/**
 * Platform geo vocabulary (EP-04).
 *
 * Geo is a platform capability behind `GeoProvider` (D-04-03); feature modules
 * consume these contracts through the platform public interface and never call
 * Mapbox directly. Requests are strict: no client-supplied distance, radius
 * eligibility, score or provider token is accepted.
 */
export const GEO_PROVIDER_IDS = ["mapbox"] as const

export type GeoProviderId = (typeof GEO_PROVIDER_IDS)[number]

export const geoProviderIdSchema = z.enum(GEO_PROVIDER_IDS)

export const geoCoordinateSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

export type GeoCoordinate = z.infer<typeof geoCoordinateSchema>

/**
 * Participant-facing address shape. Exact addresses stay participant-scoped
 * and are never exposed in request-pool projections, logs or notifications
 * (G0-05 baseline).
 */
export const postalAddressSchema = z.strictObject({
  recipientName: z.string().min(1).max(160),
  phone: z.string().min(6).max(32),
  addressLine1: z.string().min(3).max(200),
  addressLine2: z.string().max(200).optional(),
  city: z.string().min(1).max(120),
  state: z.string().min(1).max(120),
  country: z.string().regex(/^[A-Z]{2}$/),
  postalCode: z.string().min(1).max(20).optional(),
})

export type PostalAddress = z.infer<typeof postalAddressSchema>

export const geocodingQuerySchema = z.strictObject({
  address: z.string().min(3).max(400),
  limit: z.number().int().min(1).max(5).optional(),
})

export type GeocodingQuery = z.infer<typeof geocodingQuerySchema>

export const geocodingResultSchema = z.strictObject({
  formattedAddress: z.string().min(1).max(400),
  coordinate: geoCoordinateSchema,
  placeId: z.string().min(1).max(200).nullable(),
})

export type GeocodingResult = z.infer<typeof geocodingResultSchema>

export const geocodingResponseSchema = z.strictObject({
  results: z.array(geocodingResultSchema).max(5),
})

export type GeocodingResponse = z.infer<typeof geocodingResponseSchema>

export const geoDistanceQuerySchema = z.strictObject({
  from: geoCoordinateSchema,
  to: geoCoordinateSchema,
})

export type GeoDistanceQuery = z.infer<typeof geoDistanceQuerySchema>

export const geoDistanceResultSchema = z.strictObject({
  distanceMetres: z.number().int().nonnegative(),
})

export type GeoDistanceResult = z.infer<typeof geoDistanceResultSchema>

export const geoRadiusCandidateInputSchema = z.strictObject({
  id: z.string().min(1).max(128),
  coordinate: geoCoordinateSchema,
})

export type GeoRadiusCandidateInput = z.infer<typeof geoRadiusCandidateInputSchema>

export const geoRadiusInputSchema = z.strictObject({
  origin: geoCoordinateSchema,
  radiusMetres: z.number().int().positive(),
  candidates: z.array(geoRadiusCandidateInputSchema).max(500),
})

export type GeoRadiusInput = z.infer<typeof geoRadiusInputSchema>

export const geoRadiusCandidateResultSchema = z.strictObject({
  id: z.string().min(1).max(128),
  distanceMetres: z.number().int().nonnegative(),
  withinRadius: z.boolean(),
})

export type GeoRadiusCandidateResult = z.infer<typeof geoRadiusCandidateResultSchema>

export const geoRadiusResultSchema = z.strictObject({
  candidates: z.array(geoRadiusCandidateResultSchema).max(500),
})

export type GeoRadiusResult = z.infer<typeof geoRadiusResultSchema>

export const staticMapRequestSchema = z.strictObject({
  center: geoCoordinateSchema.optional(),
  markers: z.array(geoCoordinateSchema).max(25).optional(),
  zoom: z.number().int().min(1).max(22).optional(),
  width: z.number().int().min(64).max(1280).optional(),
  height: z.number().int().min(64).max(1280).optional(),
})

export type StaticMapRequest = z.infer<typeof staticMapRequestSchema>

export const staticMapResultSchema = z.strictObject({
  url: z.string().min(1).max(2048),
  expiresAt: z.string().datetime().nullable(),
})

export type StaticMapResult = z.infer<typeof staticMapResultSchema>
