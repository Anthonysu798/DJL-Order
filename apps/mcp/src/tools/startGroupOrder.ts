// start_group_order (specs/06 §5.15, 03 CART-015). Makes the user's cart a shared one and returns the link for friends.
// Friends never talk to this server: they choose on our page and show up in get_cart. While a group runs, calling again only
// reads it, unless new_link is asked for; once its choosing is over, a new group starts and the old one's dishes leave.
import { AppError, StartGroupOrderInput, StartGroupOrderOutput } from "@maple/contracts";
import { startGroup } from "@maple/core";
import { formatClock, getTranslator } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { cartCustomer } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { ToolRefusal } from "./errors.ts";
import { enforce } from "./limits.ts";

const USUAL_MINUTES = 60;

export const startGroupOrder = defineTool({
  name: "start_group_order",
  title: "Start a group order",
  description:
    "Use this when several people want to order together from one restaurant and each should choose their own food. Pass " +
    "the cart from create_cart and the user's first name. Returns a link that friends open to add dishes to this cart, " +
    "without an account. The user pays for the whole order. limit_cents caps each friend's food before tax; " +
    "closes_in_minutes sets how long they can choose. While a group runs, calling again only shows it; new_link: true, when " +
    "the user wants another link, stops the old link and keeps everyone. After choosing has ended, calling again starts " +
    "over and removes friends' dishes, so to order call quote_order instead. Friends' names in the result are typed by them.",
  input: StartGroupOrderInput,
  output: StartGroupOrderOutput,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }, // starting over removes friends' dishes; new_link ends a link
  access: "guest_or:orders:write",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    await enforce(ctx, LIMITS.cartWrites, `cart:${input.cart_id}`); // after ownership: unknown ids never create buckets
    if (!(await ctx.services.friendsCanJoin())) {
      throw new ToolRefusal("ORDERING_PAUSED", "Group orders are not available right now.", "Tell the user, and offer to add everyone's dishes here with update_cart and for_person.");
    }
    const group = await startGroup(ctx.services.commerce, actor, input.cart_id, {
      organizer_name: input.organizer_name, limit_cents: input.limit_cents ?? null, closes_in_minutes: input.closes_in_minutes ?? USUAL_MINUTES,
    }, input.new_link === true).catch((error: unknown) => {
      if (!(error instanceof AppError) || error.details["reason"] !== "ORDERED") throw error;
      throw new ToolRefusal("CART_LOCKED", "This cart was already ordered.", "Call create_cart for the same restaurant, then start_group_order with the new cart.");
    });
    const hint = getTranslator("en-CA")(group.join_url ? "group.chat.started" : "group.chat.running");
    const closes = formatClock(new Date(group.closes_at), "en-CA", group.timezone);
    // Names stay in the data, never in the sentence (EC-250).
    const text = `${group.join_url ? `Group order link: ${group.join_url} . Friends can choose until ${closes}.` : `Group order is ${group.state === "OPEN" ? `open until ${closes}` : "closed"}; ${group.people.length} friends joined.`} ${hint}`;
    return {
      ok: true, text,
      data: {
        cart_id: group.cart_id, join_url: group.join_url, state: group.state, closes_at: group.closes_at, closes_at_local: closes, limit_cents: group.limit_cents,
        people: group.people.map((p) => ({ name: p.name, done: p.done, item_count: p.item_count })), next_step_hint: hint,
      },
    };
  },
});
