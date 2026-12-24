// CartView projection (03 §6). Prices shown here are display values from the menu; only a quote is chargeable.
import type { CartView } from "@maple/contracts";
import { sumAllergens, type AllergenAnswer, type AllergenSum } from "@maple/contracts/choices";
import { describeLines, toJsonCents, unavailableLineIds, type CartMenu } from "@maple/domain";
import type { CartRecord } from "./cartRows.ts";
import type { StoreFacts } from "./storeContext.ts";

export interface ViewWarning {
  readonly code: CartView["warnings"][number]["code"];
  readonly lineId?: string;
}

/** EC-023: lines whose price moved since the customer last saw them (a newer menu was published). */
export function priceChanges(cart: CartRecord, menu: CartMenu): { readonly code: "ITEM_PRICE_CHANGED"; readonly lineId: string }[] {
  const gone = unavailableLineIds(menu, cart.draft.lines);
  return describeLines(menu, cart.draft.lines)
    .filter((l) => { const seen = cart.seenUnitCents.get(l.lineId); return seen !== undefined && !gone.has(l.lineId) && BigInt(seen) !== l.unitCents; })
    .map((l) => ({ code: "ITEM_PRICE_CHANGED", lineId: l.lineId }));
}

interface ChosenLine { readonly itemKey: string; readonly options: readonly { readonly groupKey: string; readonly optionKey: string }[] }

/** The dish with its chosen options (S3). Whatever the menu no longer has, or says nothing about, is "not stated". */
function allergensOf(menu: CartMenu): (line: ChosenLine) => AllergenSum {
  const answer = (x: { readonly allergens: Exclude<AllergenAnswer, "UNKNOWN"> | readonly string[] | null } | undefined) => (x?.allergens ?? "UNKNOWN") as AllergenAnswer;
  const items = new Map(menu.content.items.map((i) => [i.stableKey, i]));
  const groups = new Map(menu.content.groups.map((g) => [g.stableKey, g]));
  return (line) => sumAllergens([
    answer(items.get(line.itemKey)), ...line.options.map((o) => answer(groups.get(o.groupKey)?.options.find((x) => x.stableKey === o.optionKey))),
  ]);
}

export function cartView(cart: CartRecord, store: Pick<StoreFacts, "slug" | "name" | "timezone" | "activeMenuVersionId">, menu: CartMenu, warnings: readonly ViewWarning[] = []): CartView {
  const unavailable = unavailableLineIds(menu, cart.draft.lines);
  const described = describeLines(menu, cart.draft.lines);
  const allergens = allergensOf(menu);
  let subtotal = 0n;
  const lines = described.map((l) => {
    const lineSubtotal = l.unitCents * BigInt(l.qty);
    subtotal += lineSubtotal;
    return {
      line_id: l.lineId, item_key: l.itemKey, name: l.name, quantity: l.qty,
      options: l.options.map((o) => ({ group_key: o.groupKey, option_key: o.optionKey, name: o.name, quantity: o.qty, price_delta_cents: o.priceDeltaCents })),
      unit_price_cents: toJsonCents(l.unitCents), line_subtotal_cents: toJsonCents(lineSubtotal),
      special_instructions: l.instructions, for_person: l.forPerson, allergens: allergens(l), available: !unavailable.has(l.lineId),
    };
  });
  return {
    cart_id: cart.id,
    store: { slug: store.slug, name: store.name, timezone: store.timezone },
    status: cart.status,
    revision: cart.revision,
    fulfillment: cart.draft.fulfillment,
    kitchen_note: cart.draft.kitchenNote,
    cutlery: cart.cutlery,
    lines,
    subtotal_cents: toJsonCents(subtotal),
    item_count: cart.draft.lines.reduce((n, l) => n + l.qty, 0),
    expires_at: cart.expiresAt.toISOString(),
    menu_changed_since_added: cart.menuVersionId !== store.activeMenuVersionId,
    warnings: [...warnings, ...priceChanges(cart, menu)].slice(0, 20).map((w) => (w.lineId ? { code: w.code, line_id: w.lineId } : { code: w.code })),
  };
}
