// The rows behind Settings → Couriers. Everything here runs as app_system after the caller's role was checked.
import type { CourierCompany, StoreCouriers } from "@maple/contracts";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { openCredentials } from "../credentials/index.ts";
import type { CourierAccess } from "./courierAccess.ts";
import { PROVIDER_CAPABILITY } from "./courierChoice.ts";

/** A delivery counts as on the road for a day. After that nobody will still bring it, and keys must not live on for it. */
export const ON_THE_ROAD_MS = 24 * 3_600_000;
export const ON_THE_ROAD = "d.status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')";

interface Row {
  id: string; provider: CourierCompany; status: "PENDING" | "ACTIVE" | "SUSPENDED" | "DISCONNECTED"; external_customer_id: string; livemode: boolean;
  connected_at: Date; checked_at: Date | null; busy: number; credentials_id: string | null; has_secret: boolean;
}
export interface StorePlace { readonly storeId: string; readonly province: string; readonly city: string }
export interface CourierViewInput { readonly access: CourierAccess; readonly webOrigin: string; readonly now: Date }

/** Whether the secret for the company's calls is set. Opened to look, never returned. */
async function updatesOn(tx: PoolClient, access: CourierAccess, r: Row, storeId: string): Promise<boolean> {
  if (!access.key || !r.credentials_id || r.provider === "MOCK") return false;
  const secret = await openCredentials(tx, access.key, r.credentials_id, { storeId, provider: r.provider }).catch(() => null);
  return Boolean(secret?.["webhookSecret"]);
}

export async function storeCouriers(tx: PoolClient, s: StorePlace, i: CourierViewInput): Promise<StoreCouriers> {
  const { rows } = await tx.query<Row>(
    `SELECT a.id, a.provider, a.status, a.external_customer_id, a.livemode, a.connected_at, a.checked_at, a.credentials_id,
       (SELECT count(*)::int FROM deliveries d WHERE d.courier_account_id = a.id AND ${ON_THE_ROAD} AND d.created_at > $2) AS busy,
       EXISTS (SELECT 1 FROM provider_credentials c WHERE c.id = a.credentials_id AND c.revoked_at IS NULL) AS has_secret
     FROM courier_accounts a WHERE a.store_id = $1 ORDER BY a.connected_at, a.id`, [s.storeId, new Date(i.now.getTime() - ON_THE_ROAD_MS)]);
  const live = rows.filter((r) => r.status !== "DISCONNECTED");
  const can: CourierCompany[] = [];
  for (const provider of ["UBER_DIRECT", "DOORDASH_DRIVE", "MOCK"] as const) {
    const ready = provider === "MOCK" ? i.access.mock !== null : i.access.key !== null;
    if (ready && !live.some((r) => r.provider === provider) && await capabilityEnabled(tx, PROVIDER_CAPABILITY[provider], { storeId: s.storeId, province: s.province, city: s.city })) can.push(provider);
  }
  return {
    accounts: await Promise.all(live.slice(0, 5).map(async (r) => ({
      id: r.id, provider: r.provider, state: r.status === "ACTIVE" ? "ACTIVE" as const : "SUSPENDED" as const, ends_with: r.external_customer_id.slice(-4), livemode: r.livemode,
      connected_at: r.connected_at.toISOString(), checked_at: r.checked_at?.toISOString() ?? null,
      updates: { url: `${i.webOrigin}/v1/webhooks/couriers/${r.id}`, on: await updatesOn(tx, i.access, r, s.storeId) }, on_the_road: r.busy,
    }))),
    can_connect: can,
    finishing: rows.filter((r) => r.status === "DISCONNECTED" && r.has_secret).length,
  };
}

/** Who changed what, without any key: the account's last characters are enough to recognise it. */
export async function auditCourier(tx: PoolClient, e: {
  readonly storeId: string; readonly userId: string | null; readonly action: string; readonly accountId: string; readonly after: Record<string, unknown>; readonly now: Date;
}): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, before, after, reason, request_id)
     VALUES ($1, $2, $3, 'couriers', $4, 'store', $5, NULL, $6, NULL, $7)`,
    [e.now, e.userId ? "MERCHANT" : "SYSTEM", e.userId, e.action, e.storeId, JSON.stringify({ account_id: e.accountId, ...e.after }), `courier:${e.accountId}`]);
}
