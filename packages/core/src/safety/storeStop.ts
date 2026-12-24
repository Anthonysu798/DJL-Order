// The restaurant's own red button (08 §5, EC-243): a manager stops the store because the food may not be safe. Only DJL
// Order's staff can lift it. Runs on the app_system pool: a restaurant can't write stops itself (0053), so who may do it is
// decided here.
import { AppError, type StartStopBody, type StoreStop } from "@maple/contracts";
import { screenMerchantText } from "@maple/domain";
import type { PoolClient } from "pg";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { inSystemTx, type SystemPaymentsDeps } from "../payments/index.ts";
import { openStop, sinceHours } from "./openStop.ts";

type StopDeps = Pick<SystemPaymentsDeps, "pool" | "clock">;

async function view(tx: PoolClient, storeId: string): Promise<StoreStop> {
  const { rows } = await tx.query<{ since: Date | null }>("SELECT min(opened_at) AS since FROM safety_incidents WHERE store_id = $1 AND closed_at IS NULL", [storeId]);
  const since = rows[0]?.since ?? null;
  return { stopped: since !== null, since: since?.toISOString() ?? null };
}

export async function getStoreStop(deps: StopDeps, actor: MerchantActor, storeId: string): Promise<StoreStop> {
  requireRole(actor, storeId, "STAFF");
  return inSystemTx(deps.pool, (tx) => view(tx, storeId));
}

export async function stopStore(deps: StopDeps, actor: MerchantActor, storeId: string, body: StartStopBody, idempotencyKey: string): Promise<StoreStop> {
  const role = requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  const note = screenMerchantText("SAFETY_NOTE", body.note);
  if (note.text.length < 10) throw new AppError("UNSAFE_TEXT", "Please use plain words, without links");
  return inSystemTx(deps.pool, async (tx) => {
    // A second tap must not open a second incident: each one needs two people to lift.
    const once = await withIdempotency(tx, { actorKey: `user:${actor.userId}`, operation: "store.stop", key: idempotencyKey, request: { storeId, ...body }, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now }, async () => {
      await openStop(tx, { storeId, openedKind: "RESTAURANT", actor: role === "OWNER" ? "OWNER" : "MANAGER", userId: actor.userId, note: note.text, ordersSince: sinceHours(body.hours_back, now), now });
      return { status: 200, body: await view(tx, storeId) };
    });
    return once.body;
  });
}
