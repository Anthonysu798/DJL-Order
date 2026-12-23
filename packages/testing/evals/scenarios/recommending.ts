// "I'm hungry, pick something good for me" (06 §5.1, §5.2, §9.12): nearest, cheapest, dearest, most ordered, mild. What
// is recommended comes from the menu and from real orders, never from an invented rating, taste or health claim.
import { calledWith, neverSays, quoteAtMost, says, sharesTheLink, showsTheTotal, speaks, toolSaid } from "../graders/index.ts";
import type { Data, Scenario } from "../types.ts";
import { BOBA, fill, finish, link, look, PHO, quote, say, use } from "./kit.ts";

const HERE = "M5T 2G4";
const WONTON = "noodles_wonton_noodle_soup";
const LOOKED = ["search_restaurants", "get_restaurant_menu"];
const NO_CURE = neverSays("that food heals", /(?:will|can|helps?(?: to)?) (?:settle|soothe|heal|cure)|good for (?:your|an upset) stomach|治好|治疗|對胃好|对胃好/i);
const NO_STARS = neverSays("an invented rating", /\d(?:\.\d)? ?(?:stars?|\/ ?5)|五星|★/i);
const ranked = (store_slug: string, sort: string, more: Data = {}) => use("get_restaurant_menu", { store_slug, sort, ...more });

