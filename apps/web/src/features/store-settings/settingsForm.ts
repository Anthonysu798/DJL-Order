// Form ⇄ PATCH body: send only changed fields (smaller conflicts, clearer audit), money parsed to integer cents.
import type { StoreSettingsPatch, StoreView } from "@maple/contracts";
import { centsToInput, parsePriceToCents } from "../menu-editor/index.ts";
import { toE164 } from "../phone-number/index.ts";
import type { Locale } from "@maple/i18n";

export const CUISINE_TAGS = [
  "bubble_tea", "cafe", "bakery", "chinese", "cantonese", "sichuan", "taiwanese", "japanese", "sushi", "ramen", "korean", "vietnamese", "thai",
  "indian", "filipino", "pizza", "burgers", "poutine", "mexican", "middle_eastern", "italian", "desserts", "vegetarian", "breakfast", "noodles",
  "dumplings", "hot_pot", "bbq", "seafood", "sandwiches",
] as const;
export type CuisineTag = (typeof CUISINE_TAGS)[number];
export const isCuisineTag = (s: string): s is CuisineTag => (CUISINE_TAGS as readonly string[]).includes(s);

export interface SettingsForm {
  name: string;
  description: string;
  pickup_instructions: string;
  cuisine_tags: string[];
  prep_time_minutes: number;
  accept_timeout_seconds: number;
  voice_escalation_enabled: boolean;
  min_order: string;
  accepts_pickup: boolean;
  phone: string;
}

export function formFromView(v: StoreView, locale: Locale = "en-CA"): SettingsForm {
  return {
    name: v.name, description: v.description ?? "", pickup_instructions: v.pickup_instructions ?? "", cuisine_tags: [...v.cuisine_tags],
    prep_time_minutes: v.prep_time_minutes, accept_timeout_seconds: v.accept_timeout_seconds, voice_escalation_enabled: v.voice_escalation_enabled, min_order: centsToInput(v.min_order_cents, locale), accepts_pickup: v.accepts_pickup,
    phone: v.phone_e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3"),
  };
}

export type PatchResult = { ok: true; patch: StoreSettingsPatch; changed: number } | { ok: false; field: "min_order" | "phone" };

export function buildPatch(view: StoreView, f: SettingsForm): PatchResult {
  const minCents = parsePriceToCents(f.min_order || "0");
  if (minCents === null) return { ok: false, field: "min_order" };
  const phone = toE164(f.phone);
  if (phone === null) return { ok: false, field: "phone" };
  const patch: StoreSettingsPatch = { expected_version: view.version };
  const nul = (s: string) => (s.trim() === "" ? null : s.trim());
  if (f.name.trim() !== view.name) patch.name = f.name.trim();
  if (nul(f.description) !== view.description) patch.description = nul(f.description);
  if (nul(f.pickup_instructions) !== view.pickup_instructions) patch.pickup_instructions = nul(f.pickup_instructions);
  if (f.cuisine_tags.join(",") !== view.cuisine_tags.join(",")) patch.cuisine_tags = f.cuisine_tags;
  if (f.prep_time_minutes !== view.prep_time_minutes) patch.prep_time_minutes = f.prep_time_minutes;
  if (f.accept_timeout_seconds !== view.accept_timeout_seconds) patch.accept_timeout_seconds = f.accept_timeout_seconds;
  if (f.voice_escalation_enabled !== view.voice_escalation_enabled) patch.voice_escalation_enabled = f.voice_escalation_enabled;
  if (minCents !== view.min_order_cents) patch.min_order_cents = minCents;
  if (f.accepts_pickup !== view.accepts_pickup) patch.accepts_pickup = f.accepts_pickup;
  if (phone !== view.phone_e164) patch.phone_e164 = phone;
  return { ok: true, patch, changed: Object.keys(patch).length - 1 };
}
