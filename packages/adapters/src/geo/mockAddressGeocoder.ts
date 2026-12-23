// Dev-only street-address geocoder (05 §3.2), standing in for Google Geocoding until the key exists (H-item).
// Postal code → FSA centroid, nudged up to ~250 m by a hash of the street line so two addresses in one FSA differ.
// Quality is RANGE_INTERPOLATED when the line starts with a civic number, else APPROXIMATE (the page then asks the
// customer to fix the address: the pin confirm is P1). Never used outside devShortcuts; production fails closed.
import { createHash } from "node:crypto";
import { FSA_CENTROIDS } from "./fsaCentroids.ts";

export type GeocodeQuality = "ROOFTOP" | "RANGE_INTERPOLATED" | "GEOMETRIC_CENTER" | "APPROXIMATE";

export interface AddressQuery {
  readonly line1: string;
  readonly city: string;
  readonly province: string;
  readonly postalCode: string;
}

export interface GeocodedAddress {
  readonly lat: number;
  readonly lng: number;
  readonly quality: GeocodeQuality;
  /** Postal code as the geocoder normalized it ("M5V 2T6"). */
  readonly postalCode: string;
}

export function mockAddressGeocoder() {
  return {
    async geocodeAddress(q: AddressQuery): Promise<GeocodedAddress | null> {
      const compact = q.postalCode.replace(/[\s-]/g, "").toUpperCase();
      const area = FSA_CENTROIDS[compact.slice(0, 3)];
      if (!area || compact.length !== 6) return null;
      const h = createHash("sha256").update(q.line1.trim().toLowerCase()).digest();
      const nudge = (byte: number) => ((byte - 127.5) / 127.5) * 0.002;
      return {
        lat: Number((area.lat + nudge(h[0] ?? 128)).toFixed(6)),
        lng: Number((area.lng + nudge(h[1] ?? 128)).toFixed(6)),
        quality: /^\s*\d+[A-Za-z]?\b/.test(q.line1) ? "RANGE_INTERPOLATED" : "APPROXIMATE",
        postalCode: `${compact.slice(0, 3)} ${compact.slice(3)}`,
      };
    },
  };
}
