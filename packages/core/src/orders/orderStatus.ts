// get_order_status / list_my_orders (specs/06 §5.10–5.11). Guests see only the order made from their own cart, and
// only for 24 h (06 §4); linked users see their own orders. Nothing here reveals who else is on an order.
import type { OrderStage, OrderStatusOutput, OrderSummary, TrackedOrderStatus } from "@maple/contracts";
import { AppError } from "@maple/contracts";
import { chargedState, customerMayCancel, customerStage, isPersonName } from "@maple/domain";
import { withActor } from "@maple/db";
import { customerDbContext, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { similarOpenStores } from "../search/index.ts";
import { hasNoCourier, itemsOf, itemsSummary, orderByCart, orderById, ordersOfUser, paidCardOf, type CustomerOrderRow } from "./customerOrderRows.ts";
import { unpaidCheckout } from "./unpaidCheckout.ts";

/** One word made of letters. Restaurants and courier companies write this field, so isPersonName reads it too (AGENTS §5). */
const ONE_WORD = /^[\p{L}\p{M}][\p{L}\p{M}'’-]{0,29}\.?$/u;

export const GUEST_ORDER_WINDOW_MS = 24 * 60 * 60 * 1000;
const ALTERNATIVES_FOR_MS = 2 * 60 * 60 * 1000;
const PICKUP_CODE_STAGES: readonly OrderStage[] = ["PREPARING", "READY_FOR_PICKUP"];

const ENDED: readonly OrderStage[] = ["CANCELED", "REFUNDED", "COMPLETED", "DELIVERED"];

export type OrderLookup = { readonly orderId: string } | { readonly cartId: string };

function stageOf(o: CustomerOrderRow): OrderStage {
  return customerStage({ status: o.fulfillment_status, fulfillment: o.fulfillment_type, payment: o.payment_status, refund: o.refund_status });
}

/** Who brings it, and the code for the restaurant's driver while there is a driver to give it to. */
function deliveryPart(o: CustomerOrderRow, stage: OrderStage): Partial<OrderStatusOutput> {
  if (o.fulfillment_type !== "DELIVERY" || !o.delivery_mode || o.fulfillment_status === "PLACED") return {};
  const own = o.delivery_mode === "MERCHANT_DRIVERS";
  return {
    delivered_by: own ? "RESTAURANT" : "COURIER",
    ...(o.courier_name && ONE_WORD.test(o.courier_name) && isPersonName(o.courier_name) ? { courier_name: o.courier_name } : {}),
    ...(own && o.dropoff_code && o.courier_name && !ENDED.includes(stage) ? { dropoff_code: o.dropoff_code } : {}),
  };
}

export function orderStatusView(o: CustomerOrderRow, items: string, supportOrigin: string): OrderStatusOutput {
  const stage = stageOf(o);
  const eta = o.fulfillment_type === "PICKUP" ? o.promised_ready_at : o.promised_dropoff_at;
  return {
    order_id: o.id, short_code: o.short_code, store_name: o.store_name, store_timezone: o.store_timezone, stage, fulfillment: o.fulfillment_type,
    placed_at: o.placed_at.toISOString(),
    ...(eta && !ENDED.includes(stage) ? { eta: eta.toISOString() } : {}),
    ...(o.pickup_code && o.fulfillment_type === "PICKUP" && PICKUP_CODE_STAGES.includes(stage) ? { pickup_code: o.pickup_code } : {}),
    ...(o.store_address && o.fulfillment_type === "PICKUP" && !ENDED.includes(stage) ? { pickup_address: o.store_address.slice(0, 200) } : {}),
    ...deliveryPart(o, stage),
    charged: chargedState({ payment: o.payment_status, refund: o.refund_status }),
    total_cents: o.total_cents, items_summary: items,
    can_cancel: customerMayCancel({ status: o.fulfillment_status, payment: o.payment_status }),
    test_order: !o.livemode,
    support_url: `${supportOrigin}/help/orders/${o.id}`,
  };
}

/** Loads the order the caller may see, or throws NOT_FOUND. Runs inside the caller's transaction. */
export async function visibleOrder(
  tx: Parameters<typeof orderById>[0], actor: CustomerActor, lookup: OrderLookup, now: Date, lock = false,
): Promise<CustomerOrderRow> {
  const order = "orderId" in lookup ? await orderById(tx, lookup.orderId, lock) : await orderByCart(tx, lookup.cartId, lock);
  const guestExpired = actor.kind === "guest_cart" && order && now.getTime() - order.placed_at.getTime() > GUEST_ORDER_WINDOW_MS;
  if (!order || guestExpired) throw new AppError("NOT_FOUND", "Order not found");
  return order;
}

/** Only while it can still help: the same meal, within two hours. */
async function alternativesFor(tx: Parameters<typeof orderById>[0], o: CustomerOrderRow, now: Date) {
  const turnedDown = o.fulfillment_status === "REJECTED" || o.fulfillment_status === "EXPIRED";
  if (!turnedDown || now.getTime() - o.placed_at.getTime() > ALTERNATIVES_FOR_MS) return [];
  return similarOpenStores(tx, { storeId: o.store_id, fulfillment: o.fulfillment_type, now });
}

type Tx = Parameters<typeof orderById>[0];

async function statusIn(tx: Tx, deps: CommerceDeps, actor: CustomerActor, lookup: OrderLookup): Promise<{ orderId: string; status: OrderStatusOutput; courierUrl: string | null }> {
  const order = await visibleOrder(tx, actor, lookup, deps.clock.now());
  const view = orderStatusView(order, itemsSummary(await itemsOf(tx, [order.id])), deps.webOrigin);
  const alternatives = await alternativesFor(tx, order, deps.clock.now());
  const noCourier = order.fulfillment_type === "DELIVERY" && !ENDED.includes(view.stage) && (await hasNoCourier(tx, order.id));
  const courierUrl = view.delivered_by === "COURIER" && !ENDED.includes(view.stage) ? order.courier_url : null;
  return { orderId: order.id, courierUrl, status: { ...view, ...(noCourier ? { no_courier: true } : {}), ...(alternatives.length > 0 ? { alternatives } : {}) } };
}

export async function getOrderStatus(deps: CommerceDeps, actor: CustomerActor, lookup: OrderLookup): Promise<OrderStatusOutput> {
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const unpaid = "cartId" in lookup && !(await orderByCart(tx, lookup.cartId)) ? await unpaidCheckout(tx, lookup.cartId, deps.clock.now(), deps.webOrigin) : null; // EC-240
    return unpaid ?? (await statusIn(tx, deps, actor, lookup)).status;
  });
}

