// Order updates in the browser (07 §7, §12, §14): who may follow an order, what is sent, and when addresses are forgotten.
import { randomBytes } from "node:crypto";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { MemoryNotifier, NotifyProviderError, type PushSender } from "@maple/adapters";
import { acceptOrder, markReady, MAX_FOLLOWERS, sendCustomerNotification, sweepFollowers, trackingToken, type MerchantActor, type NotifyDeps } from "@maple/core";
import { withActor } from "@maple/db";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"; // gitleaks:allow (RFC 8291 example key)
const MERCHANT = "00000000-0000-7000-8000-000000000100";
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: [MERCHANT], roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null) };
const send = vi.fn<PushSender["send"]>();
let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;
let logger: ReturnType<typeof memoryLogger>;
let n = 900;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  logger = memoryLogger("api");
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger, ready: async () => true, services: buildServices({
    pool: db.poolAs("app_rw"), pepper: h.deps.tokenPepper, geocoder: { geocode: async () => null } as never, clock: h.clock, sender: { sendSignInCode: async () => undefined },
    payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci", pushPublicKey: KEY,
  }) });
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender: new MemoryNotifier(), push: { send }, webOrigin: ORIGIN,
    render: (_who, template, _locale, channel, vars) => (channel === "PUSH" && template === "order.placed" ? null : { subject: `Order ${vars["code"]}`, body: template }),
  };
  h.handlers["notify.send"] = (row) => sendCustomerNotification(notify, row);
});
afterAll(async () => { await db.dispose(); });
beforeEach(() => { send.mockReset(); send.mockResolvedValue({ providerMessageId: "push_201" }); });

