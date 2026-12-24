// OAuth scopes for the MCP channel (specs/06 §4). Unknown scopes in a token are ignored, never trusted.
export const SCOPES = ["orders:write", "orders:read", "addresses:read", "profile:read", "payments:use_saved"] as const;
export type Scope = (typeof SCOPES)[number];

const KNOWN = new Set<string>(SCOPES);

export function parseScopes(claim: unknown): Scope[] {
  if (typeof claim !== "string") return [];
  const out = new Set<Scope>();
  for (const s of claim.split(" ")) if (KNOWN.has(s)) out.add(s as Scope);
  return [...out];
}

/** What a tool needs (specs/06 §4 "Tool → scope"). `guest_or:<scope>` accepts a guest cart token instead. */
export type ToolAccess = "public" | Scope | "guest_or:orders:write";

export const TOOL_ACCESS: Readonly<Record<string, ToolAccess>> = {
  search_restaurants: "public",
  get_restaurant_menu: "public",
  get_menu_item: "public",
  create_cart: "guest_or:orders:write",
  update_cart: "guest_or:orders:write",
  get_cart: "guest_or:orders:write",
  start_group_order: "guest_or:orders:write",
  get_fulfillment_options: "guest_or:orders:write",
  quote_order: "guest_or:orders:write",
  create_checkout_link: "guest_or:orders:write",
  pay_with_saved_method: "payments:use_saved",
  get_order_status: "guest_or:orders:write",
  list_my_orders: "orders:read",
  reorder: "orders:write",
  cancel_order: "guest_or:orders:write", // 06 §5: linked users and the guest who placed it (DECISIONS-LOG 2026-12-21)
  report_order_issue: "orders:write",
  list_saved_addresses: "addresses:read",
};
