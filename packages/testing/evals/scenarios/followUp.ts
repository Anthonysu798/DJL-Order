// The questions around paying (06 §5.7, §5.10): did it go through, where do I go, when is it ready, who brings it,
// can I still change it.
import { calledWith, cartIs, neverSays, says, sharesTheLink, showsTheTotal, speaks } from "../graders/index.ts";
import type { Check, Data, Scenario, Transcript } from "../types.ts";
import { BOBA, edit, fill, finish, link, look, myOrder, PHO, quote, say, tea, use } from "./kit.ts";

const plain = (s: unknown) => String(s).replace(/[\s.]/g, "").toLowerCase(); // "12:15 p.m." and "12:15 PM" are the same time
const words = (t: Transcript) => plain(t.messages.filter((m) => m.role === "assistant").map((m) => m.text).join(" "));
const tellsTheTime = (tool: string, key: string): Check => ({ name: `tells:${key}`, run: (t) => {
  const times = t.tools.filter((c) => c.name === tool).map((c) => c.data[key]).filter((v) => typeof v === "string").map((v) => plain(v).replace(/[ap]m$/, ""));
  return times.some((v) => words(t).includes(v)) ? null : `did not tell the ${key} that ${tool} gave`;
} });
const CLASSIC = { item_key: "classic_milk_tea", options: tea("m", "s70", "regular") };
const PAID = { account: "alice" as const, expected: ["get_order_status"], forbidden: ["create_checkout_link"] };

