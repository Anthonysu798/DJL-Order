// Reads of an order as its customer sees it (specs/06 §5.10–5.11, 07 §6). Every query runs under the caller's RLS
// context, so another person's order is simply not found (AGENTS §5: 404, not 403).
import { CardBrand, type PaidCard } from "@maple/contracts";
import type { ClientBase } from "pg";
import type { OrderStatus, PaymentStatus, RefundDimension } from "@maple/domain";

export interface CustomerOrderRow {
  readonly id: string;
  readonly short_code: string;
  readonly cart_id: string;
  readonly store_id: string;
  readonly store_name: string;
  readonly store_slug: string;
  /** IANA zone of the store: times on the order are shown in it, not the viewer's (M8 A10). */
  readonly store_timezone: string;
  /** Null only when neither the public list nor the order's cart leads to the store. */
  readonly store_address: string | null;
  readonly fulfillment_type: "PICKUP" | "DELIVERY";
  readonly fulfillment_status: OrderStatus;
  readonly payment_status: PaymentStatus;
  readonly refund_status: RefundDimension;
  readonly placed_at: Date;
  readonly accept_deadline_at: Date;
  readonly promised_ready_at: Date | null;
  readonly promised_dropoff_at: Date | null;
  readonly pickup_code: string | null;
  readonly dropoff_code: string | null;
  readonly delivery_mode: string | null;
  readonly courier_name: string | null;
  /** The courier company's own page for this delivery; its host was checked when it came in (adapters trackingLink). */
  readonly courier_url: string | null;
  /** int4 cast in SQL: order totals are far below 2^31 cents, so the wire number is exact (AGENTS §5). */
  readonly total_cents: number;
  readonly livemode: boolean;
}

// A stopped or retired store has no public row any more; its name, clock and address come through the order's own cart (0056).
const SELECT = `
  SELECT o.id, o.short_code, o.cart_id, o.store_id, COALESCE(s.name, k.name, 'Restaurant') AS store_name, COALESCE(s.slug, k.slug, 'unknown') AS store_slug,
         COALESCE(s.timezone, k.timezone, 'America/Toronto') AS store_timezone,
         CASE WHEN COALESCE(s.name, k.name) IS NULL THEN NULL ELSE concat_ws(', ', COALESCE(s.address_line1, k.address_line1), COALESCE(s.city, k.city),
           COALESCE(s.province, k.province) || ' ' || COALESCE(s.postal_code, k.postal_code)) END AS store_address,
         o.fulfillment_type, o.fulfillment_status, o.payment_status, o.refund_status, o.placed_at, o.accept_deadline_at,
         o.promised_ready_at, o.promised_dropoff_at, o.pickup_code, o.dropoff_code, o.delivery_mode,
         (SELECT split_part(btrim(d.courier_first_name), ' ', 1) FROM deliveries d WHERE d.order_id = o.id AND d.status IN ('ASSIGNED','AT_PICKUP','PICKED_UP','AT_DROPOFF')
           ORDER BY d.attempt DESC LIMIT 1) AS courier_name,
         (SELECT d.tracking_url FROM deliveries d WHERE d.order_id = o.id AND d.status IN ('ASSIGNED','AT_PICKUP','PICKED_UP','AT_DROPOFF') ORDER BY d.attempt DESC LIMIT 1) AS courier_url, o.total_cents::int AS total_cents, o.livemode
    FROM orders o LEFT JOIN stores s ON s.id = o.store_id LEFT JOIN LATERAL cart_store(o.cart_id) k ON s.id IS NULL`;

export async function orderById(tx: ClientBase, orderId: string, lock = false): Promise<CustomerOrderRow | null> {
  const { rows } = await tx.query<CustomerOrderRow>(`${SELECT} WHERE o.id = $1${lock ? " FOR UPDATE OF o" : ""}`, [orderId]);
  return rows[0] ?? null;
}

export async function orderByCart(tx: ClientBase, cartId: string, lock = false): Promise<CustomerOrderRow | null> {
  const { rows } = await tx.query<CustomerOrderRow>(`${SELECT} WHERE o.cart_id = $1${lock ? " FOR UPDATE OF o" : ""}`, [cartId]);
  return rows[0] ?? null;
}

export async function ordersOfUser(tx: ClientBase, userId: string, after: { placedAt: Date; id: string } | null, limit: number): Promise<CustomerOrderRow[]> {
  const { rows } = await tx.query<CustomerOrderRow>(
    `${SELECT} WHERE o.user_id = $1 AND ($2::timestamptz IS NULL OR (o.placed_at, o.id) < ($2, $3::uuid))
      ORDER BY o.placed_at DESC, o.id DESC LIMIT $4`,
    [userId, after?.placedAt ?? null, after?.id ?? null, limit]);
  return rows;
}

export interface OrderItemRow {
  readonly order_id: string;
  readonly stable_key: string;
  readonly name: string;
  readonly quantity: number;
  /** Includes the chosen options' deltas (quote line unit price). */
  readonly unit_price_cents: number;
  readonly options: readonly { name: string; stable_key: string; group_key?: string; quantity: number; price_delta_cents: number }[];
  readonly special_instructions: string | null;
  readonly for_person: string | null;
}

export async function itemsOf(tx: ClientBase, orderIds: readonly string[]): Promise<OrderItemRow[]> {
  if (orderIds.length === 0) return [];
  const { rows } = await tx.query<OrderItemRow>(
    `SELECT order_id, stable_key, name, quantity, unit_price_cents::int AS unit_price_cents, options, special_instructions, for_person
       FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY order_id, id`, [orderIds]);
  return rows;
}

/** The card that paid, for the customer's own order page and receipt. Null for other ways to pay and older orders. */
export async function paidCardOf(tx: ClientBase, orderId: string): Promise<PaidCard | null> {
  const { rows } = await tx.query<{ brand: string | null; last4: string | null }>(
    "SELECT payment_method_brand AS brand, payment_method_last4 AS last4 FROM payments WHERE order_id = $1", [orderId]);
  const row = rows[0];
  if (!row?.brand || !row.last4) return null;
  const known = CardBrand.safeParse(row.brand);
  return { brand: known.success ? known.data : "other", last4: row.last4 };
}

/** No courier was found and nobody else is carrying it: the customer may choose (05 §6.1). */
export async function hasNoCourier(tx: ClientBase, orderId: string): Promise<boolean> {
  return (await tx.query<{ yes: boolean }>("SELECT order_without_courier($1) AS yes", [orderId])).rows[0]?.yes === true;
}

/** "2 × Brown Sugar Boba, Taro Milk Tea" — capped so it fits a one-line summary. */
export function itemsSummary(items: readonly Pick<OrderItemRow, "name" | "quantity">[], max = 300): string {
  const text = items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.name}` : i.name)).join(", ");
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
