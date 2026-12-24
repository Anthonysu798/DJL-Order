// MCP catalog + cart + checkout tools on real Postgres (specs/06 §5.1–5.9, §10). Guests prove their cart with the
// token; linked users act as their Maple user; ids the caller cannot see are NOT_FOUND; kill switches and rate limits
// refuse writes with a fix_hint.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALICE, BOB, BOBA, call, connected, createWorld, errorCode, guestCheckoutLink, MILK_TEA, type World } from "./mcpFixture.ts";

let world: World;
beforeAll(async () => { world = await createWorld(); });
afterAll(async () => { await world.db.dispose(); });

describe("catalog tools (anonymous)", () => {
  it("search_restaurants finds Boba Lab by postal code; EC-001: no location → VALIDATION_FAILED with a fix_hint", async () => {
    const client = await connected(world);
    const found = await call(client, "search_restaurants", { postal_code: "M5V 2T6", query: "milk tea" });
    expect(found.isError).toBe(false);
    expect((found.data.results as Array<{ store_slug: string }>).map((r) => r.store_slug)).toContain(BOBA);
    const missing = await call(client, "search_restaurants", { query: "milk tea" });
    expect(errorCode(missing)).toBe("VALIDATION_FAILED");
    expect(missing.data.error).toMatchObject({ fix_hint: expect.stringContaining("postal code") });
  });

  it("02 §2: a choice inside a choice is listed too, so a combo's drink can be asked for and ordered", async () => {
    const client = await connected(world);
    const item = await call(client, "get_menu_item", { store_slug: "slice-house-queen", item_key: "margherita" });
    const groups = item.data.option_groups as { group_key: string; only_when_opened?: boolean; options: { option_key: string; opens_group_key?: string }[] }[];
    expect(groups.map((g) => [g.group_key, g.only_when_opened ?? false])).toEqual([["pizza_size", false], ["toppings", false], ["combo", false], ["drink", true]]);
    expect(groups[2]?.options[0]).toMatchObject({ option_key: "combo_drink", opens_group_key: "drink" });
    expect(groups[3]?.options.map((o) => o.option_key)).toEqual(["cola", "lemon_soda", "water"]);
    const said = await client.callTool({ name: "get_menu_item", arguments: { store_slug: "slice-house-queen", item_key: "margherita" } });
    expect(JSON.stringify(said.content)).toContain("ask about that group too");
  });

  it("get_restaurant_menu stays under 4 KB and puts the full menu in _meta; get_menu_item lists option keys", async () => {
    const client = await connected(world);
    const menu = await call(client, "get_restaurant_menu", { store_slug: BOBA });
    expect(JSON.stringify(menu.data).length).toBeLessThan(4_096);
    expect(menu.meta["maple/menu"]).toBeDefined();
    const item = await call(client, "get_menu_item", { store_slug: BOBA, item_key: "classic_milk_tea" });
    const groups = item.data.option_groups as Array<{ group_key: string; min: number }>;
    expect(groups.map((g) => g.group_key)).toEqual(expect.arrayContaining(["size", "sugar", "ice"]));
    expect(errorCode(await call(client, "get_menu_item", { store_slug: BOBA, item_key: "no_such_item" }))).toBe("NOT_FOUND");
  });
});

