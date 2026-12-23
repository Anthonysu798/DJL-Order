// One GET to the Geocoding API v4. The key travels in a header; the address has to go in the query string (the API has no
// POST form), so nothing here ever logs or throws a URL. Failures carry a status only.
// Docs (fetched 2026-12-22): https://developers.google.com/maps/documentation/geocoding/geocoding ·
// https://developers.google.com/maps/documentation/geocoding/reference/rest/v4/GeocodeResult · …/geocoding/choose-fields
import { z } from "zod";

const ENDPOINT = "https://geocode.googleapis.com/v4/geocode/address";
const FIELDS = "results.location,results.granularity,results.types,results.postalAddress.regionCode,results.postalAddress.postalCode,results.addressComponents.longText,results.addressComponents.types";

/** A coarse area for search, or the street address of an order or a restaurant. */
export type LookupUse = "search" | "address";

export interface GoogleGeocodingConfig {
  readonly apiKey: string;
  readonly timeoutMs?: number;
  /** Counts one paid lookup; false = over the cap, don't call. */
  readonly allow?: (use: LookupUse) => Promise<boolean>;
  /** Told about a failed lookup: an HTTP status, "network", "shape" or "capped". Never the address. */
  readonly onFailure?: (reason: string) => void;
}

const Result = z.object({
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  granularity: z.string().default("APPROXIMATE"),
  types: z.array(z.string()).default([]),
  postalAddress: z.object({ regionCode: z.string().optional(), postalCode: z.string().optional() }).optional(),
  addressComponents: z.array(z.object({ longText: z.string().optional(), types: z.array(z.string()).default([]) })).default([]),
});
const Answer = z.object({ results: z.array(Result).default([]) });
export type GoogleResult = z.infer<typeof Result>;

export class GeocodeFailure extends Error {
  override readonly name = "GeocodeFailure";
}

/** Results in Canada only. v4 has no hard country filter, so the answer is filtered here. */
export async function googleGeocode(config: GoogleGeocodingConfig, use: LookupUse, address: Record<string, string>, fetchImpl: typeof fetch): Promise<GoogleResult[]> {
  const fail = (reason: string): never => {
    config.onFailure?.(reason);
    throw new GeocodeFailure(`geocoding failed (${reason})`);
  };
  if (config.allow && !(await config.allow(use))) return fail("capped");
  const url = new URL(ENDPOINT);
  for (const [k, v] of Object.entries({ ...address, regionCode: "CA" })) url.searchParams.set(`address.${k}`, v);
  url.searchParams.set("regionCode", "ca");
  url.searchParams.set("languageCode", "en");
  let body: unknown;
  try {
    const res = await fetchImpl(url, {
      headers: { "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": FIELDS }, redirect: "error", signal: AbortSignal.timeout(config.timeoutMs ?? 4_000),
    });
    if (!res.ok) return fail(`http_${res.status}`); // a bad key is a 400 too, so no 4xx means "no such address"
    body = await res.json();
  } catch (error) {
    if (error instanceof GeocodeFailure) throw error;
    return fail("network");
  }
  const parsed = Answer.safeParse(body);
  if (!parsed.success) return fail("shape");
  return parsed.data.results.filter((r) => r.postalAddress?.regionCode === "CA");
}
