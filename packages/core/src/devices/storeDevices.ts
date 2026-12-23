// The screens that receive a store's orders (08 §4.4, §7a): register, heartbeat, list, take away.
import { AppError, DEVICE_OFFLINE_MS, type StoreDevices } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "../stores/index.ts";

export const MAX_DEVICES = 20;
/** A browser nobody opened for a month is left out of the list and makes room first. */
const FORGET_MS = 30 * 24 * 60 * 60_000;

/** Browsers without storage register again on every visit, so the least recently seen plain screen makes room. */
async function makeRoom(tx: PoolClient, storeId: string, now: Date): Promise<void> {
  await tx.query(
    `UPDATE merchant_devices SET revoked_at = $2 WHERE id IN (
       SELECT d.id FROM merchant_devices d WHERE d.store_id = $1 AND d.revoked_at IS NULL AND NOT d.store_tablet
       ORDER BY COALESCE(d.last_heartbeat_at, d.created_at) DESC OFFSET $3)`, [storeId, now, MAX_DEVICES - 1]);
}

export async function insertDevice(tx: PoolClient, d: { storeId: string; userId: string; label: string; storeTablet: boolean; now: Date }): Promise<string> {
  const id = uuidv7(d.now.getTime());
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('devices:' || $1::text, 0))", [d.storeId]);
  await makeRoom(tx, d.storeId, d.now);
  await tx.query("INSERT INTO merchant_devices (id, store_id, user_id, label, store_tablet, last_heartbeat_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    [id, d.storeId, d.userId, d.label, d.storeTablet, d.now]);
  return id;
}

export async function registerDevice(deps: StoreDeps, actor: MerchantActor, storeId: string, label: string): Promise<{ device_id: string }> {
  requireRole(actor, storeId, "STAFF");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) =>
    ({ device_id: await insertDevice(tx, { storeId, userId: actor.userId, label, storeTablet: false, now: deps.clock.now() }) }));
}

/** Every 15 s while the board is on screen. A taken-away screen gets 404 and stops counting as receiving. */
export async function deviceHeartbeat(deps: StoreDeps, actor: MerchantActor, storeId: string, deviceId: string, onShift: boolean): Promise<void> {
  requireRole(actor, storeId, "STAFF");
  const now = deps.clock.now();
  const done = await withActor(deps.pool, merchantDbContext(actor), (tx) => tx.query(
    `UPDATE merchant_devices SET last_heartbeat_at = $3, shift_started_at = CASE WHEN $4 THEN COALESCE(shift_started_at, $3) END
     WHERE id = $1 AND store_id = $2 AND revoked_at IS NULL`, [deviceId, storeId, now, onShift]));
  if (done.rowCount !== 1) throw new AppError("NOT_FOUND", "Device not found");
}

interface Row { id: string; label: string | null; store_tablet: boolean; last_heartbeat_at: Date | null; shift_started_at: Date | null }

export async function listDevices(deps: StoreDeps, actor: MerchantActor, storeId: string): Promise<StoreDevices> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  const { rows } = await withActor(deps.pool, merchantDbContext(actor), (tx) => tx.query<Row>(
    `SELECT id, label, store_tablet, last_heartbeat_at, shift_started_at FROM merchant_devices
     WHERE store_id = $1 AND revoked_at IS NULL AND (store_tablet OR COALESCE(last_heartbeat_at, created_at) > $2)
     ORDER BY store_tablet DESC, last_heartbeat_at DESC NULLS LAST LIMIT $3`, [storeId, new Date(now.getTime() - FORGET_MS), MAX_DEVICES]));
  return {
    devices: rows.map((d) => {
      const online = d.last_heartbeat_at !== null && now.getTime() - d.last_heartbeat_at.getTime() <= DEVICE_OFFLINE_MS;
      return {
        id: d.id, label: d.label ?? "", store_tablet: d.store_tablet, online, last_seen_at: d.last_heartbeat_at?.toISOString() ?? null,
        on_shift_since: online ? d.shift_started_at?.toISOString() ?? null : null,
      };
    }),
  };
}

/** Lost tablet (08 §7a): its sign-in stops working on the next request, and its live stream closes within 15 s. */
export async function revokeDevice(deps: StoreDeps, actor: MerchantActor, storeId: string, deviceId: string): Promise<StoreDevices> {
  requireRole(actor, storeId, "MANAGER");
  await withActor(deps.pool, merchantDbContext(actor), (tx) => tx.query(
    "UPDATE merchant_devices SET revoked_at = $3 WHERE id = $1 AND store_id = $2 AND revoked_at IS NULL", [deviceId, storeId, deps.clock.now()]));
  return listDevices(deps, actor, storeId);
}
