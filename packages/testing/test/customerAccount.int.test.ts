// Customer pieces over HTTP: a guest cart becomes the signed-in person's (CART-012, EC-033), a checkout link opened on a
// second device (EC-061), editing an address and picking the default (07 UX-008), the receipt, and ordering again.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { acceptWithChanges, trackingToken, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, deliver, drain, guestReadyToPay, harness, MILK_TEA_OPTIONS, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const pepper = new Uint8Array(32).fill(7);
const codes: string[] = [];
interface Session { cookie: string; csrf: string }
interface Cart { cart_id: string; revision: number; status: string; lines: unknown[] }
let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;
let alice: Session;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper, geocoder: { geocode: async () => null } as never, clock: h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } }, payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
    ...(h.deps.fulfillment ? { fulfillment: h.deps.fulfillment } : {}),
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  alice = await signIn("alice@test.maple");
});
afterAll(async () => { await db.dispose(); });

function send(method: string, path: string, s: Session | null, body?: unknown, extra: Record<string, string> = {}) {
  return app.request(path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}), ...extra },
  });
}
const read = async <T>(r: Response | Promise<Response>): Promise<T> => (await (await r).json()) as T;
async function signIn(email: string): Promise<Session> {
  const { challenge_id } = await read<{ challenge_id: string }>(send("POST", "/v1/auth/otp/start", null, { email }));
  const verify = await send("POST", "/v1/auth/otp/verify", null, { challenge_id, code: codes.at(-1) ?? "", surface: "CUSTOMER" });
  expect(verify.status).toBe(204);
  const c = Object.fromEntries(verify.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}
async function newCart(s: Session | null, slug = BOBA_SLUG): Promise<{ cart: Cart; token: Record<string, string> }> {
  const c = await read<{ cart: Cart; cart_token?: string }>(send("POST", "/v1/carts", s, { store_slug: slug, fulfillment: "PICKUP" }));
  const token: Record<string, string> = c.cart_token ? { "X-Cart-Token": c.cart_token } : {};
  const cart = await read<Cart>(send("PATCH", `/v1/carts/${c.cart.cart_id}`, s, {
    expected_revision: c.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS }],
  }, token));
  return { cart, token };
}
async function placed(n: number) {
  const c = await guestReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { ...c, id: o.id, track: { "X-Tracking-Token": trackingToken(pepper, o.id, c.cartId) } };
}
const cartRow = async (id: string) => (await db.owner.query("SELECT user_id, status, claimed_at FROM carts WHERE id = $1", [id])).rows[0];

describe("guest cart claim (CART-012)", () => {
  it("EC-033: signing in moves the cart to the account at once; the old token opens nothing; no second open cart", async () => {
    const older = await newCart(alice);
    const guest = await newCart(null);
    const seen = await send("GET", `/v1/carts/${guest.cart.cart_id}`, alice, undefined, guest.token);
    expect(seen.status).toBe(200);
    expect((await read<Cart>(seen)).lines).toHaveLength(1);
    expect((await cartRow(guest.cart.cart_id)).claimed_at).not.toBeNull();
    expect((await cartRow(older.cart.cart_id)).status).toBe("ABANDONED");
    expect((await send("GET", `/v1/carts/${guest.cart.cart_id}`, null, undefined, guest.token)).status).toBe(404); // token alone
    expect((await send("GET", `/v1/carts/${guest.cart.cart_id}`, alice)).status).toBe(200); // account alone
    const open = await db.owner.query("SELECT 1 FROM carts k JOIN users u ON u.id = k.user_id WHERE u.email = 'alice@test.maple' AND k.status = 'OPEN'");
    expect(open.rowCount).toBe(1);
  });

  it("a wrong token claims nothing, and nobody else can take a claimed cart", async () => {
    const guest = await newCart(null);
    const wrong = { "X-Cart-Token": "x".repeat(43) };
    expect((await send("GET", `/v1/carts/${guest.cart.cart_id}`, alice, undefined, wrong)).status).toBe(404);
    expect((await cartRow(guest.cart.cart_id)).user_id).toBeNull();
    await send("GET", `/v1/carts/${guest.cart.cart_id}`, alice, undefined, guest.token);
    const bob = await signIn("bob@test.maple");
    expect((await send("GET", `/v1/carts/${guest.cart.cart_id}`, bob, undefined, guest.token)).status).toBe(404);
  });

  it("a test reviewer never takes a real restaurant's cart", async () => {
    await db.owner.query("UPDATE users SET review_mode_expires_at = $1, version = version + 1 WHERE email = 'reviewer@test.maple'", [new Date(h.clock.now().getTime() + 86_400_000)]);
    const reviewer = await signIn("reviewer@test.maple");
    const guest = await newCart(null);
    await send("GET", `/v1/carts/${guest.cart.cart_id}`, reviewer, undefined, guest.token);
    expect((await cartRow(guest.cart.cart_id)).user_id).toBeNull();
  });

  it("paying makes the cart the account's; after that the order still answers to its link", async () => {
    const o = await placed(701);
    const row = await cartRow(o.cartId);
    expect(row).toMatchObject({ status: "CONVERTED" });
    expect(row.user_id).not.toBeNull();
    expect(row.claimed_at).not.toBeNull();
    expect((await send("GET", `/v1/orders/${o.id}/track`, null, undefined, o.track)).status).toBe(200);
  });
});

