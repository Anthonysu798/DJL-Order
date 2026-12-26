// The card, the chips and the result states as markup: what a restaurant without photos looks like, that a closed one
// looks closed, that the card is one link, and that nothing is said that the search did not answer.
import type { SearchResult } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { FilterChips, SortSwitch } from "./FilterChips.tsx";
import { NO_FILTERS } from "./filters.ts";
import { SearchResults } from "./SearchResults.tsx";
import { StoreCard, StoreCardSkeleton } from "./StoreCard.tsx";

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const nothing = () => undefined;

const base: SearchResult = {
  store_id: "0198c0de-0000-7000-8000-000000000001", slug: "test-kitchen", name: "Test Kitchen <b>", cuisines: ["japanese", "ramen", "noodles"], city: "Toronto",
  distance_km: 1.2, open_now: true, pickup: { available: true, ready_in_min: 15 },
  delivery: { available: true, eta_min_range: [35, 60], fee_estimate_cents_range: [299, 499] }, service_fee_cents: 100, price_level: 2, badges: ["IN_STORE_PRICES"],
};
const store: SearchResult = { ...base, closes_at_local: "21:30" };
const ready = (results: readonly SearchResult[], more: Partial<{ cursor: string; empty: "NO_LIVE_STORES_NEARBY" | "ALL_CLOSED" | "NO_MATCH"; nearby: readonly SearchResult[] }> = {}) =>
  ({ kind: "ready" as const, near: "King West, Toronto", results, cursor: more.cursor ?? null, empty: more.empty, nearby: more.nearby ?? [] });

// The first render builds the catalog and loads the link and image components; on a busy machine that alone can take
// longer than one test may. Paid here once, with room.
beforeAll(() => { html(<StoreCard store={store} mode="PICKUP" />); }, 120_000);

describe("the restaurant card", () => {
  it("is one link to the menu, with the name as text and a picture of its food when it has no photo", () => {
    const out = html(<StoreCard store={store} mode="PICKUP" />);
    expect(out).toMatch(/^<a class="rc sc" href="\/s\/test-kitchen">/);
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(out).toContain("<h3>Test Kitchen &lt;b&gt;</h3>");
    expect(out).toContain('src="/shop/categories/ramen.png"');
    expect(out).toContain('<span class="rc-logo sc-ini" aria-hidden="true">T</span>');
    expect(out).toContain("<span>Japanese</span><span> · Ramen</span><span> · <span");
    expect(out).not.toContain("Noodles"); // two cuisines at most
    expect(out).toContain('aria-label="Price level 2 of 4">$$</span>');
    expect(out).toContain("<span> · 1.2 km</span>");
    expect(out).not.toMatch(/rating|popular|★/i);
  });
  it("leads with the pickup time and mentions delivery; with delivery asked for, the other way round with the fee as given", () => {
    const pickup = html(<StoreCard store={store} mode="PICKUP" />);
    expect(pickup).toContain('<span aria-hidden="true">15 min</span><span class="cx-sr">Pickup in about 15 min</span>');
    expect(pickup).toContain('<span class="m">Delivery 35–60 min</span>');
    const delivery = html(<StoreCard store={store} mode="DELIVERY" heading="h2" />);
    expect(delivery).toContain("<h2>");
    expect(delivery).toContain('<span aria-hidden="true">35–60 min</span><span class="cx-sr">Delivery 35–60 min</span>');
    expect(delivery).toContain('<span class="m">$2.99–$4.99 delivery</span>');
    expect(html(<StoreCard store={{ ...store, delivery: { available: false } }} mode="DELIVERY" />)).toContain('<span class="rc-eta">Pickup only</span>');
  });
  it("looks closed when it is closed: no time pill, when it opens on the photo, a grey dot", () => {
    const out = html(<StoreCard store={{ ...base, open_now: false, opens_at_local: "17:00" }} mode="PICKUP" />);
    expect(out).toContain('class="rc sc closed"');
    expect(out).not.toContain("rc-eta");
    expect(out).toMatch(/<span class="rc-tag">Opens at 5:00\sp\.m\.<\/span>/);
    expect(out).toContain('<span class="dot off"></span>Closed');
    expect(out).not.toContain("Delivery");
  });
  it("shows the name's initial when its cuisines have no picture, and the dishes that matched", () => {
    const out = html(<StoreCard store={{ ...store, name: "海鲜坊", cuisines: ["seafood"], matched_items: [{ item_id: store.store_id, name: "Lobster roll", price_cents: 1800 }, { item_id: store.store_id, name: "Chowder", price_cents: 900 }] }} mode="PICKUP" />);
    expect(out).toContain('<span class="sc-fb" aria-hidden="true"><b>海</b></span>');
    expect(out).not.toContain("/shop/categories/");
    expect(out).toContain('<p class="m sc-hit">Has Lobster roll, Chowder</p>');
  });
  it("has a loading shape that screen readers skip", () => {
    expect(html(<StoreCardSkeleton />)).toMatch(/^<div class="rc sc-sk" aria-hidden="true">/);
  });
});

