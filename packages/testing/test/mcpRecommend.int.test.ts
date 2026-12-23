// What an assistant needs to choose for a hungry customer (06 §5.1, §5.2, §5.7, §5.10; EC-238–240), on real Postgres.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDriver, BOBA, call, connected, createWorld, guestCheckoutLink, type Structured, type World } from "./mcpFixture.ts";

const PHO = "pho-linh-spadina";
const HERE = "M5T 2G4";
let world: World;
beforeAll(async () => { world = await createWorld({ delivery: true }); });
afterAll(async () => { await world.db.dispose(); });

const ask = async (name: string, args: Structured) => {
  const client = await connected(world);
  const r = await client.callTool({ name, arguments: args });
  return { data: (r.structuredContent ?? {}) as Structured, text: (r.content as { text?: string }[]).map((c) => c.text ?? "").join(" ") };
};
type Dish = { name: string; price_cents: number; category: string; popular?: true };

describe("search for a hungry customer", () => {
  it.each(["noodle soup", "热汤面", "想喝汤", "iced jasmine tea", "Drinks"])("EC-238: %s finds the place, however far down its menu", async (query) => {
    const { data } = await ask("search_restaurants", { postal_code: HERE, query });
    expect((data.results as { store_slug: string }[]).map((r) => r.store_slug)).toContain(PHO);
  });

  it.each(["Chinese", "中餐"])("EC-238: %s isn't there: says so, and lists what is open, nearest first", async (query) => {
    const { data, text } = await ask("search_restaurants", { postal_code: HERE, query });
    expect(data).toMatchObject({ results: [], empty_reason: "NO_MATCH" });
    const km = (data.nearby_open as { distance_km: number; open_now: boolean }[]).map((r) => r.distance_km);
    expect(km.length).toBeGreaterThan(0);
    expect(km).toEqual([...km].sort((a, b) => a - b));
    expect(text).toContain("not a match");
  });

  it("sort NEAREST puts the closest first, page after page", async () => {
    const first = (await ask("search_restaurants", { postal_code: HERE, sort: "NEAREST", page_size: 2 })).data;
    const next = (await ask("search_restaurants", { postal_code: HERE, sort: "NEAREST", page_size: 2, cursor: first.next_cursor })).data;
    const km = [first, next].flatMap((d) => (d.results as { distance_km: number }[]).map((r) => r.distance_km));
    expect(km.length).toBeGreaterThan(2);
    expect(km).toEqual([...km].sort((a, b) => a - b));
  });
});

describe("cheapest, dearest, most ordered", () => {
  it("EC-239: both ends of a 60-dish menu, with the section, in one small answer", async () => {
    const low = (await ask("get_restaurant_menu", { store_slug: PHO, sort: "PRICE_LOW" })).data;
    const high = (await ask("get_restaurant_menu", { store_slug: PHO, sort: "PRICE_HIGH" })).data;
    expect((low.ranked as Dish[])[0]).toMatchObject({ price_cents: 395, category: "Drinks" });
    expect((high.ranked as Dish[])[0]).toMatchObject({ price_cents: 1995, category: "Rice plates" });
    for (const d of [low, high]) expect(JSON.stringify(d).length).toBeLessThan(4_096);
  });

  it("EC-239: popular needs five accepted orders; before that it says it can't tell", async () => {
    const none = await ask("get_restaurant_menu", { store_slug: PHO, sort: "POPULAR" });
    expect(none.data.ranked).toEqual([]);
    expect(none.text).toContain("too few orders");
  });

  it("EC-239: anyone may ask what is popular, nobody learns how many", async () => {
    const { rows, fields } = await world.commerce.pool.query("SELECT * FROM popular_dishes($1, now())", ["00000000-0000-7000-8000-000000000101"]);
    expect(rows).toEqual([]);
    expect(fields.map((f) => f.name)).toEqual(["stable_key"]);
  });
});

describe("before paying", () => {
  it("06 §5.7, EC-241: before a dish is chosen, pickup says where and at what time; delivery says who, how much and how long", async () => {
    const client = await connected(world);
    const cart = await call(client, "create_cart", { store_slug: PHO, fulfillment: "PICKUP" });
    const ref = { cart_id: cart.data.cart_id, cart_token: cart.data.cart_token };
    await world.db.owner.query("UPDATE stores SET delivery_mode = 'BOTH', version = version + 1 WHERE slug = $1", [PHO]);
    await addDriver(world, PHO);
    await world.db.owner.query(
      `INSERT INTO delivery_zones (id, store_id, mode, kind, radius_m, active) SELECT gen_random_uuid(), id, 'PLATFORM_COURIER_API', 'RADIUS', 5000, true FROM stores WHERE slug = $1`, [PHO]);
    const r = await client.callTool({ name: "get_fulfillment_options", arguments: { ...ref, postal_code: HERE } });
    expect(r.isError ?? false).toBe(false);
    const data = r.structuredContent as { pickup: Structured; delivery: { options: { label: string; delivered_by: string }[] } };
    expect(data.pickup).toMatchObject({ store_address: expect.stringContaining("350 Spadina Ave"), ready_at_local: expect.stringMatching(/^12:20/) });
    expect(data.delivery.options.map((o) => o.delivered_by).sort()).toEqual(["COURIER", "RESTAURANT"]);
    expect(new Set(data.delivery.options.map((o) => o.label)).size).toBe(2);
    expect(JSON.stringify(r.content)).toMatch(/Delivery by Pho Linh Spadina: \$4\.99.*Courier delivery: \$/);
  });

  it("EC-240: before paying it is waiting for payment, not missing; a link that ran out says so", async () => {
    const client = await connected(world);
    const { cartId, cartToken, quote } = await guestCheckoutLink(client);
    const ref = { cart_id: cartId, cart_token: cartToken };
    const status = await call(client, "get_order_status", ref);
    expect(status.data).toMatchObject({ stage: "AWAITING_PAYMENT", charged: "NOT_CHARGED", total_cents: quote.data.total_cents, can_cancel: false });
    expect(status.data.link_expired).toBeUndefined();
    await world.db.owner.query("UPDATE checkouts SET expires_at = $2, version = version + 1 WHERE cart_id = $1", [cartId, new Date(world.clock.now().getTime() - 1_000)]);
    expect((await call(client, "get_order_status", ref)).data).toMatchObject({ stage: "AWAITING_PAYMENT", link_expired: true });
    // RT-101: somebody else's cart is still not found.
    const other = await connected(world);
    expect((await call(other, "get_order_status", { cart_id: cartId, cart_token: "x".repeat(43) })).isError).toBe(true);
  });

  it("a cart without a payment link has no order to report", async () => {
    const client = await connected(world);
    const cart = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    expect((await call(client, "get_order_status", { cart_id: cart.data.cart_id, cart_token: cart.data.cart_token })).isError).toBe(true);
  });
});
