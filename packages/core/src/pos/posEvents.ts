// Events from the tills (specs/02 §10.3, §10.5). The api keeps who, what and when (recordPosWebhook.ts); this job reads them.
// Square is asked before anything changes (04 §5 step 4). Deliverect can't be asked, so its signed message counts, and only
// for an order that went out through the same link. A menu change needs no work here: duePosSyncs.ts sees the event.
import type { PosOrderStatus, PosTicketStep } from "@maple/adapters";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { CONNECTION_COLUMNS, noteOf, toRef, type ConnectionRow } from "./connectionRows.ts";
import { askAccess, endAccess } from "./endAccess.ts";
import { TRIES, TRY_DUE, tryLater } from "./eventTries.ts";
import { posError, type PosDeps } from "./posDeps.ts";
import { forgetOlderMenus, MENU_EVENT, SOLD_OUT_EVENT } from "./pushedMenu.ts";
import { applySoldOut, type SoldOutNews } from "./soldOutAtTill.ts";
import { ticketKey } from "./ticketState.ts";
import { ticketNews } from "./tillNews.ts";

interface EventRow { readonly id: string; readonly provider: string; readonly tries: number; readonly account: string | null; readonly type: string; readonly object_id: string | null; readonly step: string | null; readonly sold_out: unknown }

const LINKS = `SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.provider = 'SQUARE' AND c.external_merchant_id = $1 AND c.status <> 'REVOKED' ORDER BY c.created_at`;

/** "The seller ended your access": true only when Square refuses the keys we hold now. Sellers with several stores end all. */
async function accessEvent(deps: PosDeps, account: string): Promise<boolean> {
  for (const c of (await deps.pool.query<ConnectionRow>(LINKS, [account])).rows) {
    const answer = await askAccess(deps, c);
    if (answer === "UNSURE") return false;
    if (answer === "REFUSED") await endAccess(deps, c.id, c.credentials_secret_ref);
  }
  return true;
}

/** SEC-040: an event for a seller nobody here ever linked is kept with its reason, not filed as handled. */
const UNKNOWN_SELLER = "UNKNOWN_ACCOUNT";
async function unknownSeller(deps: PosDeps, e: EventRow): Promise<boolean> {
  if (e.provider !== "square") return false;
  return !e.account || !(await deps.pool.query("SELECT 1 FROM pos_connections WHERE provider = 'SQUARE' AND external_merchant_id = $1 LIMIT 1", [e.account])).rowCount;
}

/** What Square's answer says about the ticket: the kitchen knows it, it is ready, or somebody took it off their screen. */
const stepOf = (t: PosOrderStatus): PosTicketStep =>
  t.state === "CANCELED" || t.fulfillmentState === "CANCELED" || t.fulfillmentState === "FAILED" ? "CANCELED"
    : t.fulfillmentState === "PREPARED" || t.fulfillmentState === "COMPLETED" ? "READY" : "CONFIRMED";

