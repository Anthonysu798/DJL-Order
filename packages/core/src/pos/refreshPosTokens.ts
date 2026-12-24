// Renews what the restaurant allowed (specs/02 §10.3): 7 days before it runs out, from the worker. With PKCE a refresh token
// works once, so: one worker at a time, the answer is written down before anything else, and a refusal while the present
// token still works only asks the owner to connect again. The store pauses when Square really stops answering us.
import { enqueueEffect } from "../outbox/index.ts";
import { rotateCredentials } from "../credentials/index.ts";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { CONNECTION_COLUMNS, lockConnection, noteOf, setNote, type ConnectionRow } from "./connectionRows.ts";
import { withPosLock } from "./duePosSyncs.ts";
import { openPosSecret, posError, type PosWorkDeps } from "./posDeps.ts";

const RENEW_DAYS = 7;
const WRITE_TRIES = 3;

async function askOwner(deps: PosWorkDeps, c: ConnectionRow): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const l = await lockConnection(tx, c.id);
    if (!l || l.status === "REVOKED" || l.credentials_secret_ref !== c.credentials_secret_ref || noteOf(l.last_error).reconnect) return;
    await setNote(tx, c.id, { reconnect: true });
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.store_id, effectKey: `pos-reconnect:${c.credentials_secret_ref}`, availableAt: now, payload: { store_id: c.store_id, template: "pos.reconnect", channel: "EMAIL" } });
  });
}

async function renew(deps: PosWorkDeps, key: Uint8Array, c: ConnectionRow): Promise<boolean> {
  const oauth = deps.posOAuth(c.provider);
  const secret = await openPosSecret(deps.pool, key, c.credentials_secret_ref, c.store_id, c.provider);
  if (!oauth || !secret) return false;
  let next;
  try { next = await oauth.refresh(secret.refreshToken); } catch (thrown) {
    const e = posError(thrown);
    if (!e) throw thrown;
    deps.logger.warn("pos.renew_failed", { connection_id: c.id, kind: e.kind, unknown: e.outcomeUnknown });
    if (!e.retryable) await askOwner(deps, c);
    return false; // no answer: the next run asks again with the same token, and hears "refused" if it was used
  }
  const kept = { access_token: next.accessToken, refresh_token: next.refreshToken };
  for (let i = 1; ; i++) {
    try {
      return await inSystemTx(deps.pool, async (tx) => {
        const ok = await rotateCredentials(tx, key, c.credentials_secret_ref, kept, next.expiresAt, deps.clock.now());
        if (ok) await setNote(tx, c.id, { reconnect: null });
        return ok;
      });
    } catch (error) {
      if (i >= WRITE_TRIES) { deps.logger.error("pos.renewed_token_lost", { connection_id: c.id }); throw error; }
    }
  }
}

export async function refreshPosTokens(deps: PosWorkDeps): Promise<SweepReport> {
  const key = deps.credentialsKey;
  const report = { checked: 0, changed: 0, failed: 0 };
  if (!key) return report;
  const { rows } = await deps.pool.query<ConnectionRow>(
    `SELECT ${CONNECTION_COLUMNS} FROM pos_connections c JOIN provider_credentials p ON p.id::text = c.credentials_secret_ref AND p.revoked_at IS NULL
     WHERE c.status IN ('ACTIVE','DEGRADED') AND p.expires_at < $1::timestamptz + make_interval(days => ${RENEW_DAYS}) ORDER BY p.expires_at LIMIT 50`, [deps.clock.now()]);
  report.checked = rows.length;
  for (const c of rows) {
    if (noteOf(c.last_error).reconnect || noteOf(c.last_error).disconnecting) continue;
    const ok = await withPosLock(deps.pool, `tokens:${c.credentials_secret_ref}`, () => renew(deps, key, c));
    if (ok) report.changed++; else report.failed++;
  }
  return report;
}
