// get_order_status (specs/06 §5.10). Linked users by order_id; guests by the cart the order came from (24 h window).
import { OrderStatusInput, OrderStatusOutput } from "@maple/contracts";
import { getOrderStatus as coreOrderStatus } from "@maple/core";
import { formatClock, getTranslator } from "@maple/i18n/server";
import { orderCustomer } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { userLocale } from "./userLocale.ts";

/** EC-240: asked before paying. The order does not exist yet, and a payment made this second may take a moment to show. */
const unpaidText = (d: OrderStatusOutput) => (d.link_expired
  ? `Not placed: the payment link for ${d.store_name} ran out and nothing was charged. Call quote_order, then create_checkout_link for a new one.`
  : `Not placed yet: ${d.store_name} gets the order once the user pays on the checkout page. If they just paid, check again in a minute.`);

export const getOrderStatus = defineTool({
  name: "get_order_status",
  title: "Order status",
  description:
    "Use this when the user asks where their order is, when it will be ready or arrive, whether it went through, or " +
    "whether they were charged. Connected accounts pass order_id; " +
    "guests pass the cart_id and cart_token of the cart they paid for. Say eta_local as the time. Report the stage and the charged state plainly.",
  input: OrderStatusInput,
  output: OrderStatusOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "order-tracker",
  handler: async (input, ctx) => {
    const { actor, lookup } = await orderCustomer(ctx, input, "orders:read");
    const status = await coreOrderStatus(ctx.services.commerce, actor, lookup);
    const data = status.eta && status.store_timezone ? { ...status, eta_local: formatClock(status.eta, userLocale(ctx), status.store_timezone) } : status;
    const t = getTranslator("en-CA");
    if (data.stage === "AWAITING_PAYMENT") return { ok: true, data, text: unpaidText(data), meta: { "maple/order_ref": orderRef(input) } };
    const when = status.eta && status.store_timezone ? formatClock(status.eta, "en-CA", status.store_timezone) : null;
    const text = `${data.store_name}: ${t(`agent.stage.${data.stage}`)}. ${t(`agent.charged.${data.charged}`)}.` +
      `${when ? ` ${data.fulfillment === "PICKUP" ? "Ready" : "Arrives"} about ${when} (restaurant's local time).` : ""}` +
      `${data.pickup_code ? ` Pickup code ${data.pickup_code}.` : ""}${data.test_order ? " (test order)" : ""}` +
      `${data.alternatives ? ` Similar places open now: ${data.alternatives.map((a) => a.name).join(", ")}. Offer them; do not order without asking.` : ""}`;
    return { ok: true, data, text, meta: { "maple/order_ref": orderRef(input) } };
  },
});

export function orderRef(input: { order_id?: string | undefined; cart_id?: string | undefined; cart_token?: string | undefined }) {
  return {
    ...(input.order_id ? { order_id: input.order_id } : {}),
    ...(input.cart_id ? { cart_id: input.cart_id } : {}),
    ...(input.cart_token ? { cart_token: input.cart_token } : {}),
  };
}
