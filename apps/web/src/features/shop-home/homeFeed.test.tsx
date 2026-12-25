// The home feed in each state, as the server and a first paint would draw it. The search, the chosen area and the
// signed-in person are given here; the restaurant card and the place form are the real ones.
import type { SearchResult } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Place } from "../shop-place/index.ts";
import type * as ShopSearch from "../shop-search/index.ts";
import { HomeFeed } from "./index.ts";

type SearchState = ShopSearch.SearchState;

const at = vi.hoisted(() => ({
  chosen: true, place: null as Place | null, mode: "PICKUP" as "PICKUP" | "DELIVERY", state: { kind: "loading" } as SearchState, asked: [] as unknown[],
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("../shop-shell/index.ts", () => ({
  useCustomer: () => null, useShopPlace: () => ({ place: at.place, setPlace: () => undefined }), useShopMode: () => ({ mode: at.mode, chosen: at.chosen, setMode: () => undefined }),
}));
vi.mock("../shop-search/index.ts", async (original) => ({
  ...(await original<typeof ShopSearch>()),
  useStoreSearch: (place: unknown, filters: unknown) => { at.asked.push({ place, filters }); return { state: at.state, retry: async () => undefined, showMore: async () => undefined, loadingMore: false }; },
}));

const NONE = { chatgpt: null, claude: null };
const LIST_TITLE = 'id="fd-list-title"';
const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const M5V: Place = { location: { postal_code: "M5V 2T6" }, label: "M5V 2T6" };
function store(n: number, over: Partial<SearchResult> = {}): SearchResult {
  return {
    store_id: `00000000-0000-7000-8000-00000000000${n}`, slug: `place-${n}`, name: `Place ${n}`, cuisines: ["pizza", "italian"], city: "Toronto", distance_km: 1.2, open_now: true, closes_at_local: "22:00",
    pickup: { available: true, ready_in_min: 10 + n * 5 }, delivery: { available: true, eta_min_range: [30, 45] }, service_fee_cents: 100, price_level: 2, badges: [], ...over,
  };
}
const ready = (results: SearchResult[], over: Partial<Extract<SearchState, { kind: "ready" }>> = {}): SearchState => ({ kind: "ready", near: "King West, Toronto", results, cursor: null, empty: undefined, nearby: [], ...over });

beforeEach(() => { at.place = null; at.mode = "PICKUP"; at.chosen = true; at.state = { kind: "loading" }; at.asked = []; });

describe("the home feed before an area is chosen (what the server sends)", () => {
  it("is the offer, the field that asks where, the food types and the band; it lists no restaurant", () => {
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toContain('<main id="main" class="main">');
    expect(out).toMatch(/<h1 id="fd-ask-title">Restaurant prices\. One flat \$1 fee\.<\/h1>/);
    expect(text(out)).toContain("Postal code or neighbourhood");
    expect(out).toContain(">Find food</button>");
    expect(out.match(/class="fd-cat"/g)).toHaveLength(18);
    expect(out).toContain("Rather just ask?");
    expect(out).not.toContain('class="fd-chips');
    expect(out).not.toContain('class="rc ');
    expect(out).not.toContain(LIST_TITLE);
    expect(at.asked.at(-1)).toMatchObject({ place: null });
  });

  it("links to an assistant only when its address is set, and says so when neither is", () => {
    const none = html(<HomeFeed links={NONE} />);
    expect(none).not.toContain('class="fd-ai');
    expect(none).toContain("isn&#x27;t open to everyone yet");
    const one = html(<HomeFeed links={{ chatgpt: "https://chatgpt.example/g/djl", claude: null }} />);
    expect(one).toContain('<a class="fd-ai gpt" href="https://chatgpt.example/g/djl" rel="noreferrer">');
    expect(one).not.toContain('class="fd-ai cld"');
    expect(one).not.toContain("open to everyone yet");
  });

  it("asks again, saying so, when the server could not place the area", () => {
    at.place = { location: { text: "Nowhereville" }, label: "Nowhereville" };
    at.state = { kind: "unknown-place" };
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toContain("We couldn&#x27;t find that place. Try a postal code.");
    expect(out).toContain('value="Nowhereville"');
    expect(out).not.toContain('class="fd-chips');
  });
});

describe("the home feed for a chosen area", () => {
  beforeEach(() => { at.place = M5V; });

  it("searches that area for the way chosen in the top bar, with no words and no filters to start", () => {
    at.mode = "DELIVERY";
    html(<HomeFeed links={NONE} />);
    expect(at.asked.at(-1)).toEqual({ place: M5V, filters: { query: "", mode: "DELIVERY", maxPrice: null, diets: [] } });
  });

  it("shows every restaurant until somebody chooses pickup or delivery", () => {
    at.chosen = false;
    html(<HomeFeed links={NONE} />);
    expect(at.asked.at(-1)).toMatchObject({ filters: { mode: "EITHER" } });
  });

  it("while the search is on its way: the cards' shape, said to a screen reader, under a hidden page title", () => {
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toContain('<h1 class="cx-sr">Order from local restaurants</h1>');
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('<span role="status" class="cx-sr">Looking for restaurants…</span>');
    expect(out.match(/class="rc sc-sk"/g)).toHaveLength(12); // a row of four, then the grid of eight
    expect(out).toContain('class="fd-chips');
    expect(out).toContain("Rather just ask?");
  });

  it("lists what the search answered: the grid, a count of what is on the page, and rows made only from it", () => {
    at.state = ready([store(0), store(1), store(2, { cuisines: ["sushi", "japanese"] }), store(3, { cuisines: ["made_up_tag"] })]);
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toMatch(/<h2 id="fd-list-title" tabindex="-1">All restaurants<\/h2>/);
    expect(out).toContain('<span role="status" class="m fd-count">4 restaurants</span>');
    for (const n of [0, 1, 2, 3]) expect(out).toContain(`href="/s/place-${n}"`);
    // pickup in 10 and 15 minutes: two of the four
    const quick = out.slice(out.indexOf('id="fd-quick-title"'), out.indexOf('id="fd-cuisines-title"'));
    expect(quick).toContain("Pickup in 15 minutes or less");
    expect(quick.match(/class="fd-row-card"/g)).toHaveLength(2);
    const cuisines = text(out.slice(out.indexOf('id="fd-cuisines-title"'), out.indexOf('<section class="sec fd-band')));
    expect(cuisines).toContain("Pizza");
    expect(cuisines).toContain("Japanese");
    expect(cuisines).toContain("Made up tag");
    expect(cuisines).not.toMatch(/\d/); // no counts: the search gives none
    expect(out).toContain("Restaurant prices. One flat $1 fee.");
    expect(text(out)).not.toMatch(/rating|popular|★/i);
  });

  it("says First when the server has more, and offers them", () => {
    at.state = ready([store(0), store(1)], { cursor: "next" });
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toContain("First 2 restaurants");
    expect(out).toContain("Show more</button>");
  });

  it("has no quick row for delivery, and none when it would only repeat the grid", () => {
    at.state = ready([store(0), store(1), store(2)]);
    at.mode = "DELIVERY";
    expect(html(<HomeFeed links={NONE} />)).not.toContain('id="fd-quick-title"');
    at.mode = "PICKUP";
    at.state = ready([store(0), store(1)]);
    expect(html(<HomeFeed links={NONE} />)).not.toContain('id="fd-quick-title"');
  });

  it("nothing here yet: says where, and the waitlist link carries a city at most", () => {
    at.state = ready([], { empty: "NO_LIVE_STORES_NEARBY" });
    const out = html(<HomeFeed links={NONE} />);
    expect(out).toContain("DJL Order isn&#x27;t in King West, Toronto yet");
    expect(out).toContain('<a class="btn k press" href="/waitlist?city=Toronto">');
    expect(out).not.toContain("M5V 2T6");
    expect(out.indexOf("fd-blank")).toBeLessThan(out.indexOf("fd-band-title")); // the message comes before the band
  });

  it("everything closed, and a search that failed, each say what to do", () => {
    at.state = ready([], { empty: "ALL_CLOSED" });
    expect(html(<HomeFeed links={NONE} />)).toContain("Everything nearby is closed");
    at.state = { kind: "error" };
    const failed = html(<HomeFeed links={NONE} />);
    expect(failed).toContain("Search didn&#x27;t load");
    expect(failed).toContain("Try again</button>");
  });

  it("has every word in every language", () => {
    at.state = ready([store(0), store(1), store(2, { cuisines: ["sushi"] })], { cursor: "next" });
    for (const locale of LOCALES) {
      for (const place of [null, M5V]) {
        at.place = place;
        const out = html(<HomeFeed links={{ chatgpt: "https://chatgpt.example/g/djl", claude: "https://claude.example/djl" }} />, locale);
        expect(out).not.toMatch(/>(feed|find|frame|shop|common|account|menu|settings|waitlist)\.[a-zA-Z_.]+</);
        expect(out).not.toMatch(/="(feed|find|frame|shop|common|account|menu|settings|waitlist)\.[a-zA-Z_.]+"/);
      }
    }
  });
});
