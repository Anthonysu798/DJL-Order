// pos.submit {order_id} (02 §10, W4.4): after acceptance, send the ticket to the store's POS with the effect key
// `pos:{order}`. An unknown outcome (timeout after send) becomes UNKNOWN and is resolved by lookupOrder with the
// same key — never resubmitted under a new key (no duplicate kitchen tickets). Only the first name reaches the POS.
import type { PosAdapter, PosConnectionRef, PosOrderDTO, PosProvider } from "@maple/adapters";
import { maySubmitToPos, transitionPos, type Clock, type PosStatus } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool, PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { addOrderEvent, inSystemTx, openException } from "../payments/index.ts";

export interface PosDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  /** The adapter for a provider, or null when that provider is not configured in this environment. */
  readonly posAdapter: (provider: PosProvider) => PosAdapter | null;
  /** Resolves a connection's secret ref to its access token (secret manager). Never logged. */
  readonly posToken: (secretRef: string, provider: PosProvider) => Promise<string>;
}

interface OrderRow {
  store_id: string; fulfillment_status: string; fulfillment_type: "PICKUP" | "DELIVERY"; pos_status: PosStatus; short_code: string;
  pickup_name: string; promised_ready_at: Date | null; subtotal_cents: string; prep_time_minutes: number;
  conn_id: string; provider: PosProvider; ext_merchant: string; ext_location: string; secret_ref: string; conn_status: string;
}

const LIVE = new Set(["ACCEPTED", "PREPARING", "READY"]);

/** Structural check for PosAdapterError (core imports adapters as types only, docs/CODEBASE.md §3). */
function posError(e: unknown): { kind: string; outcomeUnknown: boolean; retryable: boolean } | null {
  if (typeof e !== "object" || e === null || (e as { name?: unknown }).name !== "PosAdapterError") return null;
  const x = e as { kind?: unknown; outcomeUnknown?: unknown; retryable?: unknown };
  return typeof x.kind === "string" ? { kind: x.kind, outcomeUnknown: x.outcomeUnknown === true, retryable: x.retryable === true } : null;
}

async function setPos(tx: PoolClient, orderId: string, from: PosStatus, to: PosStatus, now: Date, data: Record<string, unknown> = {}) {
  transitionPos(from, to);
  await tx.query("UPDATE orders SET pos_status = $2, version = version + 1 WHERE id = $1", [orderId, to]);
  await addOrderEvent(tx, { orderId, type: `pos.${to.toLowerCase()}`, dimension: "POS", from, to, now, data });
}

async function buildDto(pool: Pool, orderId: string, o: OrderRow): Promise<PosOrderDTO | null> {
  const items = await pool.query<{ stable_key: string; quantity: number; options: { stable_key: string; quantity: number }[] }>(
    `SELECT i.stable_key, i.quantity - COALESCE(r.quantity, 0) AS quantity, i.options
     FROM order_items i LEFT JOIN order_item_removals r ON r.order_item_id = i.id WHERE i.order_id = $1`, [orderId]);
  const maps = await pool.query<{ entity: string; stable_key: string; external_id: string }>(
    "SELECT entity, stable_key, external_id FROM external_mappings WHERE pos_connection_id = $1 AND entity IN ('ITEM','MODIFIER_OPTION')", [o.conn_id]);
  const ext = new Map(maps.rows.map((m) => [`${m.entity}:${m.stable_key}`, m.external_id]));
  const lines = [];
  for (const i of items.rows.filter((x) => x.quantity > 0)) {
    const variation = ext.get(`ITEM:${i.stable_key}`);
    const modifiers = i.options.map((op) => ({ id: ext.get(`MODIFIER_OPTION:${op.stable_key}`), quantity: op.quantity }));
    if (!variation || modifiers.some((m) => !m.id)) return null; // unmapped: the kitchen works from the tablet
    lines.push({ externalVariationId: variation, quantity: i.quantity, modifiers: modifiers.map((m) => ({ externalModifierId: m.id as string, quantity: m.quantity })) });
  }
  return {
    shortCode: o.short_code, lines, foodSubtotalCents: Number(o.subtotal_cents),
    fulfillment: { type: o.fulfillment_type, recipientFirstName: o.pickup_name.split(" ")[0] ?? "", readyAt: o.promised_ready_at?.toISOString() ?? null, prepTimeMinutes: o.prep_time_minutes },
  };
}

