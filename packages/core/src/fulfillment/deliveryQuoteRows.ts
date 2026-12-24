// delivery_quotes rows (05 §3.3–3.5, 0021). EXACT rows carry the sealed drop-off; ESTIMATE rows carry the fee range.
// Rows are scoped to a cart: RLS (via_cart) and an explicit cart_id match keep another cart's option id useless.
import type { CourierProvider } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import type { CourierBilledTo } from "@maple/domain";
import type { PoolClient } from "pg";

/** MERCHANT = the restaurant's own drivers: no provider and no provider cost. */
export type QuoteProvider = CourierProvider | "MERCHANT";
export type DeliveryWay = "PLATFORM_COURIER_API" | "MERCHANT_DRIVERS";
export const wayOf = (provider: QuoteProvider): DeliveryWay => (provider === "MERCHANT" ? "MERCHANT_DRIVERS" : "PLATFORM_COURIER_API");

export interface DeliveryQuoteRow {
  readonly id: string;
  readonly cartId: string;
  readonly provider: QuoteProvider;
  readonly externalQuoteId: string | null;
  readonly precision: "EXACT" | "ESTIMATE";
  /** Provider fee incl. surcharges, pre-tax; for ESTIMATE the top of the range. */
  readonly feeCents: bigint;
  readonly feeLowCents: bigint | null;
  /** What the customer was quoted (05 §3.4). Recomputed for couriers; it is the price for own drivers. */
  readonly customerFeeCents: bigint;
  readonly pickupEta: Date | null;
  readonly dropoffEta: Date | null;
  readonly expiresAt: Date;
  readonly sealedDropoff: Buffer | null;
  readonly createdAt: Date;
  /** Who the courier company bills, and through which account of the restaurant (M11 §4.6). */
  readonly billedTo: CourierBilledTo;
  readonly courierAccountId: string | null;
}

interface Db {
  id: string; cart_id: string; provider: QuoteProvider; external_quote_id: string | null; precision: "EXACT" | "ESTIMATE";
  fee_cents: string; fee_low_cents: string | null; customer_fee_cents: string; pickup_eta: Date | null; dropoff_eta: Date | null; expires_at: Date;
  address_snapshot_enc: Buffer | null; created_at: Date; billed_to: CourierBilledTo; courier_account_id: string | null;
}

const COLUMNS = `id, cart_id, provider, external_quote_id, precision, fee_cents::text, fee_low_cents::text, customer_fee_cents::text, pickup_eta, dropoff_eta,
  expires_at, address_snapshot_enc, created_at, billed_to, courier_account_id`;

const toRow = (r: Db): DeliveryQuoteRow => ({
  id: r.id, cartId: r.cart_id, provider: r.provider, externalQuoteId: r.external_quote_id, precision: r.precision,
  feeCents: BigInt(r.fee_cents), feeLowCents: r.fee_low_cents === null ? null : BigInt(r.fee_low_cents), customerFeeCents: BigInt(r.customer_fee_cents), pickupEta: r.pickup_eta,
  dropoffEta: r.dropoff_eta, expiresAt: r.expires_at, sealedDropoff: r.address_snapshot_enc, createdAt: r.created_at, billedTo: r.billed_to, courierAccountId: r.courier_account_id,
});

export interface NewDeliveryQuote {
  readonly cartId: string;
  readonly provider: QuoteProvider;
  readonly externalQuoteId: string | null;
  readonly precision: "EXACT" | "ESTIMATE";
  readonly feeCents: bigint;
  readonly feeLowCents: bigint | null;
  /** Customer fee at insert time (05 §3.4), for audit; the order quote recomputes it from fee_cents. */
  readonly customerFeeCents: bigint;
  readonly pickupEta: Date | null;
  readonly dropoffEta: Date | null;
  readonly expiresAt: Date;
  readonly addressHash: Buffer | null;
  /** Absent = DJL Order's own courier account, or no courier company at all. */
  readonly courierAccountId?: string | null;
  readonly sealedDropoff: Buffer | null;
}

