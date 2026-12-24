// What an owner chooses from after connecting: their Square locations and taxes.
// ListLocations (MERCHANT_PROFILE_READ, inactive ones included): https://developer.squareup.com/reference/square/locations-api/list-locations
// ListCatalog types=TAX (ITEMS_READ): https://developer.squareup.com/reference/square/catalog-api/list-catalog
import type { PosConnectionRef, PosLocation, PosTax } from "../types.ts";
import { isLive, isPresentAt } from "./catalogIndex.ts";
import type { SquareHttp } from "./squareHttp.ts";
import type { SqCatalogObject } from "./squareTypes.ts";

interface SqLocation { readonly id?: string; readonly name?: string; readonly status?: string; readonly country?: string; readonly currency?: string; readonly address?: { readonly locality?: string } }

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() !== "" ? Array.from(v.trim()).slice(0, max).join("") : null);

export async function listSquareLocations(http: SquareHttp, accessToken: string): Promise<readonly PosLocation[]> {
  const res = await http.request<{ locations?: readonly SqLocation[] }>(accessToken, { method: "GET", path: "/v2/locations", mutating: false });
  return (res.locations ?? []).flatMap((l) => (typeof l.id === "string" ? [{
    id: l.id, name: text(l.name, 120) ?? l.id, city: text(l.address?.locality, 80), active: l.status === "ACTIVE", country: l.country ?? null, currency: l.currency ?? null,
  }] : []));
}

const MAX_TAX_PAGES = 5;

export async function listSquareTaxes(http: SquareHttp, conn: PosConnectionRef): Promise<readonly PosTax[]> {
  const out: PosTax[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TAX_PAGES; page++) {
    const res = await http.request<{ objects?: readonly SqCatalogObject[]; cursor?: string }>(conn.accessToken, {
      method: "GET", path: "/v2/catalog/list", query: { types: "TAX", ...(cursor ? { cursor } : {}) }, mutating: false,
    });
    for (const o of res.objects ?? []) {
      if (isLive(o) && o.tax_data?.enabled !== false && isPresentAt(o, conn.externalLocationId)) out.push({ id: o.id, name: text(o.tax_data?.name, 80) ?? o.id, percentage: text(o.tax_data?.percentage, 12) });
    }
    if (!res.cursor) break;
    cursor = res.cursor;
  }
  return out;
}