describe("EC-061: the checkout link opened on a second device", () => {
  it("refuses a stranger, lets the person continue after signing in, and ends the first device's page", async () => {
    await placed(705); // a past guest order: this email has an account to sign in to
    const guest = await newCart(null);
    const quote = await read<{ quote_id: string; quote_hash: string }>(send("POST", `/v1/carts/${guest.cart.cart_id}/quotes`, null, { expected_revision: guest.cart.revision, fulfillment: "PICKUP" }, guest.token));
    const made = await read<{ checkout_id: string; checkout_url: string }>(send("POST", `/v1/carts/${guest.cart.cart_id}/checkouts`, null, quoteRef(quote), guest.token));
    const path = `/v1/checkouts/${made.checkout_id}`;
    const key = new URL(made.checkout_url).hash.replace("#k=", "");
    const first = await send("POST", `${path}/session`, null, { key });
    const cookieOf = (r: Response) => r.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    const phone = { cookie: cookieOf(first) };
    await send("POST", `${path}/contact`, null, { email: "guest705@example.test", phone: null, first_name: "Al", last_initial: "C", marketing_opt_in: false }, phone);

    expect((await read<{ error: { code: string } }>(send("POST", `${path}/session`, null, { key }))).error.code).toBe("CHECKOUT_LINK_USED");
    expect((await send("POST", `${path}/resume`, null)).status).toBe(401);
    expect((await send("POST", `${path}/resume`, await signIn("bob@test.maple"))).status).toBe(404);
    const second = await send("POST", `${path}/resume`, await signIn("guest705@example.test"));
    expect(second.status).toBe(200);
    expect((await send("GET", path, null, undefined, { cookie: cookieOf(second) })).status).toBe(200);
    expect((await send("GET", path, null, undefined, phone)).status).toBe(404);
  });
});
const quoteRef = (q: { quote_id: string; quote_hash: string }) => ({ quote_id: q.quote_id, quote_hash: q.quote_hash });

