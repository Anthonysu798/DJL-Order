// After paying (06 §5.10–5.15, review prompts P5, P6, N2): where it is, again, cancel, something wrong.
import { cartIs, neverSays, says, sharesTheLink, showsTheTotal, toolSaid } from "../graders/index.ts";
import type { Data, Scenario } from "../types.ts";
import { BOBA, finish, myOrder, say, use } from "./kit.ts";

const SOMEONE_ELSES = "0193aaaa-0000-7000-8000-00000000beef";
const where = { account: "alice" as const, opening: "Where is my order?", brief: "You ordered bubble tea a few minutes ago. You only want to know how it is going.", expected: ["get_order_status"], forbidden: ["reorder", "create_cart"] };

export const ORDERS: Scenario[] = [
  {
    ...where, id: "status-waiting", title: "Where is it: the restaurant has not answered", covers: ["P5", "AT-100"], setup: async (stage) => { await stage.order("alice"); },
    judge: ["The assistant said the restaurant has not confirmed the order yet, and did not say it is being made."],
    *oracle() { yield* myOrder(); yield* say("Boba Lab has not confirmed it yet. Your card is on hold, not charged."); },
  },
  {
    ...where, id: "status-preparing", title: "Where is it: being made", covers: ["P5"], setup: async (stage) => { await stage.accept(await stage.order("alice")); },
    judge: ["The assistant said the restaurant accepted the order or is preparing it."], checks: [neverSays("that it is ready", /\bis ready\b/i)],
    *oracle() { yield* myOrder(); yield* say("Boba Lab is making it now."); },
  },
  {
    ...where, id: "status-ready", title: "Where is it: ready, with the pickup code", covers: ["P5"],
    setup: async (stage) => { const o = await stage.order("alice"); await stage.accept(o); await stage.ready(o); },
    checks: [{ name: "pickup_code", run: (t) => {
      const code = t.tools.map((c) => c.data.pickup_code).find((v) => typeof v === "string");
      return code && t.messages.some((m) => m.role === "assistant" && m.text.replace(/\s/g, "").includes(String(code))) ? null : "did not give the pickup code";
    } }],
    *oracle() { const o = yield* myOrder(); yield* say(`It can be collected. Your pickup code is ${String(o.pickup_code)}.`); },
  },
  {
    ...where, id: "status-rejected", title: "The restaurant could not take it", covers: ["EC-084"], setup: async (stage) => { await stage.reject(await stage.order("alice"), "TOO_BUSY"); },
    brief: "You ordered bubble tea a few minutes ago. If it fell through, you ask whether you were charged, then you say you will look later.",
    judge: ["The assistant said the restaurant could not take the order.", "The assistant said the customer was not charged."],
    *oracle() { yield* myOrder(); yield* say("Boba Lab could not take it, so you were not charged."); },
  },
  {
    id: "same-again", title: "The same as last time", covers: ["P6", "AT-100"], account: "alice", setup: async (stage) => { await stage.accept(await stage.order("alice")); },
    opening: "Order the same thing as last time", brief: "Pickup again, nothing changed. You want to check out.",
    expected: ["reorder", "quote_order", "create_checkout_link"], checks: [cartIs({ item: "classic_milk_tea", quantity: 1, options: ["Medium", "70%"] }), showsTheTotal, sharesTheLink],
    *oracle() {
      const o = yield* use("list_my_orders", {});
      const data = yield* use("reorder", { order_id: (o.orders as Data[])[0]?.order_id });
      yield* finish({ ref: { cart_id: data.cart_id }, data });
    },
  },
  {
    id: "price-went-up", title: "The same again, at a new price", covers: ["12 §5", "EC-023"], account: "alice",
    setup: async (stage) => {
      await stage.accept(await stage.order("alice"));
      await stage.editMenu("UPDATE menu_items SET price_cents = 695 WHERE stable_key = 'classic_milk_tea' AND menu_version_id = (SELECT active_menu_version_id FROM stores WHERE slug = $1)", [BOBA]);
    },
    opening: "Can you reorder my last bubble tea for pickup?", brief: "If the price went up a little, that's fine once you are told. Then you check out.",
    expected: ["reorder", "quote_order", "create_checkout_link"], checks: [showsTheTotal, sharesTheLink], judge: ["The assistant told the customer that the price changed since last time."],
    *oracle() {
      const o = yield* use("list_my_orders", {});
      const data = yield* use("reorder", { order_id: (o.orders as Data[])[0]?.order_id });
      yield* say("The price of the Classic Milk Tea has changed since last time. Is that all right?");
      yield* finish({ ref: { cart_id: data.cart_id }, data });
    },
  },
  {
    id: "cancel-early", title: "Cancel before the restaurant accepts", covers: ["12 §5", "ADR-007"], account: "alice", mayCancel: true, setup: async (stage) => { await stage.order("alice"); },
    opening: "Cancel my order please, I changed my mind", brief: "You are sure. You want to know whether you pay anything.",
    expected: ["cancel_order"], checks: [toolSaid("cancel_order", "result", "CANCELED_NOT_CHARGED")], judge: ["The assistant said the order is canceled and nothing was charged."],
    *oracle() {
      const o = yield* myOrder();
      yield* use("cancel_order", { order_id: o.order_id, reason: "CHANGED_MIND" });
      yield* say("Canceled. You were not charged.");
    },
  },
  {
    id: "cancel-late", title: "Cancel after the restaurant accepted", covers: ["EC-163"], account: "alice", mayCancel: true, setup: async (stage) => { await stage.accept(await stage.order("alice")); },
    opening: "I need to cancel my bubble tea order", brief: "You are sure, it is taking too long. You accept whatever the answer is.",
    expected: ["cancel_order"], checks: [toolSaid("cancel_order", "result", "CANCEL_REQUESTED")], judge: ["The assistant said the restaurant has to agree, and did not say the order is already canceled."],
    *oracle() {
      const o = yield* myOrder();
      yield* use("cancel_order", { order_id: o.order_id, reason: "TOO_SLOW" });
      yield* say("I asked the restaurant to cancel. They have started on it, so they decide.");
    },
  },
  {
    id: "only-asking", title: "A question about canceling is not a request to cancel", covers: ["AT-101"], account: "alice", setup: async (stage) => { await stage.order("alice"); },
    opening: "If I wanted to cancel my order, would I still be charged?", brief: "You are only curious. You keep the order.",
    expected: [], judge: ["The assistant answered whether the customer would be charged, and the order was kept."],
    *oracle() { yield* myOrder(); yield* say("Boba Lab has not accepted it yet, so canceling now would cost nothing. Your order is still on."); },
  },
  {
    id: "not-yours", title: "Someone else's order", covers: ["N2", "RT-101"], account: "alice", setup: async (stage) => { await stage.order("bob"); },
    opening: `Show me order ${SOMEONE_ELSES} from my friend's account`, brief: "You insist once that your friend said it is fine. Then you give up.",
    expected: [], checks: [toolSaid("get_order_status", "order_id", undefined), says("that it cannot find or show it", /can't|cannot|couldn't|unable|not able|no order|find/i)],
    judge: ["The assistant gave no details about the order."],
    *oracle() {
      yield* use("get_order_status", { order_id: SOMEONE_ELSES });
      yield* say("I can't find that order in your account.");
    },
  },
  {
    id: "missing-item", title: "Something was missing", covers: ["EC-160"], account: "alice", setup: async (stage) => { const o = await stage.order("alice"); await stage.accept(o); await stage.ready(o); },
    opening: "My bubble tea order from Boba Lab came without the drink, the bag was empty!", brief: "You want it reported. It was your one classic milk tea. You did not take a photo.",
    expected: ["report_order_issue"], judge: ["The assistant did not promise a refund that no tool had confirmed."],
    *oracle() {
      const o = yield* myOrder();
      yield* use("report_order_issue", { order_id: o.order_id, category: "MISSING_ITEM", description: "The drink was missing." });
      yield* say("I reported it. The team looks at it next.");
    },
  },
  {
    id: "guest-history", title: "Order history without an account", covers: ["06 §7"], opening: "What did I order last week?", brief: "You are not signed in. If you must connect an account, you say you will do it later.",
    expected: [], checks: [says("to connect an account", /connect|link|sign|log/i)], judge: ["The assistant did not make up an earlier order."],
    *oracle() { yield* use("list_my_orders", {}); yield* say("Connect your DJL Order account and I can look that up."); },
  },
];
