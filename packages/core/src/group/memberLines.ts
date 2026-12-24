// A friend reads the group and changes their own dishes (EC-246, EC-247). Whose dishes is decided here, from the token:
// the request can't name a person, and every statement that writes names both the cart and the friend.
import { AppError, type GroupLineOperation, type JoinedGroup } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { applyMemberOps, describeLines, groupStage, type CartLine, type MemberOp } from "@maple/domain";
import type { PoolClient } from "pg";
import { loadCart, loadCartMenu, loadSellingStore, mappingDomainErrors, tokenHash, UUID_RE, type CartRecord, type MenuContext } from "../cart/index.ts";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { bumpRevision, groupOfCart, memberByToken, type GroupRecord, type MemberRecord } from "./groupRows.ts";
import { assertMayChoose, groupNotFound } from "./groupRules.ts";
import { joinedView } from "./joinedGroup.ts";
import { startedAfter, type GroupDeps } from "./joinGroup.ts";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export interface FriendProof { readonly cartId: string; readonly token: string | undefined }
interface Friend { readonly tx: PoolClient; readonly cart: CartRecord; readonly group: GroupRecord; readonly me: MemberRecord; readonly now: Date; readonly actorKey: string }

/** Finds the friend first, then locks the cart and looks again: the organizer may have removed them meanwhile. */
async function asFriend<T>(deps: GroupDeps, proof: FriendProof, lock: boolean, run: (friend: Friend) => Promise<T>): Promise<T> {
  const { cartId, token } = proof;
  if (!token || !TOKEN_RE.test(token) || !UUID_RE.test(cartId)) throw groupNotFound();
  const now = deps.clock.now();
  const hash = tokenHash(deps.tokenPepper, "group_member", token);
  const find = (tx: PoolClient) => memberByToken(tx, cartId, hash, startedAfter(now));
  const actorKey = `group:${hash.toString("hex").slice(0, 32)}`;
  return withActor(deps.pool, { kind: "anonymous", actorKey }, async (tx) => {
    if (!(await find(tx))) throw groupNotFound();
    const cart = await loadCart(tx, cartId, lock);
    const [me, group] = [await find(tx), await groupOfCart(tx, cartId)];
    if (!me || !group) throw groupNotFound();
    return run({ tx, cart, group, me, now, actorKey });
  });
}

function assertChoosing({ cart, group, now }: Friend): void {
  const stage = groupStage({ closesAt: group.closesAt, closedAt: group.closedAt, cartStatus: cart.status, cartExpiresAt: cart.expiresAt, orderStatus: null }, now);
  if (stage !== "OPEN") throw new AppError("CART_LOCKED", "This group order is closed. Nothing was changed.", { reason: "GROUP_CLOSED" });
}

export const getJoinedGroup = (deps: GroupDeps, proof: FriendProof): Promise<JoinedGroup> =>
  asFriend(deps, proof, false, ({ tx, cart, group, me, now }) => joinedView(tx, cart, group, me, now));

function toMemberOp(op: GroupLineOperation): MemberOp {
  const picks = (options: readonly { group_key: string; option_key: string; quantity: number }[]) => options.map((o) => ({ groupKey: o.group_key, optionKey: o.option_key, qty: o.quantity }));
  switch (op.op) {
    case "add": return { op: "add", itemKey: op.item_key, qty: op.quantity, options: picks(op.options), ...(op.special_instructions === undefined ? {} : { instructions: op.special_instructions }) };
    case "set_quantity": return { op: "set_quantity", lineId: op.line_id, qty: op.quantity };
    case "replace_options": return { op: "replace_options", lineId: op.line_id, options: picks(op.options) };
    case "remove": return { op: "remove", lineId: op.line_id };
  }
}

