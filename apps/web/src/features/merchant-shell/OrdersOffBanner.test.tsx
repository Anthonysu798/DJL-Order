// EC-242, EC-245: a live store that gets no orders must say so, in every language, with the way to fix it for the one who can.
import type { MeResponse, StoreView } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OrdersOffBanner } from "./OrdersOffBanner.tsx";
import { StoreProvider, useStore } from "./StoreContext.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const ID = "00000000-0000-7000-8000-000000000101";
const view = (orders_off: StoreView["orders_off"]): StoreView => ({
  id: ID, slug: "boba", name: "Boba Lab", description: null, city: "Toronto", province: "ON", timezone: "America/Toronto", status: "LIVE", version: 1, pause: null, orders_off,
  busy: { extra_minutes: 0, until: null }, open_now: true, closes_at: null, next_open_at: null, accepts_pickup: true, accepts_delivery: false, order_source: "DIRECT",
  prep_time_minutes: 15, accept_timeout_seconds: 180, voice_escalation_enabled: true, min_order_cents: 0, max_order_cents: 50_000, cuisine_tags: [], pickup_instructions: null, phone_e164: "+14165550123", hours: [], overrides: [],
});
const me = (role: "OWNER" | "STAFF"): MeResponse => ({
  user: { id: ID, display_name: null, locale: "en-CA" }, merchants: [], stores: [{ id: ID, slug: "boba", name: "Boba Lab", city: "Toronto", status: "LIVE", role }], recent_auth_at: "2026-12-21T18:00:00.000Z",
});
const Status = () => <i>{JSON.stringify(useStore().status)}</i>;
const html = (off: StoreView["orders_off"], role: "OWNER" | "STAFF" = "OWNER", locale: Locale = "en-CA") => renderToStaticMarkup(
  <I18nProvider locale={locale} messages={messagesFor(locale)}><StoreProvider me={me(role)} initial={view(off)}><OrdersOffBanner /><Status /></StoreProvider></I18nProvider>).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

describe("no orders although live", () => {
  it("says nothing while orders can come in", () => expect(html([])).toBe('<i>{"kind":"open"}</i>'));
  it("names the reason, links the owner to the licence form, and the store no longer reads as open", () => {
    const out = html(["FOOD_PERMIT"]);
    expect(out).toContain("Boba Lab is not getting any orders.");
    expect(out).toContain('href="/m/settings#licence"');
    expect(out).toContain('"stage":"stopped"');
  });
  it("staff read who can fix it; a closed place has nothing to hand in", () => {
    expect(html(["FOOD_PERMIT"], "STAFF")).toContain("Only the owner can send these.");
    expect(html(["FOOD_PERMIT"], "STAFF")).not.toContain("href=");
    expect(html(["AREA_CLOSED"])).not.toContain("href=");
  });
  it("in all four languages", () => {
    const all = (["en-CA", "fr-CA", "zh-Hans", "zh-Hant"] as const).map((l) => html(["FOOD_PERMIT", "AREA_CLOSED"], "OWNER", l));
    expect(new Set(all).size).toBe(4);
    for (const out of all) expect(out).not.toContain("safety.");
  });
});
