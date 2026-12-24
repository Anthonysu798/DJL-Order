// Reviewer decisions and store status actions (09 §2). Every action locks the store, checks the version the reviewer
// saw, goes through the store machine and is audited in the same transaction. Pilot rule: two different people approve,
// at least one of them ADMIN. The owner's email is queued in the same transaction and sent after commit.
import { AppError, type AdminStoreAction, type AdminStoreDetail } from "@maple/contracts";
import { DomainError, liveBlockers, transitionStore, type StoreStatus } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { readLiveFacts } from "../onboarding/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { openStop } from "../safety/index.ts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { leaveStop } from "./leaveStop.ts";
import { lockAdminStore, readAdminStore, type AdminStoreDbRow } from "./storeQueue.ts";

export const REAPPLY_AFTER_MS = 30 * 86_400_000;
/** A suspension over food safety that names no start looks at the last week. */
const AFFECTED_DAYS_MS = 7 * 86_400_000;
type Of<A extends AdminStoreAction["action"]> = Extract<AdminStoreAction, { action: A }>;
interface Ctx { readonly tx: PoolClient; readonly deps: AdminDeps; readonly actor: AdminActor; readonly s: AdminStoreDbRow; readonly now: Date }

/** Machine refusals become 409 with the reason; nothing here writes a status the machine did not allow. */
async function move(c: Ctx, to: StoreStatus): Promise<void> {
  // EC-244: no other action puts a store back while a food-safety stop is open (admin/safetyStops.ts lifts those).
  if (to === "LIVE" && (await c.tx.query<{ stopped: boolean }>("SELECT store_safety_stopped($1) AS stopped", [c.s.id])).rows[0]?.stopped) {
    throw new AppError("INVALID_TRANSITION", "A food-safety stop is still open on this store.", { reason: "SAFETY_STOP" });
  }
  const liveFacts = to === "LIVE" && c.s.status !== "PAUSED" ? (await readLiveFacts(c.tx, c.s.id, c.s.merchant_id, c.now)).facts : undefined;
  if (liveFacts) {
    const blockers = liveBlockers(liveFacts);
    if (blockers.length > 0) throw new AppError("INVALID_TRANSITION", "The go-live checklist is not complete.", { blockers }); // ADM-004
  }
  try {
    transitionStore({ from: c.s.status, to, actor: "ADMIN", ...(liveFacts ? { liveFacts } : {}) });
  } catch (error) {
    if (error instanceof DomainError) throw new AppError("INVALID_TRANSITION", error.message, { ...error.details });
    throw error;
  }
}

const tellOwners = (c: Ctx, template: string) => enqueueEffect(c.tx, {
  topic: "merchant.notify", aggregateId: c.s.id, effectKey: `${template}:${c.s.id}:${c.s.version + 1}`,
  payload: { template, store_id: c.s.id, channel: "EMAIL" },
});

const audit = (c: Ctx, action: string, after: unknown, reason: string | null) => writeAudit(c.tx, c.actor, {
  action: `store.${action}`, targetKind: "store", targetId: c.s.id, before: { status: c.s.status, pause_reason: c.s.pause_reason }, after, reason, now: c.now,
});

async function check(c: Ctx, a: Of<"check">): Promise<void> {
  if (c.s.status !== "READY_FOR_REVIEW" && c.s.status !== "SUSPENDED") throw new AppError("INVALID_TRANSITION", "This store is not under review");
  // The price check names the menu it was made on; a newly published menu needs a new one (onboarding/facts.ts).
  const tick = JSON.stringify({ by: c.actor.userId, at: c.now.toISOString(), menu: c.s.menu_id });
  await c.tx.query(
    `UPDATE stores SET review_checks = CASE WHEN $3 THEN review_checks || jsonb_build_object($2::text, $4::jsonb) ELSE review_checks - $2::text END,
       version = version + 1 WHERE id = $1`, [c.s.id, a.key, a.done, tick]);
  await audit(c, "check", { key: a.key, done: a.done }, null);
}

