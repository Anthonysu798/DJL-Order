// EC-080 / EC-084: the restaurant said no or never answered. Up to three open restaurants of a similar kind near that
// restaurant (never near the customer: their location is not needed and not used), for the same way of getting the food.
import type { ClientBase } from "pg";
import { loadSchedule } from "../storeHours/index.ts";
import { findCandidates } from "./candidates.ts";
import { storeOffer } from "./storeOffer.ts";

export interface SimilarStore { readonly slug: string; readonly name: string; readonly ready_in_min?: number }
const MAX = 3;

export async function similarOpenStores(
  tx: ClientBase, input: { readonly storeId: string; readonly fulfillment: "PICKUP" | "DELIVERY"; readonly now: Date },
): Promise<SimilarStore[]> {
  const { rows } = await tx.query<{ lat: number; lng: number; cuisine_tags: string[]; review_only: boolean }>(
    "SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng, cuisine_tags, review_only FROM stores WHERE id = $1 AND location IS NOT NULL", [input.storeId]);
  const from = rows[0];
  if (!from) return []; // the store has left DJL Order
  const near = await findCandidates(tx, { lat: from.lat, lng: from.lng, query: null, reviewMode: from.review_only, maxPriceLevel: null, dietary: null, at: input.now });
  const alike = near
    .filter((r) => r.id !== input.storeId && r.can_order && r.cuisine_tags.some((c) => from.cuisine_tags.includes(c)))
    .slice(0, 20); // nearest first
  const found: SimilarStore[] = [];
  for (const r of alike) {
    const offer = storeOffer(r, await loadSchedule(tx, r.id, r.timezone), input.now);
    const open = input.fulfillment === "PICKUP" ? offer.pickup.available : offer.delivery.available;
    if (open) found.push({ slug: r.slug, name: r.name, ...(offer.pickup.readyInMin ? { ready_in_min: offer.pickup.readyInMin } : {}) });
    if (found.length === MAX) break;
  }
  return found;
}
