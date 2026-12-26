// A counter tablet's own sign-in (08 §7a): a manager sets it up once; from then on the screen acts for that one store
// with staff rights, for 30 days at a time, until someone takes it away in Settings.
import { uuidv7, withActor } from "@maple/db";
import type { Pool } from "pg";
import { merchantDbContext, requireRecentAuth, requireRole, type MerchantActor } from "../access/index.ts";
import type { IdentityDeps, IdentityPolicy, MerchantAccess } from "../identity/index.ts";
import { insertDevice } from "./storeDevices.ts";

export interface TabletSignIn { readonly token: string; readonly expiresAt: Date; readonly deviceId: string }

/** Ends the manager's own session on this screen, so their wider rights don't stay on the counter. */
export async function setUpStoreTablet(deps: Omit<IdentityDeps, "crypto"> & { readonly crypto: Pick<IdentityDeps["crypto"], "issueSessionToken"> }, policy: IdentityPolicy,
  actor: MerchantActor, input: { readonly storeId: string; readonly label: string; readonly endSessionHash: string; readonly recentAuthAt: Date | null }): Promise<TabletSignIn> {
  requireRole(actor, input.storeId, "MANAGER");
  const now = deps.clock.now();
  requireRecentAuth(input.recentAuthAt, now); // a tablet stays signed in for a month
  const expiresAt = new Date(now.getTime() + policy.sessionTtlMs.DEVICE);
  const { token, hash } = deps.crypto.issueSessionToken();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const deviceId = await insertDevice(tx, { storeId: input.storeId, userId: actor.userId, label: input.label, storeTablet: true, now });
    await tx.query(
      `INSERT INTO web_sessions (id, token_hash, user_id, kind, device_id, recent_auth_at, last_seen_at, expires_at)
       VALUES ($1, $2, $3, 'DEVICE', $4, to_timestamp(0), $5, $6)`, [uuidv7(now.getTime()), hash, actor.userId, deviceId, now, expiresAt]);
    await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE token_hash = decode($1, 'hex') AND revoked_at IS NULL", [input.endSessionHash, now]);
    return { token, expiresAt, deviceId };
  });
}

/** The one store this tablet may act for, or null once it was taken away or its manager left. Read on every request. */
export async function tabletStore(pool: Pool, access: MerchantAccess, deviceId: string | null): Promise<string | null> {
  if (!deviceId) return null;
  const { rows } = await withActor(pool, merchantDbContext(access.actor), (tx) =>
    tx.query<{ store_id: string }>("SELECT store_id FROM merchant_devices WHERE id = $1 AND store_tablet AND revoked_at IS NULL", [deviceId]));
  const storeId = rows[0]?.store_id ?? null;
  return storeId && access.actor.roleFor(storeId) ? storeId : null;
}

/** 08 §7a: staff rights in that store and nothing else, whoever set the tablet up (review L5). */
export function asStoreTablet(access: MerchantAccess, storeId: string): MerchantAccess {
  const stores = access.stores.filter((s) => s.id === storeId).map((s) => ({ ...s, role: "STAFF" as const }));
  const merchantIds = stores.map((s) => s.merchantId);
  return {
    user: access.user, stores, merchants: access.merchants.filter((m) => merchantIds.includes(m.id)).map((m) => ({ ...m, role: "STAFF" as const })),
    actor: { userId: access.actor.userId, merchantIds, storeLimits: { merchantIds, storeIds: [storeId] }, asStaff: true, roleFor: (id) => (id === storeId ? "STAFF" : null) },
  };
}
