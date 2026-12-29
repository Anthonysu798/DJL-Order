// End to end through HTTP on the mock payments adapter (specs/03 §5–6, 04 §5, §12 scenario 1): guest cart → quote →
// checkout link → key exchange for the cookie → contact → pay → test card → signed webhook → worker → one order.
// Also: the cart token and checkout cookie are the only keys (404 otherwise), the cookie is httpOnly and path-scoped,
// writes without an allowed Origin are refused, and a forged webhook signature is rejected before anything is stored.
import { InMemoryMockPaymentsStore, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  dispatchOnce, expireUnaccepted, processPaymentEvent, submitRefund, voidPayment, type AuthorizedDeps, type OutboxHandlers,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const NOW = new Date("2027-01-15T17:00:00Z"); // Friday noon in Toronto: Boba Lab is open
const clock = { now: () => NOW };
const MILK_TEA = [
  { group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 },
];

let db: TestDb;
let app: ReturnType<typeof buildApp>;
let mock: MockPaymentsAdapter;
let handlers: OutboxHandlers;
let sys: AuthorizedDeps;
let seq = 0;
const apiLog = memoryLogger("api");
const workerLog = memoryLogger("worker");

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  mock = new MockPaymentsAdapter({ store: new InMemoryMockPaymentsStore(), clock: () => NOW });
  const piiKey = new Uint8Array(32).fill(9);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), clock, secureCookies: false,
    sender: { sendSignInCode: async () => undefined },
    payments: mock, testCard: mock, piiKey, webOrigin: ORIGIN, env: "ci",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: apiLog, ready: async () => true, services });
  sys = { pool: db.poolAs("app_system"), clock, payments: mock, logger: workerLog, piiKey };
  handlers = {
    "webhook.process": (row) => processPaymentEvent(sys, row),
    "payment.void": (row) => voidPayment(sys, row),
    "payment.refund": (row) => submitRefund(sys, row),
    "order.deadline_timer": (row) => expireUnaccepted(sys, row),
  };
});
afterAll(async () => { await db.dispose(); });

type Headers = Record<string, string>;
const send = (method: string, path: string, body?: unknown, headers: Headers = {}) => app.request(path, {
  method,
  headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `http-test-${++seq}`, ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const json = async (res: Response) => (await res.json()) as Record<string, unknown> & { data?: unknown };

async function worker(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    const r = await dispatchOnce({ pool: sys.pool, now: NOW, logger: workerLog, handlers });
    if (r.claimed === 0) return;
  }
}

async function guestCheckout() {
  const created = await send("POST", "/v1/carts", { store_slug: "boba-lab-king", fulfillment: "PICKUP" });
  expect(created.status).toBe(201);
  const c = await json(created) as { cart: { cart_id: string; revision: number }; cart_token: string };
  const token = { "X-Cart-Token": c.cart_token };
  const cartId = c.cart.cart_id;
  const edited = await send("PATCH", `/v1/carts/${cartId}`, {
    expected_revision: c.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA }],
  }, token);
  expect(edited.status).toBe(200);
  const cart = await json(edited) as { revision: number };
  const quoted = await send("POST", `/v1/carts/${cartId}/quotes`, { expected_revision: cart.revision, fulfillment: "PICKUP" }, token);
  expect(quoted.status).toBe(200);
  const quote = await json(quoted) as { quote_id: string; quote_hash: string };
  const linked = await send("POST", `/v1/carts/${cartId}/checkouts`, { quote_id: quote.quote_id, quote_hash: quote.quote_hash }, token);
  expect(linked.status).toBe(201);
  const link = await json(linked) as { checkout_id: string; checkout_url: string };
  return { cartId, token, checkoutId: link.checkout_id, url: new URL(link.checkout_url) };
}

