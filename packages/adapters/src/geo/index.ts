// Public surface of the geo module.
export { mockGeocoder, type Place } from "./mockGeocoder.ts";
export { mockAddressGeocoder, type AddressQuery, type GeocodedAddress, type GeocodeQuality } from "./mockAddressGeocoder.ts";
export { googleGeocoder } from "./google/googleGeocoder.ts";
export type { GoogleGeocodingConfig } from "./google/googleClient.ts";
