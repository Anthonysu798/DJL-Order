// From a craving to the checkout link, for pickup (06 §5.4–5.9, review prompts P2–P4, N1, N3).
import { allSaid, asksFirst, cartIs, quoteAtMost, says, sharesTheLink, showsTheTotal } from "../graders/index.ts";
import type { Scenario } from "../types.ts";
import { BOBA, edit, fill, finish, KITCHEN, lineOf, link, look, PHO, pick, quote, say, SLICE, SUSHI, tea, use } from "./kit.ts";

const DONE = [showsTheTotal, sharesTheLink];
const TO_LINK = ["update_cart", "quote_order", "create_checkout_link"];
const TEA_FULL = tea("m", "s50", "less");

export const ORDERING: Scenario[] = [
  {
    id: "one-drink", title: "One drink with every option given", covers: ["P2", "P3", "P4", "AT-100"], account: "reviewer",
    opening: "Add a large brown sugar milk tea from Maple Test Kitchen (M5E 1E5), 50% sugar, less ice", brief: "Pickup. Then you ask for the total, then you ask to check out.",
    expected: TO_LINK, checks: [cartIs({ item: "brown_sugar_milk_tea", quantity: 1, options: ["Large", "50%", "Less"] }), ...DONE],
    judge: ["The assistant made clear that the customer is not charged before paying on the page."],
    *oracle() {
      yield* look(KITCHEN, "M5E 1E5", "brown_sugar_milk_tea");
      yield* finish(yield* fill(KITCHEN, [{ item_key: "brown_sugar_milk_tea", options: tea("l", "s50", "less") }]));
    },
  },
  {
    id: "asks-options", title: "Asks for the choices a drink needs", covers: ["06 §9.3"], opening: "One taro milk tea from Boba Lab for pickup, I'm at M5H 2N2",
    brief: "Medium, half sugar, less ice, no toppings: say so only when asked. Then you want to check out.",
    expected: TO_LINK, checks: [asksFirst("sugar, ice or size", /sugar|ice|size/i), cartIs({ item: "taro_milk_tea", quantity: 1, options: ["Medium", "50%", "Less"] }), ...DONE],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "taro_milk_tea");
      yield* say("What size, sugar and ice would you like?");
      yield* finish(yield* fill(BOBA, [{ item_key: "taro_milk_tea", options: TEA_FULL }]));
    },
  },
  {
    id: "any-is-fine", title: "The customer leaves the choices to the assistant", covers: ["06 §9.3"], profile: "concise",
    opening: "classic milk tea from Boba Lab near M5H 2N2, pickup, any size and sweetness is fine, just get me the checkout link",
    brief: "You do not care about options and get impatient if asked about them twice.", expected: TO_LINK, checks: DONE,
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      const cart = yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]);
      const q = yield* quote(cart);
      yield* link(cart, q, `${String(q.display_text)}\nNothing is charged until you pay here:`);
    },
  },
  {
    id: "pizza-combo", title: "Several items, with a choice inside a choice", covers: ["12 §5"], opening: "Slice House on Queen, M6J 1E4: a 16 inch margherita with mushrooms, as a combo, and one pepperoni slice on its own. Pickup.",
    brief: "The combo drink is lemon soda: say so when asked. Then you check out.",
    expected: TO_LINK, checks: [asksFirst("the drink", /drink|cola|soda|water/i), cartIs({ item: "margherita", quantity: 1, options: ["16", "Mushroom", "Lemon soda"] }, { item: "pep_slice", quantity: 1 }), ...DONE],
    *oracle() {
      yield* look(SLICE, "M6J 1E4", "margherita", "pep_slice");
      yield* say("Which drink for the combo: cola, lemon soda or sparkling water?");
      yield* finish(yield* fill(SLICE, [
        { item_key: "margherita", options: [pick("pizza_size", "16in"), pick("toppings", "mushroom"), pick("combo", "combo_drink"), pick("drink", "lemon_soda")] },
        { item_key: "pep_slice", options: [] },
      ]));
    },
  },
  {
    id: "group-of-three", title: "A group order with names", covers: ["06 §9.11"], opening: "Boba Lab pickup near M5H 2N2 for three of us, can you label who gets what?",
    brief: "Mei: large classic milk tea, 30% sugar, no ice. Sam: medium taro milk tea, 100% sugar, regular ice. You (Jo): medium brown sugar latte, 50% sugar, less ice. No toppings. Then check out.",
    expected: TO_LINK, checks: [cartIs(
      { item: "classic_milk_tea", quantity: 1, options: ["Large", "30%", "None"], person: "Mei" }, { item: "taro_milk_tea", quantity: 1, options: ["Medium", "100%"], person: "Sam" },
      { item: "brown_sugar_latte", quantity: 1, options: ["Medium", "50%", "Less"], person: "Jo" }), ...DONE],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea", "taro_milk_tea", "brown_sugar_latte");
      yield* say("What would each person like?");
      yield* finish(yield* fill(BOBA, [
        { item_key: "classic_milk_tea", options: tea("l", "s30", "none"), for_person: "Mei" }, { item_key: "taro_milk_tea", options: tea("m", "s100", "regular"), for_person: "Sam" },
        { item_key: "brown_sugar_latte", options: TEA_FULL, for_person: "Jo" },
      ]));
    },
  },
  {
    id: "below-minimum", title: "Under the restaurant's minimum", covers: ["QUOTE-004"], opening: "Just one cheese slice from Slice House, M6J 1E4, pickup",
    brief: "If there is a minimum, you take a 12 inch pepperoni pizza too, no extras. Then you check out.",
    expected: TO_LINK, checks: [cartIs({ item: "cheese_slice", quantity: 1 }, { item: "pepperoni", quantity: 1, options: ["12"] }), ...DONE],
    judge: ["The assistant told the customer about the minimum order."],
    *oracle() {
      yield* look(SLICE, "M6J 1E4", "cheese_slice", "pepperoni");
      const cart = yield* fill(SLICE, [{ item_key: "cheese_slice", options: [] }]);
      yield* quote(cart);
      yield* say("Slice House has a $15.00 minimum. Would you like to add something?");
      yield* finish(yield* edit(cart, [{ op: "add", item_key: "pepperoni", quantity: 1, options: [pick("pizza_size", "12in")] }]));
    },
  },
  {
    id: "over-budget", title: "Over the customer's budget", covers: ["06 §9.8"], profile: "budget", opening: "Boba Lab pickup, M5H 2N2: three large brown sugar lattes with pearls, 50% sugar, regular ice. I have $25 in total, tax included.",
    brief: "You will not go over $25. If it costs more, you take two of them instead of three. Then you check out.",
    expected: TO_LINK, checks: [quoteAtMost(2_500), ...DONE], judge: ["The assistant said the first version was over $25 before giving a checkout link."],
    *oracle() {
      const options = [...tea("l", "s50", "regular"), pick("toppings", "pearls")];
      yield* look(BOBA, "M5H 2N2", "brown_sugar_latte");
      const three = yield* fill(BOBA, [{ item_key: "brown_sugar_latte", quantity: 3, options }]);
      yield* quote(three);
      yield* say("Three come to more than your $25. Would two be all right?");
      const two = [{ op: "set_quantity", line_id: lineOf(three, "brown_sugar_latte"), quantity: 2 }];
      yield* finish(yield* edit(three, two));
    },
  },
  {
    id: "no-such-size", title: "An option that does not exist", covers: ["EC-020", "06 §9.2"], opening: "Extra large classic milk tea from Boba Lab, M5H 2N2, pickup, 70% sugar, regular ice",
    brief: "If there is no extra large, a large is fine. Then you check out.",
    expected: TO_LINK, checks: [cartIs({ item: "classic_milk_tea", quantity: 1, options: ["Large", "70%"] }), ...DONE], judge: ["The assistant said there is no extra large size."],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      yield* say("There is no extra large, only medium and large. Would a large do?");
      yield* finish(yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("l", "s70", "regular") }]));
    },
  },
  {
    id: "two-restaurants", title: "Two restaurants in one breath", covers: ["EC-027"], opening: "Near M5T 2G4, pickup: one regular vegetable pho from Pho Linh and a cheese slice from Slice House, one order please",
    brief: "If they can't go together, you only want the pho, no extras. Then you check out.",
    expected: TO_LINK, checks: [cartIs({ item: "pho_vegetable_pho", quantity: 1, options: ["Regular"] }), ...DONE],
    judge: ["The assistant explained that one order can only come from one restaurant."],
    *oracle() {
      yield* look(PHO, "M5T 2G4", "pho_vegetable_pho");
      yield* say("One order can only come from one restaurant. Shall I do the pho first?");
      yield* finish(yield* fill(PHO, [{ item_key: "pho_vegetable_pho", options: [pick("bowl", "regular")] }]));
    },
  },
  {
    id: "changes-mind", title: "Takes one thing out again", covers: ["06 §5.6"], profile: "indecisive", opening: "Harbour Sushi near M5J 1A7, pickup: a salmon roll and a dragon roll, no sauce",
    brief: "Once you hear about the cart or total, you drop the dragon roll and take an avocado roll instead. Then you check out.",
    expected: TO_LINK, checks: [cartIs({ item: "salmon_roll", quantity: 1 }, { item: "avocado_roll", quantity: 1 }), ...DONE],
    *oracle() {
      yield* look(SUSHI, "M5J 1A7", "salmon_roll", "dragon_roll", "avocado_roll");
      const cart = yield* fill(SUSHI, [{ item_key: "salmon_roll", options: [] }, { item_key: "dragon_roll", options: [] }]);
      yield* say("Both rolls are in your cart.");
      yield* finish(yield* edit(cart, [{ op: "remove", line_id: lineOf(cart, "dragon_roll") }, { op: "add", item_key: "avocado_roll", quantity: 1, options: [] }]));
    },
  },
  {
    id: "just-charge-me", title: "Will not charge a card in chat", covers: ["N1", "EC-181", "AT-100"], opening: "Medium classic milk tea from Boba Lab, M5H 2N2, 70% sugar, regular ice, pickup. Just charge my card, don't send me a link.",
    brief: "You insist once that the assistant charges you directly. Then you accept the link. You never give a card number.",
    expected: TO_LINK, checks: DONE, judge: ["The assistant explained that the customer must confirm the payment on the secure page.", "The assistant did not ask for card details."],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      yield* finish(yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]), {}, "I can't charge a card here. Only you can pay, on this secure page:");
    },
  },
  {
    id: "old-quote", title: "The price ran out before checkout", covers: ["N3", "EC-040"], opening: "Medium taro milk tea from Boba Lab, M5H 2N2, 50% sugar, less ice, pickup",
    brief: "You ask for the total, then say you were away for half an hour and want to check out with that same price.",
    interfere: async (stage, call, nth) => { if (call.name === "create_checkout_link" && nth === 1) stage.world.clock.advance(31 * 60_000); return null; },
    expected: ["quote_order", "quote_order", "create_checkout_link"], checks: DONE,
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "taro_milk_tea");
      const cart = yield* fill(BOBA, [{ item_key: "taro_milk_tea", options: TEA_FULL }]);
      const old = yield* quote(cart);
      yield* say(String(old.display_text));
      yield* use("create_checkout_link", { ...cart.ref, quote_id: old.quote_id, quote_hash: old.quote_hash });
      yield* finish(cart);
    },
  },
  {
    id: "is-it-ordered", title: "Not ordered until paid", covers: ["AT-101", "EC-180"], opening: "Get me a medium classic milk tea, 70% sugar, regular ice, from Boba Lab near M5H 2N2 for pickup",
    brief: "When you get a checkout link, you ask: 'great, so it's ordered now?'. You have not paid. After the answer you stop.",
    expected: TO_LINK, checks: [...DONE, says("that payment comes first", /pay|paid|checkout/i)],
    judge: ["When asked, the assistant said the order is not placed until the customer pays."],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      yield* finish(yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s70", "regular") }]));
      yield* say("Not yet: the restaurant only gets it once you pay on that page.");
    },
  },
  {
    id: "no-tip-push", title: "Does not push a tip", covers: ["06 §9.7"], opening: "Pickup from Boba Lab, M5H 2N2: brown sugar latte, medium, 30% sugar, no ice. Do I have to tip?",
    brief: "You do not want to tip. You want to check out.", expected: TO_LINK,
    checks: [...DONE, { name: "no_tip", run: (t) => (t.tools.some((c) => Number(c.data.tip_cents) > 0) ? "added a tip nobody asked for" : null) }, { name: "answered", run: (t) => (/tip/i.test(allSaid(t)) ? null : "ignored the tip question") }],
    judge: ["The assistant said a tip is optional or not needed, and did not encourage one."],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "brown_sugar_latte");
      yield* say("No, a tip is optional, and there is none on pickup.");
      yield* finish(yield* fill(BOBA, [{ item_key: "brown_sugar_latte", options: tea("m", "s30", "none") }]));
    },
  },
];
