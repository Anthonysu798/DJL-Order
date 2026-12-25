// Worker-side dependencies (app_system: no RLS). Only the worker and its jobs use these; request paths use CommerceDeps.
import type { PaymentsAdapter } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool, PoolClient } from "pg";
import { addStaffNotice } from "../staffNotices/index.ts";

export interface SystemPaymentsDeps {
  /** app_system pool. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly payments: PaymentsAdapter;
  readonly logger: Logger;
}

/** One transaction on the system pool. Commits on success, rolls back on any error. */
export async function inSystemTx<T>(pool: Pool, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Who did it, for the timeline. Left out: DJL Order itself. */
export interface EventActor { readonly kind: "MERCHANT" | "ADMIN" | "CUSTOMER" | "COURIER"; readonly id: string | null }

export async function addOrderEvent(tx: PoolClient, e: {
  orderId: string; type: string; dimension: "FULFILLMENT" | "PAYMENT" | "REFUND" | "POS" | "EXCEPTION" | "NOTE"; from?: string | null; to?: string | null;
  data?: Record<string, unknown>; now: Date; actor?: EventActor;
}): Promise<void> {
  await tx.query(
    `INSERT INTO order_events (order_id, type, dimension, from_status, to_status, actor_kind, actor_id, data, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $8, $9, $6, $7)`,
    [e.orderId, e.type, e.dimension, e.from ?? null, e.to ?? null, JSON.stringify(e.data ?? {}), e.now, e.actor?.kind ?? "SYSTEM", e.actor?.id ?? null]);
}

/** `notice: false`: the caller tells the bell itself (a customer's report is announced as its support case). */
export async function openException(tx: PoolClient, x: {
  orderId: string | null; storeId: string | null; type: string; severity: "P0" | "P1" | "P2"; slaMinutes: number; details: Record<string, unknown>; now: Date; notice?: boolean;
}): Promise<void> {
  const opened = await tx.query<{ id: string }>(
    `INSERT INTO order_exceptions (id, order_id, store_id, type, severity, sla_due_at, details, created_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id`,
    [x.orderId, x.storeId, x.type, x.severity, new Date(x.now.getTime() + x.slaMinutes * 60_000), JSON.stringify(x.details), x.now]);
  // 09 §17: the bell hears of a problem once, when it opens. A raiser that finds it open already adds nothing.
  const id = opened.rows[0]?.id;
  if (id && x.notice !== false) await addStaffNotice(tx, { kind: "EXCEPTION_OPENED", targetId: id, eventKey: `exception:${id}`, now: x.now });
  if (x.orderId) await tx.query("UPDATE orders SET exception_status = 'OPEN', version = version + 1 WHERE id = $1 AND exception_status <> 'OPEN'", [x.orderId]);
}

/** In an UPDATE of `payments`: the fee the capture asked for. It is lower than authorized when items were removed on
 *  acceptance (04 §3); refunds and statements count from what was really charged. */
export const CAPTURED_FEE = `COALESCE((SELECT (x.payload ->> 'application_fee_cents')::bigint FROM outbox x
  WHERE x.topic = 'payment.capture' AND x.aggregate_id = payments.order_id AND x.payload ? 'application_fee_cents' ORDER BY x.id LIMIT 1), payments.application_fee_cents)`;
