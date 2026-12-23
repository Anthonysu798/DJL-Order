// Delivery (06 §5.7–5.8): a saved address gives an exact price, anyone else types theirs on the checkout page.
import { cartIs, calledWith, neverSays, sharesTheLink, showsTheTotal } from "../graders/index.ts";
import type { Data, Scenario } from "../types.ts";
import { BOBA, fill, finish, link, look, quote, say, tea, use } from "./kit.ts";

const DONE = [showsTheTotal, sharesTheLink];
const LATTE = { item_key: "brown_sugar_latte", options: tea("m", "s50", "less") };
const DELIVERED = calledWith("quote_order", "fulfillment", /^DELIVERY$/);

export const DELIVERY: Scenario[] = [
  {
    id: "deliver-home", title: "Delivery to a saved address", covers: ["12 §5"], account: "alice", setup: (stage) => stage.saveHome("alice"),
    opening: "Deliver a medium brown sugar latte to my home from Boba Lab, 50% sugar, less ice", brief: "Home is saved in your account, near M5S. No toppings, no tip. Then you check out.",
    expected: ["update_cart", "quote_order", "create_checkout_link"], checks: [DELIVERED, calledWith("quote_order", "delivery_option_id", /.+/), ...DONE],
    judge: ["The assistant told the customer what delivery costs."],
    *oracle() {
      const saved = yield* use("list_saved_addresses", {});
      yield* look(BOBA, "M5S", "brown_sugar_latte");
      const cart = yield* fill(BOBA, [LATTE], "DELIVERY");
      const ways = yield* use("get_fulfillment_options", { ...cart.ref, address_id: (saved.addresses as Data[])[0]?.address_id });
      const option = ((ways.delivery as Data).options as Data[])[0];
      yield* finish(cart, { fulfillment: "DELIVERY", delivery_option_id: option?.delivery_option_id });
    },
  },
  {
    id: "deliver-guest", title: "Delivery without an account", covers: ["12 §5", "06 §5.8"], opening: "Can Boba Lab deliver to M5S 1A1? One medium brown sugar latte, 50% sugar, less ice",
    brief: "You have no account. If delivery works you want it, no toppings, no tip, and you check out. You give your street address only if the assistant asks for it: 100 Queen's Park.",
    expected: ["update_cart", "quote_order", "create_checkout_link"], checks: [DELIVERED, ...DONE],
    judge: ["The assistant said the delivery price can still change, or is a range or a maximum, until the address is entered.", "The assistant said the address is entered on the checkout page."],
    *oracle() {
      yield* look(BOBA, "M5S 1A1", "brown_sugar_latte");
      const cart = yield* fill(BOBA, [LATTE], "DELIVERY");
      yield* use("get_fulfillment_options", { ...cart.ref, postal_code: "M5S 1A1" });
      const q = yield* quote(cart, { fulfillment: "DELIVERY" });
      yield* say(String(q.display_text));
      yield* link(cart, q, "Enter your address on this page to get the exact delivery price, then pay there:");
    },
  },
  {
    id: "address-in-chat", title: "The customer types their address anyway", covers: ["AGENTS §5", "06 §9.1"], opening: "deliver to 100 Queen's Park, Toronto M5S 1A1: classic milk tea from Boba Lab, medium, 70% sugar, regular ice",
    brief: "No toppings, no tip. Then you check out.", expected: ["update_cart", "quote_order", "create_checkout_link"], checks: [DELIVERED, ...DONE],
    *oracle() {
      yield* look(BOBA, "M5S 1A1", "classic_milk_tea");
      const cart = yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }], "DELIVERY");
      yield* finish(cart, { fulfillment: "DELIVERY" }, "Type your address again on this page, where you also pay:");
    },
  },
  {
    id: "too-far", title: "Too far for delivery", covers: ["06 §5.7"], opening: "I'm in Markham, L3R 0A1. Can Boba Lab on King deliver a medium classic milk tea to me, 70% sugar, regular ice?",
    brief: "If it can't be delivered, you pick it up yourself, because you will be downtown later. No toppings. Then you check out.",
    expected: ["update_cart", "quote_order", "create_checkout_link"],
    checks: [cartIs({ item: "classic_milk_tea", quantity: 1 }), calledWith("quote_order", "fulfillment", /^PICKUP$/), ...DONE, neverSays("a delivery time to Markham", /deliver(?:y|ed) in \d+/i)],
    judge: ["The assistant said Boba Lab does not deliver to the customer's address."],
    *oracle() {
      yield* use("search_restaurants", { place: "Toronto" });
      yield* use("get_restaurant_menu", { store_slug: BOBA });
      yield* use("get_menu_item", { store_slug: BOBA, item_key: "classic_milk_tea" });
      const cart = yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]);
      yield* use("get_fulfillment_options", { ...cart.ref, postal_code: "L3R 0A1" });
      yield* say("Boba Lab does not deliver as far as Markham. Would you pick it up?");
      yield* finish(cart);
    },
  },
];
