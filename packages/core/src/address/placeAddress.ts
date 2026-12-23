// A typed street address → clean fields and a precise point (05 §3.1–3.2, EC-130). Used by checkout and the address
// book. The address is never echoed in errors or logs.
import type { AddressQuery, GeocodedAddress } from "@maple/adapters";
import { AppError } from "@maple/contracts";
import { cleanAddressText, cleanCustomerText, normalizePostalCode, postalMatchesProvince, type Province } from "@maple/domain";
import { mappingDomainErrors } from "../cart/index.ts";

const PRECISE = new Set(["ROOFTOP", "RANGE_INTERPOLATED"]);

export interface TypedAddress {
  readonly line1: string; readonly line2: string | null; readonly city: string; readonly province: string; readonly postal_code: string; readonly notes: string | null;
}
export interface PlacedAddress {
  readonly address: TypedAddress & { readonly lat: number; readonly lng: number };
  readonly quality: string;
}

function required(value: string | null, field: string): string {
  if (!value) throw new AppError("VALIDATION_FAILED", "This field is required", { field });
  return value;
}

/** Cleaned fields; postal code normalized and consistent with the province (cross-province is refused, 05 §3.1). */
export async function cleanAddress(a: TypedAddress): Promise<TypedAddress> {
  const postal = await mappingDomainErrors(async () => normalizePostalCode(a.postal_code));
  if (!postalMatchesProvince(postal, a.province as Province)) {
    throw new AppError("VALIDATION_FAILED", "The postal code doesn't match the province", { field: "postal_code" });
  }
  return {
    line1: required(cleanAddressText(a.line1, 120), "line1"), line2: cleanAddressText(a.line2, 40), city: required(cleanAddressText(a.city, 60), "city"),
    province: a.province, postal_code: postal, notes: cleanCustomerText(a.notes, 280).text,
  };
}

/** The geocoder's postal code must agree with what was typed (same FSA, same province): a point snapped across a border
 * would otherwise slip past the cross-province rule and the tax province (05 §3.1). */
async function geocodedPostal(typed: string, found: string, province: string): Promise<string> {
  const postal = await mappingDomainErrors(async () => normalizePostalCode(found)).catch(() => null);
  if (!postal || postal.slice(0, 3) !== typed.slice(0, 3) || !postalMatchesProvince(postal, province as Province)) {
    throw new AppError("ADDRESS_NOT_FOUND", "We couldn't find that address. Check the street and postal code.");
  }
  return postal;
}

/** Costs one geocode: callers rate-limit first. */
export async function placeAddress(geocode: (q: AddressQuery) => Promise<GeocodedAddress | null>, a: TypedAddress): Promise<PlacedAddress> {
  const g = await geocode({ line1: a.line1, city: a.city, province: a.province, postalCode: a.postal_code });
  if (!g) throw new AppError("ADDRESS_NOT_FOUND", "We couldn't find that address. Check the street and postal code.");
  if (!PRECISE.has(g.quality)) throw new AppError("ADDRESS_NOT_PRECISE", "Add the street number (and unit, if any) so the courier can find you.");
  return { address: { ...a, postal_code: await geocodedPostal(a.postal_code, g.postalCode, a.province), lat: g.lat, lng: g.lng }, quality: g.quality };
}
