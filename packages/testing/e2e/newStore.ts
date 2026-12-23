// A new restaurant ready for its last setup step, built through the same API calls the setup pages make.
import type { Page } from "@playwright/test";
import { webCall } from "./session.ts";

export interface Status { merchant_id: string; store_id: string; store_version: number }

/** Everything a new owner enters before the last step, sent as the signed-in page. Returns the store and its version. */
export async function readyToSubmit(page: Page, email: string, phone: string, name = "Cafe Silva"): Promise<Status> {
  const step = (name: string, body: unknown) => webCall<Status>(page, "POST", `/v1/merchant/onboarding/${name}`, body);
  const biz = await step("business", { legal_name: "Cafe Silva Inc.", operating_name: "Cafe Silva", business_type: "CORPORATION", business_number: null, gst_hst_number: "123456789RT0001", qst_number: null, contact_email: email, contact_phone_e164: phone });
  const s = await step("store", { merchant_id: biz.merchant_id, name, address_line1: "120 Spadina Ave", city: "Toronto", province: "ON", postal_code: "M5V 2L4", phone_e164: phone, cuisine_tags: ["cafe"], description: null });
  const id = s.store_id;
  await step("hours", { store_id: id, expected_version: s.store_version, weekly: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens_at: "08:00", closes_at: "18:00", service: "ALL" })), overrides: [] });
  const draft = await webCall<{ content_hash: string }>(page, "GET", `/v1/merchant/stores/${id}/menu/draft`);
  const patched = await webCall<{ draft_version_id: string }>(page, "PATCH", `/v1/merchant/stores/${id}/menu/draft`, { expected_hash: draft.content_hash, operations: [
    { op: "upsert_category", category: { temp_key: "tmp:drinks", name: "Drinks", available_windows: null } },
    { op: "upsert_item", item: { temp_key: "tmp:latte", category_key: "tmp:drinks", name: "Latte", description: null, price_cents: 525, tax_category: "BEVERAGE", image_url: null, dietary_tags: [], allergens: ["MILK"], spice_level: null, max_qty_per_order: 10, group_keys: [] } },
  ] });
  await webCall(page, "POST", `/v1/merchant/stores/${id}/menu/publish`, { draft_version_id: patched.draft_version_id });
  const now = await webCall<Status>(page, "GET", `/v1/merchant/onboarding?store_id=${id}`);
  await step("fulfillment", { store_id: id, expected_version: now.store_version, accepts_pickup: true, pickup_instructions: "Pickup shelf by the till.", delivery: { mode: "OFF", radius_m: 4000, own_driver_fee_cents: null, own_driver_eta_minutes: null } });
  return step("agreement", { store_id: id, agreement_version: "2026-12-01", accepted: true, signed_name: "Ana Silva", fee_payer: "CUSTOMER" });
}