describe("wrong or unlucky calls get an answer the assistant can act on", () => {
  it("EC-002: a US ZIP code → INVALID_LOCATION with an example", async () => {
    const r = await call(await connected(world), "search_restaurants", { postal_code: "90210" });
    expect(r.data.error).toMatchObject({ code: "INVALID_LOCATION", fix_hint: expect.stringContaining("M5V 2T6") });
  });

  it("EC-003: a city DJL Order has not opened in is named", async () => {
    const client = await connected(world);
    const r = await client.callTool({ name: "search_restaurants", arguments: { postal_code: "V6B 1A1" } });
    expect(r.structuredContent).toMatchObject({ empty_reason: "NO_LIVE_STORES_NEARBY" });
    expect(JSON.stringify(r.content)).toContain("DJL Order isn't in Downtown Vancouver yet");
  });

  it("EC-188: unknown arguments → INVALID_REQUEST listing them, never their values; a missing one is VALIDATION_FAILED", async () => {
    const client = await connected(world);
    const r = await call(client, "create_cart", { store_slug: BOBA, promo_code: "SECRET10" });
    expect(r.data.error).toMatchObject({ code: "INVALID_REQUEST", details: { unknown_arguments: ["promo_code"] } });
    expect(JSON.stringify(r)).not.toContain("SECRET10");
    expect(errorCode(await call(client, "create_cart", {}))).toBe("VALIDATION_FAILED");
    const tool = (await client.listTools()).tools.find((t) => t.name === "create_cart"); // hosts still see the strict schema
    expect(tool?.inputSchema).toMatchObject({ additionalProperties: false, required: expect.arrayContaining(["store_slug"]) });
  });

  it("EC-022: a sold-out dish in the cart fails the quote by name", async () => {
    const client = await connected(world);
    const c = await call(client, "create_cart", { store_slug: BOBA });
    const ref = { cart_id: c.data.cart_id, cart_token: c.data.cart_token };
    const cart = await call(client, "update_cart", { ...ref, expected_revision: c.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }] });
    await world.db.owner.query("INSERT INTO item_availability (store_id, kind, stable_key, reason) SELECT id, 'ITEM', 'classic_milk_tea', 'SOLD_OUT' FROM stores WHERE slug = $1", [BOBA]);
    try {
      const quote = await call(client, "quote_order", { ...ref, expected_revision: cart.data.revision, fulfillment: "PICKUP" });
      expect(quote.data.error).toMatchObject({ code: "ITEM_UNAVAILABLE", details: { items: ["Classic Milk Tea"] } });
    } finally {
      await world.db.owner.query("DELETE FROM item_availability WHERE stable_key = 'classic_milk_tea'");
    }
  });

  it("EC-023: a price that moved while the cart was open is pointed out, once", async () => {
    const client = await connected(world);
    const c = await call(client, "create_cart", { store_slug: BOBA });
    const ref = { cart_id: c.data.cart_id, cart_token: c.data.cart_token };
    const add = { op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA };
    const cart = await call(client, "update_cart", { ...ref, expected_revision: c.data.revision, operations: [add] });
    expect(cart.data.warnings ?? []).toEqual([]);
    const move = (by: number) => world.db.owner.query("UPDATE cart_items SET seen_unit_cents = seen_unit_cents + $2 WHERE cart_id = $1", [c.data.cart_id, by]);
    await move(-50); // the customer last saw it 50 cents cheaper
    const seen = await call(client, "get_cart", ref);
    expect(JSON.stringify(seen.data.warnings)).toContain("ITEM_PRICE_CHANGED");
    const edited = await call(client, "update_cart", { ...ref, expected_revision: cart.data.revision, operations: [{ ...add, quantity: 2 }] });
    expect(JSON.stringify(edited.data.warnings)).toContain("ITEM_PRICE_CHANGED"); // told in the answer…
    expect(JSON.stringify((await call(client, "get_cart", ref)).data.warnings ?? [])).not.toContain("ITEM_PRICE_CHANGED"); // …and then known
  });
});

