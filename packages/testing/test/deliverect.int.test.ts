// EC-269: Deliverect (02 §10.5): nobody can attach an account to somebody else's restaurant, its menu waits for the owner like any
// other till's, what a person marked sold out stays, and busy mode never undoes a stop it didn't make.
import { getMenuDraft, getPosLink, getPosTaxes, processPosEvents, publishMenu, runPosSyncs, setItemAvailability, setPosTaxes, startDeliverectLink, type SyncWaits } from "@maple/core";
import { syntheticDeliverectMenu } from "@maple/adapters";
import { fixedClock, type TestClock } from "@maple/domain";
import { seedProfile } from "@maple/db/seed";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { api, LINK, LOCATION, ORIGIN, partner, registration, say, type Partner } from "./deliverect.fixture.ts";
import { owner } from "./posLink.fixture.ts";

const BOBA = "00000000-0000-7000-8000-000000000101";
const PHO = "00000000-0000-7000-8000-000000002001";
const OTHER_LINK = "61aa00000000000000000fff";
const HOUR = 3_600_000;
let db: TestDb;
let rw: Pool;
let clock: TestClock;
let p: Partner;
let app: ReturnType<typeof api>;
let boba: ReturnType<typeof owner>;
let pho: ReturnType<typeof owner>;
const codes: string[] = [];
const waits: SyncWaits = new Map();
type Raw = Record<string, unknown> & { products: Record<string, Record<string, unknown>>; snoozedProducts: Record<string, unknown> };

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'");
  clock = fixedClock("2027-01-15T17:00:00Z");
  rw = db.poolAs("app_rw");
  p = partner(db.poolAs("app_system"), clock);
  app = api(p, rw, clock, codes);
  const who = async (store: string) => (await db.owner.query("SELECT s.merchant_id AS m, mm.user_id AS u FROM stores s JOIN merchant_members mm ON mm.merchant_id = s.merchant_id AND mm.role = 'OWNER' WHERE s.id = $1 LIMIT 1", [store])).rows[0];
  const [b, q] = [await who(BOBA), await who(PHO)];
  boba = owner(b.u, b.m, [BOBA]);
  pho = owner(q.u, q.m, [PHO]);
});
afterAll(async () => { await db.dispose(); });

const link = () => p.services.deliverect?.link as NonNullable<Partner["services"]["deliverect"]>["link"];
const codeFor = async (actor = boba, store = BOBA) => (await startDeliverectLink(link(), actor, store, clock.now())).code;
const view = (actor = boba, store = BOBA) => getPosLink({ pool: p.work.pool, clock, providers: ["DELIVERECT"] }, actor, store);
const rows = async (store: string) => (await db.owner.query("SELECT provider, status, external_location_id AS loc, external_merchant_id AS merchant, credentials_secret_ref AS ref FROM pos_connections WHERE store_id = $1 ORDER BY created_at", [store])).rows;
const storeRow = async () => (await db.owner.query("SELECT status, pause_reason, paused_until, order_source, busy_extra_minutes AS busy, busy_until FROM stores WHERE id = $1", [BOBA])).rows[0];
const failure = (e: Promise<unknown>) => e.then(() => "OK", (x: { code?: string; details?: { reason?: string } }) => `${x.code}${x.details?.reason ? `:${x.details.reason}` : ""}`);
const sync = async () => { await processPosEvents(p.work); await runPosSyncs(p.work, waits); };
const push = async (change: (m: Raw) => void = () => undefined) => { clock.advance(1_000); const menus = syntheticDeliverectMenu() as Raw[]; menus.forEach(change); const r = await say(app, "menu", menus); await sync(); return r; };
const dish = (m: Raw, plu: string) => Object.values(m.products).find((x) => x["plu"] === plu) as Record<string, unknown>;
const live = async () => new Map((await db.owner.query("SELECT i.name, i.stable_key AS key, i.price_cents::int AS price, i.tax_category AS tax, i.allergens_declared AS allergens FROM stores s JOIN menu_items i ON i.menu_version_id = s.active_menu_version_id WHERE s.id = $1", [BOBA])).rows.map((r) => [r.name as string, r]));
const publish = async () => {
  const d = await getMenuDraft({ pool: rw, clock }, boba, { storeId: BOBA });
  return publishMenu({ pool: rw, clock }, boba, { storeId: BOBA, idempotencyKey: `pub-${d.draft_version_id}-${d.content_hash}`, request: { draft_version_id: d.draft_version_id, confirm_price_jumps: d.menu.items.map((i) => i.stable_key) } });
};

