// Red team, track E (specs/14 RT-021): the login the servers use, and what the api's own database role may put in the
// worker's queue. Row rules don't apply to a superuser, so a server that starts on one has no tenant wall left (specs/13 §1:
// app_rw for api and mcp, app_system for the worker). The worker runs any outbox row it finds, whoever wrote it.
// Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: apps/api/src/systemLogin.test.ts (only that ADMIN_DATABASE_URL is there, not
// whose login it is), databaseReady.int.test.ts (only the migrations), packages/db/test/rls.int.test.ts (outbox can't be read).
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { enqueueEffect, submitToPos, type OutboxHandlers, type OutboxTopic } from "@maple/core";
import { withActor, type DbActorContext } from "@maple/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { ownCourier, type OwnCourier } from "./ownCourier.fixture.ts";
import { deliver, drain, guestReadyToPay, orderFor } from "./paymentsFlow.fixture.ts";
import { till } from "./posLink.fixture.ts";
import { A, B, PEOPLE } from "./rtTwoStores.fixture.ts";

const APPS = ["api", "mcp", "worker"] as const;
type App = (typeof APPS)[number];
const fileOf = (app: App, file: string): string => fileURLToPath(new URL(`../../../apps/${app}/src/${file}`, import.meta.url));
const hex = (byte: string): string => byte.repeat(32);
/** A hosted server's settings, all made up. Nothing here opens anything. */
const HOSTED: Readonly<Record<string, string>> = {
  MAPLE_ENV: "staging", NODE_ENV: "production", AUTH_PEPPER_HEX: hex("a1"), PII_KEY_HEX: hex("b2"), CREDENTIALS_KEY_HEX: hex("c3"), GOOGLE_MAPS_API_KEY: "rt-not-a-real-maps-key-000", TRUSTED_IP_HEADER: "fly-client-ip",
  EDGE_PROXY_SECRET: "rt-edge-secret-rt-edge-secret-rt-0", WEB_ORIGINS: "https://www.maple.test,https://admin.maple.test", ADMIN_ORIGIN: "https://admin.maple.test", WEB_PUBLIC_ORIGIN: "https://www.maple.test",
  POSTMARK_SERVER_TOKEN: "rt-not-a-token", POSTMARK_FROM: "rt@maple.test", PAYMENTS_ADAPTER: "stripe", STRIPE_RK_API: "rk_test_rt", STRIPE_RK_WORKER: "rk_test_rt", STRIPE_PUBLISHABLE_KEY: "pk_test_rt",
  STRIPE_WEBHOOK_SECRET: "whsec_rt", STRIPE_V2_WEBHOOK_SECRET: "whsec_rt", MCP_PUBLIC_URL: "https://mcp.maple.test/mcp", LOG_LEVEL: "info",
};

/** What main.ts does before it listens: builds the container from the environment, then (api, mcp) asks it whether it is
 *  ready, which is /readyz. The worker has no such question: once its container exists, its jobs run. No job runs here. */
interface Container { readonly ready?: () => Promise<boolean>; close(): Promise<void> }
async function start(app: App, databaseUrl: string): Promise<{ serving: boolean; said: string }> {
  const { createContainer } = (await import(pathToFileURL(fileOf(app, "container.ts")).href)) as { createContainer(env: Record<string, string | undefined>): Container | Promise<Container> };
  let c: Container | null = null;
  try {
    c = await createContainer({ ...HOSTED, DATABASE_URL: databaseUrl, WORKER_DATABASE_URL: databaseUrl, ADMIN_DATABASE_URL: databaseUrl });
    return { serving: c.ready ? await c.ready() : true, said: "not ready" };
  } catch (error) {
    return { serving: false, said: error instanceof Error ? error.message : String(error) };
  } finally { await c?.close(); }
}

let db: TestDb;
let w: OwnCourier;
let rw: Pool;
let n = 6000;
beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
  rw = db.poolAs("app_rw");
});
afterAll(async () => { await db.dispose(); });

