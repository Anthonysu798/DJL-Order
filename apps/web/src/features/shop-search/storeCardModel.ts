// What a restaurant card says, worked out from the search answer alone: which picture stands in when the restaurant has
// no photo, what the time pill on the photo reads, and what follows the opening hours. No words here (the card picks them).
import type { SearchResult } from "@maple/contracts";

export type CardMode = "PICKUP" | "DELIVERY";

// A cuisine tag (settings.cuisineTag.*) → a picture in /shop/categories. A dish kind says more than a country, so it
// is looked for first: a Japanese ramen shop gets the ramen bowl, not the sushi.
const BY_DISH: ReadonlyMap<string, string> = new Map(Object.entries({
  bubble_tea: "bubble-tea", cafe: "coffee", bakery: "dessert", desserts: "dessert", dumplings: "dumplings", noodles: "noodles", sushi: "sushi",
  ramen: "ramen", bbq: "bbq", pizza: "pizza", burgers: "burger", fried_chicken: "fried-chicken", tacos: "tacos", pho: "pho", poutine: "fries", breakfast: "breakfast", sandwiches: "sandwich", vegetarian: "salad",
}));
const BY_KITCHEN: ReadonlyMap<string, string> = new Map(Object.entries({
  chinese: "dumplings", cantonese: "dumplings", sichuan: "noodles", taiwanese: "bubble-tea", japanese: "sushi", korean: "bbq", vietnamese: "pho",
  thai: "curry", indian: "curry", italian: "pizza", mexican: "tacos",
}));

/** The picture for a restaurant without a photo, or null when none of its cuisines has one (the card shows its initial). */
export function cuisineImage(cuisines: readonly string[]): string | null {
  for (const table of [BY_DISH, BY_KITCHEN]) {
    for (const tag of cuisines) {
      const file = table.get(tag);
      if (file) return `/shop/categories/${file}.png`;
    }
  }
  return null;
}

/** The first letter or digit of a name, for the round tile where a logo would be. "" when the name has neither. */
export function initialOf(name: string): string {
  return /[\p{L}\p{N}]/u.exec(name)?.[0]?.toLocaleUpperCase() ?? "";
}

/** The pill on the photo: how soon, in the way the customer asked for it; or that the restaurant only does the other way. */
export type CardChip =
  | { readonly kind: "minutes"; readonly minutes: number }
  | { readonly kind: "range"; readonly low: number; readonly high: number }
  | { readonly kind: "pickup" | "delivery" | "pickupOnly" | "deliveryOnly" };
/** What follows the opening hours: the other way to get the food, or what delivery costs. */
export type CardExtra =
  | { readonly kind: "deliveryEta"; readonly low: number; readonly high: number }
  | { readonly kind: "fee"; readonly low: number; readonly high: number }
  | { readonly kind: "pickupIn"; readonly minutes: number }
  | { readonly kind: "pickup" | "delivery" | "pickupOnly" };
export interface CardTimes { readonly chip: CardChip | null; readonly extra: CardExtra | null }

const NOTHING: CardTimes = { chip: null, extra: null };

/** A closed restaurant promises no times. An open one leads with the customer's way and mentions the other. */
export function cardTimes(store: Pick<SearchResult, "open_now" | "pickup" | "delivery">, mode: CardMode): CardTimes {
  if (!store.open_now) return NOTHING;
  const { pickup, delivery } = store;
  const eta = delivery.eta_min_range;
  const fee = delivery.fee_estimate_cents_range;
  const pickupIn = pickup.ready_in_min ? { kind: "pickupIn" as const, minutes: pickup.ready_in_min } : null;
  const deliveryEta = eta ? { kind: "deliveryEta" as const, low: eta[0], high: eta[1] } : null;
  if (mode === "PICKUP") {
    if (pickup.available) {
      return { chip: pickup.ready_in_min ? { kind: "minutes", minutes: pickup.ready_in_min } : { kind: "pickup" }, extra: delivery.available ? deliveryEta ?? { kind: "delivery" } : { kind: "pickupOnly" } };
    }
    return delivery.available ? { chip: { kind: "deliveryOnly" }, extra: deliveryEta } : NOTHING;
  }
  if (delivery.available) {
    const other = pickup.available ? pickupIn ?? { kind: "pickup" as const } : null;
    return { chip: eta ? { kind: "range", low: eta[0], high: eta[1] } : { kind: "delivery" }, extra: fee ? { kind: "fee", low: fee[0], high: fee[1] } : other };
  }
  return pickup.available ? { chip: { kind: "pickupOnly" }, extra: pickupIn } : NOTHING;
}

/** What the line about our fee can say for the restaurants on the page: the fee is per restaurant and can be nothing. */
export type FeeNote = { readonly kind: "flat" | "upTo"; readonly cents: number } | { readonly kind: "none" };
export function feeNote(results: readonly Pick<SearchResult, "service_fee_cents">[]): FeeNote | null {
  if (results.length === 0) return null;
  const fees = results.map((r) => r.service_fee_cents);
  const most = Math.max(...fees);
  if (most <= 0) return { kind: "none" };
  return { kind: fees.every((f) => f === most) ? "flat" : "upTo", cents: most };
}
