// The receipt, rendered to static markup (apps/web has no jsdom): what the sheet and the page's states say. Every amount
// must be the server's own figure, and every word must come from the catalog (pseudo-locale, 07 §8).
import type { OrderReceipt } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReceiptPage } from "./ReceiptPage.tsx";
import { ReceiptSheet } from "./ReceiptSheet.tsx";
import { ReceiptError, ReceiptSkeleton, ReceiptUnavailable } from "./ReceiptStates.tsx";
import { ORDER_ID } from "./trackingFixture.ts";

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const pseudo = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")} pseudo>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const noop = () => undefined;

function receipt(over: Partial<OrderReceipt> = {}): OrderReceipt {
  return {
    order_id: ORDER_ID, short_code: "K7P-2QX", placed_at: "2026-12-21T18:20:00.000Z", store_timezone: "America/Toronto", fulfillment: "PICKUP",
    seller: { store_name: "Chatime Yonge", legal_name: "Yonge Tea House Inc.", gst_hst_number: "123456789 RT0001", qst_number: null, address: "5000 Yonge St, Toronto, ON", phone: "+14165550123" },
    lines: [
      { name: "Taro Milk Tea", quantity: 2, removed: 0, line_cents: 1390, options: ["Large", "Half sugar"] },
      { name: "Popcorn Chicken", quantity: 0, removed: 1, line_cents: 0, options: [] },
    ],
    subtotal_cents: 1390, discount_cents: 0, service_fee_cents: 100, delivery_fee_cents: 0, tax_cents: 194, tip_cents: 0, total_cents: 1684,
    taxes: [{ type: "HST", rate_ppm: 130_000, tax_cents: 194 }], refunds: [], charged: "AUTHORIZED_HOLD", test_order: false, terms_version: "2026-11", ...over,
  };
}

describe("ReceiptSheet", () => {
  // The first render loads the catalogs; give it room on a busy machine.
  it("says who sold what, for how much, in the server's own figures", { timeout: 30_000 }, () => {
    const out = html(<ReceiptSheet r={receipt()} flat />);
    const words = text(out);
    expect(out).toMatch(/<h1[^>]*>Chatime Yonge<\/h1>/);
    expect(words).toContain("Order number K7P-2QX");
    expect(words).toContain("Order type Pickup");
    expect(out).toMatch(/<time datetime="2026-12-21T18:20:00\.000Z">/i);
    expect(words).toContain("2 × Taro Milk Tea Large, Half sugar $13.90");
    expect(words).toContain("1 not available, not charged");
    expect(words).toContain("Subtotal $13.90");
    expect(words).toContain("Service fee $1.00");
    expect(words).toContain("HST 13% $1.94");
    expect(words).toContain("Total $16.84");
    expect(words).not.toContain("Delivery");
    expect(words).not.toContain("Tip");
    expect(words).toContain("Held on your card, not charged yet");
    expect(words).toContain("Sold by Yonge Tea House Inc.");
    expect(words).toContain("5000 Yonge St, Toronto, ON");
    expect(words).toContain("GST/HST number 123456789 RT0001");
    expect(words).not.toContain("QST");
    expect(words).toContain("The restaurant is the seller and collects the taxes.");
    expect(out).toContain('href="/legal/terms?v=2026-11"');
  });

  it("delivery, tip, discount, credit, the card and refunds each get their own line", () => {
    const words = text(html(<ReceiptSheet flat r={receipt({
      fulfillment: "DELIVERY", delivery_fee_cents: 0, tip_cents: 300, discount_cents: 200, credit_cents: 500, total_cents: 1284,
      charged: "PARTIALLY_REFUNDED", card: { brand: "visa", last4: "4242" }, refunds: [{ amount_cents: 695, at: "2026-12-21T19:05:00.000Z" }],
    })} />));
    expect(words).toContain("Order type Delivery");
    expect(words).toContain("Delivery $0.00"); // a free delivery is still said
    expect(words).toContain("Tip $3.00");
    expect(words).toMatch(/Discount [-−]\$2\.00/);
    expect(words).toMatch(/DJL credit [-−]\$5\.00/);
    expect(words).toContain("Total $12.84");
    expect(words).toContain("Charged to Visa ••4242");
    expect(words).toMatch(/Refunds Refunded [^$]+ [-−]\$6\.95/);
  });

  it("an order without the tax kept line by line still shows the tax it was charged", () => {
    const words = text(html(<ReceiptSheet r={receipt({ taxes: [] })} flat />));
    expect(words).toContain("Tax $1.94");
    expect(text(html(<ReceiptSheet r={receipt()} flat />))).not.toContain("Tax $");
  });

  it("flat sits in the page's card; on its own it is a card that brings the customer look, at the heading level asked for", () => {
    const flat = html(<ReceiptSheet r={receipt()} flat />);
    expect(flat).toMatch(/^<article class="rcp">/);
    const solo = html(<ReceiptSheet r={receipt()} title="h3" />);
    expect(solo).toMatch(/^<div class="cx rcp-solo"><article class="rcp rcp-card">/);
    expect(solo).toMatch(/<h3[^>]*>Chatime Yonge<\/h3>/);
    expect(solo).not.toContain("<h1");
  });

  it("names and options are text, never markup", () => {
    const out = html(<ReceiptSheet flat r={receipt({ lines: [{ name: "<img src=x onerror=alert(1)>", quantity: 1, removed: 0, line_cents: 500, options: ["<b>bold</b>"] }] })} />);
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(out).toContain("&lt;b&gt;bold&lt;/b&gt;");
  });

  it("renders in French and Chinese", () => {
    expect(text(html(<ReceiptSheet r={receipt()} flat />, "fr-CA"))).toContain("Numéro de commande K7P-2QX");
    expect(text(html(<ReceiptSheet r={receipt()} flat />, "zh-Hans"))).toContain("订单号 K7P-2QX");
    expect(text(html(<ReceiptSheet r={receipt()} flat />, "zh-Hant"))).toContain("訂單編號 K7P-2QX");
  });
});

