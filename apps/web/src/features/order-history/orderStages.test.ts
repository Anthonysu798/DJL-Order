import { describe, expect, it } from "vitest";
import { byMonth, clockWithZone, monthKey, monthLabel } from "./orderDates.ts";
import { hasReceipt, initialOf, isLive, splitOrders, stepAt, stepLooks, STEPS, tagLook, type HistoryOrder, type OrderStage } from "./orderStages.ts";

const ZONE = "America/Toronto";
let n = 0;
const order = (stage: OrderStage, placed_at = "2026-12-19T17:41:00.000Z"): HistoryOrder => ({
  order_id: `0190f3c0-1111-7000-8000-${String(++n).padStart(12, "0")}`, store_name: "Test Kitchen", store_slug: "test-kitchen", placed_at, total_cents: 2712, stage, items_summary: "Soup, Rolls",
});

describe("orders on their way and finished orders", () => {
  it("counts every stage before the order is done as live, and nothing else", () => {
    const live: OrderStage[] = ["AWAITING_PAYMENT", "WAITING_FOR_RESTAURANT", "PREPARING", "READY_FOR_PICKUP", "COURIER_ON_THE_WAY_TO_RESTAURANT", "OUT_FOR_DELIVERY"];
    const past: OrderStage[] = ["DELIVERED", "COMPLETED", "CANCELED", "REFUNDED", "PAYMENT_ISSUE"];
    expect(live.every(isLive)).toBe(true);
    expect(past.some(isLive)).toBe(false);
  });
  it("puts live orders first and keeps the server's order inside each part", () => {
    const list = [order("COMPLETED"), order("PREPARING"), order("CANCELED"), order("OUT_FOR_DELIVERY"), order("DELIVERED")];
    const { live, past } = splitOrders(list);
    expect(live.map((o) => o.stage)).toEqual(["PREPARING", "OUT_FOR_DELIVERY"]);
    expect(past.map((o) => o.stage)).toEqual(["COMPLETED", "CANCELED", "DELIVERED"]);
    expect([...live, ...past]).toHaveLength(list.length);
  });
  it("shows an order once when two pages carry it", () => {
    const twice = order("COMPLETED");
    const { live, past } = splitOrders([order("PREPARING"), twice, { ...twice }]);
    expect(live).toHaveLength(1);
    expect(past).toHaveLength(1);
  });
  it("has nothing to show for an empty list", () => {
    expect(splitOrders([])).toEqual({ live: [], past: [] });
  });
});

describe("the five-step bar", () => {
  it("marks the steps behind as done, one as now, and never the last", () => {
    expect(stepLooks("AWAITING_PAYMENT")).toEqual(["n", "", "", "", ""]);
    expect(stepLooks("WAITING_FOR_RESTAURANT")).toEqual(["d", "n", "", "", ""]);
    expect(stepLooks("PREPARING")).toEqual(["d", "d", "n", "", ""]);
    expect(stepLooks("COURIER_ON_THE_WAY_TO_RESTAURANT")).toEqual(["d", "d", "n", "", ""]);
    expect(stepLooks("READY_FOR_PICKUP")).toEqual(["d", "d", "d", "n", ""]);
    expect(stepLooks("OUT_FOR_DELIVERY")).toEqual(["d", "d", "d", "n", ""]);
    expect(stepAt("OUT_FOR_DELIVERY")).toBeLessThan(STEPS.length - 1);
  });
});

describe("a finished order's tag and links", () => {
  it("is green when it arrived, grey when it did not happen, red when the payment needs a look", () => {
    expect([tagLook("DELIVERED"), tagLook("COMPLETED"), tagLook("CANCELED"), tagLook("REFUNDED"), tagLook("PAYMENT_ISSUE")]).toEqual(["", "", "g", "g", "r"]);
  });
  it("offers a receipt only for an order that went through", () => {
    expect([hasReceipt("DELIVERED"), hasReceipt("COMPLETED"), hasReceipt("REFUNDED"), hasReceipt("CANCELED"), hasReceipt("PAYMENT_ISSUE")]).toEqual([true, true, true, false, false]);
  });
  it("takes the plate's letter from the name, whatever the script", () => {
    expect(initialOf("  pho place")).toBe("P");
    expect(initialOf("饺子馆")).toBe("饺");
    expect(initialOf("Élan")).toBe("É");
    expect(initialOf("#1 Wok")).toBe("");
    expect(initialOf("")).toBe("");
  });
});

describe("the list's dates", () => {
  it("groups by the month in the given zone, newest first as given", () => {
    // 03:30 UTC on Dec 1 is still Nov 30 in Toronto.
    const rows = [order("COMPLETED", "2026-12-19T17:41:00.000Z"), order("DELIVERED", "2026-12-01T03:30:00.000Z"), order("CANCELED", "2026-11-19T23:00:00.000Z")];
    expect(monthKey("2026-12-01T03:30:00.000Z", ZONE)).toBe("2026-11");
    const groups = byMonth(rows, ZONE);
    expect(groups.map((g) => [g.key, g.rows.length])).toEqual([["2026-12", 1], ["2026-11", 2]]);
  });
  it("writes the month as each language does", () => {
    expect(monthLabel("2026-12-19T17:41:00.000Z", "en-CA", ZONE)).toBe("December 2026");
    expect(monthLabel("2026-12-19T17:41:00.000Z", "fr-CA", ZONE)).toBe("décembre 2026");
    expect(monthLabel("2026-12-19T17:41:00.000Z", "zh-Hans", ZONE)).toBe("2026年12月");
  });
  it("states the time with its zone, zone last", () => {
    expect(clockWithZone("2026-12-19T17:41:00.000Z", "en-CA", ZONE)).toMatch(/^12:41\sp\.m\. EST$/);
    expect(clockWithZone("2026-12-19T17:41:00.000Z", "zh-Hans", ZONE)).toMatch(/GMT-5$/);
  });
  it("never throws on a date it cannot read", () => {
    expect(monthKey("not a date", ZONE)).toBe("");
    expect(monthLabel("not a date", "en-CA", ZONE)).toBe("—");
    expect(byMonth([order("COMPLETED", "not a date")], ZONE)).toHaveLength(1);
  });
});
