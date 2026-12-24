// S3 (02 §6, CAT-010): a topping's allergens from the restaurant's editor to the store page, the chat, the cart, the order
// and the kitchen. An answer nobody gave stays "not stated" everywhere and is never read as "none".
import { editMenuDraft, getBoard, getMenuDraft, importMenuCsv, publishMenu, readPublicMenu, type MerchantActor } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BOBA, call, connected, createWorld, guestCheckoutLink, MILK_TEA, pay, type Structured, type World } from "./mcpFixture.ts";
import { seedIds } from "./paymentsFlow.fixture.ts";

type AllergenAnswer = readonly string[] | "UNKNOWN";
const MERCHANT = "00000000-0000-7000-8000-000000000100";
const as = (role: "OWNER" | "STAFF"): MerchantActor => ({ userId: "00000000-0000-7000-8000-000000000003", merchantIds: [MERCHANT], roleFor: (id) => (id === seedIds.bobaLab ? role : null) });
const storeId = seedIds.bobaLab;
const topping = (key: string) => ({ group_key: "toppings", option_key: key, quantity: 1 });
let w: World;

/** The restaurant answers for pearls and "no pearls", says the tea itself has none, and leaves pudding open. */
beforeAll(async () => {
  w = await createWorld();
  const deps = { pool: w.commerce.pool, clock: w.clock };
  const draft = await getMenuDraft(deps, as("OWNER"), { storeId });
  const group = draft.menu.groups.find((g) => g.stable_key === "toppings");
  const tea = draft.menu.items.find((i) => i.stable_key === "classic_milk_tea");
  if (!group || !tea) throw new Error("seed changed");
  const answers: Record<string, ["PEANUTS"] | [] | null> = { pearls: ["PEANUTS"], no_pearls: [], pudding: null };
  const saved = await editMenuDraft(deps, as("OWNER"), { storeId, request: { expected_hash: draft.content_hash, operations: [
    { op: "upsert_group", group: { ...group, options: group.options.map((o) => ({
      stable_key: o.stable_key, name: o.name, price_delta_cents: o.price_delta_cents, is_default: o.is_default, nested_group_key: o.nested_group_key, allergens: answers[o.stable_key] ?? null,
    })) } },
    { op: "upsert_item", item: { ...tea, allergens: [] } },
  ] } });
  await publishMenu(deps, as("OWNER"), { storeId, idempotencyKey: "option-allergens", request: { draft_version_id: saved.draft_version_id, confirm_price_jumps: [] } });
}, 60_000);
afterAll(async () => { await w.db.dispose(); });

const EXPECTED: Record<string, AllergenAnswer> = { pearls: ["PEANUTS"], no_pearls: [], pudding: "UNKNOWN" };

