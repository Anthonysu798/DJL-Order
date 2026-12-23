// Public surface of the search module.
export type { Geocoder, GeoPoint, ResolvedPlace } from "./ports.ts";
export { similarOpenStores, type SimilarStore } from "./similarStores.ts";
export { searchStores, type SearchDeps, type SearchOptions } from "./searchStores.ts";
