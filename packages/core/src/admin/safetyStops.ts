// Food-safety stops, staff side (09 §2, EC-165, EC-243, EC-244): start one, look at every order it may affect, and lift it
// with two people. Every step locks the store, so two of them can never decide past each other, and is audited.
import { AppError, type AdminStoreDetail, type AffectedPage, type AffectedReviewBody, type StartStopBody, type StopAction } from "@maple/contracts";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { readLiveFacts } from "../onboarding/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { affectedCounts, affectedPage, isAffected, lockIncident, openStop, waitingOrders, type IncidentRow } from "../safety/index.ts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { leaveStop } from "./leaveStop.ts";
import { lockAdminStore, readAdminStore } from "./storeQueue.ts";

const STAFF = ["OPS", "ADMIN"] as const;

export async function startStop(deps: AdminDeps, actor: AdminActor, storeId: string, body: StartStopBody, idempotencyKey: string): Promise<AdminStoreDetail> {
  allowRoles(actor, STAFF);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const s = await lockAdminStore(tx, storeId);
    await withIdempotency(tx, { actorKey: `user:${actor.userId}`, operation: "admin.stop", key: idempotencyKey, request: { storeId, ...body }, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now }, async () => {
      const id = await openStop(tx, { storeId, openedKind: "STAFF", actor: "ADMIN", userId: actor.userId, note: body.note, ordersSince: new Date(body.orders_since), now });
      await writeAudit(tx, actor, { action: "store.stop.start", targetKind: "store", targetId: storeId, before: { status: s.status, pause_reason: s.pause_reason }, after: { status: "SUSPENDED", incident_id: id }, reason: body.note.slice(0, 500), now });
      return { status: 200, body: {} };
    });
    return readAdminStore(tx, deps, actor, storeId);
  });
}

export async function listAffected(deps: AdminDeps, actor: AdminActor, incidentId: string, after: string | null): Promise<AffectedPage> {
  allowRoles(actor, STAFF);
  return inSystemTx(deps.pool, async (tx) => {
    if (!(await tx.query("SELECT 1 FROM safety_incidents WHERE id = $1", [incidentId])).rowCount) throw new AppError("NOT_FOUND", "Stop not found");
    return affectedPage(tx, incidentId, after);
  });
}

function assertOpen(i: IncidentRow): void {
  if (i.closed_at) throw new AppError("INVALID_TRANSITION", "This stop was already lifted");
}

export async function reviewAffected(deps: AdminDeps, actor: AdminActor, incidentId: string, orderId: string, body: AffectedReviewBody): Promise<{ affected: number; reviewed: number }> {
  allowRoles(actor, STAFF);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const i = await lockIncident(tx, incidentId);
    assertOpen(i);
    if (!(await isAffected(tx, i.id, orderId))) throw new AppError("NOT_FOUND", "Order not found");
    await tx.query(
      `INSERT INTO safety_order_reviews (incident_id, order_id, outcome, note, reviewed_by, reviewed_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (incident_id, order_id) DO UPDATE SET outcome = EXCLUDED.outcome, note = EXCLUDED.note, reviewed_by = EXCLUDED.reviewed_by, reviewed_at = EXCLUDED.reviewed_at`,
      [i.id, orderId, body.outcome, body.note ?? null, actor.userId, now]);
    await writeAudit(tx, actor, { action: "store.stop.order", targetKind: "order", targetId: orderId, before: null, after: { incident_id: i.id, outcome: body.outcome }, reason: null, now });
    return affectedCounts(tx, i.id);
  });
}

async function assertAllDecided(tx: PoolClient, i: IncidentRow): Promise<void> {
  const orders = await waitingOrders(tx, i);
  if (orders.length > 0) throw new AppError("INVALID_TRANSITION", "Some orders held by the stop still need a decision", { reason: "ORDERS_WAITING", left: orders.length, orders });
}

