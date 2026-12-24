// get_menu_item (specs/06 §5.3). Anonymous. Returns the option groups with the only valid group/option keys.
import { AppError, GetMenuItemInput, GetMenuItemOutput, type PublicMenuResponse } from "@maple/contracts";
import { readPublicMenu } from "@maple/core";
import { formatCents, getTranslator } from "@maple/i18n/server";
import { scopedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { findItem, translated } from "./menuView.ts";
import { userLocale } from "./userLocale.ts";

type Groups = GetMenuItemOutput["option_groups"];

/** The item's own groups, then the ones its options open (02 §2: at most one level deeper), so no choice stays hidden. */
function groupsOf(menu: PublicMenuResponse, keys: readonly string[]): Groups {
  const find = (k: string) => menu.groups.filter((g) => g.stable_key === k);
  const own = keys.flatMap(find);
  const opened = [...new Set(own.flatMap((g) => g.options.flatMap((o) => o.nested_group_key ?? [])))].filter((k) => !keys.includes(k)).flatMap(find);
  const view = (g: PublicMenuResponse["groups"][number]) => ({
    group_key: g.stable_key, name: g.name, min: g.min_select, max: g.max_select, max_per_option: g.max_qty_per_option,
    options: g.options.map((o) => ({
      option_key: o.stable_key, name: o.name, price_delta_cents: o.price_delta_cents, default: o.is_default, available: o.available, allergens: o.allergens,
      ...(o.nested_group_key ? { opens_group_key: o.nested_group_key } : {}),
    })),
  });
  return [...own.map(view), ...opened.map((g) => ({ ...view(g), only_when_opened: true as const }))];
}

export const getMenuItem = defineTool({
  name: "get_menu_item",
  title: "Item options",
  description:
    "Use this before adding an item that has options (size, sugar, ice, toppings, sides) to get the valid group_key and " +
    "option_key values and the min/max rules. Ask the user about required groups (min ≥ 1) instead of picking defaults. " +
    "Also returns the restaurant's allergen information for the dish and for each option. It may be incomplete; UNKNOWN " +
    "means the restaurant has not said, not that there are none.",
  input: GetMenuItemInput,
  output: GetMenuItemOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "public",
  widget: "menu",
  handler: async (input, ctx) => {
    const reviewer = (await scopedUser(ctx, "orders:read").catch(() => null))?.reviewMode ?? false;
    const menu = await readPublicMenu(ctx.services.commerce, { slug: input.store_slug, now: ctx.services.commerce.clock.now(), reviewer });
    const item = findItem(menu, input.item_key);
    if (!item) throw new AppError("NOT_FOUND", "Item not found on this menu");
    const groups = groupsOf(menu, item.group_keys);
    const data = {
      item_key: item.stable_key, name: item.name, ...translated(item, userLocale(ctx)), description: item.description, price_cents: item.price_cents, available: item.available,
      max_quantity: item.max_qty_per_order, allergens: item.allergens, dietary_tags: item.dietary_tags,
      ...(item.spice_level === null ? {} : { spice_level: item.spice_level }), ...(item.popular_rank ? { popular: true as const } : {}), option_groups: groups,
      allergen_note: getTranslator(userLocale(ctx))("agent.widget.allergenNote"),
    };
    const required = groups.filter((g) => g.min > 0 && !g.only_when_opened).map((g) => g.name);
    const text = `${item.name} ${formatCents(item.price_cents, "en-CA")}${item.available ? "" : " (unavailable now)"}. ` +
      (required.length > 0 ? `Required choices: ${required.join(", ")}.` : "No required choices.") +
      (groups.some((g) => g.only_when_opened) ? " If the user picks an option with opens_group_key, ask about that group too." : "");
    return { ok: true, data, text, meta: { "maple/menu": menu, "maple/store_slug": menu.store.slug, "maple/item_key": item.stable_key } };
  },
});