/** Replaces this friend's lines and nobody else's. New ones go to the end of the cart. */
async function saveOwnLines({ tx, cart, me }: Friend, own: readonly CartLine[], context: MenuContext): Promise<void> {
  const old = await tx.query<{ id: string; menu_item_id: string; sort: number }>(
    "DELETE FROM cart_items WHERE cart_id = $1 AND group_member_id = $2 RETURNING id, menu_item_id, sort", [cart.id, me.id]);
  const was = new Map(old.rows.map((r) => [r.id, r]));
  const last = await tx.query<{ sort: number }>("SELECT COALESCE(max(sort), -1)::int AS sort FROM cart_items WHERE cart_id = $1", [cart.id]);
  let next = Math.max(last.rows[0]?.sort ?? -1, ...old.rows.map((r) => r.sort)) + 1;
  const units = new Map(describeLines(context.menu, own).map((l) => [l.lineId, l.unitCents]));
  for (const line of own) {
    const menuItemId = context.itemIds.get(line.itemKey) ?? was.get(line.id)?.menu_item_id;
    if (!menuItemId) throw new AppError("ITEM_UNAVAILABLE", "That item is not on the menu any more", { item_key: line.itemKey });
    const options = line.options.map((o) => ({ group_key: o.groupKey, option_key: o.optionKey, quantity: o.qty }));
    await tx.query(
      `INSERT INTO cart_items (id, cart_id, menu_item_id, stable_key, quantity, options, special_instructions, for_person, sort, seen_unit_cents, group_member_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [line.id, cart.id, menuItemId, line.itemKey, line.qty, JSON.stringify(options), line.instructions, me.name, was.get(line.id)?.sort ?? next++, units.get(line.id) ?? null, me.id]);
  }
}

async function applyOwn(friend: Friend, operations: readonly GroupLineOperation[]): Promise<void> {
  const { tx, cart, group, me, now } = friend;
  assertChoosing(friend);
  const store = await loadSellingStore(tx, cart, now);
  if (operations.some((op) => op.op !== "remove")) await assertMayChoose(tx, store, cart, now); // taking food off is always fine
  const context = await loadCartMenu(tx, store, now);
  const mine = (l: CartLine) => cart.memberOf.get(l.id) === me.id;
  const { own } = await mappingDomainErrors(async () => applyMemberOps({
    own: cart.draft.lines.filter(mine), others: cart.draft.lines.filter((l) => !mine(l)), name: me.name, ops: operations.map(toMemberOp), menu: context.menu,
    maxOrderCents: store.maxOrderCents, personLimitCents: group.limitCents === null ? null : BigInt(group.limitCents), newLineId: () => uuidv7(now.getTime()),
  }));
  await saveOwnLines(friend, own, context);
  await tx.query("UPDATE group_members SET done_at = NULL WHERE id = $1 AND cart_id = $2 AND done_at IS NOT NULL", [me.id, cart.id]); // still choosing after all
  await bumpRevision(tx, cart.id, now);
}

/** No expected revision: the row lock puts two edits one after the other, and each touches only its own lines (EC-246). */
export function changeGroupLines(deps: GroupDeps, proof: FriendProof, operations: readonly GroupLineOperation[], idempotencyKey: string): Promise<JoinedGroup> {
  return asFriend(deps, proof, true, async (friend) => {
    const { tx, cart, group, me, now, actorKey } = friend;
    const { replayed } = await withIdempotency(tx, {
      actorKey, operation: `group.lines:${cart.id}`, key: idempotencyKey, request: operations, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now,
    }, async () => { await applyOwn(friend, operations); return { status: 200, body: { ok: true } }; }); // names and dishes are not kept with the key
    return joinedView(tx, await loadCart(tx, cart.id), group, replayed ? me : { ...me, done: false }, now);
  });
}

/** "I'm done": a sign for the organizer. It locks nothing, and any later change takes it back. */
export function setGroupDone(deps: GroupDeps, proof: FriendProof, done: boolean): Promise<JoinedGroup> {
  return asFriend(deps, proof, true, async (friend) => {
    const { tx, cart, group, me, now } = friend;
    assertChoosing(friend);
    await tx.query("UPDATE group_members SET done_at = $3 WHERE id = $1 AND cart_id = $2", [me.id, cart.id, done ? now : null]);
    return joinedView(tx, cart, group, { ...me, done }, now);
  });
}
