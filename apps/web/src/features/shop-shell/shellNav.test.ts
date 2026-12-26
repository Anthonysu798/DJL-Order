import { describe, expect, it } from "vitest";
import { initialsOf, isSearchPage, partOf, RAIL, sameFilters, slimBar, tabOf, TABS, tabsShown } from "./shellNav.ts";
import { isLive, liveOrders, ticketSegments, type ShellOrder } from "./shellOrders.ts";

describe("which link of the frame is lit", () => {
  it("names the part of the site an address belongs to", () => {
    expect(partOf("/")).toBe("home");
    expect(partOf("/account/orders")).toBe("orders");
    expect(partOf("/o/0190f3c0-1111-7000-8000-000000000001/receipt")).toBe("orders");
    expect(partOf("/account/credits")).toBe("credits");
    expect(partOf("/account/invite")).toBe("credits");
    expect(partOf("/account/addresses/new")).toBe("addresses");
    expect(partOf("/account")).toBe("account");
    expect(partOf("/account/payment-methods")).toBe("account");
    expect(partOf("/g/abc")).toBe("group");
    expect(partOf("/chat")).toBe("chat");
    expect(partOf("/help/orders/1")).toBe("help");
    expect(partOf("/search")).toBe("search");
  });
  it("lights nothing on a restaurant's page, the cart or a page it does not know", () => {
    expect(partOf("/s/slice-house")).toBeNull();
    expect(partOf("/cart")).toBeNull();
    expect(partOf("/orders")).toBeNull(); // not /o
    expect(partOf("/accounting")).toBeNull();
  });
  it("reads through a language prefix and a trailing slash", () => {
    expect(partOf("/fr")).toBe("home");
    expect(partOf("/zh-hant/account/orders/")).toBe("orders");
    expect(partOf("/FR/help")).toBe("help");
  });
  it("puts every account page under the phone's Account tab", () => {
    expect(tabOf("account")).toBe("account");
    expect(tabOf("credits")).toBe("account");
    expect(tabOf("addresses")).toBe("account");
    expect(tabOf("orders")).toBe("orders");
    expect(tabOf("search")).toBe("search");
    expect(tabOf("help")).toBeNull();
    expect(tabOf(null)).toBeNull();
  });
  it("keeps the tabs off a restaurant's page and thins the phone bar on account pages", () => {
    expect(tabsShown("/s/slice-house")).toBe(false);
    expect(tabsShown("/fr/s/slice-house")).toBe(false);
    expect(tabsShown("/search")).toBe(true);
    expect(slimBar("/account/orders")).toBe(true);
    expect(slimBar("/")).toBe(false);
    expect(isSearchPage("/zh/search")).toBe(true);
    expect(isSearchPage("/search/x")).toBe(false);
  });
  it("links only to pages of the customer site, each once", () => {
    const hrefs = [...RAIL.flatMap((g) => g.items.map((i) => i.href)), ...TABS.map((x) => x.href)];
    for (const href of hrefs) expect(href).toMatch(/^\/[a-z/-]*$/);
    const keys = RAIL.flatMap((g) => g.items.map((i) => i.key));
    expect(new Set(keys).size).toBe(keys.length);
    // Every rail link lights up on its own page.
    for (const item of RAIL.flatMap((g) => g.items)) if (item.key !== "group") expect(partOf(item.href)).toBe(item.key);
  });
});

describe("the round badge with initials", () => {
  it("takes the first and last name, one name, or the email", () => {
    expect(initialsOf("Jordan Lee", null)).toBe("JL");
    expect(initialsOf("  jordan  van der lee ", null)).toBe("JL");
    expect(initialsOf("Cher", "c***@example.com")).toBe("C");
    expect(initialsOf(null, "j***@example.com")).toBe("J");
    expect(initialsOf("王小明", null)).toBe("王");
  });
  it("is empty when there is nothing to show, so an icon is drawn instead", () => {
    expect(initialsOf(null, null)).toBe("");
    expect(initialsOf("", "***@example.com")).toBe("");
  });
});

describe("the order ticket", () => {
  const order = (stage: ShellOrder["stage"]): ShellOrder => ({ order_id: "0190f3c0-1111-7000-8000-000000000001", store_name: "Test Kitchen", store_slug: "test-kitchen", placed_at: "2026-12-24T17:00:00.000Z", total_cents: 1234, stage, items_summary: "Soup" });
  it("counts only orders that are still on their way", () => {
    const live = liveOrders([order("PREPARING"), order("COMPLETED"), order("CANCELED"), order("OUT_FOR_DELIVERY"), order("REFUNDED"), order("PAYMENT_ISSUE"), order("DELIVERED")]);
    expect(live.map((o) => o.stage)).toEqual(["PREPARING", "OUT_FOR_DELIVERY"]);
    expect(isLive("AWAITING_PAYMENT")).toBe(true);
    expect(isLive("toString")).toBe(false);
  });
  it("fills the segments up to the stage the server names", () => {
    expect(ticketSegments("AWAITING_PAYMENT")).toEqual(["n", "", "", "", ""]);
    expect(ticketSegments("PREPARING")).toEqual(["d", "d", "n", "", ""]);
    expect(ticketSegments("READY_FOR_PICKUP")).toEqual(["d", "d", "d", "n", ""]);
    expect(ticketSegments("OUT_FOR_DELIVERY")).toEqual(["d", "d", "d", "n", ""]);
  });
});

describe("a new search from the top bar", () => {
  it("keeps the filters of the search page", () => {
    expect(sameFilters(new URLSearchParams("q=pho&price=2&diet=vegan&sort=nearest"), "pizza & wings")).toBe("/search?q=pizza+%26+wings&price=2&diet=vegan&sort=nearest");
    expect(sameFilters(new URLSearchParams("q=pho&price=2"), "")).toBe("/search?price=2");
    expect(sameFilters(new URLSearchParams("q=pho"), "")).toBe("/search");
  });
});