describe("whose restaurant is it", () => {
  it("a code: only the owner, with a recent sign-in, for their own restaurant, while the switch is on", async () => {
    const go = (actor: typeof boba, store: string, at: Date | null) => failure(startDeliverectLink(link(), actor, store, at));
    expect(await go(owner(boba.userId, boba.merchantIds[0] as string, [BOBA], "MANAGER"), BOBA, clock.now())).toBe("ROLE_NOT_ALLOWED");
    expect(await go(boba, BOBA, new Date(clock.now().getTime() - 11 * 60_000))).toBe("STEP_UP_REQUIRED");
    expect(await go(boba, PHO, clock.now())).toBe("NOT_FOUND");
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'pos.deliverect'");
    expect(await go(boba, BOBA, clock.now())).toBe("PROVIDER_UNAVAILABLE:SWITCHED_OFF");
    expect((await view()).can_connect).toEqual([]);
    await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'");
    expect(await view()).toEqual({ can_connect: ["DELIVERECT"], code_until: null, link: null });
  });

  it("without a good code nothing is linked: none, a guess, the store's id, an old one, a late one, a forged signature", async () => {
    const first = await codeFor();
    const code = await codeFor();
    expect(code).toMatch(/^DJL(-[2-9A-HJKMNP-TV-Z]{4}){4}$/);
    expect(JSON.stringify((await db.owner.query("SELECT * FROM provider_connect_states")).rows)).not.toContain(code);
    for (const wrong of ["", "DJL-AAAA-BBBB-CCCC-DDDD", BOBA, first]) expect((await say(app, "register", registration("register", wrong))).status).toBe(400);
    expect((await say(app, "register", registration("register", code), "another-secret")).status).toBe(400);
    expect((await say(app, "register", registration("active"))).status).toBe(400);
    clock.advance(25 * HOUR);
    expect((await say(app, "register", registration("register", code))).status).toBe(400);
    expect(await rows(BOBA)).toEqual([]);
    expect(JSON.stringify(p.log)).not.toContain(code);
    expect(JSON.stringify((await db.owner.query("SELECT payload FROM inbound_webhooks")).rows)).not.toMatch(/DJL-/);
  });

  it("the owner's code links their restaurant and no other, once, and gives Deliverect our addresses", async () => {
    const code = await codeFor();
    expect((await view()).code_until).not.toBeNull();
    const typed = code.toLowerCase().replaceAll("-", " ");
    const res = await say(app, "register", registration("register", typed));
    const at = "https://api.maple.test/v1/webhooks/deliverect";
    expect(res).toEqual({ status: 200, body: { statusUpdateURL: `${at}/status`, menuUpdateURL: `${at}/menu`, snoozeUnsnoozeURL: `${at}/sold-out`, busyModeURL: `${at}/busy` } });
    expect(await rows(BOBA)).toMatchObject([{ provider: "DELIVERECT", status: "PENDING", loc: LINK, merchant: LOCATION }]);
    expect(await rows(PHO)).toEqual([]);
    expect(await view()).toMatchObject({ code_until: null, link: { provider: "DELIVERECT", status: "WAITING", menu: "NOT_SENT" } });
    expect((await storeRow()).order_source).toBe("DIRECT");
    expect((await say(app, "register", registration("register", code, OTHER_LINK))).status).toBe(400); // used
    expect((await say(app, "register", registration("register", code))).status).toBe(200); // Register pressed again on the same link
    expect(await rows(BOBA)).toHaveLength(1);
  });

  it("another restaurant's owner can't take over a link that is in use, and their code stays good for their own", async () => {
    const theirs = await codeFor(pho, PHO);
    expect((await say(app, "register", registration("register", theirs))).status).toBe(400);
    expect(await rows(PHO)).toEqual([]);
    expect((await say(app, "register", registration("register", theirs, OTHER_LINK))).status).toBe(200);
    expect(await rows(PHO)).toMatchObject([{ loc: OTHER_LINK, status: "PENDING" }]);
  });

  it("someone who no longer owns the restaurant: their code is worth nothing", async () => {
    await db.owner.query("UPDATE pos_connections SET status = 'REVOKED' WHERE store_id = $1", [PHO]);
    const code = await codeFor(pho, PHO);
    await db.owner.query("UPDATE merchant_members SET revoked_at = now() WHERE user_id = $1", [pho.userId]);
    expect((await say(app, "register", registration("register", code, "61aa0000000000000000beef"))).status).toBe(400);
    await db.owner.query("UPDATE merchant_members SET revoked_at = NULL WHERE user_id = $1", [pho.userId]);
    expect(await rows(PHO)).toHaveLength(1);
  });

  it("switched on at Deliverect: orders may go", async () => {
    expect((await say(app, "register", registration("active"))).status).toBe(200);
    expect(await view()).toMatchObject({ link: { status: "ACTIVE", menu: "NOT_SENT" } });
    expect((await storeRow()).order_source).toBe("POS");
    expect(await failure(codeFor())).toBe("INVALID_TRANSITION:ALREADY_LINKED");
  });
});

