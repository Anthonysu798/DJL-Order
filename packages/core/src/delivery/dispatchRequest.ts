// Builds the courier request with only what 05 §4.2 allows: no email, no DJL Order user id, no prices beyond the order
// value. The drop-off comes from the order quote's sealed snapshot (0008/0021: sole source), the phone from the
// checkout contact. Both are decrypted here, in the worker, and go only to the adapter.
import type { DeliveryCreateRequest } from "@maple/adapters";
import { toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { openDropoff } from "../fulfillment/index.ts";
import { decryptPii } from "../pii/index.ts";

interface Row {
  short_code: string; subtotal_cents: string; tip_cents: string; promised_ready_at: Date | null; pickup_name: string;
  store_name: string; store_line1: string; store_city: string; store_province: string; store_postal: string; store_phone: string; store_lat: number; store_lng: number; pickup_instructions: string | null;
  sealed: Buffer | null; phone_enc: Buffer | null;
}

function shortName(full: string): string {
  const [first = "", ...rest] = full.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

/** null when the order has no usable drop-off (missing address or phone): the caller opens an exception. */
export async function loadDispatchRequest(tx: PoolClient, piiKey: Uint8Array, orderId: string, externalId: string, now: Date): Promise<DeliveryCreateRequest | null> {
  const { rows } = await tx.query<Row>(
    `SELECT o.short_code, o.subtotal_cents::text, o.tip_cents::text, o.promised_ready_at, o.customer_name_for_pickup AS pickup_name,
       s.name AS store_name, s.address_line1 AS store_line1, s.city AS store_city, s.province AS store_province, s.postal_code AS store_postal,
       s.phone_e164 AS store_phone, ST_Y(s.location::geometry) AS store_lat, ST_X(s.location::geometry) AS store_lng, s.pickup_instructions, q.address_snapshot_enc AS sealed, c.contact_phone_enc AS phone_enc
     FROM orders o JOIN stores s ON s.id = o.store_id JOIN quotes q ON q.id = o.quote_id JOIN checkouts c ON c.id = o.checkout_id
     WHERE o.id = $1`, [orderId]);
  const o = rows[0];
  if (!o?.sealed || !o.phone_enc) return null;
  const d = openDropoff(piiKey, o.sealed);
  const items = await tx.query<{ name: string; quantity: number }>(
    `SELECT i.name, i.quantity FROM order_items i
     WHERE i.order_id = $1 AND NOT EXISTS (SELECT 1 FROM order_item_removals r WHERE r.order_item_id = i.id) ORDER BY i.id`, [orderId]);
  return {
    externalId, reference: o.short_code,
    pickup: { name: o.store_name, addressLine1: o.store_line1, city: o.store_city, province: o.store_province, postalCode: o.store_postal, phone: o.store_phone, instructions: o.pickup_instructions, lat: o.store_lat, lng: o.store_lng },
    dropoff: {
      line1: d.line1, line2: d.line2, city: d.city, province: d.province, postalCode: d.postal_code, lat: d.lat, lng: d.lng,
      contactName: shortName(o.pickup_name), contactPhone: decryptPii(piiKey, o.phone_enc), notes: d.notes, contactless: d.leave_at_door,
    },
    pickupReadyAt: o.promised_ready_at ?? now, orderValueCents: toJsonCents(BigInt(o.subtotal_cents)), tipCents: toJsonCents(BigInt(o.tip_cents)), items: items.rows,
  };
}