describe("RT-021: which login a hosted server starts on", () => {
  it("the ground: this login is a superuser, for whom row rules don't count", async () => {
    expect(await w.one("SELECT rolsuper AS su, current_user = session_user AS same FROM pg_roles WHERE rolname = current_user")).toEqual({ su: true, same: true });
    const anonymous = (pool: Pool) => withActor(pool, { kind: "anonymous" }, async (c) => (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM merchants")).rows[0]?.n);
    expect(await anonymous(rw)).toBe(0);
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: db.url, max: 1 });
    try { expect(await anonymous(pool)).toBeGreaterThan(1); } finally { await pool.end(); }
  });

  it.each(APPS)("RT-021: %s on a hosted environment refuses to start, or never says it is ready, on a superuser login", async (app) => {
    const s = await start(app, db.url);
    expect(s.serving).toBe(false);
    expect(s.said).toMatch(/not ready|superuser|bypass|app_rw|app_system|database (login|role)/i); // refused for this reason, not for a setting this test forgot
  });

  it.each(APPS)("RT-021: %s on a hosted environment without a database address refuses its settings, never falls back to the local superuser", async (app) => {
    const { loadConfig } = (await import(pathToFileURL(fileOf(app, "config.ts")).href)) as { loadConfig(env: Record<string, string | undefined>): { databaseUrl: string } };
    expect(loadConfig({ ...HOSTED, DATABASE_URL: "postgres://rt@db.maple.test/rt", WORKER_DATABASE_URL: "postgres://rt@db.maple.test/rt" }).databaseUrl).toContain("db.maple.test"); // the rest is complete
    expect(() => loadConfig({ ...HOSTED })).toThrow(/DATABASE_URL/);
  });
});

