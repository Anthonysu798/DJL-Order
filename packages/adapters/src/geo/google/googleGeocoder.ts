// Google Geocoding behind the two ports the app uses (05 §3.2, 06 §5.1): a coarse area for search, a precise point for a
// street address. Labels are what the person typed, never Google's text, so no Google attribution is needed on our pages.
import { AppError } from "@maple/contracts";
import type { AddressQuery, GeocodedAddress, GeocodeQuality } from "../mockAddressGeocoder.ts";
import { mockGeocoder, type Place } from "../mockGeocoder.ts";
import { googleGeocode, GeocodeFailure, type GoogleGeocodingConfig, type GoogleResult } from "./googleClient.ts";

const AREA_TYPES = new Set(["postal_code", "postal_code_prefix", "locality", "sublocality", "neighborhood", "colloquial_area", "administrative_area_level_3"]);
const QUALITIES = new Set<string>(["ROOFTOP", "RANGE_INTERPOLATED", "GEOMETRIC_CENTER", "APPROXIMATE"]);
const POSTAL = /^([A-Z]\d[A-Z])(\d[A-Z]\d)?$/;
const CACHE_MS = 24 * 3_600_000; // Google allows 30 days (Service Specific Terms §6.3.1)
const CACHE_MAX = 2_000;
const round2 = (n: number): number => Math.round(n * 100) / 100;

const unavailable = () => new AppError("PROVIDER_UNAVAILABLE", "Address lookup isn't available right now. Try again in a minute.");

function areaCache(now: () => number) {
  const kept = new Map<string, { until: number; place: Place | null }>();
  return {
    get(key: string): Place | null | undefined {
      const hit = kept.get(key);
      return hit && hit.until > now() ? hit.place : undefined;
    },
    set(key: string, place: Place | null) {
      kept.delete(key);
      const oldest = kept.keys().next();
      if (kept.size >= CACHE_MAX && !oldest.done) kept.delete(oldest.value);
      kept.set(key, { until: now() + CACHE_MS, place });
    },
  };
}

const numbersIn = (s: string): Set<string> => new Set(s.toUpperCase().match(/\d+[A-Z]?/g));

/** The number must be the one typed: Google may answer with a neighbour, and v4 has no "partial match" flag. */
function quality(r: GoogleResult, line1: string): GeocodeQuality {
  const number = r.addressComponents.find((c) => c.types.includes("street_number"))?.longText;
  const typed = numbersIn(line1);
  const same = number !== undefined && [...numbersIn(number)].some((n) => typed.has(n));
  return same && QUALITIES.has(r.granularity) ? (r.granularity as GeocodeQuality) : "APPROXIMATE";
}

export function googleGeocoder(config: GoogleGeocodingConfig, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
  const cache = areaCache(now);
  const table = mockGeocoder(); // our own small table: "near you" labels, and search when Google can't answer

  async function area(key: string, query: Record<string, string>, label: string, prefix: string): Promise<Place | null> {
    const kept = cache.get(key);
    if (kept !== undefined) return kept;
    const hit = (await googleGeocode(config, "search", query, fetchImpl)).find((r) => r.types.some((t) => AREA_TYPES.has(t)));
    // Two decimals (about 1 km), always marked approximate: never a rooftop, whatever was asked (AGENTS §5).
    const place = hit ? { lat: round2(hit.location.latitude), lng: round2(hit.location.longitude), label, postalPrefix: prefix, approximate: true } : null;
    cache.set(key, place);
    return place;
  }

  return {
    async resolve(input: { readonly postalCode?: string; readonly text?: string }): Promise<Place | null> {
      const text = input.text?.replace(/\s+/g, " ").trim() ?? "";
      const postal = POSTAL.exec((input.postalCode ?? text).replace(/[\s-]/g, "").toUpperCase());
      // Digits that aren't a postal code look like a street address: never sent (coarse places only).
      if (!postal && (text === "" || /\d/.test(text))) return null;
      try {
        if (postal) return await area(`p:${postal[0]}`, { postalCode: postal[2] ? `${postal[1]} ${postal[2]}` : postal[0] }, postal[1] ?? "", postal[1] ?? "");
        return await area(`t:${text.toLowerCase()}`, { addressLines: text }, text, "");
      } catch (error) {
        if (!(error instanceof GeocodeFailure)) throw error;
        const known = await table.resolve(postal ? { postalCode: postal[0] } : { text });
        if (known) return known;
        throw unavailable();
      }
    },
    nearestArea: table.nearestArea,
    async geocodeAddress(q: AddressQuery): Promise<GeocodedAddress | null> {
      const query = { addressLines: q.line1, locality: q.city, administrativeArea: q.province, postalCode: q.postalCode };
      const found = await googleGeocode(config, "address", query, fetchImpl).catch((error: unknown) => {
        throw error instanceof GeocodeFailure ? unavailable() : error;
      });
      const r = found[0];
      if (!r) return null;
      return { lat: r.location.latitude, lng: r.location.longitude, quality: quality(r, q.line1), postalCode: r.postalAddress?.postalCode ?? "" };
    },
  };
}
