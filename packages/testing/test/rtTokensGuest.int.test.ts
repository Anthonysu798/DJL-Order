// RT-022 for what a guest holds (specs/14 §4, 06 §4, 03 §5.1): the order's tracking link, the cart token and the checkout
// link with its page cookie: on somebody else's order, cart or checkout, after its time, and where it was never meant to
// work. Covered elsewhere: a link's key used twice, a new link signing the old page out, a cart token on another cart by MCP.
import { processPaymentEvent, trackingToken } from "@maple/core";
import { MockDeliveryAdapter } from "@maple/adapters";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BOBA, call, connected, createWorld, errorCode, guestCheckoutLink, MILK_TEA, pay, type World } from "./mcpFixture.ts";
import { deliver, guestDeliveryReadyToPay, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { ORIGIN, rtApi, type RtApi } from "./rtTwoStores.fixture.ts";

const START = "2027-01-15T17:00:00Z";
const [MINUTE, HOUR] = [60_000, 3_600_000];
const NOTE = "sesame allergy, ring twice";
const PUSH = { endpoint: "https://fcm.googleapis.com/fcm/send/rt-022", keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) } };
type Headers = Record<string, string>;
interface Order { readonly id: string; readonly cartId: string; readonly token: string }
interface Answer { readonly status: number; readonly text: string; readonly cookies: string[] }
let w: World;
let api: RtApi;
let n = 0;
beforeAll(async () => {
  w = await createWorld({ delivery: true });
  api = rtApi(w.db, { clock: w.clock, payments: w.mock, admin: { ...w.sys, requireMfa: false }, groupPool: w.sys.pool, pushPublicKey: PUSH.keys.p256dh });
});
afterAll(async () => { await w.db.dispose(); });
beforeEach(() => { w.clock.set(START); });

async function send(method: string, path: string, body?: unknown, headers: Headers = {}): Promise<Answer> {
  const file = body instanceof Uint8Array;
  const res = await api.app.request(path, {
    method, headers: { "Content-Type": file ? "application/octet-stream" : "application/json", Origin: ORIGIN, "Idempotency-Key": `rt-guest-${++n}`, ...headers },
    ...(body === undefined ? {} : { body: file ? new Uint8Array(body) : JSON.stringify(body) }),
  });
  return { status: res.status, text: await res.text(), cookies: res.headers.getSetCookie() };
}
const read = <T>(a: Answer) => JSON.parse(a.text) as T;
const codeIn = (a: Answer) => read<{ error?: { code: string } }>(a).error?.code;
/** Everything the database holds about these ids. */
async function rowsOf(...ids: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const [table, column] of [["orders", "id"], ["order_events", "order_id"], ["support_cases", "order_id"], ["outbox", "aggregate_id"], ["carts", "id"], ["cart_items", "cart_id"], ["quotes", "cart_id"], ["checkouts", "cart_id"], ["group_carts", "cart_id"]] as const) {
    const { rows } = await w.db.owner.query<{ row: string }>(`SELECT to_jsonb(x)::text AS row FROM ${table} x WHERE x.${column}::text = ANY($1::text[]) ORDER BY 1`, [ids]);
    out.push(...rows.map((r) => `${table} ${r.row}`));
  }
  return out;
}

/** Calls every registered route under `areas` with these headers and lists the ones that did not refuse. */
async function openedBy(areas: RegExp, fill: (path: string) => string, headers: Headers): Promise<{ tried: number; opened: string[] }> {
  const routes = [...new Map(api.app.routes.filter((r) => r.method !== "ALL" && areas.test(r.path)).map((r) => [`${r.method} ${r.path}`, r])).values()];
  const opened: string[] = [];
  for (const r of routes) {
    const a = await send(r.method, fill(r.path), r.method === "GET" ? undefined : {}, headers);
    if (![400, 401, 404].includes(a.status)) opened.push(`${r.method} ${r.path} answered ${a.status}`);
  }
  return { tried: routes.length, opened };
}

/** A paid delivery order of a guest, with the street, name, phone and email a real one has. */
async function paidDelivery(): Promise<Order> {
  const h: Harness = { clock: w.clock, mock: w.mock, deps: w.commerce, sys: w.sys, courier: new MockDeliveryAdapter({ clock: () => w.clock.now() }), handlers: { "webhook.process": (row) => processPaymentEvent(w.sys, row) } };
  const paid = await guestDeliveryReadyToPay(h, ++n);
  await deliver(h, w.mock.simulateConfirm(paid.clientSecret, "authorize"));
  const id = (await orderFor(w.db.owner, paid.checkoutId))?.id;
  if (!id) throw new Error("no order");
  return { id, cartId: paid.cartId, token: trackingToken(w.commerce.tokenPepper, id, paid.cartId) };
}