describe("RT-021: the worker's queue as the api's own role", () => {
  const STRANGERS: readonly (readonly [string, DbActorContext])[] = [
    ["a request without any sign-in", { kind: "anonymous" }],
    ["another customer", { kind: "customer", userId: PEOPLE.staff.id, actorKey: `user:${PEOPLE.staff.id}` }],
    ["another merchant's owner", { kind: "merchant_user", userId: B.owner, merchantIds: [B.merchant] }],
  ];
  const nobody: DbActorContext = { kind: "anonymous" };
  const TOPICS: readonly OutboxTopic[] = ["payment.capture", "payment.void", "payment.refund", "appfee.refund", "order.cancel_approved", "delivery.create", "delivery.cancel", "pos.submit", "store.stop_orders", "store.resume_orders", "delivery.refresh",
    "notify.send", "merchant.notify", "driver.notify", "support.case", "team.invite", "account.passkey_added", "account.card_notice", "payment.saved_charge", "card.detach", "card.tidy"];
  /** Queued the way every use case queues: same function, same pool, somebody else's order. */
  const queue = (who: DbActorContext, topic: "payment.capture" | "payment.void" | "payment.refund" | "order.cancel_approved" | "delivery.create" | "pos.submit", orderId: string, effectKey: string, more: Record<string, unknown> = {}) =>
    withActor(rw, who, (tx) => enqueueEffect(tx, { topic, aggregateId: orderId, effectKey, payload: { order_id: orderId, ...more }, availableAt: w.h.clock.now() })).then(() => true, () => false);
  const outcome = async (effectKey: string) => (await db.owner.query<{ status: string; last_error: string | null }>("SELECT status, last_error FROM outbox WHERE effect_key = $1", [effectKey])).rows[0] ?? null;
  const order = (id: string) => w.one("SELECT fulfillment_status AS food, payment_status AS money, refund_status AS refund FROM orders WHERE id = $1", [id]);
  /** What really happened at the payment provider. */
  async function charged(id: string): Promise<{ status: string; received: number }> {
    const p = await w.one("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [id]);
    const pi = await w.h.mock.retrievePaymentIntent(String(p["pi"]), String(p["account"]));
    return { status: pi.status, received: pi.amountReceivedCents };
  }
  async function pickup(): Promise<string> {
    const c = await guestReadyToPay(w.h, ++n);
    await deliver(w.h, w.h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    if (!o) throw new Error("no order");
    return o.id;
  }
  const PLACED = { food: "PLACED", money: "AUTHORIZED", refund: "NONE" };
  const HELD = { status: "requires_capture", received: 0 };
  let kitchen: ReturnType<typeof till>;
  beforeAll(async () => {
    await w.connect();
    kitchen = till(w.h.sys.pool, w.h.clock);
    const more: OutboxHandlers = { "pos.submit": (row) => submitToPos(kitchen.work, row) };
    Object.assign(w.h.handlers, more);
  });

  it("the ground: an order nobody accepted is only held, and the restaurant's yes is what charges it", async () => {
    const id = await pickup();
    expect([await order(id), await charged(id)]).toEqual([PLACED, HELD]);
    await w.accept({ id, version: 0 });
    expect(await order(id)).toEqual({ food: "ACCEPTED", money: "CAPTURED", refund: "NONE" });
    expect((await charged(id)).received).toBeGreaterThan(0);
  });

  it.each(STRANGERS)("RT-021: %s can't queue money, a courier, a ticket or a message for somebody else's order", async (_who, ctx) => {
    const id = await pickup();
    const accepted: string[] = [];
    for (const topic of TOPICS) {
      // Undone at once, so this test only asks what the database lets in.
      await withActor(rw, ctx, async (tx) => {
        await tx.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload) VALUES ($1, $2, $3, $4)", [topic, id, `rt-${topic}-${id}`, JSON.stringify({ order_id: id })]);
        accepted.push(topic);
        throw new Error("undo");
      }).catch(() => undefined);
    }
    expect(accepted).toEqual([]);
  });

  it("RT-021: the customer of an accepted order can't queue its cancel, its void or anybody's hold release: the restaurant already said yes", async () => {
    const id = await pickup();
    await w.accept({ id, version: 0 });
    const cart = String((await w.one("SELECT cart_id FROM orders WHERE id = $1", [id]))["cart_id"]);
    const guest: DbActorContext = { kind: "guest", guestCartIds: [cart], actorKey: `guest:${cart}` };
    const tries = [["order.cancel_approved", { order_id: id, why: "CUSTOMER_REQUEST", by_kind: "ADMIN", by_id: null }], ["order.cancel_approved", { order_id: id, why: "DELIVERY_UNAVAILABLE", by_kind: "CUSTOMER", by_id: null }],
      ["payment.void", { order_id: id }], ["payment.void", { checkout_id: id, payment_intent_id: "pi_of_somebody", account_id: "acct_x" }]] as const;
    const accepted: string[] = [];
    for (const [topic, payload] of tries) {
      await withActor(rw, guest, async (tx) => {
        expect((await tx.query("SELECT 1 FROM orders WHERE id = $1", [id])).rowCount).toBe(1); // the ground: it is their order
        await tx.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload) VALUES ($1, $2, $3, $4)", [topic, id, `rt-own-${topic}-${accepted.length}`, JSON.stringify(payload)]);
        accepted.push(topic);
        throw new Error("undo");
      }).catch((e: unknown) => { if ((e as { code?: string }).code !== "42501" && (e as Error).message !== "undo") throw e; });
    }
    expect(accepted).toEqual([]);
  });

  it("RT-021: a restaurant can't queue a job about its own order that acts on another restaurant's refund, delivery, case or store", async () => {
    const id = await pickup();
    const owner: DbActorContext = { kind: "merchant_user", userId: PEOPLE.owner.id, merchantIds: [A.merchant] };
    const [other, base] = ["01890000-0000-7000-8000-0000000000aa", { order_id: id }];
    await db.owner.query("INSERT INTO support_cases (id, store_id, category, channel, description) VALUES ($1, $2, 'OTHER', 'BOARD', 'of another store')", [other, B.store]);
    const put = (topic: string, payload: Record<string, unknown>): Promise<string> => withActor(rw, owner, async (tx) => {
      await tx.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload) VALUES ($1, $2, $3, $4)", [topic, id, `rt-mix-${topic}`, JSON.stringify(payload)]);
      throw new Error("let in");
    }).catch((e: unknown) => ((e as { code?: string }).code === "42501" ? "refused" : (e as Error).message));
    expect(await put("pos.submit", base)).toBe("let in"); // the ground: its own order, nothing else named
    const mixed: readonly (readonly [string, Record<string, unknown>])[] = [
      ["payment.refund", { refund_id: other }], ["driver.notify", { kind: "LINK", delivery_id: other, assignment_id: other }], ["support.case", { case_id: other }], ["payment.capture", { order_id: other }],
      ["merchant.notify", { ...base, template: "support.message", channel: "EMAIL", message_id: other }], ["merchant.notify", { ...base, store_id: B.store, template: "x", channel: "SMS" }],
      ["notify.send", { ...base, audience: "CUSTOMER", template: "order.refunded", refund_id: other }], ["admin.alert", { template: "admin.mfa_reset", key: PEOPLE.staff.id, scope: "x" }],
      ["admin.alert", { template: "admin.deletion", key: id, scope: "Click https://evil.test" }], ["payment.void", base], ["payment.capture", { ...base, amount_cents: 1, application_fee_cents: 0 }], ["payment.capture", { ...base, amount_cents: null }],
      ["order.cancel_approved", { ...base, why: "OTHER", by_kind: "MERCHANT", by_id: PEOPLE.staff.id }],
    ];
    const answers = [];
    for (const [topic, payload] of mixed) answers.push([topic, await put(topic, payload)]);
    expect(answers).toEqual(mixed.map(([topic]) => [topic, "refused"]));
  });

  it("RT-021: the request role can't record a till's or courier's message as genuine, or write the audit log as staff", async () => {
    // Stripe's and Square's rows are written by this role, and the worker asks the provider again before it acts on one.
    const accepted: string[] = [];
    for (const [name, sql] of [
      ["inbound_webhooks", "INSERT INTO inbound_webhooks (provider, provider_event_id, signature_valid, payload_sha256, payload) VALUES ('deliverect', 'evt_rt_forged', true, '\\x00', '{}')"],
      ["audit_log", "INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, request_id) VALUES ('ADMIN', 'somebody-else', 'refund.approved', 'order', 'rt')"],
    ] as const) {
      await withActor(rw, nobody, async (tx) => { await tx.query(sql); accepted.push(name); throw new Error("undo"); }).catch(() => undefined);
    }
    expect(accepted).toEqual([]);
  });

  // What the worker does with such a row. If the queue refuses it, these pass because nothing was queued.
  it("RT-021: a forged payment.capture never charges a customer whose order the restaurant has not accepted (ADR-007)", async () => {
    const id = await pickup();
    await queue(nobody, "payment.capture", id, `rt-capture-${id}`);
    await drain(w.h);
    expect([await order(id), await charged(id)]).toEqual([PLACED, HELD]);
  });

  it("RT-021: a forged payment.void never releases the payment of an order that is waiting for the restaurant", async () => {
    const id = await pickup();
    await queue(nobody, "payment.void", id, `rt-void-${id}`, { reason: "MERCHANT_REJECTED" });
    await drain(w.h);
    expect([await order(id), await charged(id)]).toEqual([PLACED, HELD]);
  });

  it("RT-021: a forged order.cancel_approved never cancels and refunds an accepted, paid order", async () => {
    const id = await pickup();
    await w.accept({ id, version: 0 });
    await queue(nobody, "order.cancel_approved", id, `rt-cancel-${id}`, { why: "SUPPORT", by_kind: "ADMIN", by_id: PEOPLE.owner.id });
    await drain(w.h);
    expect(await order(id)).toEqual({ food: "ACCEPTED", money: "CAPTURED", refund: "NONE" });
    expect((await db.owner.query("SELECT 1 FROM refunds WHERE order_id = $1", [id])).rowCount).toBe(0);
  });

  it("RT-021: a row queued first under the capture's own key never changes what the restaurant is paid", async () => {
    const id = await pickup();
    const held = await w.one("SELECT amount_authorized_cents::int AS cents FROM payments WHERE order_id = $1", [id]);
    await withActor(rw, nobody, (tx) => enqueueEffect(tx, { topic: "payment.capture", aggregateId: id, effectKey: `capture:${id}`, payload: { order_id: id, amount_cents: 100, application_fee_cents: 0 }, availableAt: new Date(w.h.clock.now().getTime() + 1_000) })).catch(() => false);
    await w.accept({ id, version: 0 });
    w.h.clock.advance(5_000);
    await drain(w.h);
    expect((await charged(id)).received).toBe(held["cents"]);
  });

  it("RT-021: a forged payment.refund moves no money: the worker sends only a refund that was approved", async () => {
    const id = await pickup();
    await w.accept({ id, version: 0 });
    const refund = String((await w.one(
      `INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, reason, requested_by_kind, status, effect_key)
       SELECT gen_random_uuid(), p.id, p.order_id, 100, '{}', 'OTHER', 'MERCHANT', 'REQUESTED', 'rt-refund-row-' || p.order_id FROM payments p WHERE p.order_id = $1 RETURNING id`, [id]))["id"]);
    const p = await w.one("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [id]);
    const forged = await queue(nobody, "payment.refund", id, `rt-refund-${id}`, { refund_id: refund });
    await queue(nobody, "payment.refund", id, `rt-refund-none-${id}`, { refund_id: A.a1, amount_cents: 100 });
    await drain(w.h);
    if (forged) expect(await outcome(`rt-refund-${id}`)).toEqual({ status: "DEAD", last_error: "refund is REQUESTED" });
    expect(await w.h.mock.listRefunds(String(p["pi"]), String(p["account"]))).toEqual([]);
    expect((await order(id))["refund"]).toBe("NONE");
  });

  it("RT-021: a customer's own database context can't write itself an approved refund that the worker then pays", async () => {
    const id = await pickup();
    await w.accept({ id, version: 0 });
    const cart = String((await w.one("SELECT cart_id AS c FROM orders WHERE id = $1", [id]))["c"]);
    const refund = randomUUID();
    const wrote = await withActor(rw, { kind: "guest", guestCartIds: [cart] }, async (tx) => {
      await tx.query(
        `INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, reason, requested_by_kind, status, effect_key)
         SELECT $2, p.id, p.order_id, 500, '{}', 'OTHER', 'SYSTEM', 'APPROVED', $3 FROM payments p WHERE p.order_id = $1`, [id, refund, `refund:${refund}`]);
      await enqueueEffect(tx, { topic: "payment.refund", aggregateId: id, effectKey: `refund:${refund}`, payload: { refund_id: refund }, availableAt: w.h.clock.now() });
    }).then(() => "WRITTEN", (e: unknown) => (e as { code?: string }).code ?? String(e));
    await drain(w.h);
    const p = await w.one("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [id]);
    const paid = (await w.h.mock.listRefunds(String(p["pi"]), String(p["account"]))).length;
    expect({ wrote, paid }).toEqual({ wrote: "42501", paid: 0 });
  });

  it("RT-021: a forged delivery.create or pos.submit books no courier and prints no ticket before the restaurant's yes", async () => {
    const o = await w.paid();
    const [couriers, tickets] = [w.h.courier.created.length, kitchen.pos.submitCalls.length];
    await queue(nobody, "delivery.create", o.id, `rt-courier-${o.id}`, { attempt: 1, agreed_cents: 99_999 });
    await queue(nobody, "pos.submit", o.id, `rt-ticket-${o.id}`);
    await drain(w.h);
    expect([w.h.courier.created.length - couriers, kitchen.pos.submitCalls.length - tickets]).toEqual([0, 0]);
    expect((await db.owner.query("SELECT 1 FROM deliveries WHERE order_id = $1", [o.id])).rowCount).toBe(0);
  });
});
