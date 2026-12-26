// pos.submit {order_id} (02 §10, W4.4): after acceptance, send the ticket to the store's POS with the effect key
// `pos:{order}`. An unknown outcome (timeout after send) becomes UNKNOWN and is resolved by lookupOrder; a ticket is never
// sent under another key (no duplicate kitchen tickets). Only the first name reaches the POS. Whatever happens here, the
// order stays on the tablet; when the ticket doesn't arrive, the restaurant is told to make it from there.
import type { PosAdapter, PosConnectionRef } from "@maple/adapters";
import { maySubmitToPos, type PosStatus } from "@maple/domain";
import { capabilityEnabled } from "../access/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { buildTicket } from "./buildTicket.ts";
import { degradeAfterFailures } from "./degraded.ts";
import { posError, type PosDeps } from "./posDeps.ts";
import { isOff, moveTicket, ticketFailed, TILL_COLUMNS, type TillRow } from "./ticketState.ts";

export interface TicketOrder extends TillRow {
  store_id: string; province: string; city: string; fulfillment_status: string; payment_status: string; fulfillment_type: "PICKUP" | "DELIVERY"; pos_status: PosStatus; short_code: string;
  pickup_name: string; promised_ready_at: Date | null; subtotal_cents: string; food_tax_cents: string; prep_time_minutes: number; placed_at: Date; accepted_at: Date | null; cutlery: boolean; has_notes: boolean;
}

const LIVE = new Set(["ACCEPTED", "PREPARING", "READY"]);
/** The outbox gives up after 8; before that the restaurant must hear it. */
const LAST_TRY = 7;
/** "Not there" right after a timeout may only mean the till is slow to show it. */
const RESEND_AFTER_LOOKUPS = 4;

async function fail(deps: PosDeps, orderId: string, o: TicketOrder, reason: string, facts: Record<string, unknown> = {}): Promise<Outcome> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    if (await ticketFailed(tx, { orderId, storeId: o.store_id, from: o.pos_status }, reason, now, facts)) await degradeAfterFailures(tx, { connectionId: o.conn_id, storeId: o.store_id, reason, now });
  });
  return { kind: "DONE" };
}

interface Attempt { readonly deps: PosDeps; readonly row: OutboxRow; readonly orderId: string; readonly o: TicketOrder; readonly adapter: PosAdapter; readonly conn: PosConnectionRef }

const submitted = async (a: Attempt, externalOrderId: string): Promise<Outcome> => {
  await inSystemTx(a.deps.pool, (tx) => moveTicket(tx, a.orderId, a.o.pos_status, "SUBMITTED", a.deps.clock.now(), { external_order_id: externalOrderId }));
  return { kind: "DONE" };
};

/** Same key as the first time: the till answers with the ticket it already has, or makes the one it never got. */
async function send(a: Attempt): Promise<Outcome> {
  const { deps, orderId, o } = a;
  const ticket = await buildTicket(deps.pool, orderId, o, a.adapter);
  if (!ticket) return fail(deps, orderId, o, "UNMAPPED_ITEMS");
  if (o.pos_status === "PENDING" && a.adapter.capabilities().has("VALIDATE_ORDER")) {
    const price = await a.adapter.validateOrder(a.conn, ticket); // 02 §10.3: the customer's price stands, the ticket doesn't go
    if (!price.matches) return fail(deps, orderId, o, "PRICE_MISMATCH", { ours_cents: ticket.foodSubtotalCents, pos_cents: price.posSubtotalCents });
  }
  return submitted(a, (await a.adapter.submitOrder(a.conn, ticket, a.row.effectKey)).externalOrderId);
}

async function resolveUnknown(a: Attempt): Promise<Outcome> {
  const { deps, row, o } = a;
  if (!a.adapter.capabilities().has("LOOKUP_ORDER")) {
    // Nobody to ask: news from the till would have moved the order on by now (tillNews.ts). The same request with the same
    // id is safe to repeat, because the till drops it when it already has it.
    if (row.attempts >= RESEND_AFTER_LOOKUPS) return send(a);
    return { kind: "RETRY", error: "waiting for news from the till" };
  }
  const found = await a.adapter.lookupOrder(a.conn, row.effectKey, o.accepted_at ? { createdAfter: o.accepted_at } : undefined);
  if (found?.paidExternally) return submitted(a, found.externalOrderId);
  // Created but not marked paid: the kitchen can't see it yet, and only the same request finishes it.
  if (found || row.attempts === RESEND_AFTER_LOOKUPS) return send(a);
  return row.attempts >= LAST_TRY ? fail(deps, a.orderId, o, "NOT_FOUND_AFTER_TIMEOUT") : { kind: "RETRY", error: "not at the till yet; will look again" };
}