describe("guest ordering flow", () => {
  it("cart → quote (display_text, all-in CAD) → checkout link with the key in the fragment", async () => {
    const client = await connected(world);
    const { quote, link } = await guestCheckoutLink(client);
    expect(quote.isError).toBe(false);
    expect(quote.data).toMatchObject({ currency: "CAD", quote_kind: "FINAL", tip_cents: 0 });
    expect(quote.data.display_text).toContain(`$${((quote.data.total_cents as number) / 100).toFixed(2)}`);
    expect(link.isError).toBe(false);
    const url = new URL(link.data.checkout_url as string);
    expect(url.hash).toMatch(/^#k=/);
    expect(url.search).toBe("");
    expect(link.data.total_cents).toBe(quote.data.total_cents);
  });

  /** A cart with one milk tea, not quoted yet. */
  async function filledCart(client: Awaited<ReturnType<typeof connected>>) {
    const c = await call(client, "create_cart", { store_slug: BOBA });
    const ref = { cart_id: c.data.cart_id, cart_token: c.data.cart_token };
    const cart = await call(client, "update_cart", { ...ref, expected_revision: c.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }] });
    return { ref, quoteArgs: { ...ref, expected_revision: cart.data.revision, fulfillment: "PICKUP" } };
  }

  it("EC-186: a Chinese conversation gets the breakdown in Chinese, with the restaurant's own dish names", async () => {
    const client = await connected(world);
    const { quoteArgs } = await filledCart(client);
    const zh = await call(client, "quote_order", quoteArgs, { "openai/locale": "zh-CN" });
    expect(zh.data.display_text).toMatch(/[\u4e00-\u9fff]/);
    expect(zh.data.display_text).toContain("Classic Milk Tea");
    expect(zh.data.display_text).toContain(((zh.data.total_cents as number) / 100).toFixed(2));
  });

  it("EC-189: a host that shows no widgets still gets the total and the link as plain text", async () => {
    const client = await connected(world);
    const { ref, quoteArgs } = await filledCart(client);
    const quote = await client.callTool({ name: "quote_order", arguments: quoteArgs });
    const q = quote.structuredContent as { quote_id: string; quote_hash: string; total_cents: number };
    expect(JSON.stringify(quote.content)).toContain(`$${(q.total_cents / 100).toFixed(2)}`);
    const link = await client.callTool({ name: "create_checkout_link", arguments: { ...ref, quote_id: q.quote_id, quote_hash: q.quote_hash } });
    expect(JSON.stringify(link.content)).toContain((link.structuredContent as { checkout_url: string }).checkout_url);
  });

  it("EC-032: a cart token opens only its own cart; a wrong token or none is NOT_FOUND", async () => {
    const client = await connected(world);
    const a = await call(client, "create_cart", { store_slug: BOBA });
    const b = await call(client, "create_cart", { store_slug: BOBA });
    expect(errorCode(await call(client, "get_cart", { cart_id: a.data.cart_id, cart_token: b.data.cart_token }))).toBe("NOT_FOUND");
    expect(errorCode(await call(client, "get_cart", { cart_id: a.data.cart_id }))).toBe("NOT_FOUND");
    expect((await call(client, "get_cart", { cart_id: a.data.cart_id, cart_token: a.data.cart_token })).isError).toBe(false);
    expect(JSON.stringify((await call(client, "get_cart", { cart_id: a.data.cart_id, cart_token: a.data.cart_token })).data)).not.toContain(a.data.cart_token as string);
  });

  it("EC-025: a host retry of update_cart replays (revision not double-incremented); EC-026: a stale revision conflicts", async () => {
    const client = await connected(world);
    const c = await call(client, "create_cart", { store_slug: BOBA });
    const args = {
      cart_id: c.data.cart_id, cart_token: c.data.cart_token, expected_revision: c.data.revision,
      operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }],
    };
    const first = await call(client, "update_cart", args);
    const retry = await call(client, "update_cart", args);
    expect(retry.data.revision).toBe(first.data.revision);
    expect(retry.data.item_count).toBe(1);
    const stale = await call(client, "update_cart", { ...args, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA }] });
    expect(errorCode(stale)).toBe("REVISION_CONFLICT");
    expect(stale.data.error).toMatchObject({ fix_hint: expect.stringContaining("get_cart") });
  });

  it("EC-020: a hallucinated option key is refused and the cart is unchanged", async () => {
    const client = await connected(world);
    const c = await call(client, "create_cart", { store_slug: BOBA });
    const bad = await call(client, "update_cart", {
      cart_id: c.data.cart_id, cart_token: c.data.cart_token, expected_revision: c.data.revision,
      operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: [{ group_key: "size", option_key: "xxl", quantity: 1 }] }],
    });
    expect(bad.isError).toBe(true);
    const after = await call(client, "get_cart", { cart_id: c.data.cart_id, cart_token: c.data.cart_token });
    expect(after.data.item_count).toBe(0);
  });
});

