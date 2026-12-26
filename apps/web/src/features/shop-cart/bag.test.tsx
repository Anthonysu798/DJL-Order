import type { CartLineView, CartView, QuoteView } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BagBill } from "./BagBill.tsx";
import { minimumShare } from "./BagPay.tsx";
import { CartLines } from "./CartLines.tsx";
import { ModePicker } from "./CartOptions.tsx";
import { PanelView } from "./CartPanel.tsx";
import { grownLine, type Bag } from "./useBag.ts";

// The frame's own modules reach for the server; the panel's look needs none of them.
vi.mock("../shop-shell/index.ts", () => ({ takeModeMove: () => false, useShopMode: () => ({ mode: "PICKUP", chosen: false, setMode: () => undefined, followCart: () => undefined }) }));

const ID = (n: number) => `0193c2a0-0000-7000-8000-00000000000${n}`;
const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const line = (over: Partial<CartLineView> = {}): CartLineView => ({
  line_id: ID(1), item_key: "milk-tea", name: "Classic Milk Tea", quantity: 1, options: [{ group_key: "size", option_key: "large", name: "Large", quantity: 1, price_delta_cents: 100 }],
  unit_price_cents: 650, line_subtotal_cents: 650, special_instructions: null, for_person: null, allergens: { contains: ["MILK"], not_stated: false }, available: true, ...over,
});
const cart = (over: Partial<CartView> = {}): CartView => ({
  cart_id: ID(9), store: { slug: "boba-lab-king", name: "Boba Lab", timezone: "America/Toronto" }, status: "OPEN", revision: 4, fulfillment: "PICKUP", kitchen_note: null, cutlery: false,
  lines: [line()], subtotal_cents: 650, item_count: 1, expires_at: "2027-01-15T20:00:00.000Z", menu_changed_since_added: false, warnings: [], ...over,
});
// Amounts that do not add up on purpose: the page must print them, never work them out.
const quote = (over: Partial<QuoteView> = {}): QuoteView => ({
  quote_id: ID(8), quote_hash: "a".repeat(64), quote_kind: "FINAL", expires_at: "2027-01-15T18:40:00.000Z", fulfillment: "PICKUP", lines: [], subtotal_cents: 1111, discount_cents: 0,
  service_fee_cents: 123, service_fee_payer: "CUSTOMER", delivery_fee_cents: 0, tax_cents: 77, tax_breakdown: [{ type: "HST", rate_ppm: 130_000, base_cents: 1234, tax_cents: 77 }],
  tip_cents: 0, total_cents: 9999, currency: "CAD", estimated_ready_at: "2027-01-15T18:30:00.000Z", ...over,
});
const nothing = async () => undefined;
function bag(view: CartView | "empty" | "error" | "loading", over: Partial<Bag["flow"]> = {}): Bag {
  const saved = { cartId: ID(9), token: null, revision: 4, slug: "boba-lab-king", storeName: "Boba Lab", count: 1, subtotalCents: 650, modes: ["PICKUP", "DELIVERY"] as const };
  const state: Bag["flow"]["state"] = typeof view === "string" ? { kind: view } : { kind: "ready", cart: view, saved };
  return {
    saved, pickMode: () => undefined,
    group: { offered: false, group: null, link: null, busy: false, problem: null, clear: () => undefined, start: async () => true, update: async () => true, newLink: async () => true, remove: async () => true },
    flow: { state, quote: null, mode: typeof view === "string" ? null : "PICKUP", problem: null, repriced: false, busy: null, edit: nothing, clear: nothing, setCutlery: nothing, checkout: nothing, reload: nothing, startOver: () => undefined, ...over },
  };
}
const panel = (b: Bag, locale: Locale = "en-CA") => html(<PanelView bag={b} added={null} online />, locale);

describe("the bill", () => {
  it("prints the server's amounts as they are and adds nothing up", () => {
    const out = text(html(<BagBill cart={cart()} quote={quote()} pricing={false} />));
    expect(out).toMatch(/Subtotal \$11\.11 .*Service fee .*\$1\.23 .*HST 13% \$0\.77 .*Total \$99\.99/);
    expect(out).not.toContain("$6.50"); // the quote's subtotal replaces the cart's
  });
  it("shows a credit and a delivery range only when the quote has them", () => {
    const plain = text(html(<BagBill cart={cart()} quote={quote()} pricing={false} />));
    expect(plain).not.toMatch(/credit|Delivery|Discount/i);
    const full = text(html(<BagBill cart={cart()} quote={quote({ fulfillment: "DELIVERY", quote_kind: "PROVISIONAL", delivery_fee_cents: 699, delivery_fee_range_cents: [399, 699], credit_cents: 300, discount_cents: 50 })} pricing={false} />));
    expect(full).toMatch(/Discount -\$0\.50 .*Delivery .*\$3\.99–\$6\.99 .*DJL credit -\$3\.00 .*Total \(up to\) \$99\.99/);
  });
  it("without a quote there is the cart's subtotal and no total", () => {
    const out = html(<BagBill cart={cart()} quote={null} pricing />);
    expect(text(out)).toMatch(/Subtotal \$6\.50 Getting the full price/);
    expect(out).not.toContain("bill-t");
  });
});

