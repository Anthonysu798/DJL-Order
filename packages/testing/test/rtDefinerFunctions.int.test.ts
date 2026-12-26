// Red team, track E (specs/14 RT-021): database functions that run with their owner's rights (SECURITY DEFINER) and take a
// store id without asking whose it is, and whether what they return ever leaves in a public or customer answer.
// Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: packages/db/test/rls.int.test.ts "0054: only the holder of the cart learns who
// sells on a checkout", "0056: the holder of a cart still reads its restaurant" and "public_catalog exposes no phone, street
// address or owner data"; customerDisclosure.int.test.ts (what the seller block says).
import { connectCourier, dispatchOnce } from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asActor } from "../src/db/testDb.ts";
import { createTestDb, type TestDb } from "../src/index.ts";
import { KEYS, ownCourier, type OwnCourier } from "./ownCourier.fixture.ts";
import { addressBody, BOBA_ACCOUNT, BOBA_SLUG, deliver, MILK_TEA_OPTIONS } from "./paymentsFlow.fixture.ts";
import { A, B, ORIGIN, PEOPLE, actorOf, rtApi, splitStores, type RtApi } from "./rtTwoStores.fixture.ts";

const CUSTOMER_B = "cus-b-0002";
const ACCOUNT_B = "acct_rt_draft_store_b";
const NOW = "2027-01-15T17:00:00Z";
let db: TestDb;
let w: OwnCourier;
let api: RtApi;
const acc = { a1: "", b: "" };
let n = 0;

beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
  await splitStores(db);
  acc.a1 = await w.connect();
  acc.b = (await connectCourier(w.settings, { actor: await actorOf(db, B.owner), storeId: B.store, recentAuthAt: w.h.clock.now() }, { ...KEYS, customer_id: CUSTOMER_B })).accounts[0]?.id ?? "";
  // B gets everything a function here could tell about it, and then is a store still being set up: nobody may see it.
  await db.owner.query("DELETE FROM stripe_accounts WHERE merchant_id = $1", [B.merchant]);
  await db.owner.query("INSERT INTO stripe_accounts (merchant_id, account_id, provider, livemode, card_payments_status, readiness_checked_at) VALUES ($1, $2, 'mock', false, 'active', now())", [B.merchant, ACCOUNT_B]);
  for (const [i, store] of [A.a1, B.store].entries()) {
    await db.owner.query("INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by) VALUES (gen_random_uuid(), $1, 'RT driver', '\\x01', $2, 'ACTIVE', $3)", [store, Buffer.from([90 + i]), PEOPLE.owner.id]);
  }
  await db.owner.query("INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at) VALUES (gen_random_uuid(), $1, 'RESTAURANT', $2, 'fridge was off all night', now(), now())", [B.store, B.owner]);
  await db.owner.query("UPDATE stores SET status = 'DRAFT', version = version + 1 WHERE id = $1", [B.store]);
  api = rtApi(db, { clock: w.h.clock, payments: w.h.mock, secureCookies: false, ...(w.h.deps.fulfillment ? { fulfillment: w.h.deps.fulfillment } : {}) });
});
afterAll(async () => { await db.dispose(); });

/** What a request without any sign-in, cart or restaurant reads, as the api's own database role. */
const nobody = async (sql: string, args: unknown[]): Promise<Record<string, unknown>[]> =>
  asActor(db, { kind: "anonymous" }, async (c) => (await c.query<Record<string, unknown>>(sql, args)).rows);

/** The two that hand out an id. */
const IDS = [
  ["store_payments_account", "SELECT account_id FROM store_payments_account($1)"],
  ["store_couriers", "SELECT account_id FROM store_couriers($1)"],
] as const;
const YES_OR_NO = `SELECT store_has_driver($1) AS driver, store_permit_valid($1, 'FOOD_PREMISES', '${NOW}') AS permit, store_safety_stopped($1) AS stopped`;

describe("RT-021: functions that run with the owner's rights", () => {
  it("the ground: a DRAFT store's row is hidden from a caller without a context, and the functions do answer for a LIVE one", async () => {
    expect(await nobody("SELECT id FROM stores WHERE id = $1", [B.store])).toEqual([]);
    expect(await w.one("SELECT count(*)::int AS n FROM store_permits WHERE store_id = $1 AND status = 'VERIFIED' AND kind = 'FOOD_PREMISES'", [B.store])).toEqual({ n: 1 });
    // Recorded, not judged: this is what any app_rw query learns about a LIVE store without a cart there.
    expect(await nobody("SELECT account_id FROM store_payments_account($1)", [A.a1])).toEqual([{ account_id: BOBA_ACCOUNT }]);
    expect(await nobody("SELECT * FROM store_couriers($1)", [A.a1])).toEqual([{ account_id: acc.a1, provider: "UBER_DIRECT", livemode: false }]);
    expect(await nobody(YES_OR_NO, [A.a1])).toEqual([{ driver: true, permit: true, stopped: false }]);
    // The same three answer for a DRAFT store too: a yes or no about a store id one has to know, and no id of anything.
    expect(await nobody(YES_OR_NO, [B.store])).toEqual([{ driver: true, permit: true, stopped: true }]);
  });

  it.each(IDS)("RT-021: %s gives a caller without a context no account id of a store that is still being set up", async (_name, sql) => {
    expect(await nobody(sql, [B.store])).toEqual([]);
  });

  it("RT-021: the tables behind them stay closed to the same caller", async () => {
    for (const table of ["stripe_accounts", "courier_accounts", "store_drivers", "store_permits", "safety_incidents", "provider_credentials"]) {
      const seen = await nobody(`SELECT 1 AS row FROM ${table}`, []).catch((e: unknown) => (e as { code?: string }).code ?? "?");
      expect(["42501", "[]"], table).toContain(typeof seen === "string" ? seen : JSON.stringify(seen));
    }
  });
});

