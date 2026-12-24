// CartView (core) → McpCart (06 §5.5). Store slug and name come from the cart; next_step_hint is a fixed string.
import type { CartView, McpCart } from "@maple/contracts";
import { formatCents, getTranslator } from "@maple/i18n/server";

export function mcpCart(view: CartView): McpCart {
  const t = getTranslator("en-CA");
  const blocked = view.lines.some((l) => !l.available) || view.warnings.length > 0;
  const hint = view.lines.length === 0 ? t("agent.hint.addItems") : blocked ? t("agent.hint.review") : t("agent.hint.quote");
  return {
    cart_id: view.cart_id, store_slug: view.store.slug, store_name: view.store.name, status: view.status, revision: view.revision,
    fulfillment: view.fulfillment, cutlery: view.cutlery,
    lines: view.lines.map((l) => ({
      line_id: l.line_id, item_key: l.item_key, name: l.name, quantity: l.quantity,
      options: l.options.map((o) => ({ name: o.quantity > 1 ? `${o.quantity} × ${o.name}` : o.name, price_delta_cents: o.price_delta_cents * o.quantity })),
      line_subtotal_cents: l.line_subtotal_cents, ...(l.for_person ? { for_person: l.for_person } : {}), allergens: l.allergens, available: l.available,
    })),
    subtotal_cents: view.subtotal_cents, item_count: view.item_count, expires_at: view.expires_at,
    menu_changed_since_added: view.menu_changed_since_added, warnings: view.warnings, next_step_hint: hint,
  };
}

export function cartText(cart: McpCart): string {
  if (cart.lines.length === 0) return `Empty cart at ${cart.store_name} (revision ${cart.revision}).`;
  const lines = cart.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ");
  return `Cart at ${cart.store_name}: ${lines}. ${cart.cutlery ? "Cutlery included. " : ""}Subtotal ${formatCents(cart.subtotal_cents, "en-CA")} before tax and fees (revision ${cart.revision}). ${cart.next_step_hint}`;
}

/** Widget-only data: the guest token stays out of structuredContent after create_cart (06 §4). */
export function cartMeta(token: string | undefined, cart?: McpCart): Record<string, unknown> {
  return { ...(token ? { "maple/cart_token": token } : {}), ...(cart ? { "maple/cart": cart } : {}) };
}
