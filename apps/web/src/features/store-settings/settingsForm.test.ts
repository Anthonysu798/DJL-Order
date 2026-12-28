import type { StoreView } from "@maple/contracts";
import { describe, expect, it } from "vitest";
import { buildPatch, formFromView } from "./settingsForm.ts";

const view = {
  id: "0190a000-0000-7000-8000-000000000001", slug: "boba", name: "Boba Lab", description: null, city: "Toronto", province: "ON", timezone: "America/Toronto",
  status: "LIVE", version: 7, pause: null, orders_off: [], busy: { extra_minutes: 0, until: null }, open_now: true, closes_at: null, next_open_at: null,
  accepts_pickup: true, accepts_delivery: false, order_source: "DIRECT", prep_time_minutes: 15, accept_timeout_seconds: 180, voice_escalation_enabled: true, min_order_cents: 0,
  max_order_cents: 50_000, cuisine_tags: ["bubble_tea"], pickup_instructions: null, phone_e164: "+14165550123", hours: [], overrides: [],
} satisfies StoreView;

describe("settings patch", () => {
  it("sends only the fields that changed, with the version", () => {
    const f = { ...formFromView(view), prep_time_minutes: 20, description: "  Fresh tea  " };
    expect(buildPatch(view, f)).toEqual({ ok: true, changed: 2, patch: { expected_version: 7, prep_time_minutes: 20, description: "Fresh tea" } });
  });
  it("parses the minimum order to integer cents and rejects junk", () => {
    expect(buildPatch(view, { ...formFromView(view), min_order: "12.5" })).toMatchObject({ ok: true, patch: { min_order_cents: 1250 } });
    expect(buildPatch(view, { ...formFromView(view), min_order: "twelve" })).toEqual({ ok: false, field: "min_order" });
  });
  it("is a no-op when nothing changed", () => {
    expect(buildPatch(view, formFromView(view))).toMatchObject({ ok: true, changed: 0 });
  });
});
