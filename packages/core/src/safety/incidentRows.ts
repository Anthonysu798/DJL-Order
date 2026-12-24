// Reads of food-safety stops: the open ones on a store, and the orders one may affect (EC-165). No customer data leaves here.
import { AppError, type AffectedOrder, type AffectedPage, type SafetyIncident } from "@maple/contracts";
import type { PoolClient } from "pg";

export interface IncidentRow {
  id: string; store_id: string; opened_kind: "RESTAURANT" | "STAFF"; note: string; orders_since: Date; opened_at: Date;
  clear_by: string | null; clear_at: Date | null; clear_note: string | null; closed_at: Date | null;
}
const COLUMNS = "id, store_id, opened_kind, note, orders_since, opened_at, clear_by, clear_at, clear_note, closed_at";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Every order placed since then that reached a customer or cost them money: one that was canceled but charged counts. */
const AFFECTED = `o.store_id = i.store_id AND o.placed_at >= i.orders_since AND (i.closed_at IS NULL OR o.placed_at <= i.closed_at)
  AND (o.fulfillment_status NOT IN ('REJECTED', 'EXPIRED', 'CANCELED') OR EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.amount_captured_cents > 0))`;

/** The store row first (one decision at a time per store), then the incident. */
export async function lockIncident(tx: PoolClient, id: string): Promise<IncidentRow> {
  if (UUID.test(id)) {
    await tx.query("SELECT 1 FROM stores WHERE id = (SELECT store_id FROM safety_incidents WHERE id = $1) FOR UPDATE", [id]);
    const { rows } = await tx.query<IncidentRow>(`SELECT ${COLUMNS} FROM safety_incidents WHERE id = $1 FOR UPDATE`, [id]);
    if (rows[0]) return rows[0];
  }
  throw new AppError("NOT_FOUND", "Stop not found");
}

export async function affectedCounts(tx: PoolClient, incidentId: string): Promise<{ affected: number; reviewed: number }> {
  const { rows } = await tx.query<{ affected: number; reviewed: number }>(
    `SELECT count(*)::int AS affected, count(r.order_id)::int AS reviewed FROM safety_incidents i JOIN orders o ON ${AFFECTED}
       LEFT JOIN safety_order_reviews r ON r.incident_id = i.id AND r.order_id = o.id WHERE i.id = $1`, [incidentId]);
  return rows[0] ?? { affected: 0, reviewed: 0 };
}

/**
 * Orders staff still have to decide about before a stop can end (EC-243): an open SAFETY_STOP item, or food in the kitchen
 * nobody looked at since the stop began (the worker may not have opened the item yet). Ending or refunding the order
 * decides it, and so does closing the item, which lets the order carry on.
 */
export async function waitingOrders(tx: PoolClient, i: Pick<IncidentRow, "store_id" | "opened_at">): Promise<SafetyIncident["waiting"]> {
  const { rows } = await tx.query<{ id: string; short_code: string }>(
    `SELECT o.id, o.short_code FROM orders o WHERE o.store_id = $1 AND o.refund_status <> 'FULL' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERY_FAILED')
       AND (EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'SAFETY_STOP' AND x.status <> 'RESOLVED')
         OR (o.fulfillment_status IN ('ACCEPTED','PREPARING','READY')
           AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'SAFETY_STOP' AND x.resolved_at >= $2)))
     ORDER BY o.placed_at, o.id LIMIT 50`, [i.store_id, i.opened_at]);
  return rows;
}

/** The first person counts only while they still work here in a role that may decide (OPS, ADMIN). */
export async function clearStands(tx: PoolClient, i: Pick<IncidentRow, "clear_by">): Promise<boolean> {
  if (!i.clear_by) return false;
  return ((await tx.query("SELECT 1 FROM platform_roles WHERE user_id = $1 AND role IN ('OPS', 'ADMIN') AND revoked_at IS NULL", [i.clear_by])).rowCount ?? 0) > 0;
}

export async function openIncidents(tx: PoolClient, storeId: string, viewerId: string): Promise<SafetyIncident[]> {
  const { rows } = await tx.query<IncidentRow>(`SELECT ${COLUMNS} FROM safety_incidents WHERE store_id = $1 AND closed_at IS NULL ORDER BY opened_at, id LIMIT 20`, [storeId]);
  const out: SafetyIncident[] = [];
  for (const i of rows) {
    out.push({
      id: i.id, opened_by: i.opened_kind, note: i.note, orders_since: i.orders_since.toISOString(), opened_at: i.opened_at.toISOString(),
      ...await affectedCounts(tx, i.id), waiting: await waitingOrders(tx, i),
      cleared: i.clear_by && i.clear_at && await clearStands(tx, i) ? { by_me: i.clear_by === viewerId, at: i.clear_at.toISOString(), note: i.clear_note ?? "" } : null,
    });
  }
  return out;
}

export async function isAffected(tx: PoolClient, incidentId: string, orderId: string): Promise<boolean> {
  return ((await tx.query(`SELECT 1 FROM safety_incidents i JOIN orders o ON ${AFFECTED} WHERE i.id = $1 AND o.id = $2`, [incidentId, orderId])).rowCount ?? 0) > 0;
}

export const AFFECTED_PAGE = 50;

/** Newest first, a page at a time, without an upper limit. `after` is the last order of the page before. */
export async function affectedPage(tx: PoolClient, incidentId: string, after: string | null): Promise<AffectedPage> {
  const { rows } = await tx.query<Omit<AffectedOrder, "placed_at"> & { placed_at: Date }>(
    `SELECT o.id, o.short_code, o.fulfillment_status AS status, o.placed_at, r.outcome, r.note,
       EXISTS (SELECT 1 FROM support_cases c WHERE c.order_id = o.id AND c.category IN ('ALLERGY', 'QUALITY')) AS reported
     FROM safety_incidents i JOIN orders o ON ${AFFECTED} LEFT JOIN safety_order_reviews r ON r.incident_id = i.id AND r.order_id = o.id
     WHERE i.id = $1 AND ($2::uuid IS NULL OR (o.placed_at, o.id) < (SELECT a.placed_at, a.id FROM orders a WHERE a.id = $2))
     ORDER BY o.placed_at DESC, o.id DESC LIMIT ${AFFECTED_PAGE + 1}`, [incidentId, after]);
  const orders = rows.slice(0, AFFECTED_PAGE).map((r) => ({ ...r, placed_at: r.placed_at.toISOString() }));
  return { orders, next: rows.length > AFFECTED_PAGE ? orders.at(-1)?.id ?? null : null };
}
