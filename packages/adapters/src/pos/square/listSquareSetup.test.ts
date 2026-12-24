import { describe, expect, it } from "vitest";
import type { PosConnectionRef } from "../types.ts";
import { SquareAdapter } from "./SquareAdapter.ts";

const conn: PosConnectionRef = { id: "c", provider: "SQUARE", externalMerchantId: "M", externalLocationId: "LOC_1", accessToken: "t" };
function adapter(answers: Record<string, unknown>, seen: string[] = []) {
  return new SquareAdapter({
    environment: "sandbox", webhookSignatureKey: "k", webhookNotificationUrl: "https://example.test/hook", clock: { now: () => new Date("2026-12-24T00:00:00Z") },
    fetch: async (url) => { const u = new URL(url); seen.push(u.pathname + u.search); const a = answers[u.pathname]; return new Response(JSON.stringify(a ?? {}), { status: a ? 200 : 404 }); },
  });
}

describe("what the owner chooses from", () => {
  it("lists locations with their state, name capped", async () => {
    const list = await adapter({ "/v2/locations": { locations: [
      { id: "LOC_1", name: " Main ", status: "ACTIVE", country: "CA", currency: "CAD", address: { locality: "Toronto", address_line_1: "1 Private St" } },
      { id: "LOC_2", name: "x".repeat(300), status: "INACTIVE", country: "US", currency: "USD" }, { name: "no id" },
    ] } }).listLocations("t");
    expect(list[0]).toEqual({ id: "LOC_1", name: "Main", city: "Toronto", active: true, country: "CA", currency: "CAD" });
    expect(list[1]).toMatchObject({ id: "LOC_2", active: false, city: null });
    expect(list[1]?.name).toHaveLength(120);
    expect(list).toHaveLength(2);
  });

  it("lists only the taxes in use at the location", async () => {
    const seen: string[] = [];
    const tax = (id: string, more: object = {}, data: object = {}) => ({ type: "TAX", id, tax_data: { name: id, percentage: "13.0", enabled: true, ...data }, ...more });
    const taxes = await adapter({ "/v2/catalog/list": { objects: [tax("HST"), tax("OFF", {}, { enabled: false }), tax("GONE", { is_deleted: true }), tax("ELSEWHERE", { present_at_all_locations: false, present_at_location_ids: ["LOC_9"] })] } }, seen).listTaxes(conn);
    expect(taxes).toEqual([{ id: "HST", name: "HST", percentage: "13.0" }]);
    expect(seen).toEqual(["/v2/catalog/list?types=TAX"]);
  });

  it("reads an order back with our own key; an unknown id is null", async () => {
    const a = adapter({ "/v2/orders/SQ1": { order: { id: "SQ1", state: "OPEN", metadata: { maple_effect_key: "pos:abc" }, fulfillments: [{ state: "PREPARED" }], tenders: [{}] } } });
    expect(await a.readOrder(conn, "SQ1")).toEqual({ externalOrderId: "SQ1", state: "OPEN", fulfillmentState: "PREPARED", paidExternally: true, effectKey: "pos:abc" });
    expect(await a.readOrder(conn, "SQ2")).toBeNull();
  });
});
