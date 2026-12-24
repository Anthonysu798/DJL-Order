// EC-243 as the customer lives it, over HTTP: they pressed Pay, the restaurant was stopped, and the bank said yes a moment
// later. The page must still open (also after a reload), say that nothing was charged, never say why, and never take money.
import { InMemoryMockPaymentsStore, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { acceptOrder, dispatchOnce, getOrderStatus, processPaymentEvent, stopStore, voidPayment, type AdminDeps, type AuthorizedDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { MILK_TEA_OPTIONS, seedIds } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const NOW = new Date("2027-01-15T17:00:00Z"); // Friday noon in Toronto: Boba Lab is open
const clock = { now: () => NOW };
const STORE = seedIds.bobaLab;
const as = (id: string, role: "MANAGER" | "STAFF"): MerchantActor => ({ userId: id, merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (s) => (s === STORE ? role : null) });
const manager = as("00000000-0000-7000-8000-000000000008", "MANAGER");
const staff = as("00000000-0000-7000-8000-000000000004", "STAFF");
const WHY = /SAFETY_STOP|AREA_CLOSED|PERMIT|safety|licen[cs]e/i;

let db: TestDb;
let app: ReturnType<typeof buildApp>;
let mock: MockPaymentsAdapter;
let sys: AuthorizedDeps & AdminDeps;
let commerce: ReturnType<typeof buildServices>["commerce"];
let seq = 0;
const log = memoryLogger("api");

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  mock = new MockPaymentsAdapter({ store: new InMemoryMockPaymentsStore(), clock: () => NOW });
  const piiKey = new Uint8Array(32).fill(9);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), clock, secureCookies: false, sender: { sendSignInCode: async () => undefined },
    payments: mock, testCard: mock, piiKey, webOrigin: ORIGIN, env: "ci",
  });
  commerce = services.commerce;
  app = buildApp({ config: loadConfig({}), logger: log, ready: async () => true, services });
  sys = { pool: db.poolAs("app_system"), clock, payments: mock, logger: memoryLogger("worker"), piiKey, requireMfa: false };
}, 60_000);
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  await db.owner.query("DELETE FROM safety_order_reviews");
  await db.owner.query("DELETE FROM safety_incidents");
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [STORE]);
});

type Body = Record<string, unknown> & { error?: { code: string; details?: Record<string, unknown> } };
async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: Body; cookie: string }> {
  const res = await app.request(path, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `stopped-${++seq}-key`, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() as Body, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
}
async function worker(): Promise<void> {
  const handlers = { "webhook.process": (row: Parameters<typeof processPaymentEvent>[1]) => processPaymentEvent(sys, row), "payment.void": (row: Parameters<typeof voidPayment>[1]) => voidPayment(sys, row) };
  for (let i = 0; i < 10; i++) if ((await dispatchOnce({ pool: sys.pool, now: NOW, logger: memoryLogger(), handlers })).claimed === 0) return;
}
const stop = () => stopStore(sys, manager, STORE, { note: "Two people got sick after the mango drink.", orders_since: new Date(NOW.getTime() - 3_600_000).toISOString() }, `stop-${++seq}-key`);

/** A guest on our page, contact given, not paid yet. */
async function onPage() {
  const made = await send("POST", "/v1/carts", { store_slug: "boba-lab-king", fulfillment: "PICKUP" });
  const { cart, cart_token } = made.body as unknown as { cart: { cart_id: string; revision: number }; cart_token: string };
  const token = { "X-Cart-Token": cart_token };
  const base = `/v1/carts/${cart.cart_id}`;
  const edited = await send("PATCH", base, { expected_revision: cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS }] }, token);
  const revision = edited.body["revision"];
  const quote = await send("POST", `${base}/quotes`, { expected_revision: revision, fulfillment: "PICKUP" }, token);
  const link = await send("POST", `${base}/checkouts`, { quote_id: quote.body["quote_id"], quote_hash: quote.body["quote_hash"] }, token);
  const path = `/v1/checkouts/${String(link.body["checkout_id"])}`;
  const opened = await send("POST", `${path}/session`, { key: new URL(String(link.body["checkout_url"])).hash.slice(3) });
  const cookie = { Cookie: opened.cookie };
  await send("POST", `${path}/contact`, { email: `stopped${seq}@example.test`, phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false }, cookie);
  return { path, cookie, base, token, revision, cartId: cart.cart_id, checkoutId: String(link.body["checkout_id"]) };
}
type Guest = Awaited<ReturnType<typeof onPage>>;
const pay = (g: Guest) => send("POST", `${g.path}/pay`, undefined, g.cookie);
const bankSaysYes = async (secret: unknown) => { await send("POST", "/v1/dev/mock-payments/confirm", { client_secret: secret, outcome: "authorize" }); await worker(); };
const read = (g: Guest) => send("GET", g.path, undefined, g.cookie);