describe("RT-021: what leaves over HTTP", () => {
  interface Said { readonly place: string; readonly status: number; readonly text: string }
  const said: Said[] = [];
  /** One request as a browser of the customer site sends it; every answer is kept, refusals too. */
  async function ask(place: string, path: string, body?: unknown, headers: Record<string, string> = {}, method = body === undefined ? "GET" : "POST"): Promise<Response> {
    const res = await api.app.request(path, {
      method, headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `rt-definer-${++n}`, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    said.push({ place, status: res.status, text: `${await res.clone().text()} ${JSON.stringify([...res.headers])}` });
    return res;
  }
  const work = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) if ((await dispatchOnce({ pool: w.h.sys.pool, now: w.h.clock.now(), logger: memoryLogger(), handlers: w.h.handlers })).claimed === 0) return;
  };

  beforeAll(async () => {
    await ask("search", "/v1/search/stores", { location: { postal_code: "M5S 1A1" }, fulfillment: "DELIVERY" });
    await ask("search", "/v1/search/stores", { location: { postal_code: "M5S 1A1" }, fulfillment: "PICKUP" });
    await ask("menu", `/v1/stores/${BOBA_SLUG}/menu`);
    const made = (await (await ask("cart", "/v1/carts", { store_slug: BOBA_SLUG, fulfillment: "DELIVERY" })).json()) as { cart: { cart_id: string; revision: number }; cart_token: string };
    const token = { "X-Cart-Token": made.cart_token };
    const cart = `/v1/carts/${made.cart.cart_id}`;
    const edited = (await (await ask("cart", cart, { expected_revision: made.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA_OPTIONS }] }, token, "PATCH")).json()) as { revision: number };
    await ask("cart", cart, undefined, token);
    const quote = (await (await ask("quote", `${cart}/quotes`, { expected_revision: edited.revision, fulfillment: "DELIVERY" }, token)).json()) as { quote_id: string; quote_hash: string };
    const link = (await (await ask("checkout link", `${cart}/checkouts`, { quote_id: quote.quote_id, quote_hash: quote.quote_hash }, token)).json()) as { checkout_id: string; checkout_url: string };
    const checkout = `/v1/checkouts/${link.checkout_id}`;
    const opened = await ask("checkout", `${checkout}/session`, { key: new URL(link.checkout_url).hash.slice(3) });
    const cookie = { Cookie: (opened.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
    await ask("checkout", `${checkout}/contact`, { email: "rt.definer@example.test", phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false }, cookie);
    await ask("checkout address", `${checkout}/address`, addressBody(), cookie);
    await ask("checkout tip", `${checkout}/tip`, { tip: { amount_cents: 0 } }, cookie);
    const pay = (await (await ask("pay", `${checkout}/pay`, undefined, cookie, "POST")).json()) as { client_secret: string };
    await deliver(w.h, w.h.mock.simulateConfirm(pay.client_secret, "authorize"));
    const done = (await (await ask("checkout", checkout, undefined, cookie)).json()) as { order_id: string; tracking_token: string };
    const tracking = { "X-Tracking-Token": done.tracking_token };
    await ask("tracking", `/v1/orders/${done.order_id}/track`, undefined, tracking);
    await w.accept({ id: done.order_id, version: await w.versionOf(done.order_id) }); // a courier is booked on A1's account
    await work();
    await ask("tracking", `/v1/orders/${done.order_id}/track`, undefined, tracking);
    await ask("receipt", `/v1/orders/${done.order_id}/receipt`, undefined, tracking);
  });

  it("the ground: every step of the walk was answered, and the courier was booked on the restaurant's own account", async () => {
    expect(said.filter((s) => s.status >= 300).map((s) => `${s.place} ${s.status} ${s.text.slice(0, 400)}`)).toEqual([]);
    expect(said.length).toBe(17); // every request of the walk above
    expect(await w.one("SELECT courier_account_id AS id FROM deliveries ORDER BY created_at DESC LIMIT 1")).toEqual({ id: acc.a1 });
  });

  it("RT-021: a Stripe account id leaves only in the pay answer, where the browser needs it to open the payment form", () => {
    expect([...new Set(said.filter((s) => s.text.includes("acct_")).map((s) => s.place))]).toEqual(["pay"]);
    const pay = said.find((s) => s.place === "pay");
    expect(pay?.text).toContain(`"stripe_account_id":"${BOBA_ACCOUNT}"`);
    expect(pay?.text.match(/acct_\w+/g)).toEqual([BOBA_ACCOUNT]);
  });

  it("RT-021: no public or customer answer holds a courier account's id (its webhook address), customer number or keys", () => {
    const secret = [acc.a1, acc.b, KEYS.customer_id, KEYS.client_id, KEYS.client_secret, CUSTOMER_B, "webhooks/couriers"];
    expect(said.filter((s) => secret.some((x) => s.text.includes(x))).map((s) => s.place)).toEqual([]);
  });

  it("RT-021: the menu of a store that is still being set up is a 404 that names nothing of it", async () => {
    const slug = String((await w.one("SELECT slug FROM stores WHERE id = $1", [B.store]))["slug"]);
    const res = await ask("draft menu", `/v1/stores/${slug}/menu`);
    expect(res.status).toBe(404);
    expect(said.at(-1)?.text).not.toMatch(/acct_|cus-b/);
  });
});
