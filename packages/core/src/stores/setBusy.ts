// Busy mode (08 §5): +10/+20/+30 min on ready times, auto-clears after 60 min. 0 clears it. STAFF+.
import type { StoreView } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "./getStore.ts";
import { readStoreView } from "./storeView.ts";

export const BUSY_DURATION_MS = 60 * 60_000;

export async function setBusy(deps: StoreDeps, actor: MerchantActor, storeId: string, extraMinutes: 0 | 10 | 20 | 30): Promise<StoreView> {
  requireRole(actor, storeId, "STAFF");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    await readStoreView(tx, storeId, now); // 404 before writing
    const until = extraMinutes === 0 ? null : new Date(now.getTime() + BUSY_DURATION_MS);
    await tx.query("UPDATE stores SET busy_extra_minutes = $2, busy_until = $3, version = version + 1 WHERE id = $1", [storeId, extraMinutes, until]);
    return readStoreView(tx, storeId, now);
  });
}