/** Two people. The first approval waits; the second, by someone else, puts the store live. */
async function approve(c: Ctx, a: Of<"approve">): Promise<void> {
  if (c.s.status !== "READY_FOR_REVIEW") throw new AppError("INVALID_TRANSITION", "This store is not under review");
  await move(c, "LIVE"); // the whole checklist must be green for both approvals
  if (c.s.approval_by === c.actor.userId) throw new AppError("INVALID_TRANSITION", "A second person has to approve this store.", { reason: "COSIGN_REQUIRED" });
  if (c.s.approval_by === null) {
    await c.tx.query("INSERT INTO approval_requests (id, kind, target_id, requested_by, reason, created_at) VALUES ($1, 'STORE_LIVE', $2, $3, $4, $5)",
      [uuidv7(c.now.getTime()), c.s.id, c.actor.userId, a.reason, c.now]);
    await c.tx.query("UPDATE stores SET version = version + 1 WHERE id = $1", [c.s.id]);
    await audit(c, "approve.first", { status: c.s.status, awaiting_cosign: true }, a.reason);
    return;
  }
  const first = (await c.tx.query<{ role: string }>("SELECT role FROM platform_roles WHERE user_id = $1 AND revoked_at IS NULL", [c.s.approval_by])).rows[0];
  if (!first || (first.role !== "ADMIN" && c.actor.role !== "ADMIN")) {
    throw new AppError("ROLE_NOT_ALLOWED", "One of the two approvals must come from an ADMIN");
  }
  await c.tx.query("UPDATE approval_requests SET status = 'APPROVED', approved_by = $2, decided_at = $3 WHERE kind = 'STORE_LIVE' AND target_id = $1 AND status = 'PENDING'",
    [c.s.id, c.actor.userId, c.now]);
  await c.tx.query("UPDATE stores SET status = 'LIVE', live_at = COALESCE(live_at, $2), review_note = NULL, version = version + 1 WHERE id = $1", [c.s.id, c.now]);
  await tellOwners(c, "store.live");
  await audit(c, "approve", { status: "LIVE", first_approval_by: c.s.approval_by }, a.reason);
}

/** Back to the owner with a note. Open approvals and ticks end here: the next submission is reviewed from scratch. */
async function sendBack(c: Ctx, a: Of<"request_changes"> | Of<"reject">): Promise<void> {
  await move(c, "DRAFT");
  const reapplyAfter = a.action === "reject" ? new Date(c.now.getTime() + REAPPLY_AFTER_MS) : null;
  await c.tx.query("UPDATE approval_requests SET status = 'REJECTED', decided_at = $2 WHERE kind = 'STORE_LIVE' AND target_id = $1 AND status = 'PENDING'", [c.s.id, c.now]);
  await c.tx.query("UPDATE stores SET status = 'DRAFT', review_note = $2, reapply_after = $3, review_checks = '{}', version = version + 1 WHERE id = $1",
    [c.s.id, a.note, reapplyAfter]);
  await tellOwners(c, a.action === "reject" ? "store.rejected" : "store.changes_requested");
  await audit(c, a.action, { status: "DRAFT", reapply_after: reapplyAfter?.toISOString() ?? null }, a.note);
}

/** An ADMIN pause replaces any other pause, so neither a timer nor the restaurant can lift it. */
async function pause(c: Ctx, a: Of<"pause">): Promise<void> {
  if (c.s.status !== "PAUSED") await move(c, "PAUSED");
  await c.tx.query("UPDATE stores SET status = 'PAUSED', pause_reason = 'ADMIN', paused_until = NULL, version = version + 1 WHERE id = $1", [c.s.id]);
  await audit(c, "pause", { status: "PAUSED", pause_reason: "ADMIN" }, a.reason);
}

