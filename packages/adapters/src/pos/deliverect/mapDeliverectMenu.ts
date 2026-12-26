// Deliverect's published menu → our menu value and the ids an order needs (specs/02 §10.5). Pure: the same menu gives the
// same value. Several menus in one message (food, drinks) become one. Prices are whole cents.
// Kept out on purpose: allergens (their tags are no complete list, so a dish stays "unknown" until the owner answers), our
// tax category (a rate says nothing about it; the owner answers once per rate) and pictures (another company's address).
// Docs: https://developers.deliverect.com/v3.0-ordering-experience/reference/channel_menu_update · docs/how-to-sort-categories-items
import type { DietaryTag, MenuCategory, MenuItem, MenuModifierGroup, ServiceWindow } from "@maple/domain";
import type { CatalogMappingContext, CatalogMappingResult, ExternalMapping, MappingWarning, PosTax, VariationTarget } from "../types.ts";
import { DvMenu, type DvEntry } from "./deliverectSchemas.ts";
import { entryAt, keyPart } from "./deliverectText.ts";
import { mapDishGroups } from "./mapDeliverectGroups.ts";

const CAD = 4; // https://developers.deliverect.com/page/list-of-currencies
const ORDERABLE = new Set([0, 1, 2]); // both, delivery, pickup; not eat-in (3) or curbside (4)
/** https://developers.deliverect.com/page/custom-tags-and-allergens: alcohol, tobacco and nicotine, cannabis. */
const RESTRICTED = new Set([1, 15, 36, 37, 38, 39, 40, 55, 58, 420, 421]);
const DIET: Readonly<Record<number, DietaryTag>> = { 2: "HALAL", 3: "KOSHER", 4: "VEGAN", 5: "VEGETARIAN" };
const MAX_QTY = 20;

/** Their rates have three decimals: 13000 is 13%. */
const percent = (rate: number): string => `${Math.trunc(rate / 1000)}${rate % 1000 ? `.${String(rate % 1000).padStart(3, "0").replace(/0+$/, "")}` : ""}`;
const rateOf = (menu: DvMenu, e: DvEntry): number => (menu.menuType === 1 ? e.deliveryTax || e.takeawayTax : e.takeawayTax || e.deliveryTax);
const taxId = (rate: number): string => `rate_${rate}`;

/** What we stored came through the same schema; a row written by an older version may not fit any more. */
function menusFor(objects: readonly unknown[], linkId: string | null): DvMenu[] {
  return objects.flatMap((o) => { const m = DvMenu.safeParse(o); return m.success && (linkId === null || m.data.channelLinkId === linkId) && ORDERABLE.has(m.data.menuType) ? [m.data] : []; });
}

export function deliverectTaxes(objects: readonly unknown[]): PosTax[] {
  const rates = new Set(menusFor(objects, null).flatMap((m) => m.categories.flatMap((c) => c.subProducts).flatMap((id) => { const p = entryAt(m.products, id); return p ? [rateOf(m, p)] : []; })));
  return [...rates].filter((r) => r > 0).sort((a, b) => a - b).slice(0, 50).map((r) => ({ id: taxId(r), name: "Tax", percentage: percent(r) }));
}

/** One menu alone carries the restaurant's opening hours, which we have ourselves; with several, "lunch" is really lunch. */
function windows(menu: DvMenu, category: DvMenu["categories"][number], several: boolean): ServiceWindow[] | null {
  const from = category.availabilities.length > 0 ? category.availabilities : several ? menu.availabilities : [];
  const byTime = new Map<string, number[]>();
  for (const a of from) {
    const end = a.endTime === "24:00" ? "00:00" : a.endTime;
    if (a.startTime === end) return null; // around the clock
    byTime.set(`${a.startTime}-${end}`, [...(byTime.get(`${a.startTime}-${end}`) ?? []), a.dayOfWeek]);
  }
  return byTime.size === 0 ? null : [...byTime].map(([t, days]) => ({ days: [...new Set(days)].sort(), from: t.slice(0, 5), to: t.slice(6) }));
}

class Builder {
  readonly items: MenuItem[] = [];
  readonly categories: MenuCategory[] = [];
  readonly groups = new Map<string, MenuModifierGroup>();
  readonly mappings: ExternalMapping[] = [];
  readonly targets: VariationTarget[] = [];
  readonly warnings: MappingWarning[] = [];
  readonly #seen = new Set<string>();
  readonly #ctx: CatalogMappingContext;