/** The kitchen moved a ticket on at its own screen. */
async function ticketEvent(deps: PosDeps, account: string, externalOrderId: string): Promise<boolean> {
  // Square tells us about every order of the restaurant: only one of ours that is still being made is worth a read.
  const { rows } = await deps.pool.query<ConnectionRow & { order_id: string }>(
    `SELECT ${CONNECTION_COLUMNS}, o.id AS order_id FROM pos_connections c JOIN orders o ON o.pos_connection_id = c.id AND o.fulfillment_status IN ('ACCEPTED','PREPARING')
       JOIN order_events e ON e.order_id = o.id AND e.type = 'pos.submitted'
     WHERE c.provider = 'SQUARE' AND c.external_merchant_id = $1 AND c.status <> 'REVOKED' AND e.data->>'external_order_id' = $2 LIMIT 1`, [account, externalOrderId]);
  const c = rows[0];
  const adapter = c && deps.posAdapter(c.provider);
  const token = c && await deps.posToken(c.credentials_secret_ref, c.provider, c.store_id);
  if (!c || !adapter || !token) return true; // not an order of ours
  const read = await adapter.readOrder(toRef(c, token), externalOrderId);
  if (!read || read.effectKey !== ticketKey(c.order_id)) return true;
  return ticketNews(deps, c.order_id, stepOf(read));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STEPS: ReadonlySet<string> = new Set<PosTicketStep>(["RECEIVED", "HELD", "CONFIRMED", "READY", "CANCELED", "FAILED", "CANCEL_REFUSED"]);

/** Deliverect names our own order id. It must be an order sent through exactly the link the message is about. */
async function deliverectStatus(deps: PosDeps, linkId: string, orderId: string, step: unknown): Promise<boolean> {
  if (!UUID.test(orderId) || typeof step !== "string" || !STEPS.has(step)) return true;
  const ours = await deps.pool.query("SELECT 1 FROM orders o JOIN pos_connections c ON c.id = o.pos_connection_id WHERE o.id = $1 AND c.provider = 'DELIVERECT' AND c.external_location_id = $2", [orderId, linkId]);
  return ours.rowCount ? ticketNews(deps, orderId, step as PosTicketStep) : true;
}

async function deliverectSoldOut(deps: PosDeps, linkId: string, news: unknown): Promise<boolean> {
  const adapter = deps.posAdapter("DELIVERECT");
  const parsed = news as Partial<SoldOutNews> | null; // written by our own api from a checked message (posWebhooks.ts)
  if (!adapter || !Array.isArray(parsed?.changes)) return true;
  await inSystemTx(deps.pool, async (tx) => {
    const c = (await tx.query<ConnectionRow>(`SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.provider = 'DELIVERECT' AND c.external_location_id = $1 AND c.status IN ('ACTIVE','DEGRADED')`, [linkId])).rows[0];
    if (c && !noteOf(c.last_error).disconnecting) await applySoldOut(tx, adapter, c, { changes: parsed.changes ?? [], all: parsed.all ?? null }, deps.clock.now());
  });
  return true;
}

async function handle(deps: PosDeps, e: EventRow): Promise<boolean> {
  if (!e.account) return true;
  switch (e.type) {
    case "oauth.authorization.revoked": return accessEvent(deps, e.account);
    case "order.fulfillment.updated": case "order.updated": return e.object_id ? ticketEvent(deps, e.account, e.object_id) : true;
    case "deliverect.status": return deliverectStatus(deps, e.account, e.object_id ?? "", e.step);
    case SOLD_OUT_EVENT: return deliverectSoldOut(deps, e.account, e.sold_out);
    case MENU_EVENT: await forgetOlderMenus(deps.pool, e.account, e.id); return true; // read by duePosSyncs.ts
    default: return true;
  }
}

export async function processPosEvents(deps: PosDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<EventRow>(
    `SELECT id::text, provider, ${TRIES} AS tries, account_ref AS account, payload->>'type' AS type, payload->>'object_id' AS object_id, payload->>'step' AS step, payload->'sold_out' AS sold_out FROM inbound_webhooks
     WHERE provider IN ('square','deliverect') AND processed_at IS NULL AND received_at > $1::timestamptz - interval '1 day' AND ${TRY_DUE} ORDER BY tries, id LIMIT 50`, [now]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const e of rows) {
    let done: boolean;
    let why = "NO_ANSWER";
    try { done = await handle(deps, e); } catch (thrown) {
      const p = posError(thrown);
      if (!p) deps.logger.error("pos.event_failed", { event_type: e.type, err: thrown });
      why = p?.kind ?? "ERROR";
      done = p !== null && !p.retryable; // a refused read is final; no answer is asked again
    }
    if (!done) {
      report.failed++;
      if (await tryLater(deps.pool, e, why, now)) deps.logger.error("pos.event_given_up", { event_type: e.type, webhook_id: e.id, reason: why });
      continue;
    }
    const reason = await unknownSeller(deps, e) ? UNKNOWN_SELLER : null;
    if (reason) deps.logger.warn("pos.event_unknown_account", { event_type: e.type, webhook_id: e.id });
    await deps.pool.query("UPDATE inbound_webhooks SET processed_at = $2, process_error = COALESCE($3, process_error) WHERE id = $1", [e.id, now, reason]);
    report.changed++;
  }
  return report;
}
