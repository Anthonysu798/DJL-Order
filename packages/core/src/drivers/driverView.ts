// What the driver's page shows (05 §5). Before pickup: the restaurant, the order code and the area. The street, unit,
// notes and phone leave the server only while the food is in the driver's hands; each opening is on record.
import type { DriverDelivery, DriverProblem } from "@maple/contracts";
import { DROPOFF_MAX_FAILURES } from "@maple/domain";
import { openDropoff } from "../fulfillment/index.ts";
import { decryptPii } from "../pii/index.ts";
import { onDriverLink, type DriverContext, type DriverDeps } from "./driverDelivery.ts";

const STATUS: Readonly<Record<string, DriverDelivery["status"]>> = {
  ASSIGNED: "ASSIGNED", PICKED_UP: "PICKED_UP", AT_DROPOFF: "PICKED_UP", DELIVERED: "DELIVERED", FAILED: "NOT_DELIVERED", RETURNED: "NOT_DELIVERED", CANCELED: "CANCELED",
};
const VIEW_BUCKET_MS = 10 * 60_000;

export async function loadDropoff(ctx: DriverContext, piiKey: Uint8Array) {
  const row = (await ctx.tx.query<{ address_enc: Buffer | null; phone_enc: Buffer | null }>("SELECT * FROM driver_dropoff($1, $2)", [ctx.tokenHash, ctx.now])).rows[0];
  return row?.address_enc ? { address: openDropoff(piiKey, row.address_enc), phone: row.phone_enc ? decryptPii(piiKey, row.phone_enc) : null } : null;
}

export async function driverView(ctx: DriverContext, piiKey: Uint8Array): Promise<DriverDelivery> {
  const { d } = ctx;
  const status = STATUS[d.status] ?? "CANCELED";
  const drop = await loadDropoff(ctx, piiKey); // null once the delivery has ended
  const open = status === "PICKED_UP" && drop;
  if (open) {
    await ctx.tx.query(
      `INSERT INTO delivery_events (delivery_id, provider_event_id, status, occurred_at) VALUES ($1, $2, 'ADDRESS_VIEWED', $3) ON CONFLICT (delivery_id, provider_event_id) DO NOTHING`,
      [d.id, `viewed:${Math.floor(ctx.now.getTime() / VIEW_BUCKET_MS)}`, ctx.now]);
  }
  return {
    status, short_code: d.short_code, store_name: d.store_name, store_address: d.store_address, store_phone_e164: d.store_phone, store_timezone: d.timezone,
    customer_label: d.customer_label.slice(0, 60), item_count: d.item_count,
    area: drop ? `${drop.address.city} · ${drop.address.postal_code.slice(0, 3)}` : "",
    order_ready: d.order_status === "READY", ready_at: d.promised_ready_at?.toISOString() ?? null, dropoff_by: d.promised_dropoff_at?.toISOString() ?? null,
    dropoff: open ? {
      line1: open.address.line1, line2: open.address.line2, city: open.address.city, province: open.address.province, postal_code: open.address.postal_code,
      notes: open.address.notes, leave_at_door: open.address.leave_at_door, phone_e164: open.phone,
    } : null,
    code_attempts_left: Math.max(0, DROPOFF_MAX_FAILURES - d.dropoff_code_failures), problems: d.problems as DriverProblem[], test_order: !d.livemode,
  };
}

export async function getDriverDelivery(deps: DriverDeps, token: string | undefined): Promise<DriverDelivery> {
  return onDriverLink(deps, token, (ctx) => driverView(ctx, deps.piiKey));
}
