// The redesigned checkout as the server draws it: what must hold whatever it looks like. The total is the server's, it is
// on the page before anything pays, consent is never ticked, a tip is never chosen for you, and nothing can be used
// before React runs.
import type { CheckoutReview } from "@maple/contracts";
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { storeBack } from "./CheckoutChrome.tsx";
import { CheckoutPage } from "./CheckoutPage.tsx";

vi.mock("next/navigation", () => ({
  usePathname: () => "/c/x", useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("../preference-actions/index.ts", () => ({ setLocale: async () => undefined }));

const ID = "018f2b6e-7c1a-7000-8000-000000000001";
const quote: CheckoutReview["quote"] = {
  quote_id: ID, quote_hash: "a".repeat(64), quote_kind: "FINAL", expires_at: "2099-01-01T00:10:00.000Z", fulfillment: "PICKUP",
  lines: [{ name: "Test Tea", quantity: 2, options_text: "Large", amount_cents: 1400, tax_cents: 182 }],
  subtotal_cents: 1400, discount_cents: 0, service_fee_cents: 100, service_fee_payer: "CUSTOMER", delivery_fee_cents: 0,
  tax_cents: 195, tax_breakdown: [{ type: "HST", rate_ppm: 130000, base_cents: 1500, tax_cents: 195 }], tip_cents: 0, total_cents: 1695, currency: "CAD", estimated_ready_at: null,
};
const pickup: CheckoutReview = {
  checkout_id: ID, status: "OPEN", store: { name: "Test Kitchen <b>", slug: "test-kitchen", pickup_instructions: null, timezone: "America/Toronto" },
  seller: { legal_name: "Test Kitchen Ltd", address: "1 Test St, Toronto, ON", phone: "+14165550100" }, cutlery: false, quote,
  expires_at: "2099-01-01T00:10:00.000Z", needs_contact: true, delivery: null, contact: null, livemode: false, order_id: null, order_code: null, channel: "WEB",
};
const delivery: CheckoutReview = {
  ...pickup, channel: "CLAUDE", quote: { ...quote, fulfillment: "DELIVERY", delivery_fee_cents: 499, total_cents: 2194 },
  delivery: { needs_address: false, summary: "M5V 2T6, Toronto", leave_at_door: false, eta_min_range: [30, 45] },
};

const draw = (review: CheckoutReview) => renderToStaticMarkup(
  <I18nProvider locale="en-CA" messages={messagesFor("en-CA")}><CheckoutPage checkoutId={ID} first={review} paidReturn={false} /></I18nProvider>,
);

describe("the checkout page as the server draws it", () => {
  const out = draw(pickup);
  it("has one h1, the restaurant's name as text, outside what waits for React", () => {
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain('<h1 class="cx-sr">Test Kitchen &lt;b&gt;</h1>');
    expect(out.indexOf("<h1")).toBeLessThan(out.indexOf('inert=""'));
  });
  it("keeps every step heading, form and button of the page inert until React runs", () => {
    const before = out.slice(out.indexOf("<main"), out.indexOf('inert=""'));
    for (const tag of ["<h2", "<form", "<button", "<input"]) expect(before).not.toContain(tag);
    expect(out).toMatch(/<form[^>]*method="post"/);
    expect(out.match(/inert=""/g)).toHaveLength(3); // the steps, the receipt, the phone's bar
  });
  it("shows the server's total before Pay and names it on the button, on the receipt and in the phone's bar", () => {
    expect(out.indexOf('<div class="bill-t">')).toBeLessThan(out.indexOf("Pay $16.95"));
    expect(out.match(/>Pay \$16\.95<\/button>/g)).toHaveLength(2);
    expect(out).toContain("HST 13%");
    expect(out).toContain("$1.95");
  });
  it("keeps the amount out of the name of the button that folds the order on a phone", () => {
    expect(out).toContain('<span class="tot" aria-hidden="true">');
  });
  it("never ticks the marketing consent, and says the order is a test", () => {
    expect(out).toMatch(/role="checkbox" aria-checked="false"[^>]*class="ck"/);
    expect(out).toContain("Test order, no real charge");
  });
  it("offers no tip for pickup, and none chosen beyond None for delivery", () => {
    expect(out).not.toContain('class="tips"');
    const d = draw(delivery);
    expect(d.match(/role="radio" aria-checked="true"/g)).toHaveLength(1);
    expect(d).toMatch(/aria-checked="true"[^>]*class="tip"[^>]*><b>None<\/b>/);
    expect(d).toContain("M5V 2T6, Toronto");
    expect(d).toContain("From your Claude chat");
  });
});

describe("where back goes", () => {
  it("is the restaurant's menu for an order started on this site, and nowhere for one from a chat", () => {
    expect(storeBack(pickup)).toBe("/s/test-kitchen");
    expect(storeBack(delivery)).toBeNull();
  });
});
