// The restaurant's permission at Square is over (EC-104, POS-007): the link ends, the keys are erased, the store pauses and
// its owners get an email. Open orders stay on the tablet. And asking Square whether a permission still works.

import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditPos, dropSecret, lockConnection, noteOf, pauseForPos, type ConnectionRow } from "./connectionRows.ts";
import { posError, type PosDeps } from "./posDeps.ts";

export type AccessAnswer = "WORKS" | "REFUSED" | "UNSURE";

/** Read-only at the provider. UNSURE = no answer; nothing may be concluded from it. */
export async function askAccess(deps: PosDeps, c: ConnectionRow): Promise<AccessAnswer> {
  const adapter = deps.posAdapter(c.provider);
  if (!adapter) return "UNSURE";
  const token = await deps.posToken(c.credentials_secret_ref, c.provider, c.store_id);
  if (token === null) return "REFUSED";
  try {
    await adapter.listLocations(token);
    return "WORKS";
  } catch (thrown) {
    const e = posError(thrown);
    if (!e) throw thrown;
    return e.kind === "UNAUTHORIZED" ? "REFUSED" : "UNSURE";
  }
}

/** `credentialsRef`: the keys that were refused. A link that was made anew meanwhile has other keys and is left alone. */
export async function endAccess(deps: Pick<PosDeps, "pool" | "clock" | "logger">, connectionId: string, credentialsRef: string): Promise<boolean> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const c = await lockConnection(tx, connectionId);
    if (!c || c.status === "REVOKED" || c.credentials_secret_ref !== credentialsRef) return false;
    const wanted = noteOf(c.last_error).disconnecting === true; // the owner already chose the tablet: nothing to pause or tell
    await tx.query("UPDATE pos_connections SET status = 'REVOKED', last_error = NULL WHERE id = $1", [c.id]);
    await dropSecret(tx, c.credentials_secret_ref, now);
    await auditPos(tx, { action: "pos.access_ended", storeId: c.store_id, userId: null, connectionId: c.id, after: { provider: c.provider }, now });
    if (wanted || c.status === "PENDING") return true;
    await pauseForPos(tx, c.store_id, "POS_DISCONNECTED");
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.store_id, effectKey: `pos-ended:${c.credentials_secret_ref}`, availableAt: now, payload: { store_id: c.store_id, template: "pos.disconnected", channel: "EMAIL" } });
    deps.logger.warn("pos.access_ended", { connection_id: c.id, provider: c.provider });
    return true;
  });
}