describe("receipt page states", () => {
  it("opens on a skeleton inside the page's main, with the way back to the order", () => {
    const out = html(<ReceiptPage orderId={ORDER_ID} />);
    expect(out).toMatch(/^<main id="main" class="main rcp-pg">/);
    expect(out).toContain(`href="/o/${ORDER_ID}"`);
    expect(out).toContain('aria-busy="true"');
    expect(text(out)).toContain("Loading your receipt…");
  });
  it("not available: the order page's one calm message, with sign in as the next step", () => {
    const out = html(<ReceiptUnavailable />);
    expect(text(out)).toContain("This link has expired or isn't valid");
    expect(out).toContain('href="/account"');
  });
  it("could not load: says so and offers a retry; offline says that instead", () => {
    const failed = html(<ReceiptError onRetry={noop} offline={false} />);
    expect(failed).toContain('role="alert"');
    expect(text(failed)).toContain("We couldn't load your receipt");
    expect(text(failed)).toContain("Try again");
    expect(text(html(<ReceiptError onRetry={noop} offline />))).toContain("You're offline. The receipt will load when you're back online.");
  });
});

describe("receipt in pseudo-locale (M8)", () => {
  const DATA = /Chatime Yonge|Yonge Tea House Inc\.|Taro Milk Tea|Popcorn Chicken|Large|Half sugar|K7P-2QX|5000 Yonge St, Toronto, ON|RT0001/g;
  /** Visible text with catalog strings (⟦…⟧), order data and the formatted date removed; what is left must have no words. */
  const plainWords = (markup: string) => text(markup.replace(/<time[^>]*>[^<]*<\/time>/g, " ")).replace(/⟦[^⟧]*⟧/g, " ").replace(DATA, " ").match(/[A-Za-z]{3,}/g) ?? [];

  it("has no hard-coded words in the sheet or in any state", () => {
    const full = receipt({ fulfillment: "DELIVERY", tip_cents: 300, discount_cents: 200, credit_cents: 500, charged: "CHARGED", card: { brand: "visa", last4: "4242" }, refunds: [{ amount_cents: 695, at: "2026-12-21T19:05:00.000Z" }] });
    const views = [
      <ReceiptSheet key="f" r={full} flat />, <ReceiptSheet key="s" r={receipt({ charged: "NOT_CHARGED" })} title="h3" />, <ReceiptPage key="p" orderId={ORDER_ID} />,
      <ReceiptSkeleton key="k" />, <ReceiptUnavailable key="u" />, <ReceiptError key="e" onRetry={noop} offline={false} />, <ReceiptError key="o" onRetry={noop} offline />,
    ];
    for (const node of views) expect(plainWords(pseudo(node))).toEqual([]);
  });
});
