// Memberships of a signed-in user → the MerchantActor the dashboard acts as (08 §2, 08 §10 GET /v1/merchant/me).
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import type { MemberRole, MerchantActor } from "../access/index.ts";
import type { LocaleCodeValue } from "@maple/contracts";

export type StoreStatusName = "DRAFT" | "READY_FOR_REVIEW" | "LIVE" | "PAUSED" | "SUSPENDED" | "RETIRED";

export interface MerchantStoreAccess {
  readonly id: string; readonly slug: string; readonly name: string; readonly city: string; readonly status: StoreStatusName;
  readonly merchantId: string; readonly role: MemberRole;
}
export interface MerchantAccess {
  readonly actor: MerchantActor;
  readonly user: { id: string; displayName: string | null; locale: LocaleCodeValue };
  readonly merchants: ReadonlyArray<{ id: string; name: string; role: MemberRole }>;
  readonly stores: readonly MerchantStoreAccess[];
}

interface MemberRow { merchant_id: string; role: MemberRole; store_ids: string[] | null }

export async function loadMerchantAccess(pool: Pool, userId: string): Promise<MerchantAccess> {
  return withActor(pool, { kind: "customer", userId, actorKey: `user:${userId}` }, async (tx) => {
    const user = await tx.query<{ display_name: string | null; locale: LocaleCodeValue }>(
      "SELECT display_name, locale FROM users WHERE id = $1", [userId]);
    const members = await tx.query<MemberRow>(
      "SELECT merchant_id, role, store_ids FROM merchant_members WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
    const merchantIds = members.rows.map((m) => m.merchant_id);
    await tx.query("SELECT set_config('app.merchant_ids', $1, true)", [merchantIds.join(",")]);
    const merchants = await tx.query<{ id: string; operating_name: string }>(
      "SELECT id, operating_name FROM merchants WHERE id = ANY($1::uuid[])", [merchantIds]);
    const stores = await tx.query<{ id: string; slug: string; name: string; city: string; status: StoreStatusName; merchant_id: string }>(
      "SELECT id, slug, name, city, status, merchant_id FROM stores WHERE merchant_id = ANY($1::uuid[]) ORDER BY name", [merchantIds]);
    const roleOf = new Map(members.rows.map((m) => [m.merchant_id, m]));
    const visible: MerchantStoreAccess[] = stores.rows.flatMap((s) => {
      const m = roleOf.get(s.merchant_id);
      if (!m || (m.store_ids !== null && !m.store_ids.includes(s.id))) return [];
      return [{ id: s.id, slug: s.slug, name: s.name, city: s.city, status: s.status, merchantId: s.merchant_id, role: m.role }];
    });
    const limited = members.rows.flatMap((m) => (m.store_ids === null ? [] : [m]));
    const storeLimits = { merchantIds: limited.map((m) => m.merchant_id), storeIds: limited.flatMap((m) => m.store_ids ?? []) };
    const byStore = new Map(visible.map((s) => [s.id, s.role]));
    return {
      actor: { userId, merchantIds, storeLimits, roleFor: (storeId: string) => byStore.get(storeId) ?? null },
      user: { id: userId, displayName: user.rows[0]?.display_name ?? null, locale: user.rows[0]?.locale ?? "en-CA" },
      merchants: merchants.rows.map((m) => ({ id: m.id, name: m.operating_name, role: roleOf.get(m.id)?.role ?? "STAFF" })),
      stores: visible,
    };
  });
}
