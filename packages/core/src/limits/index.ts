// Public surface of the limits module (specs/06 §10, migration 0019).
export { FAIL_CLOSED_RETRY_S, hitSharedLimit, sweepSharedLimits, type SharedLimit, type SharedLimiterDeps } from "./sharedRateLimit.ts";
export { mapsLookupAllowed, type MapsLookupUse } from "./mapsLookups.ts";
