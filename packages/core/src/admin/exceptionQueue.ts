// Exception queue and order timeline reads (09 §4, §12). Sorted by severity, then age. No PII in either model.
import { AppError, type ExceptionRow, type OrderTimeline, type OwnCourierBill } from "@maple/contracts";
import { ownBillOf } from "../payments/index.ts";
import { allowRoles, type AdminActor, type AdminDeps } from "./adminAccess.ts";

const VIEWERS = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface ExceptionDbRow {
  id: string; type: ExceptionRow["type"]; severity: ExceptionRow["severity"]; status: ExceptionRow["status"]; order_id: string | null;
  short_code: string | null; store_id: string | null; store_name: string; created_at: Date; sla_due_at: Date; assigned_to: string | null;
  details: Record<string, unknown>; resolution_code: string | null; version: number;
}

export const EXCEPTION_SELECT = `SELECT x.id, x.type, x.severity, x.status, x.order_id, o.short_code, x.store_id, COALESCE(s.name, 'DJL Order') AS store_name, x.created_at,
  x.sla_due_at, x.assigned_to, x.details, x.resolution_code, x.version
  FROM order_exceptions x LEFT JOIN stores s ON s.id = x.store_id LEFT JOIN orders o ON o.id = x.order_id`;

export function exceptionView(r: ExceptionDbRow, actor: AdminActor, now: Date): ExceptionRow {
  const details: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(r.details ?? {})) {
    if (v === null || ["string", "number", "boolean"].includes(typeof v)) details[k.slice(0, 40)] = typeof v === "string" ? v.slice(0, 200) : (v as number | boolean | null);
  }
  return {
    id: r.id, type: r.type, severity: r.severity, status: r.status, order_id: r.order_id, short_code: r.short_code, store_id: r.store_id,
    store_name: r.store_name, created_at: r.created_at.toISOString(), sla_due_at: r.sla_due_at.toISOString(),
    overdue: r.status !== "RESOLVED" && r.sla_due_at < now, assigned: r.assigned_to !== null, assigned_to_me: r.assigned_to === actor.userId,
    details, resolution_code: r.resolution_code, version: r.version,
  };
}

export async function listExceptions(deps: AdminDeps, actor: AdminActor, status: "OPEN" | "RESOLVED" | "ALL") {
  allowRoles(actor, VIEWERS);
  const where = status === "ALL" ? "" : status === "OPEN" ? "WHERE x.status <> 'RESOLVED'" : "WHERE x.status = 'RESOLVED'";
  const { rows } = await deps.pool.query<ExceptionDbRow>(
    `${EXCEPTION_SELECT} ${where} ORDER BY x.severity, x.created_at ${status === "RESOLVED" ? "DESC" : "ASC"} LIMIT 200`);
  const now = deps.clock.now();
  return { exceptions: rows.map((r) => exceptionView(r, actor, now)), server_time: now.toISOString() };
}

export async function orderTimeline(deps: AdminDeps, actor: AdminActor, orderId: string): Promise<OrderTimeline> {
  allowRoles(actor, VIEWERS);
  if (!UUID.test(orderId)) throw new AppError("NOT_FOUND", "Order not found");
  const o = (await deps.pool.query<{
    short_code: string; store_name: string; channel: string; livemode: boolean; fulfillment_status: string; payment_status: string; pos_status: string;
    refund_status: string; total_cents: string; captured: string | null; refunded: string | null; placed_at: Date;
  }>(
    `SELECT o.short_code, s.name AS store_name, o.channel, o.livemode, o.fulfillment_status, o.payment_status, o.pos_status, o.refund_status,
       o.total_cents, p.amount_captured_cents AS captured, p.amount_refunded_cents AS refunded, o.placed_at
     FROM orders o JOIN stores s ON s.id = o.store_id LEFT JOIN payments p ON p.order_id = o.id WHERE o.id = $1`, [orderId])).rows[0];
  if (!o) throw new AppError("NOT_FOUND", "Order not found");
  const events = await deps.pool.query<{ at: Date; type: string; dimension: string; from_status: string | null; to_status: string | null; actor_kind: string }>(
    `SELECT occurred_at AS at, type, dimension, from_status, to_status, actor_kind FROM order_events WHERE order_id = $1 ORDER BY id LIMIT 500`, [orderId]);
  const exceptions = await deps.pool.query<ExceptionDbRow>(`${EXCEPTION_SELECT} WHERE x.order_id = $1 ORDER BY x.created_at LIMIT 50`, [orderId]);
  const reports = await deps.pool.query<{ id: string; category: string; channel: string; status: string; created_at: Date; description: string | null }>(
    "SELECT id, category, channel, status, created_at, description FROM support_cases WHERE order_id = $1 ORDER BY created_at LIMIT 50", [orderId]);
  const bill = (await deps.pool.query<{ company: OwnCourierBill["company"]; extra: string }>(ownBillOf("$1"), [orderId])).rows[0];
  const now = deps.clock.now();
  const readsWords = actor.role !== "FINANCE"; // 09 §1: cases are not a finance task
  return {
    order_id: orderId, short_code: o.short_code, store_name: o.store_name, channel: o.channel, livemode: o.livemode,
    fulfillment_status: o.fulfillment_status, payment_status: o.payment_status, pos_status: o.pos_status, refund_status: o.refund_status,
    total_cents: Number(o.total_cents), captured_cents: Number(o.captured ?? 0), refunded_cents: Number(o.refunded ?? 0), placed_at: o.placed_at.toISOString(),
    events: events.rows.map((e) => ({ at: e.at.toISOString(), type: e.type, dimension: e.dimension, from: e.from_status, to: e.to_status, actor_kind: e.actor_kind })),
    exceptions: exceptions.rows.map((r) => exceptionView(r, actor, now)),
    own_bill: bill ? { company: bill.company, extra_cents: Number(bill.extra) } : null,
    reports: reports.rows.map((r) => ({ ...r, created_at: r.created_at.toISOString(), description: readsWords ? r.description : null })),
  };
}
