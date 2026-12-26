// The restaurant page shows only what the public menu says: no claim, button or figure without a field behind it.
import type { PublicCategory, PublicItem, PublicMenuResponse } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MenuBrowser } from "./MenuBrowser.tsx";
import { StoreIntro } from "./StoreIntro.tsx";
import { StoreSkeleton } from "./StoreSkeleton.tsx";
import { StoreView } from "./StoreView.tsx";

vi.mock("next/navigation", () => ({
  usePathname: () => "/s/boba-lab-king", useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

const item = (over: Partial<PublicItem>): PublicItem => ({
  stable_key: "tea", name: "Classic Milk Tea", description_short: "Black tea with milk", description: null, price_cents: 550, image_url: null, available: true, unavailable_reason: null,
  has_required_options: false, group_keys: [], dietary_tags: [], allergens: ["MILK"], spice_level: null, max_qty_per_order: 20, ...over,
});
const category = (id: string, name: string, items: PublicItem[]): PublicCategory => ({ category_id: `00000000-0000-7000-8000-00000000000${id}`, name, served_now: true, items });
const store = (over: Partial<PublicMenuResponse["store"]> = {}): PublicMenuResponse["store"] => ({
  slug: "boba-lab-king", name: "Boba Lab King St", city: "Toronto", province: "ON", timezone: "America/Toronto", status: "LIVE", open_now: true, ordering: "OPEN", opens_at: null,
  accepts_pickup: true, accepts_delivery: true, prep_time_minutes: 12, service_fee_cents: 100, ...over,
});
const menu = (categories: PublicCategory[], over: Partial<PublicMenuResponse["store"]> = {}): PublicMenuResponse => ({
  store: store(over), menu_version_id: "00000000-0000-7000-8000-0000000000aa", categories, groups: [], allergen_disclaimer: "catalog.allergens.disclaimer",
});
const browse = (m: PublicMenuResponse, orderable = true) => html(<MenuBrowser menu={m} orderable={orderable} busy={false} problem={null} item={null} onItem={() => undefined} onAdd={() => undefined} quickAdd />);

describe("the restaurant's header", () => {
  it("names the restaurant once, says it is open, and puts the fee in sight before any price (S4)", () => {
    const out = html(<StoreIntro store={store({ address: "100 King St W, Toronto, ON M5X 1A9" })} />);
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain("<h1>Boba Lab King St</h1>");
    const words = text(out);
    for (const said of ["100 King St W, Toronto, ON M5X 1A9", "Open for orders", "12 min", "$1.00", "Service fee per order", "Pickup and delivery"]) expect(words).toContain(said);
    expect(out).toContain('<span class="dot"></span>');
    expect(out).toContain(">BL<"); // no logo: its initials
    expect(out).toContain('class="st-cover rise none"'); // no cover photo: the low band, never an empty picture
    expect(out).not.toContain("<img");
  });
  it("leaves out what the menu does not carry: no rating, distance, hours, minimum order or group button", () => {
    const words = text(html(<StoreIntro store={store()} />));
    expect(words).toContain("Toronto, ON");
    expect(words).not.toMatch(/km|minimum|until|\$\$|order together|hours/i);
  });
  it("a closed restaurant says so, says when it opens, and shows no prep time; a free service fee is not a figure", () => {
    const out = text(html(<StoreIntro store={store({ ordering: "CLOSED", open_now: false, opens_at: "2026-12-26T16:00:00.000Z", service_fee_cents: 0, accepts_delivery: false })} />));
    expect(out).toContain("Closed right now");
    expect(out).toMatch(/Opens .*11:00/);
    expect(out).toContain("You can look at the menu. Ordering starts again when the restaurant opens.");
    expect(out).toContain("Pickup only");
    expect(out).not.toMatch(/\d+ min|Service fee/);
    expect(text(html(<StoreIntro store={store({ ordering: "PAUSED" })} />))).toContain("The restaurant paused online orders. You can look at the menu and try again soon.");
  });
});

describe("the menu", () => {
  const drinks = category("1", "Drinks", [item({}), item({ stable_key: "matcha", name: "Matcha Latte", popular_rank: 1, dietary_tags: ["VEGETARIAN"] }), item({ stable_key: "soda", name: "Lemon Soda", available: false, unavailable_reason: "SOLD_OUT" })]);
  const snacks = category("2", "Snacks", [item({ stable_key: "fries", name: "Fries", group_keys: ["size"] })]);

  it("each dish opens by its own name, and the plus is a second button named for adding it", () => {
    const out = browse(menu([drinks, snacks]));
    expect(out).toContain('<button type="button" class="st-it-hit">Classic Milk Tea</button>');
    expect(out).toContain('aria-label="Add Classic Milk Tea"');
    expect(out).toContain('aria-label="Add Fries"');
    expect(text(out)).toContain("$5.50");
    expect(text(out)).toContain("Drinks 3 dishes");
    expect(text(out)).toContain("Snacks 1 dish");
  });
  it("marks a dish popular only where the menu ranks it, and keeps a sold-out dish listed without a plus", () => {
    const out = browse(menu([drinks, snacks]));
    expect(out.match(/>Popular</g)).toHaveLength(1);
    expect(out).toMatch(/Matcha Latte<\/button><\/h3><span class="wb-tag g">Popular</);
    expect(out).toContain('<span class="st-out-b">Sold out</span>');
    expect(out).not.toContain('aria-label="Add Lemon Soda"');
  });
  it("offers section links for two sections or more, and the vegetarian filter only when a dish is tagged", () => {
    const both = browse(menu([drinks, snacks]));
    expect(both.match(/class="st-tab"/g)).toHaveLength(2);
    expect(both).toContain('aria-current="location"');
    expect(both).toContain('aria-pressed="false"');
    const one = browse(menu([snacks]));
    expect(one).not.toContain("st-tab");
    expect(one).not.toContain("aria-pressed");
    expect(one).toContain('aria-label="Search this menu"');
  });
  it("when the restaurant is not taking orders the dishes still open, and nothing offers to add", () => {
    const out = browse(menu([drinks], { ordering: "CLOSED" }), false);
    expect(out).toContain(">Classic Milk Tea</button>");
    expect(out).not.toContain("st-add");
  });
  it("says so when the menu is empty, and always carries the allergen line otherwise", () => {
    expect(text(browse(menu([category("1", "Drinks", [])])))).toBe("This menu is empty right now.");
    expect(text(browse(menu([drinks])))).toContain("Allergen info comes from the restaurant and may be incomplete.");
    expect(text(browse(menu([drinks])))).toContain("Contains Milk");
  });
  it("the page is one main: the way back, the header, the menu and the order panel; no order bar while the order is empty", () => {
    const out = html(<StoreView menu={menu([drinks, snacks])} />);
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out).toContain('<main id="main" class="main st">');
    expect(out).toMatch(/<a class="back-l" href="\/">.*All restaurants<\/a>/);
    expect(out.indexOf("<h1>")).toBeLessThan(out.indexOf("st-tools"));
    expect(out).toContain("bag-panel");
    expect(out).not.toContain("st-obar");
    expect(out).not.toContain("offline");
  });
  it("reads in every language without a raw key, and the loading page announces itself", () => {
    for (const locale of ["fr-CA", "zh-Hans", "zh-Hant"] as const) {
      const out = text(browse(menu([drinks, snacks]), true) + html(<StoreIntro store={store()} />, locale) + html(<MenuBrowser menu={menu([drinks, snacks])} orderable busy={false} problem={null} item={null} onItem={() => undefined} onAdd={() => undefined} />, locale));
      expect(out).not.toMatch(/\b(store|shop|menu)\.[a-z]+\.[A-Za-z]+/);
    }
    const loading = html(<StoreSkeleton />);
    expect(loading).toContain('aria-busy="true"');
    expect(text(loading)).toBe("Loading…");
  });
});
