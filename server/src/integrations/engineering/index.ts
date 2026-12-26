export {
  EngineeringSourceError,
  MAX_OSV_BATCH_TARGETS,
  MAX_SOURCE_RESPONSE_BYTES,
  NPM_REGISTRY_ORIGIN,
  OSV_API_ORIGIN,
  fetchNpmLatestReleases,
  fetchOsvMatches,
  targetKeyOf,
} from "./sources"
export type {
  NpmLatestRelease,
  NpmReleaseFailure,
  NpmReleaseFetchResult,
  NpmWatchTarget,
  OsvAdvisoryRecord,
  OsvFetchFailure,
  OsvFetchResult,
  OsvMatchRecord,
  OsvWatchTarget,
  SourceFetchOptions,
} from "./sources"
