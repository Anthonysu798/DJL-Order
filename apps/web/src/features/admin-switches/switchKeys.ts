// Switches in the order an operator thinks about them. Message keys use "_" where the capability key has a dot.
import type { CapabilityKey } from "@maple/contracts";

type Underscored<K extends string> = K extends `${infer A}.${infer B}` ? `${A}_${B}` : K;
export type SwitchName = Underscored<CapabilityKey>;
export const switchName = (k: CapabilityKey) => k.replace(".", "_") as SwitchName;

export const GROUPS = [
  { name: "ordering", keys: ["orders.new", "payments.new_checkouts", "cart.group", "growth.earn", "growth.spend", "notify.web_push"] },
  { name: "assistants", keys: ["mcp.write_tools", "channel.chatgpt", "channel.claude", "channel.other_mcp", "mcp.guest_carts", "mcp.saved_method_pay", "saved_pay.claude", "saved_pay.chatgpt"] },
  { name: "delivery", keys: ["delivery.uber_direct", "delivery.doordash_drive", "delivery.merchant_drivers"] },
  { name: "restaurants", keys: ["signup.merchants", "merchant.unregistered_allowed", "pos.square", "pos.deliverect"] },
] as const satisfies ReadonlyArray<{ name: string; keys: readonly CapabilityKey[] }>;