async function assertAllReviewed(tx: PoolClient, i: IncidentRow): Promise<void> {
  const { affected, reviewed } = await affectedCounts(tx, i.id);
  if (reviewed < affected) throw new AppError("INVALID_TRANSITION", "Some orders still need an outcome", { reason: "ORDERS_LEFT", left: affected - reviewed });
}

/** The store comes back only when this was its last stop, food safety is why it was stopped, and the checklist is green. */
async function backToSelling(tx: PoolClient, i: IncidentRow, now: Date): Promise<"LIVE" | "PAUSED" | "SUSPENDED"> {
  const s = await lockAdminStore(tx, i.store_id);
  if ((await tx.query<{ stopped: boolean }>("SELECT store_safety_stopped($1) AS stopped", [i.store_id])).rows[0]?.stopped) return "SUSPENDED"; // EC-244
  await enqueueEffect(tx, { topic: "store.resume_orders", aggregateId: s.id, effectKey: `resume-orders:${i.id}`, payload: { store_id: s.id }, availableAt: now });
  if (s.status !== "SUSPENDED" || s.pause_reason !== "FOOD_SAFETY") return "SUSPENDED";
  const check = await readLiveFacts(tx, s.id, s.merchant_id, now);
  if (check.blockers.length === 0) return leaveStop(tx, s, check.facts, now);
  // It stays off until these are fixed, then "Reinstate". The owner has to know, or nobody works on it.
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: s.id, effectKey: `store.stop_lifted_blocked:${i.id}`, availableAt: now,
    payload: { template: "store.stop_lifted_blocked", store_id: s.id, channel: "EMAIL", blockers: check.blockers } });
  return "SUSPENDED";
}

/** The first person counts only while they still work here in a role that may decide. */
async function stillStaff(tx: PoolClient, userId: string): Promise<boolean> {
  return ((await tx.query("SELECT 1 FROM platform_roles WHERE user_id = $1 AND role = ANY ($2) AND revoked_at IS NULL", [userId, [...STAFF]])).rowCount ?? 0) > 0;
}

export async function actOnStop(deps: AdminDeps, actor: AdminActor, incidentId: string, a: StopAction): Promise<AdminStoreDetail> {
  allowRoles(actor, STAFF);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now); // both people prove it is them: this is what lets food out again
  return inSystemTx(deps.pool, async (tx) => {
    const i = await lockIncident(tx, incidentId);
    assertOpen(i);
    await assertNotOwnBusiness(tx, actor, i.store_id);
    await assertAllReviewed(tx, i);
    await assertAllDecided(tx, i);
    const cleared = i.clear_by !== null && await stillStaff(tx, i.clear_by);
    if (a.action === "clear") {
      if (cleared) throw new AppError("INVALID_TRANSITION", "Someone already said it is safe. A second person has to close it.", { reason: "ALREADY_CLEARED" });
      await tx.query("UPDATE safety_incidents SET clear_by = $2, clear_at = $3, clear_note = $4 WHERE id = $1", [i.id, actor.userId, now, a.note]);
      await writeAudit(tx, actor, { action: "store.stop.clear", targetKind: "store", targetId: i.store_id, before: { incident_id: i.id }, after: { cleared: true }, reason: a.note.slice(0, 500), now });
    } else {
      if (!cleared) throw new AppError("INVALID_TRANSITION", "First someone has to confirm that it is safe again", { reason: "NOT_CLEARED" });
      if (i.clear_by === actor.userId) throw new AppError("INVALID_TRANSITION", "A second person has to close this stop.", { reason: "COSIGN_REQUIRED" });
      await tx.query("UPDATE safety_incidents SET closed_by = $2, closed_at = $3 WHERE id = $1", [i.id, actor.userId, now]);
      const status = await backToSelling(tx, i, now);
      await writeAudit(tx, actor, { action: "store.stop.close", targetKind: "store", targetId: i.store_id, before: { incident_id: i.id, cleared_by: i.clear_by }, after: { status }, reason: a.reason, now });
    }
    return readAdminStore(tx, deps, actor, i.store_id);
  });
}
