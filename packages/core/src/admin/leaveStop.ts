// Takes a store out of a food-safety suspension (09 §2): back to LIVE, or to the pause it had before the stop with that
// pause's own reason and end. Callers hold the store, and have checked that no stop is open and the checklist is green.
import { transitionStore, type LiveFacts } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { beforeStop } from "../safety/index.ts";
import type { AdminStoreDbRow } from "./storeQueue.ts";

export async function leaveStop(tx: PoolClient, s: AdminStoreDbRow, facts: LiveFacts, now: Date): Promise<"LIVE" | "PAUSED"> {
  const before = await beforeStop(tx, s.id);
  transitionStore({ from: s.status, to: before.status, actor: "ADMIN", liveFacts: facts });
  const pause = before.status === "PAUSED" ? before : { pauseReason: null, pausedUntil: null };
  await tx.query("UPDATE stores SET status = $2, pause_reason = $3, paused_until = $4, version = version + 1 WHERE id = $1", [s.id, before.status, pause.pauseReason, pause.pausedUntil]);
  const template = before.status === "PAUSED" ? "store.stop_lifted_paused" : "store.live";
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: s.id, effectKey: `${template}:${s.id}:${s.version + 1}`, availableAt: now, payload: { template, store_id: s.id, channel: "EMAIL" } });
  return before.status;
}
