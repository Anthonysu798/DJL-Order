// Kill switches (specs/09 §3). A key that is not listed here cannot be written; a key without a GLOBAL row is OFF.
// CHANNEL is not offered as a scope: hosts have their own keys (channel.*), and the evaluator reads the four below.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

export const CAPABILITY_KEYS = [
  "orders.new", "payments.new_checkouts", "channel.chatgpt", "channel.claude", "channel.other_mcp", "mcp.write_tools", "mcp.guest_carts",
  "mcp.saved_method_pay", "saved_pay.claude", "saved_pay.chatgpt",
  "delivery.uber_direct", "delivery.doordash_drive", "delivery.merchant_drivers", "merchant.unregistered_allowed", "signup.merchants", "notify.web_push",
  "cart.group", "growth.earn", "growth.spend", "pos.square", "pos.deliverect",
] as const;
export const CapabilityKey = z.enum(CAPABILITY_KEYS);
export type CapabilityKey = z.infer<typeof CapabilityKey>;
export const CapabilityScopeKind = z.enum(["GLOBAL", "PROVINCE", "CITY", "STORE"]);

export const CapabilitySwitch = z.strictObject({
  scope_kind: CapabilityScopeKind, scope_value: z.string().max(80), scope_label: z.string().max(120), enabled: z.boolean(),
  reason: z.string().max(500), changed_at: IsoInstant,
});
export type CapabilitySwitch = z.infer<typeof CapabilitySwitch>;
export const CapabilityState = z.strictObject({
  key: CapabilityKey,
  /** GLOBAL row present and ON. Narrower rows can still turn it off. */
  enabled: z.boolean(), switches: z.array(CapabilitySwitch).max(200),
});
export type CapabilityState = z.infer<typeof CapabilityState>;
export const CapabilityList = z.strictObject({ capabilities: z.array(CapabilityState), may_enable: z.boolean() });
export type CapabilityList = z.infer<typeof CapabilityList>;

const scoped = {
  scope_kind: CapabilityScopeKind,
  /** "*" for GLOBAL, two letters for PROVINCE, the city name, or the store id. */
  scope_value: z.string().trim().min(1).max(80),
};
const validScope = (v: { scope_kind: string; scope_value: string }) =>
  v.scope_kind === "GLOBAL" ? v.scope_value === "*"
  : v.scope_kind === "PROVINCE" ? /^[A-Z]{2}$/.test(v.scope_value)
  : v.scope_kind === "STORE" ? z.uuid().safeParse(v.scope_value).success
  : /^[\p{L}][\p{L} .'’-]*$/u.test(v.scope_value);
export const CapabilityChange = z.strictObject({ ...scoped, enabled: z.boolean(), reason: z.string().trim().min(10).max(500) })
  .refine(validScope, { path: ["scope_value"], message: "not valid for this scope" });
export type CapabilityChange = z.infer<typeof CapabilityChange>;
export const CapabilityImpactQuery = z.strictObject(scoped).refine(validScope, { path: ["scope_value"], message: "not valid for this scope" });
export type CapabilityImpactQuery = z.infer<typeof CapabilityImpactQuery>;
export const CapabilityImpact = z.strictObject({ live_stores: z.number().int() });
export type CapabilityImpact = z.infer<typeof CapabilityImpact>;
