// The two lists of credit money (0058). Rows are only ever added; the balances beside them are kept by triggers whose checks
// refuse to go below zero. Every row has a key made from what caused it, so a retry, a second webhook or two workers write
// it once. Balances are always locked before they are read: person first, then store.
import type { ClientBase } from "pg";

export interface CreditEntry {
  readonly userId: string;
  readonly kind: "EARN" | "RESERVE" | "RELEASE" | "SPEND" | "RETURN" | "CANCEL";
  readonly cents: number;
  readonly source: "REFERRAL_INVITER" | "REFERRAL_FRIEND" | "REWARD" | "ORDER" | "STAFF" | "ACCOUNT";
  readonly sourceId: string;
  readonly key: string;
  readonly now: Date;
}

const SIGNS: Readonly<Record<CreditEntry["kind"], readonly [available: number, reserved: number]>> = {
  EARN: [1, 0], RESERVE: [-1, 1], RELEASE: [1, -1], SPEND: [0, -1], RETURN: [1, 0], CANCEL: [-1, 0],
};

/** False when this entry was already there: nothing changed. */
export async function addCreditEntry(tx: ClientBase, e: CreditEntry): Promise<boolean> {
  if (e.cents <= 0) return false;
  const [available, reserved] = SIGNS[e.kind];
  const added = await tx.query(
    `INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (effect_key) DO NOTHING`,
    [e.userId, e.kind, available * e.cents, reserved * e.cents, e.source, e.sourceId, e.key, e.now]);
  return added.rowCount === 1;
}

export async function ensureCreditAccount(tx: ClientBase, userId: string): Promise<void> {
  await tx.query("INSERT INTO credit_accounts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
}

/** What the person can use, with the row held until the transaction ends. 0 when they never had a credit. */
export async function lockCreditAccount(tx: ClientBase, userId: string): Promise<number> {
  const { rows } = await tx.query<{ available: number }>("SELECT available_cents AS available FROM credit_accounts WHERE user_id = $1 FOR UPDATE", [userId]);
  return rows[0]?.available ?? 0;
}

export interface StoreEntry {
  readonly storeId: string;
  readonly kind: "OWED" | "OWED_UNDONE" | "REPAID" | "REPAID_UNDONE" | "PAID_OUT";
  readonly cents: bigint;
  readonly orderId: string | null;
  readonly key: string;
  readonly now: Date;
  /** PAID_OUT only. The restaurant reads the note, so no staff name goes in it. */
  readonly by?: { readonly userId: string; readonly approvedBy: string; readonly note: string };
}

/** Our debt to this restaurant, with the row held. It can be below zero: already repaid for an order that was refunded later. */
export async function lockStoreDebt(tx: ClientBase, storeId: string): Promise<bigint> {
  await tx.query("INSERT INTO store_credit_accounts (store_id) VALUES ($1) ON CONFLICT (store_id) DO NOTHING", [storeId]);
  const { rows } = await tx.query<{ owed: string }>("SELECT owed_cents AS owed FROM store_credit_accounts WHERE store_id = $1 FOR UPDATE", [storeId]);
  return BigInt(rows[0]?.owed ?? 0);
}

export async function addStoreEntry(tx: ClientBase, e: StoreEntry): Promise<boolean> {
  if (e.cents <= 0n) return false;
  await tx.query("INSERT INTO store_credit_accounts (store_id) VALUES ($1) ON CONFLICT (store_id) DO NOTHING", [e.storeId]);
  const delta = e.kind === "OWED" || e.kind === "REPAID_UNDONE" ? e.cents : -e.cents;
  const added = await tx.query(
    `INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, note, created_by, approved_by, effect_key, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (effect_key) DO NOTHING`,
    [e.storeId, e.kind, delta, e.orderId, e.by?.note ?? null, e.by?.userId ?? null, e.by?.approvedBy ?? null, e.key, e.now]);
  return added.rowCount === 1;
}
