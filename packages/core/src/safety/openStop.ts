// Starting a food-safety stop (09 §2, EC-165, EC-243, EC-244): one incident, the store leaves DJL Order, and the orders
// nobody has cooked yet are released by the worker. A second incident on a stopped store is allowed: each is lifted alone.
import { AppError } from "@maple/contracts";
import { DomainError, transitionStore, type StoreActor, type StoreStatus } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { beforeStop, recordBefore, type BeforeStop } from "./beforeStop.ts";

export interface OpenStop {
  readonly storeId: string; readonly openedKind: "RESTAURANT" | "STAFF"; readonly actor: StoreActor; readonly userId: string;
  readonly note: string; readonly ordersSince: Date; readonly now: Date;
}

/** Ordering food this long ago is no longer something a stop can help with; it also catches a mistyped year. */
const LOOK_BACK_MS = 60 * 86_400_000;
/** The moment `hours_back` means, on our clock: a tablet's own clock can be hours off. */
export const sinceHours = (hoursBack: number, now: Date): Date => new Date(now.getTime() - hoursBack * 3_600_000);
/** The console shows all open stops of a store; more than this is somebody pressing a button. */
const MAX_OPEN = 20;

function checkSince(s: OpenStop): void {
  if (s.ordersSince > s.now || s.now.getTime() - s.ordersSince.getTime() > LOOK_BACK_MS) {
    throw new AppError("VALIDATION_FAILED", "Choose a time in the last 60 days", { fields: [{ path: "hours_back", code: "out_of_range" }] });
  }
}

interface StoreRow { status: StoreStatus; name: string; pause_reason: string | null; paused_until: Date | null }

/** A store that is stopped already keeps what its first stop wrote down. */
async function rememberBefore(tx: PoolClient, storeId: string, store: StoreRow): Promise<BeforeStop> {
  if (store.status === "PAUSED") return { status: "PAUSED", pauseReason: store.pause_reason ?? "MANUAL", pausedUntil: store.paused_until };
  return store.status === "SUSPENDED" && store.pause_reason === "FOOD_SAFETY" ? beforeStop(tx, storeId) : { status: "LIVE" };
}

/** Takes the store row for itself, so a payment being authorized is either before this stop or refused by it. */
export async function openStop(tx: PoolClient, s: OpenStop): Promise<string> {
  checkSince(s);
  const { rows } = await tx.query<StoreRow>("SELECT status, name, pause_reason, paused_until FROM stores WHERE id = $1 FOR UPDATE", [s.storeId]);
  const store = rows[0];
  if (!store) throw new AppError("NOT_FOUND", "Store not found");
  const open = (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM safety_incidents WHERE store_id = $1 AND closed_at IS NULL", [s.storeId])).rows[0]?.n ?? 0;
  if (open >= MAX_OPEN) throw new AppError("RATE_LIMITED", "This store already has many open stops. Close some first.", { reason: "STOPS_OPEN" });
  const before = await rememberBefore(tx, s.storeId, store);
  if (store.status !== "SUSPENDED") {
    try {
      transitionStore({ from: store.status, to: "SUSPENDED", actor: s.actor });
    } catch (error) {
      if (error instanceof DomainError) throw new AppError("INVALID_TRANSITION", error.message, { ...error.details });
      throw error;
    }
    await tx.query("UPDATE stores SET status = 'SUSPENDED', pause_reason = 'FOOD_SAFETY', paused_until = NULL, version = version + 1 WHERE id = $1", [s.storeId]);
  } // Suspended for something else: that reason stays, so lifting this stop alone never puts the store back.
  const id = uuidv7(s.now.getTime());
  await tx.query(
    `INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at, store_before) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, s.storeId, s.openedKind, s.userId, s.note, s.ordersSince, s.now, before.status]);
  await recordBefore(tx, { incidentId: id, storeId: s.storeId, by: s.userId, byKind: s.openedKind, before, note: s.note, now: s.now });
  await enqueueEffect(tx, { topic: "store.stop_orders", aggregateId: s.storeId, effectKey: `stop-orders:${id}`, payload: { store_id: s.storeId, incident_id: id }, availableAt: s.now });
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: s.storeId, effectKey: `store.suspended_food_safety:${id}`, availableAt: s.now,
    payload: { template: "store.suspended_food_safety", store_id: s.storeId, channel: "EMAIL" } });
  if (s.openedKind === "RESTAURANT") {
    await enqueueEffect(tx, { topic: "admin.alert", aggregateId: s.storeId, effectKey: `safety-stop:${id}`, availableAt: s.now, payload: { template: "admin.food_safety", key: s.storeId, scope: store.name } });
  }
  return id;
}