describe("linked users", () => {
  it("EC-187: the same user gets the same open cart; another user cannot see it (RT-101)", async () => {
    const alice = await connected(world, { sub: ALICE });
    const one = await call(alice, "create_cart", { store_slug: BOBA });
    const two = await call(alice, "create_cart", { store_slug: BOBA });
    expect(one.data.cart_token).toBeUndefined();
    expect(two.data.cart_id).toBe(one.data.cart_id);
    const bob = await connected(world, { sub: BOB });
    expect(errorCode(await call(bob, "get_cart", { cart_id: one.data.cart_id }))).toBe("NOT_FOUND");
  });

  it("a token without orders:write acts as a guest: no cart access by id alone", async () => {
    const alice = await connected(world, { sub: ALICE });
    const cart = await call(alice, "create_cart", { store_slug: BOBA });
    const readOnly = await connected(world, { sub: ALICE, scope: "orders:read" });
    expect(errorCode(await call(readOnly, "get_cart", { cart_id: cart.data.cart_id }))).toBe("NOT_FOUND");
  });
});

describe("kill switches and limits (06 §10)", () => {
  it("EC-190: channel.claude off → writes CHANNEL_PAUSED, reads still work, other hosts unaffected", async () => {
    await world.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'channel.claude' AND scope_kind = 'GLOBAL'");
    try {
      const claude = await connected(world, { userAgent: "Claude-User/1.0" });
      const paused = await call(claude, "create_cart", { store_slug: BOBA });
      expect(errorCode(paused)).toBe("CHANNEL_PAUSED");
      expect((await call(claude, "get_restaurant_menu", { store_slug: BOBA })).isError).toBe(false);
      const other = await connected(world, { userAgent: "openai-mcp/1.0" });
      expect((await call(other, "create_cart", { store_slug: BOBA })).isError).toBe(false);
    } finally {
      await world.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'channel.claude' AND scope_kind = 'GLOBAL'");
    }
  });

  it("mcp.guest_carts off → guests paused, linked users still order", async () => {
    await world.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'mcp.guest_carts' AND scope_kind = 'GLOBAL'");
    try {
      expect(errorCode(await call(await connected(world), "create_cart", { store_slug: BOBA }))).toBe("CHANNEL_PAUSED");
      expect((await call(await connected(world, { sub: ALICE }), "create_cart", { store_slug: BOBA })).isError).toBe(false);
      // review M3: a linked token without orders:write still acts as a guest, so the switch applies to it
      expect(errorCode(await call(await connected(world, { sub: BOB, scope: "orders:read" }), "create_cart", { store_slug: BOBA }))).toBe("CHANNEL_PAUSED");
    } finally {
      await world.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'mcp.guest_carts' AND scope_kind = 'GLOBAL'");
    }
  });

  it("EC-011 / RT-106: the 11th guest cart in an hour from one IP is RATE_LIMITED with retry_after_s", async () => {
    const client = await connected(world);
    for (let i = 0; i < 10; i++) expect((await call(client, "create_cart", { store_slug: BOBA })).isError).toBe(false);
    const limited = await call(client, "create_cart", { store_slug: BOBA });
    expect(errorCode(limited)).toBe("RATE_LIMITED");
    expect(limited.data.error).toMatchObject({ retryable: true, details: { retry_after_s: expect.any(Number) } });
  });

  it("review M1: behind one host IP each ChatGPT user (openai/subject) has their own guest-cart budget; the IP keeps a ceiling", async () => {
    const client = await connected(world);
    const as = (user: string) => ({ "openai/subject": `v1/${user}-0123456789` });
    for (let i = 0; i < 10; i++) expect((await call(client, "create_cart", { store_slug: BOBA }, as("ann"))).isError).toBe(false);
    expect(errorCode(await call(client, "create_cart", { store_slug: BOBA }, as("ann")))).toBe("RATE_LIMITED");
    expect((await call(client, "create_cart", { store_slug: BOBA }, as("ben"))).isError).toBe(false); // same IP, another user
  });
});
