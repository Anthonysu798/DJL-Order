// The support inbox and one case (09 §5). No customer words in the list. The case page has their words, a first name and
// masked contacts; the full phone or email stays behind the audited reveal on the order page.
import type { SupportCaseDetail, SupportCaseList, SupportMessage, SupportQuery } from "@maple/contracts";
import type { PoolClient } from "pg";
import { allowRoles, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { CASE_ROLES, CASE_SELECT, caseView, readCase, RUNNING, type CaseDbRow } from "./caseRows.ts";
import { photosOf } from "./reportPhotos.ts";

const ACTIVE = "c.status NOT IN ('RESOLVED', 'CLOSED')";
const VIEWS: Record<SupportQuery["view"], string> = {
  ACTIVE, LIVE_ORDERS: `${ACTIVE} AND ${RUNNING}`, WAITING_MERCHANT: "c.status = 'WAITING_MERCHANT'", WAITING_CUSTOMER: "c.status = 'WAITING_CUSTOMER'", DONE: "c.status IN ('RESOLVED', 'CLOSED')",
};

export async function listSupportCases(deps: AdminDeps, actor: AdminActor, q: SupportQuery): Promise<SupportCaseList> {
  allowRoles(actor, CASE_ROLES);
  const { rows } = await deps.pool.query<CaseDbRow>(
    `${CASE_SELECT} WHERE ${VIEWS[q.view]} AND ($1::text IS NULL OR c.category = $1) AND ($2::uuid IS NULL OR c.store_id = $2)
      ORDER BY ${q.view === "DONE" ? "c.resolved_at DESC NULLS LAST" : "array_position(ARRAY['URGENT','HIGH','NORMAL','LOW'], c.priority), c.created_at"} LIMIT 200`,
    [q.category ?? null, q.store_id ?? null]);
  return { cases: rows.map((c) => caseView(c, actor)), server_time: deps.clock.now().toISOString() };
}

async function customerOf(tx: PoolClient, orderId: string | null, now: Date): Promise<SupportCaseDetail["customer"]> {
  if (!orderId) return null;
  const { rows } = await tx.query<NonNullable<SupportCaseDetail["customer"]>>(
    `SELECT k.contact_first_name AS first_name, k.contact_email_masked AS email_masked, o.customer_phone_masked AS phone_masked,
       (SELECT count(*) FROM orders x WHERE x.user_id = o.user_id)::int AS orders,
       (SELECT count(*) FROM refunds r JOIN orders x ON x.id = r.order_id WHERE x.user_id = o.user_id AND r.status = 'SUCCEEDED' AND r.created_at > $2::timestamptz - interval '90 days')::int AS refunds_90d
     FROM orders o JOIN checkouts k ON k.id = o.checkout_id WHERE o.id = $1`, [orderId, now]);
  return rows[0] ?? null;
}

export async function caseDetail(tx: PoolClient, deps: AdminDeps, actor: AdminActor, id: string): Promise<SupportCaseDetail> {
  const c = await readCase(tx, id);
  const messages = await tx.query<{ id: string; thread: SupportMessage["thread"]; author: SupportMessage["author"]; author_id: string | null; body: string; created_at: Date }>(
    "SELECT id, thread, author, author_id, body, created_at FROM support_messages WHERE case_id = $1 ORDER BY created_at, id LIMIT 500", [id]);
  return {
    ...caseView(c, actor), description: c.description, photos: await photosOf(tx, id), customer: await customerOf(tx, c.order_id, deps.clock.now()),
    messages: messages.rows.map((m) => ({ id: m.id, thread: m.thread, author: m.author, mine: m.author === "STAFF" && m.author_id === actor.userId, body: m.body, sent_at: m.created_at.toISOString() })),
  };
}

export async function getSupportCase(deps: AdminDeps, actor: AdminActor, id: string): Promise<SupportCaseDetail> {
  allowRoles(actor, CASE_ROLES);
  return inSystemTx(deps.pool, (tx) => caseDetail(tx, deps, actor, id));
}
