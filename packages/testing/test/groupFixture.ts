// A group order the way people make one: a guest starts a cart at Boba Lab, shares it, and friends join by the link.
import {
  cartActor, changeGroupLines, createCart, getCart, joinGroup, startGroup, updateCart, type CustomerActor, type FriendProof, type GroupDeps,
} from "@maple/core";
import { BOBA, MILK_TEA, type World } from "./mcpFixture.ts";

/** The shapes the use cases take; tests here don't depend on @maple/contracts. */
type GroupLineOperation = Parameters<typeof changeGroupLines>[2][number];
type StartGroupBody = Parameters<typeof startGroup>[3];

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** The dev seed's fixed ids (packages/db/src/seed/seedIds.ts). */
export const seedIds = { alice: id(1), bob: id(2), staff: id(4), admin: id(5), chatime: id(100), bobaLab: id(101) };

let n = 0;
export const newKey = () => `group-test-${++n}`;
export const TEA: Extract<GroupLineOperation, { op: "add" }> = { op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA };
export const groupDeps = (w: World): GroupDeps => ({ pool: w.sys.pool, clock: w.clock, tokenPepper: w.commerce.tokenPepper });

export interface Host { readonly cartId: string; readonly actor: CustomerActor; readonly cartToken: string | undefined; readonly key: string }

export async function hostCart(w: World, userId: string | null = null, slug = BOBA): Promise<Omit<Host, "key">> {
  const made = await createCart(w.commerce, { body: { store_slug: slug, fulfillment: "PICKUP" }, channel: "WEB", userId });
  const actor = await cartActor(w.commerce, made.cart.cart_id, { userId, cartToken: made.cart_token });
  return { cartId: made.cart.cart_id, actor, cartToken: made.cart_token };
}
export const keyOf = (url: string | null) => new URL(url ?? "").hash.replace("#k=", "");

export async function host(w: World, over: Partial<StartGroupBody> = {}, userId: string | null = null): Promise<Host> {
  const cart = await hostCart(w, userId);
  const group = await startGroup(w.commerce, cart.actor, cart.cartId, { organizer_name: "Alex", limit_cents: null, closes_in_minutes: 60, ...over });
  return { ...cart, key: keyOf(group.join_url) };
}

export async function friend(w: World, h: Pick<Host, "cartId" | "key">, name: string): Promise<FriendProof & { token: string }> {
  return { cartId: h.cartId, token: (await joinGroup(groupDeps(w), h.cartId, { key: h.key, name }, undefined)).token };
}
export const choose = (w: World, who: FriendProof, ...ops: GroupLineOperation[]) => changeGroupLines(groupDeps(w), who, ops.length > 0 ? ops : [TEA], newKey());
export const cartOf = (w: World, h: Pick<Host, "actor" | "cartId">) => getCart(w.commerce, h.actor, h.cartId);
export async function hostAdds(w: World, h: Pick<Host, "actor" | "cartId">, quantity = 1) {
  const { revision } = await cartOf(w, h);
  return updateCart(w.commerce, h.actor, { cartId: h.cartId, idempotencyKey: newKey(), body: { expected_revision: revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity, options: MILK_TEA }] } });
}
export async function codeOf(work: Promise<unknown>): Promise<string> {
  try { await work; return "OK"; } catch (e) { return (e as { code?: string }).code ?? String(e); }
}