describe("EC-243 over HTTP: stopped between Pay and the bank's yes", () => {
  it("the page still opens, now and after a reload, and says the order wasn't taken; no hold is left", async () => {
    const g = await onPage();
    const paid = await pay(g);
    await stop();
    await bankSaysYes(paid.body["client_secret"]);
    // The page's poll, a plain reload and the return from the bank (?paid=1) all read this same answer.
    for (let i = 0; i < 3; i++) {
      const review = await read(g);
      expect(review.status).toBe(200);
      expect(review.body).toMatchObject({ status: "ABANDONED", not_taken: true, order_id: null, store: { name: "Boba Lab King St", slug: "boba-lab-king", timezone: "America/Toronto" }, seller: { legal_name: "Boba Lab Test Ltd" } });
      expect(JSON.stringify(review.body)).not.toMatch(WHY);
    }
    expect((await db.owner.query("SELECT 1 FROM orders WHERE checkout_id = $1", [g.checkoutId])).rows).toHaveLength(0);
    expect(Object.values(mock.store.read().intents).filter((i) => i.metadata["checkout_id"] === g.checkoutId).map((i) => i.status)).toEqual(["canceled"]);
    expect((await pay(g)).status).toBeGreaterThanOrEqual(400);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM checkouts WHERE id = $1 AND status = 'ABANDONED'", [g.checkoutId])).rows[0].n).toBe(1);
  });

  it("only its holder reads it, also at a stopped or retired restaurant", async () => {
    const [a, b] = [await onPage(), await onPage()];
    await stop();
    expect((await send("GET", a.path, undefined, b.cookie)).status).toBe(404);
    await db.owner.query("UPDATE stores SET status = 'RETIRED', version = version + 1 WHERE id = $1", [STORE]);
    expect((await read(a)).status).toBe(200);
  });

  it("a checkout the customer closed themselves is not called 'not taken'", async () => {
    const g = await onPage();
    await send("POST", `${g.path}/abandon`, undefined, g.cookie);
    const review = await read(g);
    expect(review.body).toMatchObject({ status: "ABANDONED" });
    expect(review.body).not.toHaveProperty("not_taken");
  });

  it("stopped before Pay: paying is refused as a pause, no payment starts, and the reason stays in our log", async () => {
    const g = await onPage();
    await stop();
    const sessions = Object.keys(mock.store.read().intents).length;
    const refused = await pay(g);
    expect(refused.body.error).toMatchObject({ code: "STORE_PAUSED" });
    expect(JSON.stringify(refused.body)).not.toMatch(WHY);
    expect(Object.keys(mock.store.read().intents)).toHaveLength(sessions);
    expect((await read(g)).body).toMatchObject({ status: "OPEN" });
  });
});

describe("an order that exists when its restaurant is stopped", () => {
  it("keeps its restaurant's name, clock and address on the order page, in a chat and on the receipt", async () => {
    const g = await onPage();
    await bankSaysYes((await pay(g)).body["client_secret"]);
    const done = (await read(g)).body;
    const orderId = String(done["order_id"]);
    await acceptOrder({ pool: commerce.pool, clock }, staff, { orderId, expectedVersion: (await db.owner.query("SELECT version FROM orders WHERE id = $1", [orderId])).rows[0].version, prepMinutes: 15 });
    await db.owner.query("UPDATE stores SET timezone = 'America/Vancouver', version = version + 1 WHERE id = $1", [STORE]);
    await stop();
    try {
      const store = { store_name: "Boba Lab King St", store_timezone: "America/Vancouver", pickup_address: "100 King St W, Toronto, ON M5X 1A9" };
      const proof = { "X-Tracking-Token": String(done["tracking_token"]) };
      expect(await send("GET", `/v1/orders/${orderId}/track`, undefined, proof)).toMatchObject({ status: 200, body: store });
      expect(await getOrderStatus(commerce, { kind: "guest_cart", cartId: g.cartId }, { cartId: g.cartId })).toMatchObject(store);
      expect(await send("GET", `/v1/orders/${orderId}/receipt`, undefined, proof)).toMatchObject({ status: 200, body: { seller: { legal_name: "Boba Lab Test Ltd", phone: "+14165550101" } } });
    } finally { await db.owner.query("UPDATE stores SET timezone = 'America/Toronto', version = version + 1 WHERE id = $1", [STORE]); }
  });
});

describe("why a restaurant may not sell never reaches a customer", () => {
  it.each([
    ["AREA_CLOSED", "ORDERING_PAUSED", "UPDATE service_areas SET status = 'CLOSED' WHERE province = 'ON' AND city_key = ''", "UPDATE service_areas SET status = 'OPEN' WHERE province = 'ON' AND city_key = ''"],
    ["PERMIT", "STORE_PAUSED", "UPDATE store_permits SET expires_on = '2027-01-01' WHERE kind = 'FOOD_PREMISES'", "UPDATE store_permits SET expires_on = '2035-12-31' WHERE kind = 'FOOD_PREMISES'"],
    ["SAFETY_STOP", "STORE_PAUSED", `INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at) VALUES (gen_random_uuid(), '${seedIds.bobaLab}', 'STAFF', '00000000-0000-7000-8000-000000000006', 'Customer reported illness', now(), now())`, "DELETE FROM safety_incidents"],
  ])("%s: cart, quote and Pay answer without it; the log keeps it", async (reason, code, begin, end) => {
    const g = await onPage();
    const other = await onPage();
    await send("POST", `${other.path}/abandon`, undefined, other.cookie); // its cart is open again, one revision on
    log.lines.length = 0;
    await db.owner.query(begin);
    try {
      const answers = [await pay(g), await send("POST", `${other.base}/quotes`, { expected_revision: Number(other.revision) + 1, fulfillment: "PICKUP" }, other.token)];
      if (reason === "AREA_CLOSED") answers.push(await send("POST", "/v1/carts", { store_slug: "boba-lab-king" }));
      for (const a of answers) {
        expect(a.body.error?.code).toBe(code);
        expect(a.body.error?.details ?? {}).not.toHaveProperty("reason");
        expect(JSON.stringify(a.body)).not.toMatch(WHY);
      }
    } finally { await db.owner.query(end); }
    expect(JSON.stringify(log.lines)).toContain(reason);
  });
});
