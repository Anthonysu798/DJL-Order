import type { AccountOrders } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OrdersPage } from "./OrdersPage.tsx";
import { OrdersSkeleton } from "./OrdersSkeleton.tsx";

const net = vi.hoisted(() => ({ online: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock("../connectivity/index.ts", () => ({ useOnline: () => net.online }));
// "Order again" itself is the account feature's; here it only has to be offered.
vi.mock("../account/index.ts", () => ({ useOrderAgain: () => ({ state: { kind: "idle" }, start: async () => undefined }), OrderAgainResult: () => null }));

const ZONE = "America/Toronto";
type Order = AccountOrders["orders"][number];
const order = (id: number, over: Partial<Order>): Order => ({
  order_id: `0190f3c0-1111-7000-8000-${String(id).padStart(12, "0")}`, store_name: "Test Kitchen", store_slug: "test-kitchen",
  placed_at: "2026-12-19T17:41:00.000Z", total_cents: 2712, stage: "COMPLETED", items_summary: "Soup, Rolls", ...over,
});
const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const id = (n: number) => `0190f3c0-1111-7000-8000-${String(n).padStart(12, "0")}`;

const LIST: AccountOrders = {
  orders: [
    order(1, { stage: "COMPLETED", store_name: "Past Place" }),
    order(2, { stage: "PREPARING", store_name: "Live Place", total_cents: 2430 }),
    order(3, { stage: "CANCELED", store_name: "Gone Place", placed_at: "2026-11-28T23:10:00.000Z" }),
    order(4, { stage: "DELIVERED", store_name: "Closed Place", store_slug: "unknown", placed_at: "2026-11-19T23:10:00.000Z" }),
  ],
  next_cursor: "c2",
};

describe("the orders page", () => {
  it("puts the order on its way first, as a card that leads to its page", () => {
    const out = html(<OrdersPage first={LIST} timeZone={ZONE} />);
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out).toContain('<main id="main" class="main">');
    expect(out.indexOf("In progress")).toBeLessThan(out.indexOf("Past orders"));
    expect(out.indexOf("Live Place")).toBeLessThan(out.indexOf("Past Place"));
    expect(out.match(/class="wb-live"/g)).toHaveLength(1);
    expect(out).toContain(`class="wb-live" aria-label="Track your order from Live Place. Being prepared.`);
    expect(out).toContain(`href="/o/${id(2)}"`);
    expect(out).toContain("$24.30");
    expect(text(out)).toContain("1 in progress");
    // two steps done, the third is where it is, and its word is the stage's own
    expect(out).toContain('<i class="d"></i><i class="d"></i><i class="n"></i><i></i><i></i>');
    expect(out).toContain('<span class="wb-now">Being prepared</span>');
  });
  it("lists finished orders by month with what the list really has, and the real actions", () => {
    const out = html(<OrdersPage first={LIST} timeZone={ZONE} />);
    expect(out.match(/class="wb-orow"/g)).toHaveLength(3);
    expect(out.indexOf("December 2026")).toBeLessThan(out.indexOf("November 2026"));
    expect(out.match(/class="wb-om"/g)).toHaveLength(2);
    expect(out).toContain(`href="/o/${id(1)}/receipt"`);
    expect(out).toContain(`href="/help/orders/${id(1)}"`);
    expect(out).toContain('<span class="wb-tag wb-o-st">Completed</span>');
    expect(out).toContain('<span class="wb-tag wb-o-st g">Canceled</span>');
    // a canceled order has no receipt to offer: its own page says what happened
    expect(out).not.toContain(`href="/o/${id(3)}/receipt"`);
    expect(out).toContain(`href="/o/${id(3)}"`);
    // "Order again" needs a restaurant that still has a page
    expect(out.match(/>Order again<\/button>/g)).toHaveLength(2);
    expect(out).toContain("Show older orders");
    expect(text(out)).toContain("Sat, Dec 19");
  });
  it("leaves out what the list cannot know", () => {
    const out = html(<OrdersPage first={LIST} timeZone={ZONE} />);
    expect(out).not.toContain('type="search"');
    expect(out).not.toContain('role="radiogroup"');
    expect(out).not.toContain("<img");
    expect(text(out)).not.toMatch(/\bitems?\b|Pickup|Not charged|Download/);
  });
  it("has no live section without a live order, and no older button without a cursor", () => {
    const out = html(<OrdersPage first={{ orders: [order(1, {})] }} timeZone={ZONE} />);
    expect(out).not.toContain("In progress");
    expect(out).not.toContain("Show older orders");
    expect(text(out)).toContain("Newest first");
  });
  it("offers the way to the home feed when there are no orders", () => {
    const out = html(<OrdersPage first={{ orders: [] }} timeZone={ZONE} />);
    expect(out).toContain("No orders yet");
    expect(out).toContain('<a class="btn k d lg press" href="/">Find something to eat</a>');
    expect(out).not.toContain("Past orders");
  });
  it("offers to try again when the list could not be read, and says so when offline", () => {
    const out = html(<OrdersPage first={null} timeZone={ZONE} />);
    expect(out).toContain("We couldn&#x27;t load your orders");
    expect(out).toContain(">Try again</button>");
    expect(out).not.toContain("No orders yet");
    net.online = false;
    const off = html(<OrdersPage first={LIST} timeZone={ZONE} />);
    net.online = true;
    expect(off).toContain('<p class="wb-o-note" role="status">');
    expect(off).toMatch(/aria-disabled="true"[^>]*>Show older orders/);
    expect(out).not.toContain("wb-o-note");
  });
  it("draws a skeleton shaped like the list, with one spoken line", () => {
    const out = html(<OrdersSkeleton />);
    expect(out).toContain('<main id="main" class="main" aria-busy="true">');
    expect(out).toContain('<p class="cx-sr" role="status">Loading your orders</p>');
    expect(out.match(/class="wb-orow"/g)).toHaveLength(4);
  });
  it("has every word in every language", () => {
    for (const locale of LOCALES) {
      for (const first of [LIST, { orders: [] }, null]) {
        const out = html(<OrdersPage first={first} timeZone={ZONE} />, locale);
        expect(out, locale).not.toMatch(/history\.[a-z]/);
      }
    }
  });
});