describe("address book: edit and default", () => {
  const HOME = { label: "Home", line1: "100 Queen's Park", line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: null };
  interface Address { address_id: string; label: string; line1: string; is_default: boolean }
  const book = async () => (await read<{ addresses: Address[] }>(send("GET", "/v1/me/addresses", alice))).addresses;

  it("the first one is the default; another can take over; editing keeps the id; others' addresses are not there", async () => {
    await db.owner.query("UPDATE addresses SET archived_at = now() WHERE archived_at IS NULL");
    const a = (await read<{ address_id: string }>(send("POST", "/v1/me/addresses", alice, HOME))).address_id;
    const b = (await read<{ address_id: string }>(send("POST", "/v1/me/addresses", alice, { ...HOME, label: "Work" }))).address_id;
    expect((await book()).filter((x) => x.is_default).map((x) => x.address_id)).toEqual([a]);
    expect((await send("POST", `/v1/me/addresses/${b}/default`, alice)).status).toBe(204);
    expect((await book()).map((x) => [x.address_id, x.is_default])).toEqual([[b, true], [a, false]]);

    expect((await send("PUT", `/v1/me/addresses/${b}`, alice, { ...HOME, label: "Office", line1: "200 Queen's Park" })).status).toBe(200);
    expect((await book())[0]).toMatchObject({ address_id: b, label: "Office", line1: "200 Queen's Park", is_default: true });
    const bob = await signIn("bob@test.maple");
    expect((await send("PUT", `/v1/me/addresses/${b}`, bob, HOME)).status).toBe(404);
    expect((await send("POST", `/v1/me/addresses/${b}/default`, bob)).status).toBe(404);
  });
});

describe("receipt and order again", () => {
  it("the receipt adds up, names the restaurant's legal name and tax number, and opens only with proof", async () => {
    const o = await placed(702);
    const r = await read<Receipt>(send("GET", `/v1/orders/${o.id}/receipt`, null, undefined, o.track));
    expect(r.seller.legal_name).toBeTruthy();
    expect(r.seller.gst_hst_number).toMatch(/RT\d{4}$/);
    expect(sum(r)).toBe(r.total_cents);
    expect(r.taxes.reduce((s, t) => s + t.tax_cents, 0)).toBe(r.tax_cents);
    expect(r.lines.reduce((s, l) => s + l.line_cents, 0)).toBe(r.subtotal_cents);
    expect((await send("GET", `/v1/orders/${o.id}/receipt`, null)).status).toBe(404);
    expect((await send("GET", `/v1/orders/${o.id}/receipt`, alice)).status).toBe(404);
  });

  it("after the restaurant took something off, the lines, the tax rows and the total are the changed ones", async () => {
    const o = await placed(703);
    const row = (await db.owner.query("SELECT version, merchant_id, store_id FROM orders WHERE id = $1", [o.id])).rows[0];
    const line = (await db.owner.query("SELECT id FROM order_items WHERE order_id = $1", [o.id])).rows[0].id as string;
    const owner: MerchantActor = { userId: (await db.owner.query("SELECT id FROM users WHERE email = 'owner@chatime.test'")).rows[0].id, merchantIds: [row.merchant_id], roleFor: () => "OWNER" };
    await acceptWithChanges({ ...h.deps }, owner, { orderId: o.id, expectedVersion: row.version, prepMinutes: 10, removals: [{ orderItemId: line, quantity: 1 }] });
    await drain(h);
    const r = await read<Receipt>(send("GET", `/v1/orders/${o.id}/receipt`, null, undefined, o.track));
    expect(r.lines[0]).toMatchObject({ quantity: 1, removed: 1 });
    expect(sum(r)).toBe(r.total_cents);
    expect(r.taxes.reduce((s, t) => s + t.tax_cents, 0)).toBe(r.tax_cents);
    expect(r.total_cents).toBeLessThan(o.totalCents);
  });

  it("orders again into the person's own cart, and is not found for anyone else", async () => {
    const o = await placed(704);
    const guest = await signIn("guest704@example.test");
    const again = await read<{ cart: Cart; changes: unknown[] }>(send("POST", `/v1/me/orders/${o.id}/reorder`, guest));
    expect(again.cart.lines).toHaveLength(1);
    expect(again.changes).toEqual([]);
    expect((await send("POST", `/v1/me/orders/${o.id}/reorder`, alice)).status).toBe(404);
  });
});

interface Receipt {
  seller: { legal_name: string; gst_hst_number: string }; lines: { quantity: number; removed: number; line_cents: number }[]; taxes: { tax_cents: number }[];
  subtotal_cents: number; discount_cents: number; service_fee_cents: number; delivery_fee_cents: number; tax_cents: number; tip_cents: number; total_cents: number;
}
const sum = (r: Receipt) => r.subtotal_cents - r.discount_cents + r.service_fee_cents + r.delivery_fee_cents + r.tax_cents + r.tip_cents;
