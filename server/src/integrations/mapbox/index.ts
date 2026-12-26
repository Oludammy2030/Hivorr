/**
 * Mapbox integration boundary (EP-04-013, D-04-03).
 *
 * Only the application composition root imports this integration to bind the
 * platform `GeoProvider` token. Feature modules consume `GeoService` and pure
 * helpers from the platform public interface; `scripts/lint-boundaries.mjs`
 * refuses direct feature-module imports of Mapbox or an SDK.
 */
export {
  MAPBOX_DEFAULT_BASE_URL,
  MAPBOX_MAX_RETRIES,
  MAPBOX_REQUEST_TIMEOUT_RANGE,
  MAPBOX_STATIC_STYLE,
  MapboxClient,
} from "./client"
export type { MapboxClientDependencies, MapboxClientOptions } from "./client"
export { MapboxGeoProvider } from "./adapter"
export type { MapboxGeoProviderDependencies, MapboxGeoProviderOptions } from "./adapter"
export { DeterministicGeoProvider } from "./fake"