export async function insertDeliveryQuote(tx: PoolClient, q: NewDeliveryQuote, now: Date): Promise<DeliveryQuoteRow> {
  const id = uuidv7(now.getTime());
  const accountId = q.courierAccountId ?? null;
  const billedTo = accountId ? "RESTAURANT" as const : "PLATFORM" as const;
  const seconds = q.pickupEta && q.dropoffEta ? Math.max(0, Math.round((q.dropoffEta.getTime() - q.pickupEta.getTime()) / 1000)) : null;
  await tx.query(
    `INSERT INTO delivery_quotes (id, cart_id, provider, external_quote_id, fee_cents, customer_fee_cents, pickup_eta, dropoff_eta, expires_at,
       mode, precision, address_hash, pickup_to_dropoff_seconds, address_snapshot_enc, fee_low_cents, created_at, billed_to, courier_account_id)
     VALUES ($1, $2, $3, $4, $5::bigint, $6::bigint, $7, $8, $9, $16, $10, $11, $12, $13, $14::bigint, $15, $17, $18)`,
    [id, q.cartId, q.provider, q.externalQuoteId, q.feeCents.toString(), q.customerFeeCents.toString(), q.pickupEta, q.dropoffEta, q.expiresAt,
      q.precision, q.addressHash, seconds, q.sealedDropoff, q.feeLowCents?.toString() ?? null, now, wayOf(q.provider), billedTo, accountId]);
  return {
    id, cartId: q.cartId, provider: q.provider, externalQuoteId: q.externalQuoteId, precision: q.precision, feeCents: q.feeCents,
    feeLowCents: q.feeLowCents, customerFeeCents: q.customerFeeCents, pickupEta: q.pickupEta, dropoffEta: q.dropoffEta, expiresAt: q.expiresAt, sealedDropoff: q.sealedDropoff, createdAt: now, billedTo, courierAccountId: accountId,
  };
}

/** This cart's delivery quote, or null (unknown id, another cart's id, or invisible under RLS — all look the same). */
export async function loadCartDeliveryQuote(tx: PoolClient, cartId: string, id: string): Promise<DeliveryQuoteRow | null> {
  const { rows } = await tx.query<Db>(`SELECT ${COLUMNS} FROM delivery_quotes WHERE id = $1 AND cart_id = $2`, [id, cartId]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** QUOTE-008: a quote for the same cart, address and way of delivering from the last 60 s is reused instead of calling again. */
export async function recentExactQuote(tx: PoolClient, cartId: string, addressHash: Buffer, way: DeliveryWay, accountId: string | null, now: Date): Promise<DeliveryQuoteRow | null> {
  const { rows } = await tx.query<Db>(
    `SELECT ${COLUMNS} FROM delivery_quotes WHERE cart_id = $1 AND precision = 'EXACT' AND address_hash = $2 AND mode = $5 AND courier_account_id IS NOT DISTINCT FROM $6
       AND created_at > $3 AND expires_at > $4 ORDER BY created_at DESC LIMIT 1`,
    [cartId, addressHash, new Date(now.getTime() - 60_000), new Date(now.getTime() + 5 * 60_000), way, accountId]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** An unexpired ESTIMATE row for this cart (PROVISIONAL re-quotes reuse it, so the range does not jump). */
export async function liveEstimateQuote(tx: PoolClient, cartId: string, way: DeliveryWay, accountId: string | null, now: Date): Promise<DeliveryQuoteRow | null> {
  const { rows } = await tx.query<Db>(
    `SELECT ${COLUMNS} FROM delivery_quotes WHERE cart_id = $1 AND precision = 'ESTIMATE' AND expires_at > $2 AND mode = $3 AND courier_account_id IS NOT DISTINCT FROM $4 ORDER BY created_at DESC LIMIT 1`,
    [cartId, new Date(now.getTime() + 5 * 60_000), way, accountId]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Fee bands for the store's city, else the '*' defaults (05 §3.3). */
export async function priceBands(tx: PoolClient, city: string): Promise<{ minKm: number; maxKm: number; lowCents: bigint; highCents: bigint }[]> {
  const { rows } = await tx.query<{ city: string; min_km: string; max_km: string; low_cents: string; high_cents: string }>(
    "SELECT city, min_km::text, max_km::text, low_cents::text, high_cents::text FROM delivery_price_bands WHERE city IN ($1, '*') ORDER BY min_km", [city]);
  const own = rows.filter((r) => r.city === city);
  return (own.length > 0 ? own : rows.filter((r) => r.city === "*")).map((r) => ({
    minKm: Number(r.min_km), maxKm: Number(r.max_km), lowCents: BigInt(r.low_cents), highCents: BigInt(r.high_cents),
  }));
}
