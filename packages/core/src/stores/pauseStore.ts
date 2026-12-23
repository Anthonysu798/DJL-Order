// Pause (08 §5): 15/30/60 min (STAFF+), rest of day or until manual resume (MANAGER+, 08 §2). Search hides paused stores.
import { AppError, type StoreView } from "@maple/contracts";
import { endOfServiceDay, transitionStore } from "@maple/domain";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "./getStore.ts";
import { lockStoreView, readStoreView } from "./storeView.ts";

/** Pauses the restaurant itself may end. POS, payments and DJL Order (ADMIN) pauses are lifted by whoever fixed the cause. */
export const MERCHANT_RESUMABLE: ReadonlySet<string> = new Set(["MANUAL", "MISSED_ORDERS"]);

export interface PauseInput { readonly minutes: 15 | 30 | 60 | null; readonly untilResume: boolean }

export async function pauseStore(deps: StoreDeps, actor: MerchantActor, storeId: string, input: PauseInput): Promise<StoreView> {
  const role = requireRole(actor, storeId, input.untilResume || input.minutes === null ? "MANAGER" : "STAFF");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const store = await lockStoreView(tx, storeId, now);
    if (store.status !== "LIVE" && store.status !== "PAUSED") throw new AppError("INVALID_TRANSITION", "Only a live store can be paused");
    // A payments, POS or DJL Order pause must not be swapped for a short manual one that then ends by itself.
    if (store.status === "PAUSED" && store.pause && !MERCHANT_RESUMABLE.has(store.pause.reason)) {
      throw new AppError("INVALID_TRANSITION", "This store is already paused until the problem is fixed");
    }
    // Replacing a pause without an end by a short one would reopen the store by itself: the same as resuming it (08 §2).
    if (role === "STAFF" && store.status === "PAUSED" && store.pause?.until === null) throw new AppError("ROLE_NOT_ALLOWED", "Ask a manager to change this pause");
    // 08 §2 lets STAFF pause briefly; the state machine's pause edge is a manager action, so the role check above stands in.
    if (store.status === "LIVE") transitionStore({ from: "LIVE", to: "PAUSED", actor: role === "OWNER" ? "OWNER" : "MANAGER" });
    const until = input.untilResume ? null
      : input.minutes === null ? endOfServiceDay(now, store.timezone)
      : new Date(now.getTime() + input.minutes * 60_000);
    await tx.query(
      "UPDATE stores SET status = 'PAUSED', pause_reason = 'MANUAL', paused_until = $2, version = version + 1 WHERE id = $1", [storeId, until]);
    return readStoreView(tx, storeId, now);
  });
}
