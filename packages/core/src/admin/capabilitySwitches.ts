// Kill switches (09 §3): list, impact preview, change. Evaluation is fail-closed and lives in onboarding/capability.ts;
// it reads the row in each request's own transaction, so a change here works on the next request. OPS may only turn
// OFF (ADM-007). Every change needs a fresh proof of the person, is audited, and emails every ADMIN (ADM-008).
import {
  AppError, CAPABILITY_KEYS, type CapabilityChange, type CapabilityImpactQuery, type CapabilityKey, type CapabilityList, type CapabilityState,
} from "@maple/contracts";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { addStaffNotice } from "../staffNotices/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";

type SwitchRow = CapabilityState["switches"][number] & { key: CapabilityKey };

async function readSwitches(tx: PoolClient): Promise<CapabilityState[]> {
  const { rows } = await tx.query<Omit<SwitchRow, "changed_at"> & { changed_at: Date }>(
    `SELECT c.key, c.scope_kind, c.scope_value, COALESCE(s.name, c.scope_value) AS scope_label, c.enabled, c.reason, c.changed_at
     FROM capabilities c LEFT JOIN stores s ON c.scope_kind = 'STORE' AND s.id::text = c.scope_value
     WHERE c.key = ANY ($1) AND c.scope_kind <> 'CHANNEL'
     ORDER BY array_position(ARRAY['GLOBAL','PROVINCE','CITY','STORE'], c.scope_kind), c.scope_value LIMIT 2000`, [[...CAPABILITY_KEYS]]);
  return CAPABILITY_KEYS.map((key) => {
    const mine = rows.filter((r) => r.key === key);
    return {
      key, enabled: mine.some((r) => r.scope_kind === "GLOBAL" && r.enabled),
      switches: mine.slice(0, 200).map((r) => ({
        scope_kind: r.scope_kind, scope_value: r.scope_value, scope_label: r.scope_label, enabled: r.enabled, reason: r.reason, changed_at: r.changed_at.toISOString(),
      })),
    };
  });
}

export async function listCapabilities(deps: AdminDeps, actor: AdminActor): Promise<CapabilityList> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  return { capabilities: await inSystemTx(deps.pool, readSwitches), may_enable: actor.role === "ADMIN" };
}

/** Cities are stored in lower case so "Toronto" and "toronto" can never become two switches. */
const scopeValue = (q: CapabilityImpactQuery) => (q.scope_kind === "CITY" ? q.scope_value.toLowerCase() : q.scope_value);

/** "This will affect 42 live stores" — shown before the change (09 §3.3). */
export async function capabilityImpact(deps: AdminDeps, actor: AdminActor, q: CapabilityImpactQuery): Promise<{ live_stores: number }> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  const { rows } = await deps.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM stores WHERE status = 'LIVE' AND CASE $1::text
       WHEN 'GLOBAL' THEN true WHEN 'PROVINCE' THEN province = $2 WHEN 'CITY' THEN city_key = city_key_of(province, $2) ELSE id::text = $2 END`, [q.scope_kind, scopeValue(q)]);
  return { live_stores: rows[0]?.n ?? 0 };
}

export async function setCapability(deps: AdminDeps, actor: AdminActor, key: CapabilityKey, change: CapabilityChange): Promise<CapabilityList> {
  allowRoles(actor, change.enabled ? ["ADMIN"] : ["OPS", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  const value = scopeValue(change);
  await inSystemTx(deps.pool, async (tx) => {
    if (change.scope_kind === "STORE" && (await tx.query("SELECT 1 FROM stores WHERE id::text = $1", [value])).rowCount === 0) {
      throw new AppError("NOT_FOUND", "Store not found");
    }
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`capability:${key}`]); // two admins, one switch: last write is audited last
    const before = (await tx.query<{ enabled: boolean }>("SELECT enabled FROM capabilities WHERE key = $1 AND scope_kind = $2 AND scope_value = $3",
      [key, change.scope_kind, value])).rows[0] ?? null;
    await tx.query(
      `INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason, changed_by, changed_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (key, scope_kind, scope_value) DO UPDATE SET enabled = EXCLUDED.enabled, reason = EXCLUDED.reason, changed_by = EXCLUDED.changed_by, changed_at = EXCLUDED.changed_at`,
      [key, change.scope_kind, value, change.enabled, change.reason, actor.userId, now]);
    await writeAudit(tx, actor, {
      action: "capability.set", targetKind: "capability", targetId: key, before,
      after: { scope_kind: change.scope_kind, scope_value: value, enabled: change.enabled }, reason: change.reason, now,
    });
    await enqueueEffect(tx, {
      topic: "admin.alert", aggregateId: actor.userId, effectKey: `capability:${key}:${change.scope_kind}:${value}:${now.getTime()}`,
      payload: { template: change.enabled ? "admin.switch_on" : "admin.switch_off", key, scope: change.scope_kind === "GLOBAL" ? "GLOBAL" : `${change.scope_kind} ${value}` },
    });
    // 09 §17: which switch and which way. Where it applies stays on the switches page: a city's name is typed text.
    await addStaffNotice(tx, { kind: change.enabled ? "SWITCH_ON" : "SWITCH_OFF", targetKey: key, actorId: actor.userId, eventKey: `switch:${key}:${change.scope_kind}:${now.getTime()}`, now });
  });
  return listCapabilities(deps, actor);
}