describe("the order panel", () => {
  it("empty, it says so and offers no way to checkout", () => {
    const out = panel(bag("empty"));
    expect(text(out)).toContain("Nothing here yet");
    expect(out).not.toContain("<button");
  });
  it("lists the dishes with their steppers, the quoted total on the button, and Clear", () => {
    const out = panel(bag(cart({ lines: [line(), line({ line_id: ID(2), name: "Taro Latte", quantity: 2, options: [], line_subtotal_cents: 1300 })] }), { quote: quote() }));
    expect(text(out)).toMatch(/Your order Clear .*From Boba Lab .*Pickup, ready about 1:30 p\.m\. .*Classic Milk Tea Large .*\$6\.50 .*Taro Latte .*\$13\.00/);
    expect(out).toContain('aria-label="Remove Classic Milk Tea"'); // the minus of the last one removes it
    expect(out).toContain('aria-label="One fewer Taro Latte"');
    expect(out).toContain('aria-label="One more Taro Latte"');
    expect(out).toMatch(/<button type="button" class="btn k lg press bag-go"[^>]*>Continue to checkout · \$99\.99<\/button>/);
    expect(out).toContain('aria-pressed="true"'); // pickup or delivery, where the restaurant offers both
  });
  it("while the price is on its way the button waits, and cannot be pressed", () => {
    const out = panel(bag(cart()));
    expect(out).toMatch(/class="btn k lg press bag-go wait" disabled=""[^>]*>Continue to checkout<\/button>/);
  });
  it("BELOW_MINIMUM: names the restaurant's minimum, draws how far the order is, and keeps checkout shut", () => {
    const out = panel(bag(cart(), { problem: { code: "BELOW_MINIMUM", key: "shop.errors.minimum", minCents: 1300 } }));
    expect(text(out)).toContain("minimum order is $13.00");
    expect(out).toContain("scaleX(0.5)");
    expect(out).toMatch(/class="btn k lg press bag-go" disabled=""/);
  });
  it("a sold-out dish can only be removed, and blocks checkout even with an old price", () => {
    const out = panel(bag(cart({ lines: [line({ available: false })] }), { quote: quote() }));
    expect(text(out)).toContain("No longer available");
    expect(out).not.toContain('aria-label="One more Classic Milk Tea"');
    expect(out).toMatch(/class="btn k lg press bag-go" disabled=""/);
  });
  it("at checkout in another tab: nothing to change, a way to start again", () => {
    const out = panel(bag(cart({ status: "LOCKED" })));
    expect(text(out)).toContain("Start a new cart");
    expect(out).not.toContain(">Clear<");
    expect(out).not.toContain("aria-pressed");
  });
  it("Clear is for your own dishes: a friend's alone offers none", () => {
    expect(panel(bag(cart({ lines: [line({ for_person: "Mei" })] })))).not.toContain(">Clear<");
  });
  it("did not load: says the dishes are saved and offers another try", () => {
    expect(text(panel(bag("error")))).toMatch(/didn't load .*Try again/);
  });
  it.each(LOCALES)("renders in %s", (locale) => {
    expect(panel(bag(cart(), { quote: quote() }), locale)).toContain("bag-go");
  });
});

describe("pieces", () => {
  it("to read only: the count stands before the name and nothing can be pressed", () => {
    const out = html(<CartLines lines={[line({ quantity: 3 })]} busy={false} onEdit={null} />);
    expect(text(out)).toMatch(/3 × Classic Milk Tea Large Contains milk/i);
    expect(out).not.toContain("<button");
  });
  it("one way only: there is no switch", () => {
    expect(html(<ModePicker modes={["PICKUP"]} value="PICKUP" busy={false} onPick={() => undefined} />)).toBe("");
  });
  it("names the dish whose count went up, and nothing on the first answer", () => {
    const a = line();
    const b = line({ line_id: ID(2), name: "Taro Latte" });
    expect(grownLine(null, [a])).toBeNull();
    expect(grownLine([], [a])?.name).toBe("Classic Milk Tea");
    expect(grownLine([a], [a, b])?.name).toBe("Taro Latte");
    expect(grownLine([a, b], [a, { ...b, quantity: 2 }])?.name).toBe("Taro Latte");
    expect(grownLine([a, b], [a])).toBeNull();
  });
  it("the minimum bar never passes full and never divides by nothing", () => {
    expect([minimumShare(650, 1300), minimumShare(2000, 1300), minimumShare(0, 1300), minimumShare(500, 0)]).toEqual([0.5, 1, 0, 1]);
  });
});