  constructor(ctx: CatalogMappingContext) { this.#ctx = ctx; }

  #skip(p: DvEntry, code: string, message: string): void { this.warnings.push({ code, externalId: p.plu, message }); }

  /** Two groups with one PLU but other choices or limits are two groups for us. */
  #groupKey(g: MenuModifierGroup, dish: string): string {
    const known = this.groups.get(g.stableKey);
    if (!known || JSON.stringify(known) === JSON.stringify(g)) { this.groups.set(g.stableKey, g); return g.stableKey; }
    const own = { ...g, stableKey: `${g.stableKey}:${dish}` };
    this.groups.set(own.stableKey, own);
    return own.stableKey;
  }

  add(menu: DvMenu, p: DvEntry, categoryKey: string): void {
    if (p.visible === false || p.plu === "" || p.name.trim() === "") return this.#skip(p, "ITEM_UNUSABLE", "No name or PLU; left out.");
    if (this.#seen.has(p.plu)) return; // in two categories or two menus: shown once, where it came first
    if (p.productTags.some((t) => RESTRICTED.has(t))) return this.#skip(p, "RESTRICTED_ITEM", "Not sold on DJL Order; left out.");
    if (p.maxFree > 0) return this.#skip(p, "UNSUPPORTED_MODIFIER_SHAPE", "Free choices on the dish itself; left out.");
    const shape = mapDishGroups(menu, p);
    if (!shape.ok) return this.#skip(p, "UNSUPPORTED_MODIFIER_SHAPE", `Left out: ${shape.why}.`);
    this.#seen.add(p.plu);
    const stableKey = `dv:ITEM:${keyPart(p.plu)}`;
    const rate = rateOf(menu, p);
    this.items.push({
      stableKey, categoryKey, name: p.name.trim(), description: p.description.trim() || null, priceCents: p.price !== null && p.price >= 0 ? p.price : null,
      taxCategory: this.#ctx.itemTaxOverrides?.[p.plu] ?? (rate > 0 ? this.#ctx.taxMapping[taxId(rate)] : this.#ctx.untaxedCategory) ?? null,
      imageUrl: null, dietaryTags: [...new Set(p.productTags.flatMap((t) => DIET[t] ?? []))].sort(), allergens: null, spiceLevel: null,
      maxQtyPerOrder: p.multiMax > 0 ? Math.min(MAX_QTY, p.multiMax) : p.max > 0 ? Math.min(MAX_QTY, p.max) : MAX_QTY,
      groupKeys: shape.groups.map((g) => this.#groupKey(g, keyPart(p.plu))), sort: this.items.length,
    });
    this.targets.push({ itemStableKey: stableKey, optionStableKey: null, externalVariationId: p.plu });
    this.mappings.push({ entity: "ITEM", stableKey, externalId: p.plu, externalVersion: p.referenceId || p.plu }, ...shape.mappings);
  }

  category(name: string, availableWindows: ServiceWindow[] | null): string {
    const known = this.categories.find((c) => c.name === name);
    if (known) return known.key;
    const key = `dv:CAT:${this.categories.length + 1}`;
    this.categories.push({ key, name, sort: this.categories.length, availableWindows });
    return key;
  }
}

/** Rows are unique per id at the till: the first one wins, as in the menu itself. */
function unique(rows: readonly ExternalMapping[]): ExternalMapping[] {
  const seen = new Map<string, ExternalMapping>();
  for (const r of rows) if (!seen.has(`${r.entity} ${r.externalId}`)) seen.set(`${r.entity} ${r.externalId}`, r);
  return [...seen.values()];
}

export function mapDeliverectMenu(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult {
  const menus = menusFor(objects, ctx.locationId);
  const b = new Builder(ctx);
  for (const menu of menus) {
    if (menu.currency !== null && menu.currency !== CAD) { b.warnings.push({ code: "CURRENCY_MISMATCH", externalId: menu.channelLinkId, message: "This menu isn't in Canadian dollars; left out." }); continue; }
    for (const c of menu.categories) {
      const key = b.category(c.name.trim() || "Menu", windows(menu, c, menus.length > 1));
      for (const id of c.subProducts) { const p = entryAt(menu.products, id); if (p) b.add(menu, p, key); }
    }
  }
  const used = new Set(b.items.map((i) => i.categoryKey));
  return {
    content: { categories: b.categories.filter((c) => used.has(c.key)), items: b.items, groups: [...b.groups.values()] },
    mappings: unique(b.mappings), variationTargets: b.targets, warnings: b.warnings,
    soldOut: menus.flatMap((m) => Object.values(m.snoozedProducts)).filter((s) => s.plu !== "")
      .map((s) => { const at = Date.parse(s.snoozeEnd); return { externalId: s.plu, until: Number.isNaN(at) ? null : new Date(at).toISOString() }; }),
  };
}