describe("S3: allergens per option", () => {
  it("the store page shows all three answers, and options nobody answered for as UNKNOWN", async () => {
    const menu = await readPublicMenu({ pool: w.commerce.pool }, { slug: BOBA, now: w.clock.now(), reviewer: false });
    const answers = (key: string) => Object.fromEntries(menu.groups.find((g) => g.stable_key === key)?.options.map((o) => [o.stable_key, o.allergens]) ?? []);
    expect(answers("toppings")).toEqual(EXPECTED);
    expect(new Set(Object.values(answers("sugar")))).toEqual(new Set(["UNKNOWN"]));
  });

  it("the chat gets the same answers from get_menu_item", async () => {
    const item = await call(await connected(w), "get_menu_item", { store_slug: BOBA, item_key: "classic_milk_tea" });
    const groups = item.data.option_groups as { group_key: string; options: { option_key: string; allergens: AllergenAnswer }[] }[];
    expect(Object.fromEntries(groups.find((g) => g.group_key === "toppings")?.options.map((o) => [o.option_key, o.allergens]) ?? [])).toEqual(EXPECTED);
  });

  it("a cart line adds up the dish and its choices: a peanut topping on a dish that says none is said", async () => {
    const client = await connected(w);
    const made = await call(client, "create_cart", { store_slug: BOBA });
    const line = (options: Structured[]) => ({ op: "add", item_key: "classic_milk_tea", quantity: 1, options });
    const cart = await call(client, "update_cart", {
      cart_id: made.data.cart_id, cart_token: made.data.cart_token, expected_revision: made.data.revision,
      operations: [line([...MILK_TEA, topping("pearls")]), line([...MILK_TEA, topping("no_pearls")])],
    });
    // Size, sugar and ice have no answer, so neither line may read as complete.
    expect((cart.data.lines as { allergens: unknown }[]).map((l) => l.allergens)).toEqual([{ contains: ["PEANUTS"], not_stated: true }, { contains: [], not_stated: true }]);
  });

  it("the order keeps the answers of its day, and the kitchen's board names them per option", async () => {
    const client = await connected(w);
    const made = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    const ref = { cart_id: made.data.cart_id, cart_token: made.data.cart_token };
    const cart = await call(client, "update_cart", { ...ref, expected_revision: made.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: [...MILK_TEA, topping("pearls"), topping("no_pearls")] }] });
    const quote = await call(client, "quote_order", { ...ref, expected_revision: cart.data.revision, fulfillment: "PICKUP" });
    const link = await call(client, "create_checkout_link", { ...ref, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash });
    await pay(w, { kind: "guest_cart", cartId: ref.cart_id as string }, link.data.checkout_url as string, link.data.checkout_id as string);
    const [order] = (await getBoard({ pool: w.commerce.pool, clock: w.clock }, as("STAFF"), { storeId, view: "live" })).orders;
    const item = order?.items[0];
    expect(Object.fromEntries(item?.options.map((name, i) => [name, item.option_allergens[i]]) ?? [])).toMatchObject({ Pearls: ["PEANUTS"], "No pearls": [], Medium: "UNKNOWN" });
  });

  it("an order from before this kept no answers: the board says not stated, never none", async () => {
    const guest = await guestCheckoutLink(await connected(w));
    await pay(w, { kind: "guest_cart", cartId: guest.cartId }, guest.link.data.checkout_url as string, guest.link.data.checkout_id as string);
    const { rows } = await w.db.owner.query<{ id: string }>("SELECT id FROM orders WHERE cart_id = $1", [guest.cartId]);
    await w.db.owner.query("SET session_replication_role = replica"); // order lines are append-only: this makes an old one
    await w.db.owner.query("UPDATE order_items SET options = (SELECT jsonb_agg(o - 'allergens') FROM jsonb_array_elements(options) o) WHERE order_id = $1", [rows[0]?.id]);
    await w.db.owner.query("SET session_replication_role = DEFAULT");
    const board = await getBoard({ pool: w.commerce.pool, clock: w.clock }, as("STAFF"), { storeId, view: "live" });
    expect(new Set(board.orders.find((o) => o.order_id === rows[0]?.id)?.items[0]?.option_allergens)).toEqual(new Set(["UNKNOWN"]));
  });

  it("a menu file says nothing about options, so they come in as not stated", async () => {
    const file = "category,item_name,description,price,size_options,option_groups,tax_category,allergens,dietary_tags,image_url\r\nSnacks,Toast,,5.00,,Spread (0-1): Peanut butter +1.00 | Jam,,WHEAT_GLUTEN,,";
    const r = await importMenuCsv({ pool: w.commerce.pool, clock: w.clock }, as("OWNER"), { storeId, read: async () => new TextEncoder().encode(file) });
    expect(r.draft.menu.groups.find((g) => g.name === "Spread")?.options.map((o) => o.allergens)).toEqual([null, null]);
    expect(r.draft.menu.items.find((i) => i.name === "Toast")?.allergens).toEqual(["WHEAT_GLUTEN"]);
  });
});
