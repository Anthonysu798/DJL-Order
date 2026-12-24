// Group orders in the database (0057). The organizer reaches these rows with the cart they hold (RLS); a friend has no
// policy at all, so what they do runs on the system pool and every statement names the cart and the friend.
import type { ClientBase } from "pg";

export interface GroupRecord {
  readonly cartId: string;
  readonly organizerName: string;
  readonly limitCents: number | null;
  readonly closesAt: Date;
  readonly closedAt: Date | null;
  readonly startedAt: Date;
}

export interface MemberRecord { readonly id: string; readonly name: string; readonly done: boolean }

interface GroupRowDb { cart_id: string; organizer_name: string; limit_cents: number | null; closes_at: Date; closed_at: Date | null; created_at: Date }
const COLUMNS = "cart_id, organizer_name, limit_cents, closes_at, closed_at, created_at";
const toGroup = (r: GroupRowDb): GroupRecord => ({
  cartId: r.cart_id, organizerName: r.organizer_name, limitCents: r.limit_cents, closesAt: r.closes_at, closedAt: r.closed_at, startedAt: r.created_at,
});

export async function groupOfCart(tx: ClientBase, cartId: string): Promise<GroupRecord | null> {
  const { rows } = await tx.query<GroupRowDb>(`SELECT ${COLUMNS} FROM group_carts WHERE cart_id = $1`, [cartId]);
  return rows[0] ? toGroup(rows[0]) : null;
}

/** The group this link key opens. The key alone is not enough: it has to belong to this very cart. */
export async function groupByKey(tx: ClientBase, cartId: string, keyHash: Buffer): Promise<GroupRecord | null> {
  const { rows } = await tx.query<GroupRowDb>(`SELECT ${COLUMNS} FROM group_carts WHERE cart_id = $1 AND join_key_hash = $2`, [cartId, keyHash]);
  return rows[0] ? toGroup(rows[0]) : null;
}

/** Friends who are in, in the order they came. */
export async function membersOf(tx: ClientBase, cartId: string): Promise<MemberRecord[]> {
  const { rows } = await tx.query<{ id: string; name: string; done_at: Date | null }>(
    "SELECT id, name, done_at FROM group_members WHERE cart_id = $1 AND removed_at IS NULL ORDER BY joined_at, id", [cartId]);
  return rows.map((r) => ({ id: r.id, name: r.name, done: r.done_at !== null }));
}

/** The friend behind a token: of this cart, not removed, and only until the group's page ends. */
export async function memberByToken(tx: ClientBase, cartId: string, tokenHash: Buffer, startedAfter: Date): Promise<MemberRecord | null> {
  const { rows } = await tx.query<{ id: string; name: string; done_at: Date | null }>(
    `SELECT m.id, m.name, m.done_at FROM group_members m JOIN group_carts g ON g.cart_id = m.cart_id
      WHERE m.cart_id = $1 AND m.token_hash = $2 AND m.removed_at IS NULL AND g.created_at > $3`, [cartId, tokenHash, startedAfter]);
  const r = rows[0];
  return r ? { id: r.id, name: r.name, done: r.done_at !== null } : null;
}

/** Takes people out together with their dishes. The caller holds the cart's row lock. True = dishes left the cart. */
export async function removeMembers(tx: ClientBase, cartId: string, who: { readonly only: string } | { readonly allBut: readonly string[] }, now: Date): Promise<{ people: number; dishes: number }> {
  const [which, value] = "only" in who ? ["id = $3::uuid", who.only] : ["NOT (id = ANY ($3::uuid[]))", who.allBut];
  const left = await tx.query<{ id: string }>(`UPDATE group_members SET removed_at = $2 WHERE cart_id = $1 AND removed_at IS NULL AND ${which} RETURNING id`, [cartId, now, value]);
  if (left.rows.length === 0) return { people: 0, dishes: 0 };
  const gone = await tx.query("DELETE FROM cart_items WHERE cart_id = $1 AND group_member_id = ANY ($2::uuid[])", [cartId, left.rows.map((r) => r.id)]);
  return { people: left.rows.length, dishes: gone.rowCount ?? 0 };
}

/** Every change to somebody's dishes makes older prices void (CART-004): a quote is only good for one revision. */
export async function bumpRevision(tx: ClientBase, cartId: string, now: Date): Promise<void> {
  await tx.query("UPDATE carts SET revision = revision + 1, updated_at = $2 WHERE id = $1", [cartId, now]);
}