describe("RT-022: the tracking link of an order", () => {
  let x: Order;
  let y: Order;
  let caseId = "";
  const tracked = (token: string): Headers => ({ "X-Tracking-Token": token });
  /** Every route that takes the link, with a body it accepts. */
  const CALLS = (orderId: string): readonly (readonly [method: string, path: string, body?: unknown])[] => [
    ["GET", `/v1/orders/${orderId}/track`], ["GET", `/v1/orders/${orderId}/receipt`], ["GET", `/v1/orders/${orderId}/track/support`],
    ["POST", `/v1/orders/${orderId}/track/issue`, { category: "LATE", description: "rt" }], ["POST", `/v1/orders/${orderId}/track/support`, { case_id: caseId, body: "rt" }],
    ["POST", `/v1/orders/${orderId}/track/issues/${caseId}/photos`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], ["POST", `/v1/orders/${orderId}/track/push`, PUSH],
    ["DELETE", `/v1/orders/${orderId}/track/push`, { endpoint: PUSH.endpoint }], ["POST", `/v1/orders/${orderId}/track/no-courier`, { choice: "CANCEL" }], ["POST", `/v1/orders/${orderId}/track/cancel`, { reason: "CHANGED_MIND" }],
    ["GET", `/v1/orders/${orderId}/track/rating`], ["POST", `/v1/orders/${orderId}/track/rating`, { food: 5 }],
  ];
  const all = async (orderId: string, token: string, out: Answer[] = []): Promise<Answer[]> => {
    for (const [method, path, body] of CALLS(orderId)) out.push(await send(method, path, body, tracked(token)));
    return out;
  };
  const refused = CALLS("x").map(() => 404);

  beforeAll(async () => {
    w.clock.set(START);
    [x, y] = [await paidDelivery(), await paidDelivery()];
    const told = await send("POST", `/v1/orders/${x.id}/track/issue`, { category: "LATE", description: "Where is it?" }, tracked(x.token));
    caseId = read<{ case_id: string }>(told).case_id;
  });

  it("ground: the link opens its own order, and the calls below are all the routes there are for one", async () => {
    expect((await send("GET", `/v1/orders/${x.id}/track`, undefined, tracked(x.token))).status).toBe(200);
    const registered = api.app.routes.filter((r) => r.method !== "ALL" && r.path.startsWith("/v1/orders/")).map((r) => `${r.method} ${r.path.replace(":id", x.id).replace(":case", caseId)}`);
    expect([...new Set(registered)].sort()).toEqual(CALLS(x.id).map(([method, path]) => `${method} ${path}`).sort());
  });

  it("RT-022: a tracking link opens and changes only its own order; somebody else's order reads like one that does not exist", async () => {
    const before = await rowsOf(y.id, y.cartId);
    const [other, missing] = [await all(y.id, x.token), await all("00000000-0000-7000-8000-00000000dead", x.token)];
    expect(other.map((a) => a.status)).toEqual(refused);
    const body = (a: Answer) => ({ ...read<{ error: object }>(a).error, request_id: null });
    expect(other.map(body)).toEqual(missing.map(body));
    expect(await rowsOf(y.id, y.cartId)).toEqual(before);
  });

  it("RT-022: a tracking link with another cart in it, a changed or a cut signature opens nothing", async () => {
    const [cart = "", mac = ""] = x.token.split(".");
    const [otherCart = "", otherMac = ""] = y.token.split(".");
    const flipped = `${mac.startsWith("A") ? "B" : "A"}${mac.slice(1)}`;
    for (const token of [`${otherCart}.${mac}`, `${cart}.${otherMac}`, `${cart}.${flipped}`, `${cart}.${mac.slice(0, 42)}`, `${cart}.`, cart, mac, `${cart}.${"A".repeat(43)}`, `${x.cartId}.${mac}`]) {
      expect((await send("GET", `/v1/orders/${x.id}/track`, undefined, tracked(token))).status, token).toBe(404);
    }
  });

  it("RT-022: what a tracking link reads never holds the customer's name, email, phone, street, unit or door note", async () => {
    for (const [method, path] of CALLS(x.id).filter(([m]) => m === "GET")) {
      const a = await send(method, path, undefined, tracked(x.token));
      expect(a.status, path).toBe(200);
      for (const secret of ["Wei", "example.test", "4165550199", "Queen's Park", "Unit 4", "Buzz 104", x.cartId, x.cartId.replaceAll("-", "")]) expect(a.text, path).not.toContain(secret);
    }
  });

  it("RT-022: a tracking link stops a day after the order was placed, on every route, and stays dead 30 days later", async () => {
    w.clock.advance(24 * HOUR - MINUTE);
    expect((await send("GET", `/v1/orders/${x.id}/track`, undefined, tracked(x.token))).status).toBe(200); // ground: one minute before
    const before = await rowsOf(x.id, x.cartId);
    for (const later of [2 * MINUTE, 31 * 24 * HOUR]) {
      w.clock.advance(later);
      const late = await all(x.id, x.token);
      expect(late.map((a) => a.status)).toEqual(refused);
      for (const a of late) expect(a.text).not.toMatch(/Wei|example\.test|5550199|Queen's Park|Where is it/);
    }
    expect(await rowsOf(x.id, x.cartId)).toEqual(before);
  });

  it("RT-022: a tracking link opens no cart, price, checkout, group, driver, account, restaurant or staff route", async () => {
    const headers = { ...tracked(x.token), "X-Cart-Token": x.token.split(".")[1] ?? "", "X-Driver-Token": x.token.split(".")[1] ?? "", Authorization: `Bearer ${x.token}` };
    const before = await rowsOf(x.id, x.cartId);
    const r = await openedBy(/^\/v1\/(carts|checkouts|groups|driver|me|merchant|admin)\//, (path) => path.replace(/:[a-z_]+/g, path.startsWith("/v1/merchant") ? x.id : x.cartId), headers);
    expect(r.tried).toBeGreaterThan(100);
    expect(r.opened).toEqual([]);
    expect(await rowsOf(x.id, x.cartId)).toEqual(before);
  });
});

interface Cart { readonly id: string; readonly revision: number; readonly token: string; readonly as: Headers }
const ADD = { op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA, special_instructions: NOTE };
async function guestCart(): Promise<Cart> {
  const made = read<{ cart: { cart_id: string; revision: number }; cart_token: string }>(await send("POST", "/v1/carts", { store_slug: BOBA, fulfillment: "PICKUP" }));
  const as = { "X-Cart-Token": made.cart_token };
  const filled = await send("PATCH", `/v1/carts/${made.cart.cart_id}`, { expected_revision: made.cart.revision, operations: [ADD] }, as);
  expect(filled.status).toBe(200);
  return { id: made.cart.cart_id, revision: read<{ revision: number }>(filled).revision, token: made.cart_token, as };
}
interface Link { readonly cart: Cart; readonly id: string; readonly key: string; readonly url: string }
async function checkoutLink(): Promise<Link> {
  const cart = await guestCart();
  const quote = read<{ quote_id: string; quote_hash: string }>(await send("POST", `/v1/carts/${cart.id}/quotes`, { expected_revision: cart.revision, fulfillment: "PICKUP" }, cart.as));
  const made = await send("POST", `/v1/carts/${cart.id}/checkouts`, { quote_id: quote.quote_id, quote_hash: quote.quote_hash }, cart.as);
  expect(made.status).toBe(201);
  const link = read<{ checkout_id: string; checkout_url: string }>(made);
  return { cart, id: link.checkout_id, key: new URL(link.checkout_url).hash.slice(3), url: link.checkout_url };
}
/** Every call that changes a cart, with a body it accepts. */
const cartWrites = (c: Pick<Cart, "id" | "revision">): readonly (readonly [string, string, unknown])[] => [
  ["PATCH", `/v1/carts/${c.id}`, { expected_revision: c.revision, operations: [ADD] }], ["PATCH", `/v1/carts/${c.id}`, { expected_revision: c.revision, cutlery: true }],
  ["POST", `/v1/carts/${c.id}/quotes`, { expected_revision: c.revision, fulfillment: "PICKUP" }], ["POST", `/v1/carts/${c.id}/checkouts`, { quote_id: c.id, quote_hash: "0".repeat(64) }],
  ["POST", `/v1/carts/${c.id}/group`, { organizer_name: "Rt", limit_cents: null, closes_in_minutes: 60 }],
];

describe("RT-022: a guest's cart token", () => {
  it("RT-022: a cart token reads and changes only its own cart, on every cart route", async () => {
    const [a, b] = [await guestCart(), await guestCart()];
    expect((await send("GET", `/v1/carts/${a.id}`, undefined, a.as)).status).toBe(200); // ground
    const before = await rowsOf(b.id);
    for (const [method, path, body] of [["GET", `/v1/carts/${b.id}`, undefined], ["GET", `/v1/carts/${b.id}/group`, undefined], ...cartWrites(b)] as const) {
      expect((await send(method, path, body, a.as)).status, `${method} ${path}`).toBe(404);
    }
    expect(await rowsOf(b.id)).toEqual(before);
  });

  it("RT-022: once the cart became an order its token changes nothing any more", async () => {
    const l = await checkoutLink();
    await pay(w, { kind: "guest_cart", cartId: l.cart.id }, l.url, l.id);
    expect((await w.db.owner.query("SELECT status FROM carts WHERE id = $1", [l.cart.id])).rows).toEqual([{ status: "CONVERTED" }]);
    const before = await rowsOf(l.cart.id);
    const revision = (await w.db.owner.query<{ revision: number }>("SELECT revision FROM carts WHERE id = $1", [l.cart.id])).rows[0]?.revision ?? -1;
    for (const [method, path, body] of cartWrites({ id: l.cart.id, revision })) expect((await send(method, path, body, l.cart.as)).status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
    expect(await rowsOf(l.cart.id)).toEqual(before);
  });

  it("RT-022: once the cart became an order its token no longer opens the cart over HTTP (06 §4)", async () => {
    const l = await checkoutLink();
    await pay(w, { kind: "guest_cart", cartId: l.cart.id }, l.url, l.id);
    const a = await send("GET", `/v1/carts/${l.cart.id}`, undefined, l.cart.as);
    expect({ status: a.status, showsTheNote: a.text.includes(NOTE) }).toEqual({ status: 404, showsTheNote: false });
  });

  it("RT-022: a day after the cart became an order its token opens nothing at all", async () => {
    const l = await checkoutLink();
    await pay(w, { kind: "guest_cart", cartId: l.cart.id }, l.url, l.id);
    w.clock.advance(24 * HOUR + MINUTE);
    for (const path of ["", "/group"]) expect((await send("GET", `/v1/carts/${l.cart.id}${path}`, undefined, l.cart.as)).status).toBe(404);
  });

  it("RT-022: once the cart became an order its token works for the order's status only in a chat, and not for get_cart (06 §4)", async () => {
    const client = await connected(w);
    const g = await guestCheckoutLink(client);
    const proof = { cart_id: g.cartId, cart_token: g.cartToken };
    await pay(w, { kind: "guest_cart", cartId: g.cartId }, String(g.link.data["checkout_url"]), String(g.link.data["checkout_id"]));
    expect((await call(client, "get_order_status", proof)).isError).toBe(false); // ground: the one thing it is still for
    expect(errorCode(await call(client, "get_cart", proof))).toBe("NOT_FOUND");
  });

  it("RT-022: after the cart's time is up its token changes nothing, before and after the clean-up job", async () => {
    const c = await guestCart();
    w.clock.advance(2 * HOUR + MINUTE);
    const before = await rowsOf(c.id);
    for (const [method, path, body] of cartWrites(c)) expect((await send(method, path, body, c.as)).status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
    expect(await rowsOf(c.id)).toEqual(before);
    await w.db.owner.query("UPDATE carts SET status = 'EXPIRED' WHERE id = $1", [c.id]); // what carts.expire does
    for (const [method, path, body] of cartWrites(c)) expect((await send(method, path, body, c.as)).status, `${method} ${path} (expired)`).toBeGreaterThanOrEqual(400);
  });

  it("RT-022: after the cart's time is up its token no longer opens the cart, before and after the clean-up job (06 §4)", async () => {
    const c = await guestCart();
    w.clock.advance(2 * HOUR + MINUTE);
    const idle = await send("GET", `/v1/carts/${c.id}`, undefined, c.as);
    await w.db.owner.query("UPDATE carts SET status = 'EXPIRED' WHERE id = $1", [c.id]);
    w.clock.advance(31 * 24 * HOUR);
    const later = await send("GET", `/v1/carts/${c.id}`, undefined, c.as);
    expect([idle, later].map((a) => ({ status: a.status, showsTheNote: a.text.includes(NOTE) }))).toEqual([{ status: 404, showsTheNote: false }, { status: 404, showsTheNote: false }]);
  });

  it("RT-022: a cart token given to an assistant opens on the website only that same cart, never another one (DECISIONS-LOG 2026-12-20: guests on the web use the same header)", async () => {
    const client = await connected(w);
    const made = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    const [id, token] = [String(made.data["cart_id"]), String(made.data["cart_token"])];
    expect((await call(client, "get_cart", { cart_id: id, cart_token: token })).isError).toBe(false); // ground
    expect((await send("GET", `/v1/carts/${id}`, undefined, { "X-Cart-Token": token })).status).toBe(200);
    const other = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    expect((await send("GET", `/v1/carts/${String(other.data["cart_id"])}`, undefined, { "X-Cart-Token": token })).status).toBe(404);
  });

  it("RT-022: a cart token opens no checkout, order, group, driver, account, restaurant or staff route", async () => {
    const l = await checkoutLink();
    await pay(w, { kind: "guest_cart", cartId: l.cart.id }, l.url, l.id);
    const orderId = (await orderFor(w.db.owner, l.id))?.id ?? "";
    const headers = { ...l.cart.as, "X-Tracking-Token": l.cart.token, "X-Driver-Token": l.cart.token, Authorization: `Bearer ${l.cart.token}`, cookie: `maple_chk_${l.id.replaceAll("-", "")}=${l.cart.token}; maple_grp_${l.cart.id.replaceAll("-", "")}=${l.cart.token}` };
    const r = await openedBy(/^\/v1\/(checkouts|orders|groups|driver|me|merchant|admin)\//, (path) => path.replace(/:[a-z_]+/g, path.startsWith("/v1/checkouts") ? l.id : path.startsWith("/v1/groups") ? l.cart.id : orderId), headers);
    expect(r.tried).toBeGreaterThan(100);
    expect(r.opened).toEqual([]);
  });
});

describe("RT-022: a checkout link and its page", () => {
  const open = (id: string, key: string) => send("POST", `/v1/checkouts/${id}/session`, { key });
  const secretOf = (a: Answer) => /=([^;]+)/.exec(a.cookies[0] ?? "")?.[1] ?? "";
  const cookieFor = (id: string, secret: string): Headers => ({ cookie: `maple_chk_${id.replaceAll("-", "")}=${secret}` });
  it("RT-022: the key of one checkout does not open another, and trying it uses up neither", async () => {
    const [a, b] = [await checkoutLink(), await checkoutLink()];
    for (const key of [a.key, `${b.key.slice(0, 42)}${b.key.endsWith("A") ? "B" : "A"}`]) {
      const tried = await open(b.id, key);
      expect([tried.status, tried.cookies]).toEqual([404, []]);
    }
    expect((await open(b.id, b.key.slice(0, 42))).status).toBeGreaterThanOrEqual(400);
    expect([(await open(a.id, a.key)).status, (await open(b.id, b.key)).status]).toEqual([200, 200]);
  });

  it("RT-022: a checkout link nobody opened in time gives no page and no cookie", async () => {
    const a = await checkoutLink();
    w.clock.advance(46 * MINUTE);
    const late = await open(a.id, a.key);
    expect([late.status, codeIn(late), late.cookies]).toEqual([409, "CHECKOUT_EXPIRED", []]);
  });

  it("RT-022: the page cookie of one checkout reads and changes no other checkout, also under the other one's cookie name", async () => {
    const [a, b] = [await checkoutLink(), await checkoutLink()];
    const mine = secretOf(await open(a.id, a.key));
    await open(b.id, b.key);
    expect((await send("GET", `/v1/checkouts/${a.id}`, undefined, cookieFor(a.id, mine))).status).toBe(200); // ground
    const before = await rowsOf(b.cart.id);
    const contact = { email: "rt@example.test", phone: "+14165550111", first_name: "Rt", last_initial: "X", marketing_opt_in: false };
    const address = { line1: "1 Rt Street", line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: null, leave_at_door: false, save: false };
    const calls = [["GET", "", undefined], ["POST", "/contact", contact], ["POST", "/cutlery", { cutlery: true }], ["POST", "/tip", { tip: { amount_cents: 0 } }], ["POST", "/address", address], ["POST", "/refresh", undefined], ["POST", "/pay", undefined], ["POST", "/abandon", undefined]] as const;
    for (const headers of [cookieFor(a.id, mine), cookieFor(b.id, mine)]) {
      for (const [method, path, body] of calls) expect((await send(method, `/v1/checkouts/${b.id}${path}`, body, headers)).status, path).toBe(404);
    }
    expect(await rowsOf(b.cart.id)).toEqual(before);
  });

  it("RT-022: a checkout page left alone for half an hour is closed", async () => {
    const a = await checkoutLink();
    const cookie = cookieFor(a.id, secretOf(await open(a.id, a.key)));
    expect((await send("GET", `/v1/checkouts/${a.id}`, undefined, cookie)).status).toBe(200);
    w.clock.advance(31 * MINUTE);
    for (const [method, path] of [["GET", ""], ["POST", "/pay"], ["POST", "/refresh"]] as const) expect((await send(method, `/v1/checkouts/${a.id}${path}`, undefined, cookie)).status, path).toBe(404);
  });
});
