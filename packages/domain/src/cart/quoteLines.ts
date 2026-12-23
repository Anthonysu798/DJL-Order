// CART-007/008 at quote time: every line must be orderable now and have its required groups filled.
// Returns pricing inputs plus the display data a quote stores (names are a snapshot; menus change later).
import { DomainError } from "../errors.ts";
import { assertSellableCategory } from "../tax/index.ts";
import type { MenuTaxCategory } from "../tax/index.ts";
import type { PricedLineInput } from "../pricing/index.ts";
import { indexMenu, lineUnitCents, missingRequiredGroups, validateOptions, type MenuIndex } from "./menuIndex.ts";
import type { CartLine, CartMenu } from "./types.ts";

export interface QuoteLineSource {
  readonly lineId: string;
  readonly itemKey: string;
  readonly name: string;
  readonly qty: number;
  readonly options: readonly { readonly groupKey: string; readonly optionKey: string; readonly name: string; readonly qty: number; readonly priceDeltaCents: number }[];
  readonly instructions: string | null;
  readonly forPerson: string | null;
}

export interface QuoteLinesResult {
  readonly priced: readonly PricedLineInput[];
  readonly display: readonly QuoteLineSource[];
}

function unavailableLines(index: MenuIndex, lines: readonly CartLine[]): string[] {
  const bad: string[] = [];
  for (const line of lines) {
    const item = index.items.get(line.itemKey);
    const optionOut = line.options.some((o) => index.menu.unavailableOptions.has(o.optionKey));
    if (!item || item.priceCents === null || index.menu.unavailableItems.has(line.itemKey) || optionOut) {
      bad.push(line.id);
      continue;
    }
    try {
      validateOptions(index, item, line.options); // the menu may have changed since the line was added (CART-009)
    } catch {
      bad.push(line.id);
    }
  }
  return bad;
}

function toSource(index: MenuIndex, line: CartLine): QuoteLineSource {
  const item = index.items.get(line.itemKey);
  return {
    lineId: line.id,
    itemKey: line.itemKey,
    name: item?.name ?? line.itemKey,
    qty: line.qty,
    options: line.options.map((p) => {
      const option = index.groups.get(p.groupKey)?.options.find((o) => o.stableKey === p.optionKey);
      return { groupKey: p.groupKey, optionKey: p.optionKey, name: option?.name ?? p.optionKey, qty: p.qty, priceDeltaCents: option?.priceDeltaCents ?? 0 };
    }),
    instructions: line.instructions,
    forPerson: line.forPerson,
  };
}

/** Lines that cannot be quoted right now (sold out, removed, or options no longer valid): shown greyed, block quoting. */
export function unavailableLineIds(menu: CartMenu, lines: readonly CartLine[]): ReadonlySet<string> {
  return new Set(unavailableLines(indexMenu(menu), lines));
}

/** Display names and unit prices for a cart view (names fall back to the key when the menu no longer has it). */
export function describeLines(menu: CartMenu, lines: readonly CartLine[]): readonly (QuoteLineSource & { readonly unitCents: bigint })[] {
  const index = indexMenu(menu);
  return lines.map((l) => ({ ...toSource(index, l), unitCents: lineUnitCents(index, l.itemKey, l.options) }));
}

export function quoteLines(menu: CartMenu, lines: readonly CartLine[]): QuoteLinesResult {
  if (lines.length === 0) throw new DomainError("CART_LIMIT", "The cart is empty", { limit: "empty" });
  const index = indexMenu(menu);
  const unavailable = unavailableLines(index, lines);
  if (unavailable.length > 0) throw new DomainError("ITEM_UNAVAILABLE", "Some items are not available right now", {
    line_ids: unavailable, items: [...new Set(lines.filter((l) => unavailable.includes(l.id)).map((l) => toSource(index, l).name))], // EC-022: say which
  });
  const missing = lines.flatMap((l) => missingRequiredGroups(index, l.itemKey, l.options).map((g) => ({ line_id: l.id, group_key: g })));
  if (missing.length > 0) throw new DomainError("REQUIRED_OPTIONS_MISSING", "Some items need a choice", { missing });
  const display = lines.map((l) => toSource(index, l));
  const priced = lines.map((line): PricedLineInput => {
    const item = index.items.get(line.itemKey);
    const category = item?.taxCategory ?? "PREPARED_FOOD";
    assertSellableCategory(category);
    return {
      lineId: line.id,
      unitPriceCents: BigInt(item?.priceCents ?? 0),
      qty: line.qty,
      taxCategory: category as MenuTaxCategory,
      options: display.find((d) => d.lineId === line.id)?.options.map((o) => ({ priceDeltaCents: BigInt(o.priceDeltaCents), qty: o.qty })) ?? [],
    };
  });
  return { priced, display };
}
