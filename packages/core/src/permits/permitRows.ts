// A store's permits as the owner and the reviewer see them (05 §5, 09 §2). Works in either's transaction (RLS: `own`).
import { AppError, type PermitKind, type PermitSlot, type StorePermit, type StorePermits } from "@maple/contracts";
import type { PoolClient } from "pg";

interface Row {
  id: string; kind: PermitKind; number: string; issuer: string; expires_on: string; status: "SUBMITTED" | "VERIFIED" | "REJECTED"; submitted_at: Date;
  review_note: string | null; ended: boolean;
}

/** `ended` uses the store's own calendar day: the last day printed on the paper still counts. */
export async function readPermits(tx: PoolClient, storeId: string, now: Date): Promise<StorePermits> {
  const store = (await tx.query<{ own: boolean }>("SELECT accepts_delivery AND delivery_mode IN ('MERCHANT_DRIVERS', 'BOTH') AS own FROM stores WHERE id = $1", [storeId])).rows[0];
  if (!store) throw new AppError("NOT_FOUND", "Store not found");
  const { rows } = await tx.query<Row>(
    `SELECT DISTINCT ON (p.kind, p.status) p.id, p.kind, p.number, p.issuer, p.expires_on::text, p.status, p.submitted_at, p.review_note,
       p.expires_on < ($2::timestamptz AT TIME ZONE s.timezone)::date AS ended
     FROM store_permits p JOIN stores s ON s.id = p.store_id WHERE p.store_id = $1 AND p.status <> 'REPLACED'
     ORDER BY p.kind, p.status, p.submitted_at DESC, p.id DESC`, [storeId, now]);
  const slot = (kind: PermitKind): PermitSlot => {
    const of = (status: Row["status"]): Row | undefined => rows.find((r) => r.kind === kind && r.status === status);
    const [current, waiting, refused] = [of("VERIFIED"), of("SUBMITTED"), of("REJECTED")];
    const answered = refused && !waiting && (!current || current.submitted_at < refused.submitted_at) ? refused : undefined;
    return { current: current ? wire(current) : null, waiting: waiting ? wire(waiting) : null, refused: answered ? wire(answered) : null };
  };
  return { FOOD_PREMISES: slot("FOOD_PREMISES"), DRIVER_INSURANCE: slot("DRIVER_INSURANCE"), needs_insurance: store.own };
}

const wire = (r: Row): StorePermit => ({
  id: r.id, kind: r.kind, number: r.number, issuer: r.issuer, expires_on: r.expires_on, ended: r.ended, submitted_at: r.submitted_at.toISOString(),
  note: r.status === "REJECTED" ? r.review_note : null,
});
