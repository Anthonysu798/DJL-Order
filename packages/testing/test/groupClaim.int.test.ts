// Signing in while a group order runs (0064, CART-012, CART-002, CART-003): friends never lose their dishes because the
// organizer filled another cart as a guest, or opened carts at other restaurants.
import { cartActor, createCart, getJoinedGroup } from "@maple/core";
import { withActor } from "@maple/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cartOf, choose, codeOf, friend, groupDeps, host, hostAdds, hostCart, seedIds } from "./groupFixture.ts";
import { BOBA, createWorld, type World } from "./mcpFixture.ts";

let w: World;
beforeAll(async () => { w = await createWorld(); });
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => { w.clock.set("2027-01-15T17:00:00Z"); await sql("UPDATE carts SET status = 'EXPIRED' WHERE status = 'OPEN'"); });

const { alice, bob } = seedIds;
const sql = async (text: string, params: unknown[] = []) => (await w.db.owner.query(text, params)).rows;
const row = async (id: string) => (await sql("SELECT status, user_id, claimed_at IS NOT NULL AS claimed FROM carts WHERE id = $1", [id]))[0];
const signIn = (guest: { cartId: string; cartToken: string | undefined }, userId = alice) => cartActor(w.commerce, guest.cartId, { userId, cartToken: guest.cartToken });

describe("claim_guest_cart with a group running", () => {
  it("the group's cart stays; the guest's cart stays the guest's, and moves over once the group is over", async () => {
    const group = await host(w, {}, alice);
    const mei = await friend(w, group, "Mei");
    await choose(w, mei);
    const guest = await hostCart(w);
    await hostAdds(w, guest);
    expect(await signIn(guest)).toEqual({ kind: "guest_cart", cartId: guest.cartId });
    expect(await row(guest.cartId)).toEqual({ status: "OPEN", user_id: null, claimed: false });
    expect(await row(group.cartId)).toMatchObject({ status: "OPEN", user_id: alice });
    expect(await getJoinedGroup(groupDeps(w), mei)).toMatchObject({ stage: "OPEN", lines: [{ quantity: 1 }] });
    expect(await codeOf(choose(w, mei))).toBe("OK");
    expect((await cartOf(w, guest)).lines).toHaveLength(1); // nothing of theirs is lost either

    await sql("UPDATE group_carts SET created_at = created_at - interval '6 hours', closes_at = closes_at - interval '6 hours' WHERE cart_id = $1", [group.cartId]);
    expect(await signIn(guest)).toEqual({ kind: "user", userId: alice });
    expect(await row(guest.cartId)).toEqual({ status: "OPEN", user_id: alice, claimed: true });
    expect((await row(group.cartId)).status).toBe("ABANDONED");
  });

  it("a closed group waits to be paid, so it stays too; without a group the old cart ends as before", async () => {
    const group = await host(w, {}, alice);
    await sql("UPDATE group_carts SET closed_at = $2 WHERE cart_id = $1", [group.cartId, w.clock.now()]);
    expect((await signIn(await hostCart(w))).kind).toBe("guest_cart");
    expect((await row(group.cartId)).status).toBe("OPEN");
    const plain = await hostCart(w, bob);
    expect((await signIn(await hostCart(w), bob)).kind).toBe("user");
    expect((await row(plain.cartId)).status).toBe("ABANDONED");
  });

  it("a guest's own group moves to the account with its friends", async () => {
    const plain = await hostCart(w, alice);
    const group = await host(w);
    const mei = await friend(w, group, "Mei");
    expect((await signIn(group)).kind).toBe("user");
    expect((await row(plain.cartId)).status).toBe("ABANDONED");
    expect(await codeOf(choose(w, mei))).toBe("OK");
  });

  it("CART-003: carts at other restaurants never push a group out, by claiming or by creating", async () => {
    const other = async (n: number) => sql(
      `INSERT INTO carts (id, store_id, user_id, channel, menu_version_id, expires_at, created_at, updated_at)
       SELECT gen_random_uuid(), s.id, $1, 'WEB', s.active_menu_version_id, $2::timestamptz + interval '7 days', $2, $2::timestamptz + make_interval(mins => $3)
         FROM stores s WHERE s.slug <> $4 AND s.active_menu_version_id IS NOT NULL AND s.status = 'LIVE' ORDER BY s.slug LIMIT 1 OFFSET $3 - 1 RETURNING id`, [alice, w.clock.now(), n, BOBA]);
    const group = await host(w, {}, alice); // the least recently touched
    const [a] = await other(1);
    const [b] = await other(2);
    const slug = (await sql("SELECT slug FROM stores s WHERE status = 'LIVE' AND NOT review_only AND slug <> $1 AND NOT EXISTS (SELECT 1 FROM carts c WHERE c.store_id = s.id AND c.status = 'OPEN') ORDER BY slug LIMIT 1", [BOBA]))[0]?.slug;
    expect(slug).toBeDefined();
    const made = await createCart(w.commerce, { body: { store_slug: slug }, channel: "WEB", userId: alice });
    expect(made.cart.warnings).toEqual([{ code: "CART_REPLACED" }]);
    expect([(await row(group.cartId)).status, (await row(a.id)).status, (await row(b.id)).status]).toEqual(["OPEN", "ABANDONED", "OPEN"]);

    await sql("UPDATE carts SET status = 'EXPIRED' WHERE id = $1", [made.cart.cart_id]);
    await sql("UPDATE carts SET status = 'OPEN' WHERE id = $1", [a.id]);
    const guest = await createCart(w.commerce, { body: { store_slug: slug }, channel: "WEB", userId: null });
    expect((await signIn({ cartId: guest.cart.cart_id, cartToken: guest.cart_token })).kind).toBe("user");
    expect([(await row(group.cartId)).status, (await row(a.id)).status, (await row(b.id)).status]).toEqual(["OPEN", "ABANDONED", "OPEN"]);
  });

  it("RLS: nobody learns about a group in somebody else's cart, and the rights are as they were", async () => {
    const group = await host(w, {}, alice);
    const runs = (ctx: Parameters<typeof withActor>[1]) => withActor(w.commerce.pool, ctx, async (tx) => (await tx.query("SELECT cart_runs_group($1, $2) AS yes", [group.cartId, w.clock.now()])).rows[0].yes);
    expect(await runs({ kind: "customer", userId: alice })).toBe(true);
    expect(await runs({ kind: "customer", userId: bob })).toBe(false);
    expect(await runs({ kind: "anonymous" })).toBe(false);
    const rights = await sql(
      `SELECT p.proname AS name, p.prosecdef AS definer, r.rolname AS role, has_function_privilege(r.oid, p.oid, 'EXECUTE') AS may
         FROM pg_proc p CROSS JOIN pg_roles r WHERE p.proname IN ('cart_runs_group', 'claim_guest_cart') AND r.rolname IN ('app_rw', 'app_system', 'app_catalog_ro') ORDER BY 1, 3`);
    expect(rights.map((r) => [r.name, r.definer, r.role, r.may])).toEqual([
      ["cart_runs_group", false, "app_catalog_ro", false], ["cart_runs_group", false, "app_rw", true], ["cart_runs_group", false, "app_system", true],
      ["claim_guest_cart", true, "app_catalog_ro", false], ["claim_guest_cart", true, "app_rw", true], ["claim_guest_cart", true, "app_system", true],
    ]);
  });
});
