// list_my_orders (specs/06 §5.11). Linked users only (orders:read).
import { ListMyOrdersInput, ListMyOrdersOutput } from "@maple/contracts";
import { listMyOrders as coreListMyOrders } from "@maple/core";
import { formatCents } from "@maple/i18n/server";
import { linkedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";

export const listMyOrders = defineTool({
  name: "list_my_orders",
  title: "My past orders",
  description:
    "Use this when a connected user asks about their recent orders or wants to order something again. Newest first; " +
    "use next_cursor for more. Pass an order_id to reorder or get_order_status.",
  input: ListMyOrdersInput,
  output: ListMyOrdersOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "orders:read",
  handler: async (input, ctx) => {
    const user = await linkedUser(ctx);
    const data = await coreListMyOrders(ctx.services.commerce, user.userId, { cursor: input.cursor, pageSize: input.page_size });
    const text = data.orders.length === 0
      ? "No orders yet."
      : data.orders.map((o) => `${o.store_name} ${formatCents(o.total_cents, "en-CA")} (${o.stage})`).join("; ");
    return { ok: true, data, text };
  },
});