async function fail(deps: PosDeps, orderId: string, o: OrderRow, reason: string): Promise<Outcome> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    await setPos(tx, orderId, o.pos_status, "FAILED", now, { reason });
    await openException(tx, { orderId, storeId: o.store_id, type: "POS_FAILED", severity: "P1", slaMinutes: 10, details: { reason }, now });
  });
  return { kind: "DONE" };
}

export async function submitToPos(deps: PosDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const { rows } = await deps.pool.query<OrderRow>(
    `SELECT o.store_id, o.fulfillment_status, o.fulfillment_type, o.pos_status, o.short_code, o.customer_name_for_pickup AS pickup_name,
       o.promised_ready_at, o.subtotal_cents, s.prep_time_minutes, c.id AS conn_id, c.provider, c.external_merchant_id AS ext_merchant,
       c.external_location_id AS ext_location, c.credentials_secret_ref AS secret_ref, c.status AS conn_status
     FROM orders o JOIN stores s ON s.id = o.store_id JOIN pos_connections c ON c.id = o.pos_connection_id WHERE o.id = $1`, [orderId]);
  const o = rows[0];
  if (!o) return { kind: "DEAD", error: "order has no POS connection" };
  if (!LIVE.has(o.fulfillment_status) || o.pos_status === "SUBMITTED" || o.pos_status === "CONFIRMED") return { kind: "DONE" };
  const adapter = deps.posAdapter(o.provider);
  if (!adapter || o.conn_status === "REVOKED") return fail(deps, orderId, o, "POS_NOT_AVAILABLE");
  const conn: PosConnectionRef = {
    id: o.conn_id, provider: o.provider, externalMerchantId: o.ext_merchant, externalLocationId: o.ext_location,
    accessToken: await deps.posToken(o.secret_ref, o.provider),
  };
  const now = deps.clock.now();
  if (o.pos_status === "UNKNOWN") {
    const found = await adapter.lookupOrder(conn, row.effectKey);
    if (!found) return fail(deps, orderId, o, "NOT_FOUND_AFTER_TIMEOUT");
    if (!found.paidExternally) return { kind: "RETRY", error: "created but not completed; resubmitting with the same key" };
    await inSystemTx(deps.pool, (tx) => setPos(tx, orderId, "UNKNOWN", "SUBMITTED", now, { external_order_id: found.externalOrderId }));
    return { kind: "DONE" };
  }
  if (!maySubmitToPos(o.pos_status)) return { kind: "DONE" };
  const dto = await buildDto(deps.pool, orderId, o);
  if (!dto) return fail(deps, orderId, o, "UNMAPPED_ITEMS");
  try {
    const result = await adapter.submitOrder(conn, dto, row.effectKey);
    await inSystemTx(deps.pool, (tx) => setPos(tx, orderId, "PENDING", "SUBMITTED", now, { external_order_id: result.externalOrderId }));
    return { kind: "DONE" };
  } catch (thrown) {
    const error = posError(thrown);
    if (!error) throw thrown;
    deps.logger.warn("pos.submit_failed", { kind: error.kind, unknown: error.outcomeUnknown });
    if (error.outcomeUnknown) {
      await inSystemTx(deps.pool, (tx) => setPos(tx, orderId, "PENDING", "UNKNOWN", now));
      return { kind: "RETRY", error: "outcome unknown; will look up" };
    }
    if (error.retryable) return { kind: "RETRY", error: error.kind };
    return fail(deps, orderId, o, error.kind);
  }
}
