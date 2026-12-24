// A friend opens the link (EC-249, EC-250). Runs on the system pool, because a friend has no rights in the database at
// all. A wrong key, a key of another group, a closed group and one that ended all give the same "not found".
import { AppError, GROUP_FRIENDS_MAX, type GroupInvitation, type JoinedGroup, type JoinGroupBody } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { GROUP_READ_MS, groupStage, type Clock } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import { loadCart, loadSellingStore, newToken, tokenHash, UUID_RE, type CartRecord, type StoreFacts } from "../cart/index.ts";
import { groupByKey, memberByToken, membersOf, type GroupRecord } from "./groupRows.ts";
import { assertMayChoose, assertNameFree, groupNotFound, nameOrRefuse } from "./groupRules.ts";
import { joinedView } from "./joinedGroup.ts";

export interface GroupDeps {
  /** app_system: friends have no policy on any table, so nothing but this module can act for them. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly tokenPepper: Uint8Array;
}

const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

/** For the counters that slow guessing down: never the key itself. */
export const groupKeySubject = (deps: Pick<GroupDeps, "tokenPepper">, key: string): string => tokenHash(deps.tokenPepper, "group_join", key).toString("hex").slice(0, 32);

export const startedAfter = (now: Date): Date => new Date(now.getTime() - GROUP_READ_MS);

interface OpenGroup { readonly cart: CartRecord; readonly group: GroupRecord; readonly store: StoreFacts }

/** Checked before the row is locked and again after, so a guessed id never holds up somebody's cart. */
async function openGroup(tx: PoolClient, deps: GroupDeps, cartId: string, key: string, now: Date, lock: boolean): Promise<OpenGroup> {
  if (!UUID_RE.test(cartId) || !SECRET_RE.test(key)) throw groupNotFound();
  const hash = tokenHash(deps.tokenPepper, "group_join", key);
  if (!(await groupByKey(tx, cartId, hash))) throw groupNotFound();
  const cart = await loadCart(tx, cartId, lock);
  const group = await groupByKey(tx, cartId, hash);
  if (!group || groupStage({ closesAt: group.closesAt, closedAt: group.closedAt, cartStatus: cart.status, cartExpiresAt: cart.expiresAt, orderStatus: null }, now) !== "OPEN") throw groupNotFound();
  const store = await loadSellingStore(tx, cart, now);
  await assertMayChoose(tx, store, cart, now);
  return { cart, group, store };
}

/** What the page says before somebody types a name. */
export async function lookAtGroup(deps: GroupDeps, cartId: string, key: string): Promise<GroupInvitation> {
  const now = deps.clock.now();
  return withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { group, store } = await openGroup(tx, deps, cartId, key, now, false);
    return {
      organizer_name: group.organizerName, store: { slug: store.slug, name: store.name, timezone: store.timezone },
      closes_at: group.closesAt.toISOString(), limit_cents: group.limitCents,
    };
  });
}

/** `held`: the token this browser already has for the group. Joining twice from one browser is still one person. */
export async function joinGroup(deps: GroupDeps, cartId: string, body: JoinGroupBody, held: string | undefined): Promise<{ token: string; group: JoinedGroup }> {
  const now = deps.clock.now();
  return withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { cart, group } = await openGroup(tx, deps, cartId, body.key, now, true);
    const already = held && SECRET_RE.test(held) ? await memberByToken(tx, cart.id, tokenHash(deps.tokenPepper, "group_member", held), startedAfter(now)) : null;
    if (held && already) return { token: held, group: await joinedView(tx, cart, group, already, now) };
    const name = nameOrRefuse(body.name);
    const people = await membersOf(tx, cart.id);
    if (people.length >= GROUP_FRIENDS_MAX) throw new AppError("CART_LIMIT", "This group order is full", { limit: "people", max: GROUP_FRIENDS_MAX + 1 });
    assertNameFree(name, [group.organizerName, ...people.map((p) => p.name)]);
    const [id, token] = [uuidv7(now.getTime()), newToken()];
    await tx.query("INSERT INTO group_members (id, cart_id, name, token_hash, joined_at) VALUES ($1, $2, $3, $4, $5)",
      [id, cart.id, name, tokenHash(deps.tokenPepper, "group_member", token), now]);
    return { token, group: await joinedView(tx, cart, group, { id, name, done: false }, now) };
  });
}
