// Shared steps of every board action (08 §10): lock the order, check the caller's role on its store, check the
// expected version (stale → 409 ORDER_CHANGED carrying the current order), apply the domain transition, record the
// timeline event. Side effects are outbox rows in the same transaction; providers are called after commit.
import { AppError, type BoardOrder } from "@maple/contracts";
import { transitionOrder, type OrderStatus, type SideEffect } from "@maple/domain";
import { withActor, type DbActorContext } from "@maple/db";
import type { Pool, PoolClient } from "pg";
import { merchantDbContext, requireRole, type MemberRole, type MerchantActor } from "../access/index.ts";
import { mappingDomainErrors } from "../cart/index.ts";
import type { Clock } from "@maple/domain";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { boardOrder } from "./boardRows.ts";

export interface BoardDeps { readonly pool: Pool; readonly clock: Clock }

export interface ActionRow {
  id: string; store_id: string; version: number; fulfillment_status: OrderStatus; fulfillment_type: "PICKUP" | "DELIVERY";
  payment_status: string; accept_deadline_at: Date; promised_ready_at: Date | null; prep_adjustments: number;
  pickup_code: string | null; pickup_code_failures: number; pickup_code_locked_until: Date | null; quote_id: string;
  total_cents: string; timezone: string; prep_time_minutes: number;
}

export interface ActionContext {
  readonly tx: PoolClient;
  readonly order: ActionRow;
  /** SYSTEM: the reviewer store accepting by itself (autoAccept.ts). */
  readonly actor: MerchantActor | "SYSTEM";
  readonly now: Date;
}

export async function lockOrderRow(tx: PoolClient, orderId: string): Promise<ActionRow | null> {
  const { rows } = await tx.query<ActionRow>(
    `SELECT o.id, o.store_id, o.version, o.fulfillment_status, o.fulfillment_type, o.payment_status, o.accept_deadline_at,
       o.promised_ready_at, o.prep_adjustments, o.pickup_code, o.pickup_code_failures, o.pickup_code_locked_until, o.quote_id,
       o.total_cents, s.timezone, s.prep_time_minutes
     FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = $1 FOR UPDATE OF o`, [orderId]);
  return rows[0] ?? null;
}

async function lockOrder(tx: PoolClient, actor: MerchantActor, orderId: string, minimum: MemberRole): Promise<ActionRow> {
  const order = await lockOrderRow(tx, orderId);
  if (!order) throw new AppError("NOT_FOUND", "Order not found");
  requireRole(actor, order.store_id, minimum); // other merchant's store → 404 (no existence oracle)
  return order;
}

/** Runs `fn` on the locked order. `expectedVersion` null = no version check (pickup code entry). */
export async function onOrder<T>(
  deps: BoardDeps, actor: MerchantActor, orderId: string, opts: { minimum: MemberRole; expectedVersion: number | null },
  fn: (ctx: ActionContext) => Promise<T>,
): Promise<T> {
  requireUuid(orderId);
  const now = deps.clock.now();
  const db: DbActorContext = merchantDbContext(actor);
  return withActor(deps.pool, db, async (tx) => {
    const order = await lockOrder(tx, actor, orderId, opts.minimum);
    await checkVersion(tx, order, opts.expectedVersion);
    return fn({ tx, order, actor, now });
  });
}

async function checkVersion(tx: PoolClient, order: ActionRow, expected: number | null): Promise<void> {
  if (expected === null || order.version === expected) return;
  throw new AppError("ORDER_CHANGED", "This order changed on another screen", { order: await boardOrder(tx, order.id), accepted_by: await acceptedBy(tx, order.id, order.store_id) });
}

export interface TapInput { readonly orderId: string; readonly expectedVersion: number; readonly idempotencyKey?: string }

/**
 * A kitchen step a tablet may send again after a lost answer (MRC-012): the same key does the work once and answers with
 * the order as it is now. The version is left out of the comparison, because the retry may carry a newer one.
 */
export async function onOrderOnce(deps: BoardDeps, actor: MerchantActor, kind: string, input: TapInput, fn: (ctx: ActionContext) => Promise<void>): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "STAFF", expectedVersion: null }, async (ctx) => {
    const { idempotencyKey: key, expectedVersion, ...request } = input;
    const work = async () => { await checkVersion(ctx.tx, ctx.order, expectedVersion); await fn(ctx); return { status: 200, body: {} }; };
    if (key === undefined) await work();
    else await withIdempotency(ctx.tx, { actorKey: `user:${actor.userId}`, operation: `board.${kind}`, key, request, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now: ctx.now }, work);
    return readBack(ctx);
  });
}

/** EC-082: the colleague who accepted, by first name, for the tablet that tapped second. */
async function acceptedBy(tx: PoolClient, orderId: string, storeId: string): Promise<string | null> {
  const { rows } = await tx.query<{ name: string | null }>(
    `SELECT split_part(trim(m.display_name), ' ', 1) AS name FROM order_events e JOIN stores s ON s.id = $2
     CROSS JOIN LATERAL team_members(s.merchant_id) m
     WHERE e.order_id = $1 AND e.type = 'order.accepted' AND e.actor_kind = 'MERCHANT' AND m.user_id::text = e.actor_id::text LIMIT 1`, [orderId, storeId]);
  return rows[0]?.name?.slice(0, 40) || null;
}

function requireUuid(id: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new AppError("NOT_FOUND", "Order not found");
}

export async function transition(ctx: ActionContext, to: OrderStatus, reason?: string): Promise<readonly SideEffect[]> {
  const o = ctx.order;
  const result = await mappingDomainErrors(async () => transitionOrder({
    from: o.fulfillment_status, to, actor: ctx.actor === "SYSTEM" ? "SYSTEM" : "MERCHANT", fulfillment: o.fulfillment_type, now: ctx.now,
    acceptDeadlineAt: o.accept_deadline_at, paymentAuthorized: o.payment_status === "AUTHORIZED", ...(reason ? { reason } : {}),
  }));
  return result.effects;
}

export async function orderEvent(ctx: ActionContext, e: { type: string; dimension?: string; to?: string | null; data?: Record<string, unknown> }) {
  await ctx.tx.query(
    `INSERT INTO order_events (order_id, type, dimension, from_status, to_status, actor_kind, actor_id, data, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $9, $6, $7, $8)`,
    [ctx.order.id, e.type, e.dimension ?? "FULFILLMENT", ctx.order.fulfillment_status, e.to ?? null, ctx.actor === "SYSTEM" ? null : ctx.actor.userId,
      JSON.stringify(e.data ?? {}), ctx.now, ctx.actor === "SYSTEM" ? "SYSTEM" : "MERCHANT"]);
}

/** Customer message for a status change (W4.3). Ids only; the worker renders the template in the customer's locale. */
export async function notifyCustomer(ctx: ActionContext, template: string): Promise<void> {
  await enqueueEffect(ctx.tx, {
    topic: "notify.send", aggregateId: ctx.order.id, effectKey: `notify:${ctx.order.id}:${template}`,
    payload: { order_id: ctx.order.id, audience: "CUSTOMER", template }, availableAt: ctx.now,
  });
}

export async function readBack(ctx: ActionContext) {
  const order = await boardOrder(ctx.tx, ctx.order.id);
  if (!order) throw new AppError("NOT_FOUND", "Order not found");
  return order;
}
