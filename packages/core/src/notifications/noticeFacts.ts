// What a notice says beyond the order and the store, loaded when it is sent. The queue only carries ids: a person's words
// and the terms of a fee change never sit in the outbox (AGENTS §5 Privacy).
import type { OutboxRow } from "../outbox/index.ts";
import type { NotifyDeps } from "./notifyDeps.ts";

export type Facts = Readonly<Record<string, string>>;
const idOf = (row: OutboxRow, key: string): string | null => (typeof row.payload[key] === "string" ? row.payload[key] : null);

/** A staff message, only from the thread this reader may see. */
export async function messageFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow, thread: "CUSTOMER" | "RESTAURANT"): Promise<Facts> {
  const id = idOf(row, "message_id");
  if (!id) return {};
  const { rows } = await deps.pool.query<{ body: string }>("SELECT body FROM support_messages WHERE id = $1 AND thread = $2 AND author = 'STAFF'", [id, thread]);
  if (!rows[0]) throw new Error("support message not found");
  return { message: rows[0].body };
}

/** Amount and start of a fee change; who pays picks the text (fee.change → fee.change_customer). */
export async function feeFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow, template: string): Promise<{ readonly template: string; readonly facts: Facts }> {
  const id = idOf(row, "fee_proposal_id");
  if (!id) return { template, facts: {} };
  const { rows } = await deps.pool.query<{ payer: string; amount_cents: string; effective_from: Date }>("SELECT payer, amount_cents, effective_from FROM fee_policy_proposals WHERE id = $1", [id]);
  const p = rows[0];
  if (!p) throw new Error("fee change not found");
  return { template: template === "fee.change" ? `fee.change_${p.payer.toLowerCase()}` : template, facts: { amount_cents: p.amount_cents, starts_at: p.effective_from.toISOString() } };
}

const TILL_NAMES: Readonly<Record<string, string>> = { SQUARE: "Square", DELIVERECT: "Deliverect" };
/** Which till a notice is about: the one the order went to, else the store's latest link. */
export async function tillFacts(deps: Pick<NotifyDeps, "pool">, template: string, about: { readonly orderId: string | null; readonly storeId: string }): Promise<Facts> {
  if (!template.startsWith("pos.")) return {};
  const { rows } = await deps.pool.query<{ provider: string }>(
    `SELECT c.provider FROM pos_connections c WHERE c.id = (SELECT o.pos_connection_id FROM orders o WHERE o.id = $1) OR ($1::uuid IS NULL AND c.store_id = $2) ORDER BY c.created_at DESC LIMIT 1`, [about.orderId, about.storeId]);
  return { pos: TILL_NAMES[rows[0]?.provider ?? ""] ?? "POS" };
}

/** The last day of a permit and our note about it. Noon UTC is the same calendar day everywhere in Canada. */
export async function permitFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow): Promise<Facts> {
  const id = idOf(row, "permit_id");
  if (!id) return {};
  const { rows } = await deps.pool.query<{ expires_on: string; review_note: string | null }>("SELECT expires_on::text, review_note FROM store_permits WHERE id = $1", [id]);
  if (!rows[0]) throw new Error("permit not found");
  return { starts_at: `${rows[0].expires_on}T12:00:00.000Z`, message: rows[0].review_note ?? "" };
}

/** The amount and Stripe's own page for it. The page is Stripe's because only Stripe may ask for bank details (EC-263). */
export async function payoutFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow): Promise<Facts> {
  const id = idOf(row, "payout_id");
  if (!id) return {};
  const { rows } = await deps.pool.query<{ amount: string; livemode: boolean }>("SELECT abs(amount_cents)::text AS amount, livemode FROM merchant_payouts WHERE id = $1", [id]);
  if (!rows[0]) throw new Error("payout not found");
  return { amount_cents: rows[0].amount, stripe_url: `https://dashboard.stripe.com/${rows[0].livemode ? "" : "test/"}payouts` };
}

/** The e-Transfer that paid what we owed for credits (EC-264): the amount and Interac's own number, to find it in the bank. */
export async function creditPayoutFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow): Promise<Facts> {
  const id = idOf(row, "credit_payout_id");
  if (!id) return {};
  const { rows } = await deps.pool.query<{ amount_cents: string; reference: string }>("SELECT amount_cents, reference FROM growth_proposals WHERE id = $1 AND kind = 'PAID_OUT' AND status = 'APPROVED'", [id]);
  if (!rows[0]) throw new Error("credit payout not found");
  return { amount_cents: rows[0].amount_cents, reference: rows[0].reference };
}

/** What still keeps a store off after a food-safety stop: codes of the go-live checklist, put into words by the renderer. */
export function blockerFacts(row: OutboxRow): Facts {
  const codes = row.payload["blockers"];
  return Array.isArray(codes) ? { blockers: codes.map(String).join(",") } : {};
}

/** What the bank took back and the last day to answer it; without a day the text leaves it out. */
export async function disputeFacts(deps: Pick<NotifyDeps, "pool">, row: OutboxRow, template: string): Promise<{ readonly template: string; readonly facts: Facts }> {
  const id = idOf(row, "dispute_id");
  if (!id) return { template, facts: {} };
  const { rows } = await deps.pool.query<{ amount_cents: string; due: Date | null }>("SELECT amount_cents, evidence_due_by AS due FROM disputes WHERE stripe_dispute_id = $1", [id]);
  const d = rows[0];
  if (!d) throw new Error("dispute not found");
  return d.due ? { template, facts: { amount_cents: d.amount_cents, starts_at: d.due.toISOString() } } : { template: `${template}_no_date`, facts: { amount_cents: d.amount_cents } };
}
