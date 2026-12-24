// Quotes are immutable rows (0004 trigger + revoked UPDATE). The canonical body is stored next to its hash, so any
// later reader (checkout, Stripe line items, order creation) charges exactly what the customer saw (QUOTE-001/002).
import { createHash } from "node:crypto";
import { AppError, type QuoteView } from "@maple/contracts";
import { canonicalJson, quoteKind, type QuoteBody } from "@maple/domain";
import type { ClientBase } from "pg";

export interface QuoteRecord {
  readonly id: string;
  readonly cartId: string;
  readonly cartRevision: number;
  readonly storeId: string;
  readonly hash: Buffer;
  readonly body: QuoteBody;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

export function quoteHash(body: QuoteBody): Buffer {
  return createHash("sha256").update(canonicalJson(body), "utf8").digest();
}

interface QuoteRowDb { id: string; cart_id: string; cart_revision: number; store_id: string; hash: Buffer; body: QuoteBody; expires_at: Date; created_at: Date }

function toRecord(r: QuoteRowDb): QuoteRecord {
  return {
    id: r.id, cartId: r.cart_id, cartRevision: r.cart_revision, storeId: r.store_id, hash: r.hash, body: r.body,
    expiresAt: r.expires_at, createdAt: r.created_at,
  };
}

const COLUMNS = "id, cart_id, cart_revision, store_id, hash, body, expires_at, created_at";

export async function loadQuote(tx: ClientBase, quoteId: string): Promise<QuoteRecord> {
  const { rows } = await tx.query<QuoteRowDb>(`SELECT ${COLUMNS} FROM quotes WHERE id = $1`, [quoteId]);
  const r = rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Quote not found");
  return toRecord(r);
}

/** Unexpired quotes for this cart revision, newest first (QUOTE-006 reuse). */
export async function liveQuotesFor(tx: ClientBase, cartId: string, revision: number, now: Date): Promise<QuoteRecord[]> {
  const { rows } = await tx.query<QuoteRowDb>(
    `SELECT ${COLUMNS} FROM quotes WHERE cart_id = $1 AND cart_revision = $2 AND expires_at > $3 ORDER BY created_at DESC LIMIT 5`,
    [cartId, revision, now]);
  return rows.map(toRecord);
}

export async function quotesInLastMinute(tx: ClientBase, cartId: string, now: Date): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM quotes WHERE cart_id = $1 AND created_at > $2", [cartId, new Date(now.getTime() - 60_000)]);
  return rows[0]?.n ?? 0;
}

/** `sealedDropoff` = the EXACT delivery quote's drop-off (0021 trigger requires it for FINAL delivery quotes). */
export async function insertQuote(tx: ClientBase, id: string, body: QuoteBody, now: Date, sealedDropoff: Buffer | null = null): Promise<QuoteRecord> {
  const hash = quoteHash(body);
  await tx.query(
    `INSERT INTO quotes (id, cart_id, cart_revision, store_id, menu_version_id, fulfillment_type, delivery_quote_id, fee_policy_id,
       tax_rules_version, lines, subtotal_cents, discount_cents, service_fee_cents, delivery_fee_cents, tax_cents, tax_breakdown,
       tip_cents, total_cents, currency, estimated_ready_at, expires_at, hash, body, application_fee_cents, service_fee_payer, created_at,
       address_snapshot_enc, credit_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'CAD', $19, $20, $21, $22, $23, $24, $25, $26, $27)`,
    [id, body.cart_id, body.cart_revision, body.store_id, body.menu_version_id, body.fulfillment, body.delivery_quote_id, body.fee_policy_id,
      body.tax_rules_version, JSON.stringify(body.lines), body.subtotal_cents, body.discount_cents, body.service_fee_cents,
      body.delivery_fee_cents, body.tax_cents, JSON.stringify(body.tax_breakdown), body.tip_cents, body.total_cents,
      body.estimated_ready_at, body.expires_at, hash, JSON.stringify(body), body.application_fee_cents, body.service_fee_payer, now, sealedDropoff, body.credit_cents ?? 0]);
  return { id, cartId: body.cart_id, cartRevision: body.cart_revision, storeId: body.store_id, hash, body, expiresAt: new Date(body.expires_at), createdAt: now };
}

function optionsText(line: QuoteBody["lines"][number]): string {
  return line.options.map((o) => (o.qty > 1 ? `${o.name} ×${o.qty}` : o.name)).join(", ").slice(0, 400);
}

/** Customer-safe projection: the application fee and internal ids are never shown (04 §3). */
export function quoteView(q: QuoteRecord): QuoteView {
  const b = q.body;
  return {
    quote_id: q.id, quote_hash: q.hash.toString("hex"), quote_kind: quoteKind(b), expires_at: q.expiresAt.toISOString(), fulfillment: b.fulfillment,
    lines: b.lines.map((l) => ({ name: l.name, quantity: l.qty, options_text: optionsText(l), amount_cents: l.subtotal_cents - l.discount_cents, tax_cents: l.tax_cents })),
    subtotal_cents: b.subtotal_cents, discount_cents: b.discount_cents, service_fee_cents: b.service_fee_cents,
    service_fee_payer: b.service_fee_payer, delivery_fee_cents: b.delivery_fee_cents,
    ...(b.delivery?.fee_range_cents ? { delivery_fee_range_cents: [b.delivery.fee_range_cents[0], b.delivery.fee_range_cents[1]] as [number, number] } : {}),
    tax_cents: b.tax_cents,
    tax_breakdown: b.tax_breakdown.map((t) => ({ type: t.type, rate_ppm: t.rate_ppm, base_cents: t.base_cents, tax_cents: t.tax_cents })),
    tip_cents: b.tip_cents, ...(b.credit_cents ? { credit_cents: b.credit_cents } : {}), total_cents: b.total_cents, currency: "CAD", estimated_ready_at: b.estimated_ready_at,
  };
}
