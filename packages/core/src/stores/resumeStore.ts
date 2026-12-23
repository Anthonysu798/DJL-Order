// Resume (08 §5). Any timed pause, the 30 minutes after missed orders included, can be ended by STAFF+; one without an
// end needs MANAGER+ (08 §2).
// POS and payments pauses are lifted by the system when the cause is fixed, never by this button.
import { AppError, type StoreView } from "@maple/contracts";
import { transitionStore } from "@maple/domain";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "./getStore.ts";
import { lockStoreView, readStoreView } from "./storeView.ts";
import { MERCHANT_RESUMABLE } from "./pauseStore.ts";

export async function resumeStore(deps: StoreDeps, actor: MerchantActor, storeId: string): Promise<StoreView> {
  const role = requireRole(actor, storeId, "STAFF");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const store = await lockStoreView(tx, storeId, now);
    if (store.status !== "PAUSED" || !store.pause) return store;
    if (!MERCHANT_RESUMABLE.has(store.pause.reason)) throw new AppError("INVALID_TRANSITION", "This pause is lifted automatically when the problem is fixed");
    if (store.pause.until === null && role === "STAFF") throw new AppError("ROLE_NOT_ALLOWED", "Ask a manager to resume this store");
    transitionStore({ from: "PAUSED", to: "LIVE", actor: role === "OWNER" ? "OWNER" : "MANAGER" });
    await tx.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1", [storeId]);
    return readStoreView(tx, storeId, now);
  });
}