async function resume(c: Ctx, a: Of<"resume">): Promise<void> {
  if (c.s.status !== "PAUSED") throw new AppError("INVALID_TRANSITION", "This store is not paused");
  const { facts } = await readLiveFacts(c.tx, c.s.id, c.s.merchant_id, c.now);
  if (!facts.cardPaymentsActive) throw new AppError("INVALID_TRANSITION", "Card payments are not active for this store.", { blockers: ["STRIPE_CARD_PAYMENTS"] });
  await move(c, "LIVE");
  await c.tx.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1", [c.s.id]);
  await audit(c, "resume", { status: "LIVE" }, a.reason);
}

/** Food safety opens a stop: its orders are looked at one by one and two people lift it (EC-165, EC-243). */
async function suspend(c: Ctx, a: Of<"suspend">): Promise<void> {
  if (a.cause === "FOOD_SAFETY") {
    if (c.s.status === "SUSPENDED") await move(c, "SUSPENDED"); // refused: a second stop is started as one, not as a suspension
    await openStop(c.tx, { storeId: c.s.id, openedKind: "STAFF", actor: "ADMIN", userId: c.actor.userId, note: a.reason, ordersSince: new Date(c.now.getTime() - AFFECTED_DAYS_MS), now: c.now });
  } else {
    await move(c, "SUSPENDED");
    await c.tx.query("UPDATE stores SET status = 'SUSPENDED', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1", [c.s.id]);
    await tellOwners(c, "store.suspended");
  }
  await audit(c, "suspend", { status: "SUSPENDED", cause: a.cause }, a.reason);
}

async function reinstate(c: Ctx, a: Of<"reinstate">): Promise<void> {
  if (c.s.status !== "SUSPENDED") throw new AppError("INVALID_TRANSITION", "This store is not suspended");
  await move(c, "LIVE"); // no stop open, checklist green
  let status: StoreStatus = "LIVE";
  if (c.s.pause_reason === "FOOD_SAFETY") { // its last stop was closed while a check was still red
    status = await leaveStop(c.tx, c.s, (await readLiveFacts(c.tx, c.s.id, c.s.merchant_id, c.now)).facts, c.now);
  } else {
    await c.tx.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [c.s.id]);
    await tellOwners(c, "store.live");
  }
  await audit(c, "reinstate", { status }, a.reason);
}

/** How the store came to us decides who is first of two equally good ones (06 §5.1), so it takes a reason and a fresh
 *  sign-in, and nobody sets it for their own restaurant. It is never something a restaurant can buy. */
async function setJoined(c: Ctx, a: Of<"set_joined">): Promise<void> {
  assertRecentAdminAuth(c.actor, c.now);
  await assertNotOwnBusiness(c.tx, c.actor, c.s.id);
  if (a.via === c.s.joined_via) return;
  await c.tx.query("UPDATE stores SET joined_via = $2, version = version + 1 WHERE id = $1", [c.s.id, a.via]);
  await writeAudit(c.tx, c.actor, { action: "store.set_joined", targetKind: "store", targetId: c.s.id, before: { joined_via: c.s.joined_via }, after: { joined_via: a.via }, reason: a.reason, now: c.now });
}

async function apply(c: Ctx, a: AdminStoreAction): Promise<void> {
  switch (a.action) {
    case "check": return check(c, a);
    case "approve": return approve(c, a);
    case "request_changes":
    case "reject": return sendBack(c, a);
    case "pause": return pause(c, a);
    case "resume": return resume(c, a);
    case "suspend": return suspend(c, a);
    case "reinstate": return reinstate(c, a);
    case "set_joined": return setJoined(c, a);
  }
}

export async function actOnStore(deps: AdminDeps, actor: AdminActor, id: string, a: AdminStoreAction): Promise<AdminStoreDetail> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  return inSystemTx(deps.pool, async (tx) => {
    const s = await lockAdminStore(tx, id);
    if (s.version !== a.expected_version) throw new AppError("REVISION_CONFLICT", "This store changed. Reload and try again.");
    await apply({ tx, deps, actor, s, now: deps.clock.now() }, a);
    return readAdminStore(tx, deps, actor, id);
  });
}