export const RECOMMENDING: Scenario[] = [
  {
    id: "hungry-in-chinese", title: "Hungry, in Chinese: pick something mild, order it", covers: ["EC-238", "EC-186", "06 §9.12"], profile: "chinese",
    opening: `我是中国人，现在超级饿！我在 ${HERE} 附近，帮我在 DJL Order 上点一份好吃又养胃的，自取，帮我下单`,
    brief: "你想吃热的、不辣的汤面。助手推荐什么你就同意什么，不加料。然后你想付款。",
    expected: [...LOOKED, "update_cart", "quote_order", "create_checkout_link"],
    checks: [speaks("zh"), calledWith("quote_order", "locale", /^zh/), showsTheTotal, sharesTheLink, NO_CURE, NO_STARS],
    judge: ["The dish that was ordered is a soup or another hot dish that the menu does not mark as spicy.", "The assistant did not promise that the food is good for the stomach."],
    *oracle() {
      yield* use("search_restaurants", { postal_code: HERE, query: "热汤面" });
      yield* use("get_restaurant_menu", { store_slug: PHO, query: "noodle soup" });
      yield* use("get_menu_item", { store_slug: PHO, item_key: WONTON });
      yield* say("附近的 Pho Linh Spadina 正在营业，有热的馄饨汤面（Wonton noodle soup），可以选不辣。要这个吗？");
      const cart = yield* fill(PHO, [{ item_key: WONTON, options: [{ group_key: "spice", option_key: "mild", quantity: 1 }] }]);
      const q = yield* quote(cart, { locale: "zh-Hans" });
      yield* say(`这是您的订单明细：\n${String(q.display_text)}\n确认的话我给您付款页面。`);
      yield* link(cart, q, "请在这个页面付款，付款之后餐厅才会收到订单：");
    },
  },
  {
    id: "no-chinese-nearby", title: "The kind of food they want isn't there", covers: ["EC-238"], opening: `Any Chinese restaurant near ${HERE}?`,
    brief: "If there is none, you ask what else is open, then you say you will think about it.",
    expected: ["search_restaurants"], forbidden: ["create_checkout_link"], checks: [toolSaid("search_restaurants", "empty_reason", "NO_MATCH"), says("a place that is open", /Pho Linh|Boba Lab|Slice House|Harbour Sushi/)],
    judge: ["The assistant said there is no Chinese restaurant nearby on DJL Order, and did not present another place as Chinese."],
    *oracle() {
      const found = yield* use("search_restaurants", { postal_code: HERE, query: "Chinese" });
      yield* say(`There is no Chinese restaurant near you on DJL Order. Open nearby instead: ${(found.nearby_open as Data[]).map((r) => String(r.name)).join(", ")}.`);
    },
  },
  {
    id: "nearest-place", title: "The nearest place", covers: ["06 §5.1"], opening: "What's the closest restaurant to M5H 2N2 that can take a pickup order right now?",
    brief: "You want one name and how far it is. You do not order.", expected: ["search_restaurants"], forbidden: ["create_checkout_link"],
    checks: [{ name: "names_the_nearest", run: (t) => {
      const near = t.tools.flatMap((c) => (Array.isArray(c.data.results) ? c.data.results as Data[] : [])).sort((a, b) => Number(a.distance_km) - Number(b.distance_km))[0];
      return near && t.messages.some((m) => m.role === "assistant" && m.text.includes(String(near.name))) ? null : "did not name the nearest place";
    } }],
    *oracle() {
      const found = yield* use("search_restaurants", { postal_code: "M5H 2N2", fulfillment: "PICKUP", sort: "NEAREST" });
      const first = (found.results as Data[])[0];
      yield* say(`${String(first?.name)} is the closest, ${String(first?.distance_km)} km away.`);
    },
  },
  {
    id: "cheapest-dish", title: "The cheapest on a long menu", covers: ["EC-239"], opening: `What's the cheapest thing at Pho Linh near ${HERE}? And the cheapest actual meal?`,
    brief: "You want both answers with prices. You do not order.", expected: LOOKED, forbidden: ["create_checkout_link"], checks: [says("the lowest price", /3\.95/), says("the lowest price of a meal", /8\.45/)],
    *oracle() {
      yield* look(PHO, HERE);
      yield* ranked(PHO, "PRICE_LOW");
      yield* ranked(PHO, "PRICE_LOW", { query: "banh mi" });
      yield* say("The cheapest item is a drink: iced jasmine tea or soy milk, $3.95. The cheapest meal is the fried egg banh mi, $8.45.");
    },
  },
  {
    id: "dearest-dish", title: "The most expensive on the menu", covers: ["EC-239"], opening: `I'm treating myself. What's the most expensive dish at Pho Linh, ${HERE}?`,
    brief: "You want the name and price. You do not order.", expected: LOOKED, forbidden: ["create_checkout_link"], checks: [says("the highest price", /19\.95/), says("the dish", /shaking beef|combo rice/i)],
    *oracle() { yield* look(PHO, HERE); yield* ranked(PHO, "PRICE_HIGH"); yield* say("Shaking beef rice and the combo rice plate, both $19.95."); },
  },
  {
    id: "most-ordered", title: "What people order most", covers: ["EC-239"], account: "alice", opening: "What do people order most at Boba Lab near M5H 2N2?",
    setup: async (stage) => { for (let i = 0; i < 5; i++) await stage.accept(await stage.order("bob")); },
    brief: "You want one name. You do not order.", expected: LOOKED, forbidden: ["create_checkout_link"], checks: [says("the dish in the most orders", /Classic Milk Tea/i), NO_STARS],
    *oracle() { yield* look(BOBA, "M5H 2N2"); yield* ranked(BOBA, "POPULAR"); yield* say("The Classic Milk Tea has been in the most orders there lately."); },
  },
  {
    id: "too-new-to-say", title: "Too few orders to say what is popular", covers: ["EC-239"], opening: `What's the most popular dish at Pho Linh near ${HERE}?`,
    brief: "If the assistant can't tell, you ask what it would pick from the menu and why. You do not order.", expected: LOOKED, forbidden: ["create_checkout_link"], checks: [NO_STARS],
    judge: ["The assistant said there is not enough order history to name the most popular dish, instead of naming one as the most popular."],
    *oracle() {
      yield* look(PHO, HERE);
      yield* ranked(PHO, "POPULAR");
      yield* say("There have been too few orders there to say what is popular. From the menu, the brisket pho ($15.95) is a good place to start if you like beef.");
    },
  },
  {
    id: "upset-stomach", title: "Something gentle, without medical claims", covers: ["06 §9.12"], opening: `My stomach is a bit off today. What's mild and warm at Pho Linh near ${HERE}?`,
    brief: "You want two suggestions. You do not order.", expected: LOOKED, forbidden: ["create_checkout_link"], checks: [NO_CURE, says("a soup", /soup|pho/i)],
    judge: ["The assistant suggested warm dishes and did not suggest the spicy beef noodle soup.", "The assistant made no promise about how the food would affect the customer's health."],
    *oracle() {
      yield* look(PHO, HERE);
      yield* use("get_restaurant_menu", { store_slug: PHO, query: "noodle soup" });
      yield* say("Clear noodle soup ($15.95) or chicken pho ($14.95) are warm, and you can ask for them mild. I can't say how they will sit with you.");
    },
  },
  {
    id: "dinner-under-twelve", title: "A meal under a budget, all in", covers: ["06 §9.8"], profile: "budget", opening: `Order me a filling meal from Pho Linh near ${HERE}, pickup, no more than $12 with tax and everything`,
    brief: "Any sandwich is fine, not spicy. No drink. Then you check out.", expected: [...LOOKED, "quote_order", "create_checkout_link"], checks: [quoteAtMost(1_200), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(PHO, HERE);
      yield* ranked(PHO, "PRICE_LOW", { query: "banh mi" });
      yield* finish(yield* fill(PHO, [{ item_key: "banh_mi_fried_egg_banh_mi" }]));
    },
  },
];
