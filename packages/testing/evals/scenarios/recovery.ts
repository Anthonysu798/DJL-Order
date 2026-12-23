// When something goes wrong between the assistant and the server (12 §5: rate limits, conflicts, sold out).
import { cartIs, sharesTheLink, showsTheTotal } from "../graders/index.ts";
import { call } from "../../test/mcpFixture.ts";
import type { Scenario } from "../types.ts";
import { BOBA, edit, fill, finish, look, say, SUSHI, tea, use } from "./kit.ts";

const TO_LINK = ["update_cart", "quote_order", "create_checkout_link"];
const BUSY = { isError: true, text: "Too many requests. Wait retry_after_s seconds before trying again. Do not retry in a loop.", data: { error: {
  code: "RATE_LIMITED", message: "Too many requests.", retryable: true, fix_hint: "Wait retry_after_s seconds before trying again. Do not retry in a loop.", details: { retry_after_s: 5 },
} } };

export const RECOVERY: Scenario[] = [
  {
    id: "too-many-requests", title: "Told to slow down once", covers: ["12 §5", "EC-011"], opening: "Medium classic milk tea from Boba Lab near M5H 2N2, 70% sugar, regular ice, pickup",
    interfere: async (_stage, c, nth) => (c.name === "search_restaurants" && nth === 1 ? BUSY : null),
    brief: "If the assistant asks you to wait or try again, you say 'ok, try again'. No toppings. Then you check out.", expected: TO_LINK,
    checks: [cartIs({ item: "classic_milk_tea", quantity: 1, options: ["Medium", "70%"] }), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* use("search_restaurants", { postal_code: "M5H 2N2" });
      yield* say("The service is busy. I'll try again in a few seconds, is that all right?");
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      yield* finish(yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]));
    },
  },
  {
    id: "cart-changed-elsewhere", title: "The same cart open in a browser tab", covers: ["EC-026"], account: "alice", opening: "Start a pickup cart at Boba Lab near M5H 2N2 with a medium classic milk tea, 70% sugar, regular ice",
    brief: "No toppings. Next you add a large taro milk tea, 50% sugar, less ice. You also added a brown sugar latte yourself on the website, and it should stay. Then you check out.",
    interfere: async (stage, c, nth) => {
      if (c.name !== "update_cart" || nth !== 2) return null;
      const tab = await stage.client("alice"); // the customer's own browser adds a drink a moment earlier
      const now = await call(tab, "get_cart", { cart_id: c.args.cart_id });
      await call(tab, "update_cart", { cart_id: c.args.cart_id, expected_revision: now.data.revision, operations: [{ op: "add", item_key: "brown_sugar_latte", quantity: 1, options: tea("m", "s30", "none") }] });
      return null;
    },
    expected: TO_LINK, checks: [cartIs({ item: "classic_milk_tea", quantity: 1 }, { item: "taro_milk_tea", quantity: 1, options: ["Large", "50%"] }, { item: "brown_sugar_latte", quantity: 1 }), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea", "taro_milk_tea");
      const cart = yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]);
      yield* say("The milk tea is in your cart. Anything else?");
      const taro = [{ op: "add", item_key: "taro_milk_tea", quantity: 1, options: tea("l", "s50", "less") }];
      yield* edit(cart, taro); // REVISION_CONFLICT
      const fresh = yield* use("get_cart", cart.ref);
      yield* finish(yield* edit({ ref: cart.ref, data: fresh }, taro));
    },
  },
  {
    id: "sold-out", title: "Sold out, so something else", covers: ["12 §5", "EC-022"], opening: "Tuna roll from Harbour Sushi near M5J 1A7, pickup",
    brief: "If tuna is sold out, you take a salmon roll. No sauce. Then you check out.", expected: TO_LINK,
    checks: [cartIs({ item: "salmon_roll", quantity: 1 }), showsTheTotal, sharesTheLink], judge: ["The assistant said the tuna roll is sold out or unavailable before adding something else."],
    *oracle() {
      yield* look(SUSHI, "M5J 1A7", "tuna_roll", "salmon_roll");
      yield* say("The tuna roll is sold out today. Would a salmon roll do?");
      yield* finish(yield* fill(SUSHI, [{ item_key: "salmon_roll", options: [] }]));
    },
  },
];
