// Where an order's ticket stands at the till (orders.pos_status), moved in one place. Two things may move it at the same
// moment, our own send and the till's news about it: whoever comes second finds another state and changes nothing.
import type { PosProvider } from "@maple/adapters";
import { transitionPos, type PosStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, openException } from "../payments/index.ts";

/** Every ticket's effect key; also the only way an order at a till is known to be ours. */
export const ticketKey = (orderId: string): string => `pos:${orderId}`;

export interface Ticket { readonly orderId: string; readonly storeId: string; readonly from: PosStatus }

export async function moveTicket(tx: PoolClient, orderId: string, from: PosStatus, to: PosStatus, now: Date, data: Record<string, unknown> = {}): Promise<boolean> {
  transitionPos(from, to);
  const moved = await tx.query("UPDATE orders SET pos_status = $2, version = version + 1 WHERE id = $1 AND pos_status = $3", [orderId, to, from]);
  if (!moved.rowCount) return false;
  await addOrderEvent(tx, { orderId, type: `pos.${to.toLowerCase()}`, dimension: "POS", from, to, now, data });
  return true;
}

/** The till won't make it: staff get a case, the restaurant a text, and the order stays on the tablet. */
export async function ticketFailed(tx: PoolClient, t: Ticket, reason: string, now: Date, facts: Record<string, unknown> = {}): Promise<boolean> {
  if (!await moveTicket(tx, t.orderId, t.from, "FAILED", now, { reason })) return false;
  await openException(tx, { orderId: t.orderId, storeId: t.storeId, type: reason === "PRICE_MISMATCH" ? "POS_PRICE_MISMATCH" : "POS_FAILED", severity: "P1", slaMinutes: 10, details: { reason, ...facts }, now });
  const template = reason === "CANCELED_AT_TILL" ? "pos.ticket_canceled" : t.from === "UNKNOWN" && reason !== "FAILED_AT_TILL" ? "pos.ticket_unknown" : "pos.ticket_failed";
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: t.orderId, effectKey: `pos-failed:${t.orderId}`, availableAt: now, payload: { order_id: t.orderId, template, channel: "SMS" } });
  return true;
}

/** An order that isn't coming any more, or was never paid for: nothing may be sent for it, and what was sent is taken back. */
export const isOff = (o: { readonly fulfillment_status: string; readonly payment_status: string }): boolean =>
  o.fulfillment_status === "CANCELED" || o.payment_status === "CAPTURE_FAILED" || o.payment_status === "VOIDED";

export interface TillRow { readonly conn_id: string; readonly provider: PosProvider; readonly ext_merchant: string; readonly ext_location: string; readonly secret_ref: string; readonly conn_status: string }
export const TILL_COLUMNS = `c.id AS conn_id, c.provider, c.external_merchant_id AS ext_merchant, c.external_location_id AS ext_location, c.credentials_secret_ref AS secret_ref, c.status AS conn_status`;
