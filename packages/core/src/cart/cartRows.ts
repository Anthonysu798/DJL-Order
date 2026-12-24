// Cart persistence: one carts row plus its cart_items, read and written as a domain CartDraft (specs/03 §1).
// cart_items.options stores stable keys ([{group_key, option_key, quantity}]) so lines survive menu re-publishes (CART-009).
import { AppError } from "@maple/contracts";
import { describeLines, type CartDraft, type CartLine, type CartStatus, type Fulfillment } from "@maple/domain";
import type { ClientBase } from "pg";
import type { MenuContext } from "./storeContext.ts";

export type CartChannel = "CHATGPT" | "CLAUDE" | "OTHER_MCP" | "WEB" | "APP";

export interface CartRecord {
  readonly id: string;
  readonly storeId: string;
  readonly userId: string | null;
  readonly channel: CartChannel;
  readonly status: CartStatus;
  readonly revision: number;
  readonly menuVersionId: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly draft: CartDraft;
  /** Cutlery and napkins (S7). Beside the draft on purpose: it is no part of the price, the revision or the quote. */
  readonly cutlery: boolean;
  /** Line id → the unit price it was last saved at (EC-023); missing for lines from before 0032. */
  readonly seenUnitCents: ReadonlyMap<string, number>;
  /** Line id → the friend who added it to a group order (0057); the organizer's own lines are missing. */
  readonly memberOf: ReadonlyMap<string, string>;
}

interface CartRowDb {
  id: string; store_id: string; user_id: string | null; channel: CartChannel; status: CartStatus; revision: number;
  menu_version_id: string; fulfillment_type: Fulfillment | null; notes_for_kitchen: string | null; cutlery: boolean; expires_at: Date; created_at: Date;
}

interface ItemRowDb {
  id: string; stable_key: string; quantity: number; options: { group_key: string; option_key: string; quantity: number }[];
  special_instructions: string | null; for_person: string | null; seen_unit_cents: number | null;
  group_member_id: string | null;
}

/** RLS hides other people's carts, so "not yours" and "does not exist" are the same 404. */
export async function loadCart(tx: ClientBase, cartId: string, lock = false): Promise<CartRecord> {
  const { rows } = await tx.query<CartRowDb>(
    `SELECT id, store_id, user_id, channel, status, revision, menu_version_id, fulfillment_type, notes_for_kitchen, cutlery, expires_at, created_at
     FROM carts WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [cartId]);
  const r = rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Cart not found");
  const items = await tx.query<ItemRowDb>(
    "SELECT id, stable_key, quantity, options, special_instructions, for_person, seen_unit_cents, group_member_id FROM cart_items WHERE cart_id = $1 ORDER BY sort, id", [cartId]);
  const lines: CartLine[] = items.rows.map((i) => ({
    id: i.id, itemKey: i.stable_key, qty: i.quantity, instructions: i.special_instructions, forPerson: i.for_person,
    options: i.options.map((o) => ({ groupKey: o.group_key, optionKey: o.option_key, qty: o.quantity })),
  }));
  return {
    id: r.id, storeId: r.store_id, userId: r.user_id, channel: r.channel, status: r.status, revision: r.revision,
    menuVersionId: r.menu_version_id, expiresAt: r.expires_at, createdAt: r.created_at,
    draft: { lines, fulfillment: r.fulfillment_type, kitchenNote: r.notes_for_kitchen },
    cutlery: r.cutlery,
    seenUnitCents: new Map(items.rows.flatMap((i) => (i.seen_unit_cents === null ? [] : [[i.id, i.seen_unit_cents]]))),
    memberOf: new Map(items.rows.flatMap((i) => (i.group_member_id === null ? [] : [[i.id, i.group_member_id]]))),
  };
}

export interface SaveCartInput {
  readonly cartId: string;
  readonly revision: number;
  readonly menuVersionId: string;
  readonly expiresAt: Date;
  readonly draft: CartDraft;
  /** The active menu: item ids for the lines, and the prices the customer is about to see. */
  readonly context: MenuContext;
  readonly now: Date;
}

/** Replaces the lines and bumps the header. The caller holds the row lock and has checked expected_revision. A line keeps
 *  the friend it belongs to, and its old menu row when a newer menu dropped the dish: other lines stay editable (CART-009). */
export async function saveCart(tx: ClientBase, input: SaveCartInput): Promise<void> {
  await tx.query(
    `UPDATE carts SET revision = $2, menu_version_id = $3, fulfillment_type = $4, notes_for_kitchen = $5, expires_at = $6, updated_at = $7
     WHERE id = $1`,
    [input.cartId, input.revision, input.menuVersionId, input.draft.fulfillment, input.draft.kitchenNote, input.expiresAt, input.now]);
  const old = await tx.query<{ id: string; menu_item_id: string; group_member_id: string | null }>(
    "DELETE FROM cart_items WHERE cart_id = $1 RETURNING id, menu_item_id, group_member_id", [input.cartId]);
  const was = new Map(old.rows.map((r) => [r.id, r]));
  const units = new Map(describeLines(input.context.menu, input.draft.lines).map((l) => [l.lineId, l.unitCents]));
  let sort = 0;
  for (const line of input.draft.lines) {
    const menuItemId = input.context.itemIds.get(line.itemKey) ?? was.get(line.id)?.menu_item_id;
    if (!menuItemId) throw new AppError("ITEM_UNAVAILABLE", "That item is not on the menu any more", { item_key: line.itemKey });
    const options = line.options.map((o) => ({ group_key: o.groupKey, option_key: o.optionKey, quantity: o.qty }));
    await tx.query(
      `INSERT INTO cart_items (id, cart_id, menu_item_id, stable_key, quantity, options, special_instructions, for_person, sort, seen_unit_cents, group_member_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [line.id, input.cartId, menuItemId, line.itemKey, line.qty, JSON.stringify(options), line.instructions, line.forPerson, sort++, units.get(line.id) ?? null, was.get(line.id)?.group_member_id ?? null]);
  }
}

/** Until the order is placed, also while the cart is at checkout. The caller's RLS context proves the cart. */
export async function setCartCutlery(tx: ClientBase, cartId: string, cutlery: boolean, now: Date): Promise<void> {
  const { rowCount } = await tx.query("UPDATE carts SET cutlery = $2, updated_at = $3 WHERE id = $1 AND status IN ('OPEN', 'LOCKED')", [cartId, cutlery, now]);
  if (rowCount === 0) throw new AppError("CART_LOCKED", "This order can't change any more");
}

export async function setCartStatus(tx: ClientBase, cartId: string, status: CartStatus, now: Date): Promise<void> {
  await tx.query("UPDATE carts SET status = $2, updated_at = $3 WHERE id = $1", [cartId, status, now]);
}
