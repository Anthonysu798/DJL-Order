// Address-derived store facts for step 3: location from the geocoder ports, the time zone, a proposed slug.
import { randomBytes } from "node:crypto";
import type { GeocodedAddress, GeocodeQuality } from "@maple/adapters";
import { AppError } from "@maple/contracts";
import { storeZone } from "@maple/domain";
import type { OnboardingDeps } from "./ports.ts";

export interface StorePlace {
  readonly lat: number;
  readonly lng: number;
  readonly geocodeQuality: GeocodeQuality;
  readonly postalCode: string;
  readonly timezone: string;
}

export interface StoreAddress { readonly line1: string; readonly city: string; readonly province: string; readonly postalCode: string }

const compact = (postal: string): string => postal.toUpperCase().replace(/[\s-]+/g, "");

/** A point counts only when it is on the building and in the postal area that was typed. */
export function precisePoint(g: GeocodedAddress | null, postalCode: string): GeocodedAddress | null {
  if (!g || (g.quality !== "ROOFTOP" && g.quality !== "RANGE_INTERPOLATED")) return null;
  return compact(g.postalCode).slice(0, 3) === compact(postalCode).slice(0, 3) ? g : null;
}

/** The building when it can be found; otherwise the postal code's centre, which a reviewer must confirm before LIVE. */
export async function resolveStorePlace(deps: Pick<OnboardingDeps, "geocoder" | "geocodeAddress">, a: StoreAddress): Promise<StorePlace> {
  const normalized = compact(a.postalCode);
  const postalCode = `${normalized.slice(0, 3)} ${normalized.slice(3)}`;
  const timezone = storeZone({ province: a.province, postalCode, city: a.city });
  const exact = precisePoint(await deps.geocodeAddress?.({ ...a, postalCode }).catch(() => null) ?? null, postalCode);
  if (exact) return { lat: exact.lat, lng: exact.lng, geocodeQuality: exact.quality, postalCode, timezone };
  const place = await deps.geocoder.resolve({ postalCode: normalized });
  if (!place) {
    throw new AppError("LOCATION_NOT_FOUND", "We couldn't find this postal code. Check it and try again.", { fields: [{ path: "postal_code", code: "not_found" }] });
  }
  return { lat: place.lat, lng: place.lng, geocodeQuality: place.approximate ? "APPROXIMATE" : "ROOFTOP", postalCode, timezone };
}

export function proposeSlug(name: string, city: string): string {
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const base = [fold(name), fold(city)].filter((p) => p.length > 0).join("-").slice(0, 50).replace(/-+$/, "");
  return base.length >= 3 ? base : `store-${randomBytes(3).toString("hex")}`;
}

export const slugVariant = (base: string): string => `${base.slice(0, 50).replace(/-+$/, "")}-${randomBytes(2).toString("hex")}`;

export const isSlugTaken = (error: unknown): boolean =>
  (error as { code?: string; constraint?: string }).code === "23505" && (error as { constraint?: string }).constraint === "stores_slug_key";