/** The website's version also names the card once it is charged, and links to the courier's own page. Assistants don't get them (10 §6.1: only when the user asks). */
export async function getTrackedOrder(deps: CommerceDeps, actor: CustomerActor, lookup: OrderLookup): Promise<TrackedOrderStatus> {
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const { orderId, status, courierUrl } = await statusIn(tx, deps, actor, lookup);
    const card = status.charged === "AUTHORIZED_HOLD" || status.charged === "NOT_CHARGED" ? null : await paidCardOf(tx, orderId);
    const credit = (await tx.query<{ cents: number }>("SELECT credit_cents AS cents FROM orders WHERE id = $1", [orderId])).rows[0]?.cents ?? 0;
    return { ...status, ...(card ? { card } : {}), ...(credit > 0 ? { credit_cents: credit } : {}), ...(courierUrl ? { courier_url: courierUrl } : {}) };
  });
}

const CURSOR = /^(\d{13})_([0-9a-f-]{36})$/;

export async function listMyOrders(
  deps: CommerceDeps, userId: string, page: { cursor?: string | undefined; pageSize: number },
): Promise<{ orders: OrderSummary[]; next_cursor?: string }> {
  const m = page.cursor ? CURSOR.exec(page.cursor) : null;
  if (page.cursor && !m) throw new AppError("VALIDATION_FAILED", "Unknown cursor");
  const after = m?.[1] && m[2] ? { placedAt: new Date(Number(m[1])), id: m[2] } : null;
  return withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const rows = await ordersOfUser(tx, userId, after, page.pageSize + 1);
    const shown = rows.slice(0, page.pageSize);
    const items = await itemsOf(tx, shown.map((o) => o.id));
    const orders = shown.map((o) => ({
      order_id: o.id, store_name: o.store_name, store_slug: o.store_slug, placed_at: o.placed_at.toISOString(),
      total_cents: o.total_cents, stage: stageOf(o), items_summary: itemsSummary(items.filter((i) => i.order_id === o.id)),
    }));
    const last = shown.at(-1);
    return rows.length > page.pageSize && last ? { orders, next_cursor: `${last.placed_at.getTime()}_${last.id}` } : { orders };
  });
}
