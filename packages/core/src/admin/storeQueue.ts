// Store review queue and detail (09 §2). Business facts only: no owner name, email or phone leaves this module.
// The checklist is computed from the same facts and rules the owner sees, so both sides read the same blockers.
import { AppError, type AdminStoreDetail, type AdminStoreRow } from "@maple/contracts";
import type { PoolClient } from "pg";
import { readLiveFacts, type LiveCheck } from "../onboarding/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { allowRoles, type AdminActor, type AdminDeps } from "./adminAccess.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const QUEUE_LIMIT = 100;

export interface AdminStoreDbRow {
  id: string; merchant_id: string; name: string; merchant_name: string; city: string; province: string; status: AdminStoreRow["status"];
  submitted_at: Date | null; version: number; slug: string; address_line1: string; postal_code: string; order_source: "DIRECT" | "POS";
  accepts_pickup: boolean; accepts_delivery: boolean; pickup_instructions: string | null; pause_reason: string | null; review_note: string | null;
  menu_id: string | null; live_at: Date | null; approval_by: string | null; approval_at: Date | null;
}

const SELECT = `SELECT s.id, s.merchant_id, s.name, m.operating_name AS merchant_name, s.city, s.province, s.status, s.submitted_at, s.version, s.slug,
    s.address_line1, s.postal_code, s.order_source, s.accepts_pickup, s.accepts_delivery, s.pickup_instructions, s.pause_reason, s.review_note,
    s.active_menu_version_id AS menu_id, s.live_at, a.requested_by AS approval_by, a.created_at AS approval_at
  FROM stores s JOIN merchants m ON m.id = s.merchant_id
  LEFT JOIN LATERAL (SELECT requested_by, created_at FROM approval_requests WHERE kind = 'STORE_LIVE' AND target_id = s.id AND status = 'PENDING'
    ORDER BY created_at DESC LIMIT 1) a ON true`;

/** Locks the store, so two reviewers (or a reviewer and the owner) can never decide at the same time. */
export async function lockAdminStore(tx: PoolClient, id: string): Promise<AdminStoreDbRow> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "Store not found");
  await tx.query("SELECT 1 FROM stores WHERE id = $1 FOR UPDATE", [id]);
  const { rows } = await tx.query<AdminStoreDbRow>(`${SELECT} WHERE s.id = $1`, [id]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Store not found");
  return rows[0];
}

function rowView(s: AdminStoreDbRow, check: LiveCheck): AdminStoreRow {
  return {
    id: s.id, name: s.name, merchant_name: s.merchant_name, city: s.city, province: s.province, status: s.status,
    submitted_at: s.submitted_at?.toISOString() ?? null, blockers: check.blockers, awaiting_cosign: s.approval_by !== null, version: s.version,
  };
}

/** Oldest submission first (SLA: one business day). */
export async function listAdminStores(deps: AdminDeps, actor: AdminActor, status: AdminStoreRow["status"]): Promise<{ stores: AdminStoreRow[] }> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<AdminStoreDbRow>(`${SELECT} WHERE s.status = $1 ORDER BY s.submitted_at ASC NULLS LAST, s.id LIMIT ${QUEUE_LIMIT}`, [status]);
    const stores: AdminStoreRow[] = [];
    for (const s of rows) stores.push(rowView(s, await readLiveFacts(tx, s.id, s.merchant_id, deps.clock.now())));
    return { stores };
  });
}

async function menuSample(tx: PoolClient, menuId: string | null) {
  const { rows } = await tx.query<{ name: string; price: string; total: number; unknown: number }>(
    `SELECT i.name, i.price_cents::text AS price, count(*) OVER ()::int AS total, (count(*) FILTER (WHERE i.allergens_declared IS NULL) OVER ())::int AS unknown
     FROM menu_items i WHERE i.menu_version_id = $1 ORDER BY md5(i.id::text) LIMIT 5`, [menuId]);
  return {
    item_count: rows[0]?.total ?? 0, items_without_allergens: rows[0]?.unknown ?? 0,
    sample_items: rows.map((r) => ({ name: r.name, price_cents: Number.parseInt(r.price, 10) })),
  };
}

/** EC-165: who ate from here in the last week. Staff open the order to reach the customer; `reported` ones first. */
async function recentOrders(tx: PoolClient, storeId: string, now: Date): Promise<AdminStoreDetail["affected_orders"]> {
  const { rows } = await tx.query<{ id: string; short_code: string; status: string; placed_at: Date; reported: boolean }>(
    `SELECT o.id, o.short_code, o.fulfillment_status AS status, o.placed_at,
       EXISTS (SELECT 1 FROM support_cases c WHERE c.order_id = o.id AND c.category IN ('ALLERGY', 'QUALITY')) AS reported
     FROM orders o WHERE o.store_id = $1 AND o.placed_at > $2::timestamptz - interval '7 days' AND o.fulfillment_status NOT IN ('REJECTED', 'EXPIRED', 'CANCELED')
     ORDER BY reported DESC, o.placed_at DESC LIMIT 200`, [storeId, now]);
  return rows.map((r) => ({ ...r, placed_at: r.placed_at.toISOString() }));
}

export async function readAdminStore(tx: PoolClient, deps: AdminDeps, actor: AdminActor, id: string): Promise<AdminStoreDetail> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "Store not found");
  const s = (await tx.query<AdminStoreDbRow>(`${SELECT} WHERE s.id = $1`, [id])).rows[0];
  if (!s) throw new AppError("NOT_FOUND", "Store not found");
  const check = await readLiveFacts(tx, s.id, s.merchant_id, deps.clock.now());
  const ticked = (k: string) => check.reviewChecks.includes(k);
  return {
    ...rowView(s, check), slug: s.slug, address_line1: s.address_line1, postal_code: s.postal_code, order_source: s.order_source,
    accepts_pickup: s.accepts_pickup, accepts_delivery: s.accepts_delivery, pickup_instructions: s.pickup_instructions,
    ...await menuSample(tx, s.menu_id),
    checks: { ADDRESS: ticked("ADDRESS"), PRICES: ticked("PRICES"), PHOTOS: ticked("PHOTOS"), ZONES: ticked("ZONES") },
    needs_address_check: !check.geocodeRooftop,
    approval: s.approval_by && s.approval_at ? { by_me: s.approval_by === actor.userId, requested_at: s.approval_at.toISOString() } : null,
    affected_orders: s.status === "SUSPENDED" && s.pause_reason === "FOOD_SAFETY" ? await recentOrders(tx, s.id, deps.clock.now()) : [],
    pause_reason: s.pause_reason, review_note: s.review_note,
  };
}

export async function getAdminStore(deps: AdminDeps, actor: AdminActor, id: string): Promise<AdminStoreDetail> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  return inSystemTx(deps.pool, (tx) => readAdminStore(tx, deps, actor, id));
}