async function onError(a: Attempt, thrown: unknown): Promise<Outcome> {
  const { deps, orderId, o, row } = a;
  const error = posError(thrown);
  if (!error) throw thrown;
  deps.logger.warn("pos.submit_failed", { kind: error.kind, unknown: error.outcomeUnknown, codes: error.codes.join(",") });
  // The key was used with other details (the ready time moved): the first request did arrive, so it is there to be found.
  const arrived = error.codes.includes("IDEMPOTENCY_KEY_REUSED");
  if ((error.outcomeUnknown || arrived) && o.pos_status === "PENDING") {
    await inSystemTx(deps.pool, (tx) => moveTicket(tx, orderId, "PENDING", "UNKNOWN", deps.clock.now()));
    return { kind: "RETRY", error: "outcome unknown; will look up" };
  }
  if ((error.retryable || error.outcomeUnknown || arrived) && row.attempts < LAST_TRY) return { kind: "RETRY", error: error.kind };
  return fail(deps, orderId, o, error.kind);
}

export async function submitToPos(deps: PosDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const { rows } = await deps.pool.query<TicketOrder>(
    `SELECT o.store_id, s.province, s.city, o.fulfillment_status, o.payment_status, o.fulfillment_type, o.pos_status, o.short_code, o.customer_name_for_pickup AS pickup_name,
       o.promised_ready_at, o.placed_at, o.accepted_at, o.subtotal_cents, s.prep_time_minutes, o.cutlery, ${TILL_COLUMNS},
       -- The dishes' part of the tax. Removing dishes changes only that part, so the quote's tax on our fee and the courier still tells it.
       o.tax_cents - q.tax_cents + (SELECT COALESCE(sum(i.line_tax_cents), 0) FROM order_items i WHERE i.order_id = o.id) AS food_tax_cents,
       (COALESCE(trim(o.kitchen_notes), '') <> '' OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND COALESCE(trim(i.special_instructions), '') <> '')) AS has_notes
     FROM orders o JOIN stores s ON s.id = o.store_id JOIN quotes q ON q.id = o.quote_id JOIN pos_connections c ON c.id = o.pos_connection_id AND c.store_id = o.store_id WHERE o.id = $1`, [orderId]);
  const o = rows[0];
  if (!o) return { kind: "DEAD", error: "order has no POS connection" };
  if (!LIVE.has(o.fulfillment_status) || isOff(o) || (o.pos_status !== "UNKNOWN" && !maySubmitToPos(o.pos_status))) return { kind: "DONE" };
  const adapter = deps.posAdapter(o.provider);
  if (!adapter || o.conn_status === "REVOKED") return fail(deps, orderId, o, "POS_NOT_AVAILABLE");
  if (o.provider !== "MOCK" && !await capabilityEnabled(deps.pool, `pos.${o.provider.toLowerCase()}`, { storeId: o.store_id, province: o.province, city: o.city })) return fail(deps, orderId, o, "SWITCHED_OFF");
  const accessToken = await deps.posToken(o.secret_ref, o.provider, o.store_id).catch(() => { deps.logger.error("pos.keys_unreadable", { connection_id: o.conn_id }); return null; });
  if (accessToken === null) return fail(deps, orderId, o, "POS_NOT_AVAILABLE");
  const conn: PosConnectionRef = { id: o.conn_id, provider: o.provider, externalMerchantId: o.ext_merchant, externalLocationId: o.ext_location, accessToken };
  const attempt: Attempt = { deps, row, orderId, o, adapter, conn };
  try {
    return o.pos_status === "UNKNOWN" ? await resolveUnknown(attempt) : await send(attempt);
  } catch (thrown) {
    return onError(attempt, thrown);
  }
}