describe("the filters", () => {
  it("offers only what the search can filter by, and Clear only when something is on", () => {
    const off = html(<FilterChips filters={NO_FILTERS} mode="PICKUP" onChange={nothing} onClear={null} />);
    expect(off.match(/class="chip press"/g)).toHaveLength(9); // the way, three prices, five diets
    expect(off).toContain("Offers pickup");
    expect(off).not.toMatch(/Open now|Ready in|Clear filters/);
    const on = html(<FilterChips filters={{ ...NO_FILTERS, mode: "DELIVERY", maxPrice: 2, diets: ["HALAL"] }} mode="DELIVERY" onChange={nothing} onClear={nothing} />);
    expect(on.match(/class="chip press on" aria-pressed="true"/g)).toHaveLength(3);
    expect(on).toContain("Offers delivery");
    expect(on).toContain("Clear filters");
  });
  it("sorts by best match unless nearest is asked for", () => {
    expect(html(<SortSwitch filters={NO_FILTERS} onChange={nothing} />)).toContain('<button type="button" class="seg-b on" aria-pressed="true">Best match</button>');
    expect(html(<SortSwitch filters={{ ...NO_FILTERS, sort: "NEAREST" }} onChange={nothing} />)).toContain('<button type="button" class="seg-b on" aria-pressed="true">Nearest</button>');
  });
});

describe("the results", () => {
  const view = (state: Parameters<typeof SearchResults>[0]["state"], onClear: (() => void) | null = null) =>
    html(<SearchResults state={state} mode="PICKUP" onRetry={nothing} onMore={nothing} loadingMore={false} onClear={onClear} />);
  it("shows the cards' shape while loading, and says so to a screen reader", () => {
    const out = view({ kind: "loading" });
    expect(out).toContain('<p role="status" class="cx-sr">Looking for restaurants…</p>');
    expect(out.match(/class="rc sc-sk"/g)).toHaveLength(8);
  });
  it("lists the restaurants under the page title, with Show more only while there is more", () => {
    const out = view(ready([store], { cursor: "next" }));
    expect(out).toContain('<ul class="sr-grid"><li><a class="rc sc rise"');
    expect(out).toContain("<h2>Test Kitchen");
    expect(out).toContain("Show more");
    expect(view(ready([store]))).not.toContain("Show more");
  });
  it("says why nothing was found and what to do next", () => {
    const none = view(ready([], { empty: "NO_LIVE_STORES_NEARBY" }));
    expect(none).toContain("DJL Order isn&#x27;t in King West, Toronto yet");
    expect(none).toContain('<a class="btn k press" href="/waitlist?city=Toronto">');
    const noMatch = view(ready([], { empty: "NO_MATCH", nearby: [store] }), nothing);
    expect(noMatch).toContain("Nothing matches");
    expect(noMatch).toContain("Clear filters");
    expect(noMatch).toContain("Open near you");
    expect(noMatch).toContain("<h3>Test Kitchen");
    expect(view(ready([], { empty: "ALL_CLOSED" }))).not.toContain("<button");
  });
  it("offers to try again when the search failed", () => {
    const out = view({ kind: "error" });
    expect(out).toContain("Search didn&#x27;t load");
    expect(out).toContain("Try again");
  });
  it("reads the same in every language without falling back to keys", () => {
    for (const locale of ["fr-CA", "zh-Hans", "zh-Hant"] as const) {
      const out = html(<><StoreCard store={store} mode="DELIVERY" /><FilterChips filters={NO_FILTERS} mode="PICKUP" onChange={nothing} onClear={nothing} /><SortSwitch filters={NO_FILTERS} onChange={nothing} /></>, locale);
      expect(out, locale).not.toMatch(/find\.[a-z]+\.|shop\.search\./);
    }
  });
});