interface Order { id: string; token: string; version: number; code: string }
async function placed(): Promise<Order> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const r = (await db.owner.query("SELECT cart_id, version, short_code FROM orders WHERE id = $1", [o.id])).rows[0];
  return { id: o.id, token: trackingToken(h.deps.tokenPepper, o.id, r.cart_id), version: r.version, code: r.short_code };
}
const browser = (host = "fcm.googleapis.com") => ({ endpoint: `https://${host}/fcm/send/${randomBytes(12).toString("hex")}`, keys: { p256dh: KEY, auth: randomBytes(16).toString("base64url") } });
const call = async (method: "POST" | "DELETE", o: Order, body: unknown, extra: Record<string, string> = {}) =>
  (await app.request(`/v1/orders/${o.id}/track/push`, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json", Origin: ORIGIN, "X-Tracking-Token": o.token, ...extra } })).status;
const followers = async (o: Order) => (await db.owner.query("SELECT * FROM push_subscriptions WHERE order_id = $1 ORDER BY created_at", [o.id])).rows;
const setSwitch = (on: boolean) => db.owner.query("UPDATE capabilities SET enabled = $1 WHERE key = 'notify.web_push'", [on]);

describe("following an order from a browser", () => {
  it("tells the browser about each step once: the code, the stage and the way back, nothing else", async () => {
    const o = await placed();
    const b = browser();
    expect(await call("POST", o, b)).toBe(204);
    expect(await call("POST", o, b)).toBe(204); // twice is still once
    const card = await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    await markReady({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: card.version });
    await drain(h);
    await drain(h);
    expect(send.mock.calls.map(([, m]) => JSON.parse(m.payload).body)).toEqual(["order.accepted", "order.ready"]);
    const [target, message] = send.mock.calls[0] ?? [];
    expect(target?.endpoint).toBe(b.endpoint);
    expect(Buffer.from(target?.auth ?? []).toString("base64url")).toBe(b.keys.auth);
    expect(JSON.parse(message?.payload ?? "")).toEqual({ title: `Order ${o.code}`, body: "order.accepted", url: `/o/${o.id}#t=${o.token}`, tag: o.id });
    expect(message?.topic).toMatch(/^[0-9a-f]{32}$/);
    const [row] = await followers(o);
    expect(row.auth_secret_enc.toString("base64url")).not.toContain(b.keys.auth);
    expect(row.last_success_at).not.toBeNull();
    const notes = (await db.owner.query("SELECT * FROM notifications WHERE order_id = $1 AND channel = 'PUSH'", [o.id])).rows;
    expect(notes.map((r) => r.status)).toEqual(["SENT", "SENT"]);
    expect(JSON.stringify([notes, logger])).not.toContain(b.endpoint.slice(-20));
  });

  it("EC-234: a browser that left is forgotten, a busy service is tried once more, and the email goes out either way", async () => {
    const o = await placed();
    const [gone, busy] = [browser(), browser()];
    await call("POST", o, gone);
    await call("POST", o, busy);
    send.mockImplementation(async (t) => { throw new NotifyProviderError(t.endpoint === gone.endpoint ? "GONE" : "UNKNOWN", "webpush", null); });
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    for (let i = 0; i < 5; i++) { h.clock.advance(10 * 60_000); await drain(h); }
    expect(send.mock.calls.filter(([t]) => t.endpoint === gone.endpoint)).toHaveLength(1);
    expect(send.mock.calls.filter(([t, m]) => t.endpoint === busy.endpoint && m.payload.includes("order.accepted"))).toHaveLength(2);
    expect((await followers(o)).map((f) => f.endpoint)).toEqual([busy.endpoint]);
    expect((await db.owner.query("SELECT status FROM notifications WHERE order_id = $1 AND template = 'order.accepted' AND channel = 'EMAIL'", [o.id])).rows).toEqual([{ status: "SENT" }]);
  });

  it("EC-235: only addresses at the browsers' own push services are kept", async () => {
    const o = await placed();
    for (const endpoint of ["https://169.254.169.254/latest/meta-data", "http://fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com.evil.test/a", "https://fcm.googleapis.com:444/abc", "https://x@fcm.googleapis.com/abc", "https://evil.test/fcm.googleapis.com/", "https://evilpush.apple.com/abc", "https://evil.test\\.push.apple.com/a"]) {
      expect(await call("POST", o, { ...browser(), endpoint }), endpoint).toBe(400);
    }
    expect(await call("POST", o, { ...browser(), keys: { p256dh: "x", auth: "y" } })).toBe(400);
    expect(await followers(o)).toHaveLength(0);
    for (const host of ["web.push.apple.com", "wns2-by3p.notify.windows.com", "updates.push.services.mozilla.com"]) expect(await call("POST", o, browser(host))).toBe(204);
  });

  it("EC-236: only the order's customer can follow it or stop it; the restaurant can't see who does", async () => {
    const [mine, theirs] = [await placed(), await placed()];
    const b = browser();
    expect(await call("POST", mine, b)).toBe(204);
    expect(await call("POST", { ...mine, token: theirs.token }, browser())).toBe(404);
    expect(await call("DELETE", { ...mine, token: theirs.token }, { endpoint: b.endpoint })).toBe(404);
    expect(await call("POST", mine, browser(), { Origin: "https://evil.test" })).toBe(403);
    const pool = db.poolAs("app_rw");
    const seen = (actor: Parameters<typeof withActor>[1]) => withActor(pool, actor, async (tx) => (await tx.query("SELECT 1 FROM push_subscriptions WHERE order_id = $1", [mine.id])).rowCount);
    expect(await seen({ kind: "merchant_user", userId: staff.userId, merchantIds: [MERCHANT] })).toBe(0);
    expect(await seen({ kind: "anonymous" })).toBe(0);
    expect(await call("DELETE", mine, { endpoint: b.endpoint })).toBe(204);
    expect(await followers(mine)).toHaveLength(0);
  });

  it("keeps the newest five browsers, and one browser can follow two orders", async () => {
    const [o, other] = [await placed(), await placed()];
    const all = Array.from({ length: MAX_FOLLOWERS + 1 }, () => browser());
    for (const b of all) { h.clock.advance(1_000); expect(await call("POST", o, b)).toBe(204); }
    expect((await followers(o)).map((f) => f.endpoint)).toEqual(all.slice(1).map((b) => b.endpoint));
    expect(await call("POST", other, all[1])).toBe(204);
    expect(await followers(o)).toHaveLength(MAX_FOLLOWERS);
  });

  it("EC-237: with the switch off nothing is offered, saved or sent, but stopping still works", async () => {
    const o = await placed();
    const b = browser();
    const offer = async () => ((await (await app.request("/v1/push")).json()) as { public_key: string | null }).public_key;
    expect(await offer()).toBe(KEY);
    await call("POST", o, b);
    await setSwitch(false);
    try {
      expect(await offer()).toBeNull();
      expect(await call("POST", o, browser())).toBe(503);
      await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
      await drain(h);
      expect(send).not.toHaveBeenCalled();
      expect(await call("DELETE", o, { endpoint: b.endpoint })).toBe(204);
    } finally { await setSwitch(true); }
  });

  it("an ended order takes no new followers, and its addresses are gone a day later", async () => {
    const [done, open] = [await placed(), await placed()];
    await call("POST", done, browser());
    await call("POST", open, browser());
    await db.owner.query("UPDATE orders SET fulfillment_status = 'CANCELED', canceled_at = $2, version = version + 1 WHERE id = $1", [done.id, h.clock.now()]);
    expect(await call("POST", done, browser())).toBe(409);
    h.clock.advance(23 * 3_600_000);
    await sweepFollowers(h.sys);
    expect(await followers(done)).toHaveLength(1);
    h.clock.advance(2 * 3_600_000);
    await sweepFollowers(h.sys);
    expect([await followers(done), await followers(open)].map((f) => f.length)).toEqual([0, 1]);
    h.clock.advance(7 * 86_400_000); // whatever became of the order
    await sweepFollowers(h.sys);
    expect(await followers(open)).toHaveLength(0);
  });
});