describe("the menu", () => {
  it("is taken only from a link we know, and cut down to what we use", async () => {
    expect((await say(app, "menu", syntheticDeliverectMenu("61aa00000000000000000bad"))).status).toBe(400);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks WHERE payload ? 'menus'")).rows[0].n).toBe(0);
    expect(await push()).toEqual({ status: 200, body: { success: true } });
    expect(JSON.stringify((await db.owner.query("SELECT payload FROM inbound_webhooks WHERE payload ? 'menus'")).rows)).not.toMatch(/snoozeId|supplementalInfo|62aa0000/);
  });

  it("waits for the owner: first the taxes, then a draft with unknown allergens; the old menu sells on", async () => {
    const before = [...(await live()).keys()];
    expect(await view()).toMatchObject({ link: { menu: "NONE", left_out: 1 } });
    expect((await getPosTaxes(p.work, boba, BOBA)).taxes).toEqual([{ tax_id: "rate_5000", name: "Tax", percentage: "5", category: null }, { tax_id: "rate_13000", name: "Tax", percentage: "13", category: null }]);
    await setPosTaxes(p.work, boba, BOBA, { taxes: [{ tax_id: "rate_13000", category: "PREPARED_FOOD" }, { tax_id: "rate_5000", category: "BEVERAGE" }], untaxed: "ZERO_RATED_GROCERY" }, p.work.clock.now());
    await sync(); // the menu that already came, read again with the answers
    expect(await view()).toMatchObject({ link: { menu: "REVIEW", no_tax: 0, no_price: 1 } });
    expect([...(await live()).keys()]).toEqual(before);
    const d = await getMenuDraft({ pool: rw, clock }, boba, { storeId: BOBA });
    expect(d.menu.items.map((i) => [i.name, i.allergens])).toEqual([["Beef noodle soup", null], ["Dan dan noodles", null], ["Ginger beer", null], ["Tap water", null]]);
    expect((await publish()).body.published).toBe(true);
    expect(await view()).toMatchObject({ link: { menu: "LIVE" } });
  });

  it("the same menu again is a repeat: accepted, kept once, nothing read again", async () => {
    const n = async () => (await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks WHERE payload->>'type' = 'deliverect.menu'")).rows[0].n;
    const before = await n();
    expect(await push()).toEqual({ status: 200, body: { success: true } });
    expect(await n()).toBe(before);
    clock.advance(10 * 60_000);
    await push();
    expect(await n()).toBe(before + 1);
  });

  it("later: a small price change goes live by itself, a jump and a new dish wait, and A, B, A ends with A", async () => {
    await push((m) => { dish(m, "NDL-01")["price"] = 1550; });
    expect((await live()).get("Beef noodle soup")?.price).toBe(1550);
    await push();
    expect((await live()).get("Beef noodle soup")?.price).toBe(1500);
    await push((m) => { dish(m, "NDL-01")["price"] = 4500; });
    expect((await live()).get("Beef noodle soup")?.price).toBe(1500);
    expect(await view()).toMatchObject({ link: { menu: "REVIEW" } });
    await push();
    expect((await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks WHERE payload ? 'menus'")).rows[0].n).toBe(1); // only the last one is kept
  });

  it("three quiet days are normal: nothing pauses, because only changes are sent", async () => {
    clock.advance(80 * HOUR);
    await sync();
    expect((await storeRow()).status).toBe("LIVE");
  });
});

describe("sold out", () => {
  const off = async () => (await db.owner.query("SELECT stable_key AS key, kind, reason, unavailable_until AS until FROM item_availability WHERE store_id = $1 AND stable_key LIKE 'dv:%' AND (unavailable_until IS NULL OR unavailable_until > $2) ORDER BY kind, stable_key", [BOBA, clock.now()])).rows.map((r) => `${r.kind} ${r.key} ${r.reason}`);
  const end = () => new Date(clock.now().getTime() + 5 * HOUR).toISOString();
  const tell = async (action: "snooze" | "unsnooze", plus: string[], all?: string[]) => {
    clock.advance(1_000);
    const items = (x: string[]) => x.map((plu) => ({ plu, snoozeStart: clock.now().toISOString(), snoozeEnd: end() }));
    const r = await say(app, "sold-out", { accountId: "a", locationId: LOCATION, channelLinkId: LINK, operations: [{ action, data: { items: items(plus) }, ...(all ? { allSnoozedItems: items(all) } : {}) }] });
    await processPosEvents(p.work);
    return r.status;
  };
  const beer = async () => (await live()).get("Ginger beer")?.key as string;

  it("a dish, a choice, and a drink known there by its shared number", async () => {
    expect(await tell("snooze", ["NDL-01", "TOP-EGG", "DRK-01"])).toBe(200);
    expect(await off()).toEqual([`ITEM dv:ITEM:NDL-01 POS`, `ITEM ${await beer()} POS`, "OPTION dv:OPT:MG-TOP.TOP-EGG POS"]);
    await tell("unsnooze", ["NDL-01"], ["TOP-EGG"]); // the full list wins: the drink is back too
    expect(await off()).toEqual(["OPTION dv:OPT:MG-TOP.TOP-EGG POS"]);
  });

  it("what a person marked on the tablet stays, whatever the till says", async () => {
    await setItemAvailability({ pool: rw, clock }, boba, { storeId: BOBA, request: { kind: "ITEM", stable_key: "dv:ITEM:NDL-01", until: "INDEFINITE" } });
    await tell("snooze", ["NDL-01"], ["NDL-01"]);
    await tell("unsnooze", ["NDL-01", "TOP-EGG"], []);
    expect(await off()).toEqual(["ITEM dv:ITEM:NDL-01 SOLD_OUT"]);
    await push();
    expect(await off()).toContain("ITEM dv:ITEM:NDL-01 SOLD_OUT");
  });

  it("the list that comes with a menu counts, unless a newer message came after it", async () => {
    await push((m) => { m.snoozedProducts = { x: { plu: "WTR-01", snoozeStart: "", snoozeEnd: "" } }; });
    expect(await off()).toContain("ITEM dv:ITEM:WTR-01 POS");
    await tell("unsnooze", ["WTR-01"], []);
    await db.owner.query("UPDATE pos_connections SET last_catalog_sync_at = NULL WHERE store_id = $1", [BOBA]); // the same menu read again, as after a tax answer
    await runPosSyncs(p.work, waits);
    expect(await off()).not.toContain("ITEM dv:ITEM:WTR-01 POS");
  });
});

describe("busy mode", () => {
  const busy = async (status: string, delay?: number) => (await say(app, "busy", { accountId: "a", locationId: LOCATION, channelLinkId: LINK, status, ...(delay ? { delay } : {}) })).body;
  it("pauses, adds minutes and ends both, and says what the restaurant is now", async () => {
    expect(await busy("PAUSED")).toEqual({ status: "PAUSED" });
    expect(await storeRow()).toMatchObject({ status: "PAUSED", pause_reason: "MANUAL", paused_until: null });
    expect(await busy("BUSY", 500)).toEqual({ status: "BUSY" });
    expect(await storeRow()).toMatchObject({ status: "LIVE", busy: 90, busy_until: null });
    expect(await busy("ONLINE")).toEqual({ status: "ONLINE" });
    expect(await storeRow()).toMatchObject({ status: "LIVE", busy: 0 });
  });

  it("a repeat within ten minutes is answered and does nothing; a real change back goes through", async () => {
    expect(await busy("PAUSED")).toEqual({ status: "PAUSED" });
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [BOBA]); // resumed on the tablet
    clock.advance(9 * 60_000);
    expect(await busy("PAUSED")).toEqual({ status: "ONLINE" });
    expect((await storeRow()).status).toBe("LIVE");
    expect(await busy("ONLINE")).toEqual({ status: "ONLINE" });
    expect(await busy("PAUSED")).toEqual({ status: "PAUSED" });
    expect(await busy("ONLINE")).toEqual({ status: "ONLINE" });
    clock.advance(10 * 60_000);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM inbound_webhooks WHERE payload->>'type' = 'deliverect.busy' AND payload->>'status' = 'PAUSED'")).rows[0].n).toBe(3);
  });

  it("a timed pause it covered comes back with its own end; a food-safety stop stays", async () => {
    const end = new Date(clock.now().getTime() + 30 * 60_000);
    await db.owner.query("UPDATE stores SET status = 'PAUSED', pause_reason = 'MISSED_ORDERS', paused_until = $2, version = version + 1 WHERE id = $1", [BOBA, end]);
    await busy("PAUSED");
    expect(await storeRow()).toMatchObject({ pause_reason: "MANUAL", paused_until: null });
    expect(await busy("ONLINE")).toEqual({ status: "PAUSED" });
    expect(await storeRow()).toMatchObject({ status: "PAUSED", pause_reason: "MISSED_ORDERS", paused_until: end });
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1", [BOBA]);
    await busy("PAUSED");
    await db.owner.query("UPDATE stores SET status = 'SUSPENDED', version = version + 1 WHERE id = $1", [BOBA]); // a food-safety stop
    expect(await busy("ONLINE")).toEqual({ status: "PAUSED" });
    expect((await storeRow()).status).toBe("SUSPENDED");
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [BOBA]);
  });

  it("never ends a stop it didn't make", async () => {
    const set = (sql: string) => db.owner.query(`UPDATE stores SET ${sql}, version = version + 1 WHERE id = $1`, [BOBA]);
    for (const reason of ["ADMIN", "PAYMENTS_RESTRICTED", "MANUAL"]) {
      clock.advance(11 * 60_000);
      await set(`status = 'PAUSED', pause_reason = '${reason}', paused_until = NULL`);
      expect(await busy("ONLINE")).toEqual({ status: "PAUSED" });
      expect(await storeRow()).toMatchObject({ status: "PAUSED", pause_reason: reason });
      await set("status = 'LIVE', pause_reason = NULL");
    }
    clock.advance(11 * 60_000);
    await busy("PAUSED");
    await set("pause_reason = 'MANUAL'"); // somebody at the restaurant paused it again on the tablet
    expect(await busy("ONLINE")).toEqual({ status: "PAUSED" });
    await set("status = 'LIVE', pause_reason = NULL");
  });
});

describe("without a signing secret of our own (their staging)", () => {
  it("only a test store may link and is listened to", async () => {
    const services = p.services.deliverect as NonNullable<Partner["services"]["deliverect"]>;
    const open = api({ ...p, services: { ...p.services, deliverect: { ...services, link: { ...services.link, testStoresOnly: true } } } }, rw, clock);
    const testOnly = { ...services.link, testStoresOnly: true };
    const status = { orderId: "61bb", status: 20, channelOrderId: "x", channelLink: LINK };
    const all = async () => [(await say(open, "menu", syntheticDeliverectMenu())).status, (await say(open, "busy", { channelLinkId: LINK, status: "PAUSED" })).status, (await say(open, "status", status)).status,
      (await say(open, "sold-out", { channelLinkId: LINK, operations: [{ action: "snooze", data: { items: [] } }] })).status, (await say(open, "register", registration("register"))).status, (await say(open, "register", registration("active"))).status];
    expect(await all()).toEqual([400, 400, 400, 400, 400, 400]);
    expect((await say(open, "register", registration("inactive"))).status).toBe(400);
    expect(await storeRow()).toMatchObject({ status: "LIVE" });
    expect(await rows(BOBA)).toMatchObject([{ status: "ACTIVE" }]);
    expect(await failure(startDeliverectLink(testOnly, pho, PHO, clock.now()))).toBe("PROVIDER_UNAVAILABLE:NOT_SET_UP");
    const code = await codeFor(pho, PHO); // made before the secret went missing
    expect((await say(open, "register", registration("register", code, "61aa0000000000000000beef"))).status).toBe(400);
    await db.owner.query("UPDATE stores SET review_only = true, version = version + 1 WHERE id = $1", [BOBA]);
    expect(await all()).toEqual([200, 200, 200, 200, 200, 200]);
    await say(open, "busy", { channelLinkId: LINK, status: "ONLINE" });
    await db.owner.query("UPDATE stores SET review_only = false, version = version + 1 WHERE id = $1", [BOBA]);
  });
});

describe("over HTTP and at the end", () => {
  it("the owner makes a code in Settings; no answer holds a partner key", async () => {
    const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
    const { challenge_id } = (await (await app.request("/v1/auth/otp/start", json({ email: "owner@chatime.test", purpose: "SIGN_IN" }))).json()) as { challenge_id: string };
    const res = await app.request("/v1/auth/otp/verify", json({ challenge_id, code: codes.at(-1) }));
    const cookies = Object.fromEntries(res.headers.getSetCookie().map((c) => { const [pair = ""] = c.split(";"); const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
    const csrf = cookies["__Host-maple_csrf"] ?? "";
    const headers = { cookie: `__Host-maple_session=${cookies["__Host-maple_session"]}; __Host-maple_csrf=${csrf}`, Origin: ORIGIN, "X-CSRF-Token": csrf };
    const path = `/v1/merchant/stores/${BOBA}/pos`;
    const seen = await (await app.request(path, { headers })).text();
    expect(JSON.parse(seen)).toMatchObject({ can_connect: ["DELIVERECT"], link: { provider: "DELIVERECT", status: "ACTIVE" } });
    expect((await app.request(`${path}/deliverect/code`, { method: "POST", headers })).status).toBe(409);
    expect((await app.request(`${path}/square/connect`, { method: "POST", headers })).status).toBe(503);
    expect((await app.request(`${path}/taxes`, { headers })).status).toBe(200);
    expect(seen + JSON.stringify(p.log)).not.toMatch(/client-secret|partner-token|our-own-production/);
  });

  it("switched off there: the restaurant is paused and told; it takes a new code to come back, to the same link", async () => {
    expect((await say(app, "register", registration("inactive"))).status).toBe(200);
    expect(await storeRow()).toMatchObject({ status: "PAUSED", pause_reason: "POS_DISCONNECTED" });
    expect((await view()).link?.status).toBe("ENDED");
    expect((await say(app, "register", registration("active"))).status).toBe(400);
    expect((await say(app, "menu", syntheticDeliverectMenu())).status).toBe(400);
    const code = await codeFor();
    expect((await say(app, "register", registration("register", code))).status).toBe(200);
    expect((await say(app, "register", registration("active"))).status).toBe(200);
    expect(await rows(BOBA)).toHaveLength(1);
    expect(await storeRow()).toMatchObject({ status: "LIVE", pause_reason: null });
  });
});