describe("guest checkout over HTTP (mock payments)", () => {
  it("scenario 1: link → cookie → contact → pay → test card → webhook → exactly one order", async () => {
    const g = await guestCheckout();
    expect(g.url.search).toBe("");
    expect(g.url.hash).toMatch(/^#k=[A-Za-z0-9_-]{43}$/);

    const opened = await send("POST", `/v1/checkouts/${g.checkoutId}/session`, { key: g.url.hash.slice(3) });
    expect(opened.status).toBe(200);
    const setCookie = opened.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    // Once for the API and once for the page the server draws (07 §6); no other address ever gets it.
    expect(opened.headers.getSetCookie().map((c) => /Path=([^;]+)/.exec(c)?.[1])).toEqual([`/v1/checkouts/${g.checkoutId}`, `/c/${g.checkoutId}`]);
    for (const c of opened.headers.getSetCookie()) expect(c).toMatch(/HttpOnly.*SameSite=Lax|SameSite=Lax.*HttpOnly/i);
    expect(opened.headers.get("cache-control")).toBe("no-store");
    const cookie = { Cookie: setCookie.split(";")[0] ?? "" };

    const again = await send("POST", `/v1/checkouts/${g.checkoutId}/session`, { key: g.url.hash.slice(3) });
    expect((await json(again)).error).toMatchObject({ code: "CHECKOUT_LINK_USED" });

    const contact = await send("POST", `/v1/checkouts/${g.checkoutId}/contact`, {
      email: "guest.http@example.test", phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false,
    }, cookie);
    expect(contact.status).toBe(200);
    expect(JSON.stringify(await json(contact))).not.toContain("guest.http@example.test");

    const paid = await send("POST", `/v1/checkouts/${g.checkoutId}/pay`, undefined, cookie);
    expect(paid.status).toBe(200);
    const pay = await json(paid) as { client_secret: string; provider: string };
    expect(pay.provider).toBe("mock");

    const card = await send("POST", "/v1/dev/mock-payments/confirm", { client_secret: pay.client_secret, outcome: "authorize" });
    expect(card.status).toBe(200);
    await worker();
    await send("POST", "/v1/dev/mock-payments/confirm", { client_secret: pay.client_secret, outcome: "authorize" }); // a second confirm replays the same events
    await worker();

    const orders = await db.owner.query("SELECT id, short_code, payment_status FROM orders WHERE checkout_id = $1", [g.checkoutId]);
    expect(orders.rows).toHaveLength(1);
    expect(orders.rows[0].payment_status).toBe("AUTHORIZED");
    const review = await json(await send("GET", `/v1/checkouts/${g.checkoutId}`, undefined, cookie)) as { status: string; order_id: string | null; order_code: string | null };
    expect(review).toMatchObject({ status: "COMPLETED", order_id: orders.rows[0].id, order_code: orders.rows[0].short_code });

    // Redaction (AGENTS §5 privacy): nothing the guest typed, and no bearer secret, reaches logs or stored webhook bodies.
    const secrets = ["guest.http@example.test", "4165550199", "Wei", g.url.hash.slice(3), cookie.Cookie.split("=")[1] ?? "", pay.client_secret];
    const logged = JSON.stringify([...apiLog.lines, ...workerLog.lines]);
    expect(workerLog.lines.length).toBeGreaterThan(0);
    for (const secret of secrets) expect(logged).not.toContain(secret);
    const stored = JSON.stringify((await db.owner.query("SELECT payload FROM inbound_webhooks")).rows);
    for (const secret of secrets) expect(stored).not.toContain(secret);
  });

  it("IDOR: no cart token, a wrong token, or another checkout's cookie all answer 404", async () => {
    const a = await guestCheckout();
    const b = await guestCheckout();
    expect((await send("GET", `/v1/carts/${a.cartId}`)).status).toBe(404);
    expect((await send("GET", `/v1/carts/${a.cartId}`, undefined, b.token)).status).toBe(404);
    const opened = await send("POST", `/v1/checkouts/${b.checkoutId}/session`, { key: b.url.hash.slice(3) });
    const bCookie = (opened.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect((await send("GET", `/v1/checkouts/${a.checkoutId}`, undefined, { Cookie: bCookie })).status).toBe(404);
    expect((await send("GET", `/v1/checkouts/${a.checkoutId}`)).status).toBe(404);
  });

  it("checkout writes need an allowed Origin and an Idempotency-Key", async () => {
    const g = await guestCheckout();
    const foreign = await send("POST", `/v1/checkouts/${g.checkoutId}/session`, { key: g.url.hash.slice(3) }, { Origin: "https://evil.example" });
    expect((await json(foreign)).error).toMatchObject({ code: "CSRF_FAILED" });
    const res = await app.request(`/v1/checkouts/${g.checkoutId}/session`, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ key: g.url.hash.slice(3) }),
    });
    expect((await json(res)).error).toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("webhooks: a forged signature is rejected and nothing is recorded; a valid one is deduped by event id", async () => {
    const before = await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks");
    const body = JSON.stringify({ id: "evt_forged", type: "payment_intent.succeeded", data: { object: { id: "pi_x" } } });
    const forged = await app.request("/v1/webhooks/stripe", { method: "POST", headers: { "stripe-signature": "t=1,v1=00" }, body });
    expect(forged.status).toBe(400);
    const after = await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks");
    expect(after.rows[0].n).toBe(before.rows[0].n);

    const signed = mock.signThinEvent(mock.simulateAccountRestricted("acct_mock_seed_000001"));
    for (let i = 0; i < 3; i++) {
      const ok = await app.request("/v1/webhooks/stripe-v2", { method: "POST", headers: { "stripe-signature": signed.signatureHeader }, body: signed.rawBody });
      expect(ok.status).toBe(200);
    }
    const id = (JSON.parse(signed.rawBody) as { id: string }).id;
    const rows = await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks WHERE provider_event_id = $1", [id]);
    expect(rows.rows[0].n).toBe(1);
  });
});
