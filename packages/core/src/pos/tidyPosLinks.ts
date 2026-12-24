// Upkeep of links: finishing "back to the tablet" once no open order needs the till (EC-262), forgetting a connection
// nobody finished, and asking Square whether a permission still works when it said no, or when its event never came.
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { auditPos, CONNECTION_COLUMNS, dropSecret, lockConnection, noteOf, setNote, type ConnectionRow } from "./connectionRows.ts";
import { askAccess, endAccess } from "./endAccess.ts";
import { openPosSecret, posError, type PosWorkDeps } from "./posDeps.ts";

/** At Square this is one visit; at Deliverect somebody may have to order a plan or wait for their help first. */
const UNFINISHED_HOURS = "CASE WHEN c.provider = 'DELIVERECT' THEN 336 ELSE 24 END";
/** Orders that may still send a ticket, are being looked for, or are being taken back, on this link. */
const WAITING = `EXISTS (SELECT 1 FROM orders o WHERE o.pos_connection_id = c.id AND (o.fulfillment_status = 'PLACED' OR (o.pos_status IN ('PENDING','UNKNOWN') AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY') AND o.payment_status NOT IN ('CAPTURE_FAILED','VOIDED'))
  OR EXISTS (SELECT 1 FROM outbox b WHERE b.aggregate_id = o.id AND b.topic = 'pos.cancel' AND b.status IN ('PENDING','IN_FLIGHT','UNKNOWN'))))`;

/** false = Square didn't answer; the keys stay sealed and the next run asks again. */
async function endAtProvider(deps: PosWorkDeps, c: ConnectionRow): Promise<boolean> {
  const oauth = deps.posOAuth(c.provider);
  const secret = deps.credentialsKey && await openPosSecret(deps.pool, deps.credentialsKey, c.credentials_secret_ref, c.store_id, c.provider);
  if (!oauth || !secret) return true;
  // One seller can run several restaurants with us: the whole permission ends only with the last of them.
  const others = await deps.pool.query("SELECT 1 FROM pos_connections WHERE provider = $1 AND external_merchant_id = $2 AND id <> $3 AND status <> 'REVOKED' LIMIT 1", [c.provider, c.external_merchant_id, c.id]);
  try { await oauth.revoke(secret.accessToken, others.rowCount === 0); } catch (thrown) {
    const e = posError(thrown);
    if (!e) throw thrown;
    return !e.retryable; // refused: there is nothing left to end
  }
  return true;
}

export async function finishDisconnects(deps: PosWorkDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<ConnectionRow>(
    `SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.status <> 'REVOKED' AND NOT ${WAITING}
       AND (COALESCE((c.last_error::jsonb ->> 'disconnecting')::boolean, false) OR (c.status = 'PENDING' AND c.created_at < $1::timestamptz - make_interval(hours => ${UNFINISHED_HOURS})))
     ORDER BY c.id LIMIT 50`, [now]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const c of rows) {
    if (!await endAtProvider(deps, c)) { report.failed++; continue; }
    await inSystemTx(deps.pool, async (tx) => {
      const l = await lockConnection(tx, c.id);
      if (!l || l.status === "REVOKED" || l.credentials_secret_ref !== c.credentials_secret_ref) return;
      await tx.query("UPDATE pos_connections SET status = 'REVOKED', last_error = NULL WHERE id = $1", [c.id]);
      await dropSecret(tx, c.credentials_secret_ref, now);
      await auditPos(tx, { action: "pos.disconnected", storeId: c.store_id, userId: null, connectionId: c.id, after: { provider: c.provider }, now });
      report.changed++;
    });
  }
  return report;
}

/** `all`: every link (an event can be lost). Otherwise only those that were refused once. Two refusals in a row end it. */
export async function checkPosAccess(deps: PosWorkDeps, all: boolean): Promise<SweepReport> {
  const { rows } = await deps.pool.query<ConnectionRow>(
    `SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.status IN ('ACTIVE','DEGRADED') AND ($1 OR (c.last_error::jsonb ->> 'refused')::boolean) ORDER BY c.id LIMIT 500`, [all]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const c of rows) {
    const answer = await askAccess(deps, c);
    const refusedBefore = noteOf(c.last_error).refused === true;
    if (answer === "UNSURE") report.failed++;
    else if (answer === "REFUSED" && refusedBefore) { if (await endAccess(deps, c.id, c.credentials_secret_ref)) report.changed++; }
    else if (refusedBefore !== (answer === "REFUSED")) await setNote(deps.pool, c.id, { refused: answer === "REFUSED" ? true : null });
  }
  return report;
}
