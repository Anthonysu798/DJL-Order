// get_restaurant_menu (specs/06 §5.2). Anonymous. Merchant text is data, sanitized at publish (02 §8).
import { GetMenuInput, GetMenuOutput } from "@maple/contracts";
import { readPublicMenu } from "@maple/core";
import { formatCents } from "@maple/i18n/server";
import { scopedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { compactMenu } from "./menuView.ts";
import { userLocale } from "./userLocale.ts";

export const getRestaurantMenu = defineTool({
  name: "get_restaurant_menu",
  title: "Show a menu",
  description:
    "Use this when the user picked a restaurant and wants to see or order from its menu. Pass store_slug from " +
    "search_restaurants. Long menus come back shortened (truncated: true): call again with category_id or a query " +
    "(for example \"milk tea\") to narrow. Items with has_required_options need get_menu_item before adding.",
  input: GetMenuInput,
  output: GetMenuOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "public",
  widget: "menu",
  handler: async (input, ctx) => {
    const reviewer = (await scopedUser(ctx, "orders:read").catch(() => null))?.reviewMode ?? false;
    const menu = await readPublicMenu(ctx.services.commerce, { slug: input.store_slug, now: ctx.services.commerce.clock.now(), reviewer });
    const data = compactMenu(menu, input, userLocale(ctx));
    const count = data.categories.reduce((n, c) => n + c.items.length, 0);
    const sample = data.categories.flatMap((c) => c.items).slice(0, 8).map((i) => `${i.name} ${formatCents(i.price_cents, "en-CA")}`).join(", ");
    const text = `${data.store.name} (${data.store.open_now ? "open now" : "closed now"}): ${count} items shown${data.truncated ? " (shortened)" : ""}. ${sample}.`;
    return { ok: true, data, text, meta: { "maple/menu": menu, "maple/store_slug": menu.store.slug } };
  },
});
