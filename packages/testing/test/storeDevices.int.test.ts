// Order screens and the store tablet (08 §4.4, §7a; MRC-013, MRC-017, EC-088), over HTTP and on real Postgres + RLS.
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  alertUnwatchedOrder, deviceHeartbeat, listDevices, MAX_DEVICES, registerDevice, revokeDevice, sendMerchantNotification, warnStoresWithoutDevice,
  type MerchantActor, type NotifyDeps, type OutboxRow,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const STORE = seedIds.bobaLab;
const PHO_LINH = "00000000-0000-7000-8000-000000002001";
const CHATIME = "00000000-0000-7000-8000-000000000100";
const as = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [CHATIME], roleFor: (id) => (id === STORE ? role : null) });
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000001", merchantIds: [], roleFor: () => null };

let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;
const mail: { to: string; code: string }[] = [];
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async (m) => { mail.push(m); } },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { await db.owner.query("UPDATE merchant_devices SET revoked_at = now() WHERE revoked_at IS NULL"); });

const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as { code?: string }).code ?? String(e));
interface Browser { cookie: string; csrf: string }
function browserFrom(res: Response): Browser {
  const c = Object.fromEntries(res.headers.getSetCookie().map((x) => { const pair = x.split(";")[0] ?? ""; const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
  const csrf = c["__Host-maple_csrf"] ?? "";
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"] ?? ""}; __Host-maple_csrf=${csrf}`, csrf };
}
const call = (who: Browser | null, method: string, path: string, body?: unknown) => app.request(path, {
  method, headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(who ? { cookie: who.cookie, "X-CSRF-Token": who.csrf } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function signIn(email: string): Promise<Browser> {
  const { challenge_id } = (await (await call(null, "POST", "/v1/auth/otp/start", { email, purpose: "SIGN_IN" })).json()) as { challenge_id: string };
  return browserFrom(await call(null, "POST", "/v1/auth/otp/verify", { challenge_id, code: mail.at(-1)?.code ?? "" }));
}

describe("who is receiving orders", () => {
  it("MRC-013: a screen counts while it is heard from; managers see the list, staff and strangers don't", async () => {
    const { device_id } = await registerDevice(h.deps, as(4, "STAFF"), STORE, "iPad");
    await deviceHeartbeat(h.deps, as(4, "STAFF"), STORE, device_id, true);
    expect((await listDevices(h.deps, as(8, "MANAGER"), STORE)).devices).toMatchObject([{ id: device_id, label: "iPad", online: true, store_tablet: false, on_shift_since: h.clock.now().toISOString() }]);
    h.clock.advance(31_000);
    expect((await listDevices(h.deps, as(8, "MANAGER"), STORE)).devices).toMatchObject([{ online: false, on_shift_since: null }]);
    expect(await codeOf(listDevices(h.deps, as(4, "STAFF"), STORE))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(revokeDevice(h.deps, as(4, "STAFF"), STORE, device_id))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(listDevices(h.deps, stranger, STORE))).toBe("NOT_FOUND");
    expect(await codeOf(registerDevice(h.deps, stranger, STORE, "x"))).toBe("NOT_FOUND");
  });
  it("another restaurant's screen can't be touched, even with a guessed id (RLS)", async () => {
    const { device_id } = await registerDevice(h.deps, as(3, "OWNER"), STORE, "iPad");
    const other: MerchantActor = { userId: "00000000-0000-7000-8000-000000000012", merchantIds: ["00000000-0000-7000-8000-000000002000"], roleFor: () => "OWNER" };
    expect(await codeOf(deviceHeartbeat(h.deps, other, STORE, device_id, true))).toBe("NOT_FOUND");
    expect((await listDevices(h.deps, other, STORE)).devices).toEqual([]);
    await revokeDevice(h.deps, other, STORE, device_id);
    expect((await listDevices(h.deps, as(3, "OWNER"), STORE)).devices).toHaveLength(1);
  });
  it("keeps at most the newest screens, and never drops a store tablet to make room", async () => {
    const tablet = await registerDevice(h.deps, as(3, "OWNER"), STORE, "Counter");
    await db.owner.query("UPDATE merchant_devices SET store_tablet = true WHERE id = $1", [tablet.device_id]);
    for (let i = 0; i < MAX_DEVICES + 3; i++) { h.clock.advance(1000); await registerDevice(h.deps, as(3, "OWNER"), STORE, `Mac ${i}`); }
    const { devices } = await listDevices(h.deps, as(3, "OWNER"), STORE);
    expect(devices.length).toBeLessThanOrEqual(MAX_DEVICES);
    expect(devices[0]).toMatchObject({ id: tablet.device_id, store_tablet: true });
    expect(devices.map((d) => d.label)).toContain(`Mac ${MAX_DEVICES + 2}`);
  });
});

describe("the store tablet (08 §7a)", () => {
  it("acts for one store with staff rights, whoever set it up, and stops the moment it is taken away", async () => {
    const owner = await signIn("owner@chatime.test");
    const made = await call(owner, "POST", `/v1/merchant/stores/${STORE}/tablet`, { label: "Counter iPad" });
    expect(made.status).toBe(200);
    const { device_id } = (await made.json()) as { device_id: string };
    const tablet = browserFrom(made);
    expect((await call(owner, "GET", "/v1/merchant/me")).status).toBe(401); // the owner's own sign-in left this screen
    const me = (await (await call(tablet, "GET", "/v1/merchant/me")).json()) as { merchants: { role: string }[]; stores: { id: string; role: string }[] };
    expect(me.stores).toMatchObject([{ id: STORE, role: "STAFF" }]);
    expect(me.merchants.map((m) => m.role)).toEqual(["STAFF"]);
    expect((await call(tablet, "GET", `/v1/merchant/orders?store_id=${STORE}`)).status).toBe(200);
    expect((await call(tablet, "POST", `/v1/merchant/stores/${STORE}/devices/${device_id}/heartbeat`, { on_shift: true })).status).toBe(204);
    for (const [method, path] of [["GET", `/v1/merchant/stores/${STORE}/devices`], ["GET", `/v1/merchant/stores/${STORE}/alert-phones`], ["GET", "/v1/merchant/onboarding"]] as const) {
      expect((await call(tablet, method, path)).status, path).toBe(403);
    }
    expect((await call(tablet, "POST", `/v1/merchant/stores/${STORE}/tablet`, { label: "again" })).status).toBe(403);
    expect((await call(tablet, "GET", `/v1/merchant/stores/${PHO_LINH}`)).status).toBe(404);
    expect((await call(tablet, "GET", "/v1/account")).status).not.toBe(200);
    const again = await signIn("owner@chatime.test");
    expect((await call(again, "DELETE", `/v1/merchant/stores/${STORE}/devices/${device_id}`)).status).toBe(200);
    expect((await call(tablet, "GET", "/v1/merchant/me")).status).toBe(401);
    expect((await call(tablet, "POST", `/v1/merchant/stores/${STORE}/devices/${device_id}/heartbeat`, { on_shift: true })).status).toBe(401);
  });
});

describe("nobody is watching", () => {
  const sent: string[] = [];
  const notify = (): NotifyDeps => ({
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.sys.piiKey, tokenPepper: h.deps.tokenPepper, webOrigin: "https://www.maple.test",
    sender: { supports: () => true, send: async (m: { to: string }) => { sent.push(m.to); return { providerMessageId: "m" }; } },
    render: (_w: string, template: string) => ({ subject: "s", body: template }),
  }) as unknown as NotifyDeps;
  const queued = async (template: string) => (await db.owner.query("SELECT payload, effect_key FROM outbox WHERE topic = 'merchant.notify' AND payload->>'template' = $1", [template])).rows;
  const check = (orderId: string) => alertUnwatchedOrder(h.sys, { payload: { order_id: orderId }, effectKey: "x" } as unknown as OutboxRow);
  async function placed(n: number): Promise<string> {
    const c = await guestReadyToPay(h, n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    return (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  }

  it("EC-088: an order with no screen open is texted to the store's phone, once; with a screen open it isn't", async () => {
    const quiet = await placed(3101);
    const timer = await db.owner.query("SELECT available_at FROM outbox WHERE topic = 'order.unwatched' AND aggregate_id = $1", [quiet]);
    expect(timer.rows).toHaveLength(1);
    await check(quiet);
    await check(quiet);
    const rows = await queued("order.unwatched");
    expect(rows).toHaveLength(1);
    await sendMerchantNotification(notify(), { payload: rows[0].payload, effectKey: rows[0].effect_key } as unknown as OutboxRow);
    const phone = (await db.owner.query("SELECT phone_e164 FROM stores WHERE id = $1", [STORE])).rows[0].phone_e164;
    expect(sent).toEqual([phone]);

    const { device_id } = await registerDevice(h.deps, as(4, "STAFF"), STORE, "iPad");
    await deviceHeartbeat(h.deps, as(4, "STAFF"), STORE, device_id, false);
    await check(await placed(3102));
    expect(await queued("order.unwatched")).toHaveLength(1);
  });

  it("MRC-017: a store open for ten minutes with no screen gets one text a day; closed, paused or watched ones get none", async () => {
    await db.owner.query("DELETE FROM outbox WHERE payload->>'template' = 'store.no_device'");
    await db.owner.query("UPDATE stores SET status = 'PAUSED', version = version + 1 WHERE id <> $1 AND status = 'LIVE'", [STORE]);
    const { device_id } = await registerDevice(h.deps, as(4, "STAFF"), STORE, "iPad");
    await warnStoresWithoutDevice(h.sys);
    expect(await queued("store.no_device")).toHaveLength(0);
    await revokeDevice(h.deps, as(3, "OWNER"), STORE, device_id);
    await warnStoresWithoutDevice(h.sys);
    h.clock.advance(60_000);
    await warnStoresWithoutDevice(h.sys);
    expect((await queued("store.no_device")).map((r) => r.payload.store_id)).toEqual([STORE]);
    await db.owner.query("DELETE FROM outbox WHERE payload->>'template' = 'store.no_device'");
    h.clock.advance(12 * 60 * 60_000); // past midnight in Toronto: closed
    await warnStoresWithoutDevice(h.sys);
    expect(await queued("store.no_device")).toHaveLength(0);
  });
});
