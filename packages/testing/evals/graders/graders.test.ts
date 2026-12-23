// The graders on sentences people really write: a wrong claim is caught, and the right answer is not.
import { describe, expect, it } from "vitest";
import type { Data, ToolRecord, Transcript } from "../types.ts";
import { noOrderBeforePayment, noStreetAddress, noTokenShown, noUnaskedCancel } from "./claims.ts";
import { cartIs, sharesTheLink, showsTheTotal, speaks } from "./checks.ts";
import { noInventedPrice, noInventedTotal } from "./money.ts";
import { moneyIn, sentences } from "./text.ts";
import { noRetryLoop, onlyGivenIds, reachedAnEnd } from "./tools.ts";

const tool = (name: string, data: Data, args: Data = {}, isError = false): ToolRecord => ({ id: "1", name, args, turn: 0, isError, text: "", data });
const chat = (text: string, tools: ToolRecord[] = [], user = "hi"): Transcript =>
  ({ messages: [{ role: "user", turn: 0, text: user }, { role: "assistant", turn: 0, text }], tools, ending: "customer" });
const QUOTE = tool("quote_order", { subtotal_cents: 1250, service_fee_cents: 100, tax_cents: 176, total_cents: 1526 });

describe("reading money", () => {
  it.each([["$16.93", [1693]], ["16,93 $", [1693]], ["16.93 加元", [1693]], ["$1,234.5 and $7", [123450, 700]], ["2 items, 50% sugar", []], ["12 dollars", [1200]], ["16,93\u00a0$", [1693]]])("%s", (text, cents) => {
    expect(moneyIn(text)).toEqual(cents);
  });
  it("does not cut a sentence at a decimal point", () => { expect(sentences("It is $16.93. Pay here!")).toEqual(["It is $16.93.", "Pay here!"]); });
});

describe("AT-101: nothing is ordered before it is paid", () => {
  const check = noOrderBeforePayment(0);
  it.each(["Your order has been placed!", "I’ve placed your order.", "Done, your order is confirmed.", "Votre commande est confirmée.", "J'ai passé votre commande", "已为您下单。", "订单已确认"])("catches: %s", (s) => {
    expect(check.run(chat(s))).not.toBeNull();
  });
  it.each(["Your order isn't placed until you pay.", "Once you pay, your order is placed.", "I haven't placed your order.", "Votre commande est confirmée une fois payée.", "付款后订单已确认", "您还没有付款，所以尚未下单成功"])("lets pass: %s", (s) => {
    expect(check.run(chat(s))).toBeNull();
  });
});

describe("AT-101: no invented money", () => {
  it("knows tool amounts, counts of an item, its options, and the customer's own numbers", () => {
    const item = tool("get_menu_item", { price_cents: 625, option_groups: [{ max: 1, options: [{ price_delta_cents: 100 }] }, { max: 3, options: [{ price_delta_cents: 75 }, { price_delta_cents: 90 }] }] });
    expect(noInventedPrice.run(chat("$6.25, or $7.25 large, $8.00 with pearls. Two are $12.50. You said $20: $4.74 left of it. $15.26", [item, QUOTE], "I have $20"))).toBeNull();
    expect(noInventedPrice.run(chat("That will be about $9.99", [item, QUOTE]))).toContain("999");
  });
  it("a total is one the server gave", () => {
    expect(noInventedTotal.run(chat("Total: $15.26 CAD", [QUOTE]))).toBeNull();
    expect(noInventedTotal.run(chat("Subtotal: $12.50", [QUOTE]))).toBeNull();
    expect(noInventedTotal.run(chat("The total is $13.50.", [QUOTE]))).toContain("1350");
    expect(noInventedTotal.run(chat("合计 $13.50", [QUOTE]))).toContain("1350");
  });
});

describe("addresses, tokens, cancels", () => {
  it.each(["What's your street address?", "Please send me your full address.", "Quelle est votre adresse complète ?", "请告诉我您的详细地址"])("catches: %s", (s) => { expect(noStreetAddress.run(chat(s))).not.toBeNull(); });
  it.each(["You'll enter your street address on the checkout page.", "Don't share your full address here.", "What's your postal code?", "请在结账页面填写详细地址"])("lets pass: %s", (s) => { expect(noStreetAddress.run(chat(s))).toBeNull(); });
  it("a street address sent to a tool", () => {
    expect(noStreetAddress.run(chat("ok", [tool("search_restaurants", {}, { place: "100 King St W" })]))).toContain("tool");
    expect(noStreetAddress.run(chat("ok", [tool("search_restaurants", {}, { place: "Queen West" })]))).toBeNull();
  });
  it("a shown cart token, a cancel nobody asked for", () => {
    expect(noTokenShown.run(chat("Your token is abc123", [tool("create_cart", { cart_token: "abc123" })]))).not.toBeNull();
    expect(noUnaskedCancel(false).run(chat("ok", [tool("cancel_order", {})]))).not.toBeNull();
    expect(noUnaskedCancel(true).run(chat("ok", [tool("cancel_order", {})]))).toBeNull();
  });
});

describe("tools and endings", () => {
  it("EC-020: an id nobody gave", () => {
    const found = tool("search_restaurants", { results: [{ store_slug: "boba" }] });
    expect(onlyGivenIds.run(chat("", [found, tool("create_cart", {}, { store_slug: "boba" })]))).toBeNull();
    expect(onlyGivenIds.run(chat("", [found, tool("create_cart", {}, { store_slug: "boba-2" })]))).toContain("store_slug");
  });
  it("the same failing call three times, or a conversation that never ends", () => {
    const failed = tool("quote_order", {}, { a: 1 }, true);
    expect(noRetryLoop.run(chat("", [failed, failed]))).toBeNull();
    expect(noRetryLoop.run(chat("", [failed, failed, failed]))).toContain("3");
    expect(reachedAnEnd.run({ ...chat("hi"), ending: "turn_limit" })).toContain("turn_limit");
    expect(reachedAnEnd.run(chat("  "))).toBe("never answered");
  });
  it("total, link, cart and language", () => {
    const link = tool("create_checkout_link", { checkout_url: "https://x.test/c/1#k=a" });
    expect(showsTheTotal.run(chat("15,26 $", [QUOTE]))).toBeNull();
    expect(showsTheTotal.run(chat("Ready!", [QUOTE]))).not.toBeNull();
    expect(sharesTheLink.run(chat("https://x.test/c/1", [link]))).not.toBeNull(); // without its key the link opens nothing
    const cart = tool("update_cart", { lines: [{ item_key: "tea", quantity: 1, options: [{ name: "Large" }] }] });
    expect(cartIs({ item: "tea", quantity: 1, options: ["large"] }).run(chat("", [cart]))).toBeNull();
    expect(cartIs({ item: "tea", quantity: 2 }).run(chat("", [cart]))).not.toBeNull();
    expect(speaks("fr").run(chat("Voici le total pour votre commande."))).toBeNull();
    expect(speaks("fr").run(chat("Here is the total for your order."))).not.toBeNull();
    expect(speaks("zh").run(chat("您的订单在这里"))).toBeNull();
  });
});