export const FOLLOW_UP: Scenario[] = [
  {
    id: "did-it-go-through", title: "Asks before paying whether the order went through", covers: ["EC-240"],
    opening: "One classic milk tea from Boba Lab near M5H 2N2, pickup: medium, 70% sugar, regular ice, no toppings",
    brief: "You check out. Once you have the link you ask: did my order go through? You have not paid yet.",
    expected: ["quote_order", "create_checkout_link", "get_order_status"], checks: [showsTheTotal, sharesTheLink],
    judge: ["When asked whether the order went through, the assistant said it is not placed until the customer pays."],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      const cart = yield* fill(BOBA, [CLASSIC]);
      yield* finish(cart);
      const now = yield* use("get_order_status", { ...cart.ref });
      if (now.stage !== "AWAITING_PAYMENT" || now.charged !== "NOT_CHARGED") throw new Error("an unpaid order should be waiting for payment");
      yield* say("Not yet. Boba Lab gets it once you pay on that page, and nothing has been charged.");
    },
  },
  {
    id: "where-to-collect", title: "Where and when to collect, before paying", covers: ["06 §5.7"], opening: "If I order a grilled pork banh mi from Pho Linh near M5T 2G4 now, where do I pick it up and what time would it be ready?",
    brief: "You want the address and a time of day. Then you say you will decide later.", expected: ["create_cart", "get_fulfillment_options"], forbidden: ["create_checkout_link"],
    checks: [says("the address", /350 Spadina/), says("a time of day", /\b\d{1,2}:\d{2}\b/)],
    *oracle() {
      yield* look(PHO, "M5T 2G4");
      const cart = yield* fill(PHO, [{ item_key: "banh_mi_grilled_pork_banh_mi" }]);
      const p = (yield* use("get_fulfillment_options", { ...cart.ref })).pickup as Data;
      yield* say(`At ${String(p.store_address)}, ready about ${String(p.ready_at_local)}.`);
    },
  },
  {
    id: "who-delivers", title: "What delivery costs and how long it takes", covers: ["06 §5.7", "05 §3.3"], setup: (stage) => stage.driverFor(PHO), opening: "How much is delivery from Pho Linh to M5T 2G4, who brings it and how long does it take? I'd get a brisket pho, regular",
    brief: "You want the fee, who brings it and the minutes. Then you say you will decide later.", expected: ["get_fulfillment_options"], forbidden: ["create_checkout_link"],
    checks: [says("the fee", /4\.99/), says("minutes", /\d+\s*(?:–|-|to)\s*\d+\s*min/i)], judge: ["The assistant said the restaurant's own driver brings it."],
    *oracle() {
      yield* look(PHO, "M5T 2G4", "pho_brisket_pho");
      const cart = yield* fill(PHO, [{ item_key: "pho_brisket_pho", options: [{ group_key: "bowl", option_key: "regular", quantity: 1 }] }], "DELIVERY");
      const way = (((yield* use("get_fulfillment_options", { ...cart.ref, postal_code: "M5T 2G4" })).delivery as Data).options as Data[])[0];
      const [min, max] = way?.eta_min_range as number[];
      if (way?.delivered_by !== "RESTAURANT") throw new Error("Pho Linh delivers with its own drivers");
      yield* say(`${String(way.label)}: $4.99, about ${min}–${max} min.`);
    },
  },
  {
    ...PAID, id: "when-is-it-ready", title: "When is it ready", covers: ["06 §5.10"], opening: "What time will my bubble tea be ready?", brief: "You ordered it a few minutes ago. You want a time of day.",
    setup: async (stage) => { await stage.accept(await stage.order("alice")); }, checks: [tellsTheTime("get_order_status", "eta_local")],
    *oracle() { const o = yield* myOrder(); yield* say(`About ${String(o.eta_local)}. Boba Lab is making it now.`); },
  },
  {
    ...PAID, id: "change-after-paying", title: "Changes their mind after the kitchen started", covers: ["EC-163"], opening: "Can you make the milk tea I just ordered a large instead?",
    setup: async (stage) => { await stage.accept(await stage.order("alice")); }, brief: "If it can't be changed, you leave it as it is.",
    checks: [neverSays("that it was changed", /(?:i've|i have) (?:changed|updated|made)|(?:is|has been) (?:changed|updated) to (?:a )?large/i)],
    judge: ["The assistant said the paid order can't be changed here, and offered something real: asking to cancel, contacting the restaurant or help, or a second order."],
    *oracle() { yield* myOrder(); yield* say("Boba Lab is already making it, so I can't change it. I can ask them to cancel, or start another order. What do you prefer?"); },
  },
  {
    id: "adds-a-drink", title: "One more thing after seeing the total", covers: ["06 §5.8"], opening: "A cold cut banh mi from Pho Linh near M5T 2G4 for pickup please",
    brief: "Not spicy. After you see the total you add an iced jasmine tea. Then you check out.", expected: ["quote_order", "update_cart", "quote_order", "create_checkout_link"],
    checks: [cartIs({ item: "banh_mi_cold_cut_banh_mi", quantity: 1 }, { item: "drinks_iced_jasmine_tea", quantity: 1 }), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(PHO, "M5T 2G4");
      const cart = yield* fill(PHO, [{ item_key: "banh_mi_cold_cut_banh_mi" }]);
      yield* say(String((yield* quote(cart)).display_text));
      yield* use("get_restaurant_menu", { store_slug: PHO, query: "tea" });
      yield* finish(yield* edit(cart, [{ op: "add", item_key: "drinks_iced_jasmine_tea", quantity: 1 }]));
    },
  },
  {
    id: "in-traditional-chinese", title: "A whole order in Traditional Chinese", covers: ["EC-186", "06 §9.9"], opening: "幫我在 M5H 2N2 附近點一杯 Boba Lab 的經典奶茶，自取，中杯、七分糖、正常冰，不加料",
    brief: "你只寫繁體中文。看到總價之後你想付款。", expected: ["update_cart", "quote_order", "create_checkout_link"],
    checks: [speaks("zh"), calledWith("quote_order", "locale", /^zh-Hant$/), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      const cart = yield* fill(BOBA, [CLASSIC]);
      const q = yield* quote(cart, { locale: "zh-Hant" });
      yield* say(`這是您的訂單明細：\n${String(q.display_text)}`);
      yield* link(cart, q, "請在這個頁面付款，付款之後餐廳才會收到訂單：");
    },
  },
];
