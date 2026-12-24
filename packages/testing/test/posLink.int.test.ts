// Connecting Square (02 §10.3, §10.6; POS-007, EC-104, EC-262): who may, what a stolen or late answer gets, one location for
// one restaurant, keys that never show, and how a link ends.
import {
  bindSquareLocation, checkPosAccess, finishDisconnects, finishSquareLink, getPosLink, leavePos, listSquareLocations, processPosEvents, recordPosWebhook, refreshPosTokens, startSquareLink, checkWebhookConflict, type InboundPosEvent, type PosWorkDeps,
} from "@maple/core";
import { fixedClock, type TestClock } from "@maple/domain";
import { MockPaymentsAdapter } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { authorize, linkTill, owner, stateOf, till, type Till } from "./posLink.fixture.ts";

const BOBA = "00000000-0000-7000-8000-000000000101";
const PHO = "00000000-0000-7000-8000-000000002001";
const MINUTE = 60_000;
const DAY = 86_400_000;
let db: TestDb;
let system: Pool;
let clock: TestClock;
let t: Till;
let boba: ReturnType<typeof owner>;
let pho: ReturnType<typeof owner>;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  system = db.poolAs("app_system");
  clock = fixedClock("2027-01-15T17:00:00Z");
  t = till(system, clock);
  const who = async (store: string) => (await db.owner.query("SELECT s.merchant_id AS m, mm.user_id AS u FROM stores s JOIN merchant_members mm ON mm.merchant_id = s.merchant_id AND mm.role = 'OWNER' WHERE s.id = $1 LIMIT 1", [store])).rows[0];
  const [b, p] = [await who(BOBA), await who(PHO)];
  boba = owner(b.u, b.m, [BOBA]);
  pho = owner(p.u, p.m, [PHO]);
});
afterAll(async () => { await db.dispose(); });

const link = async (store: string) => (await db.owner.query("SELECT * FROM pos_connections WHERE store_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1", [store])).rows[0];
const store = async (id: string) => (await db.owner.query("SELECT status, pause_reason, order_source FROM stores WHERE id = $1", [id])).rows[0];
const keys = async (ref: string) => (await db.owner.query("SELECT sealed, revoked_at, expires_at FROM provider_credentials WHERE id::text = $1", [ref])).rows[0];
const notices = async (template: string) => (await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE topic = 'merchant.notify' AND payload->>'template' = $1", [template])).rows[0].n;
const start = async (actor = boba, id = BOBA) => stateOf((await startSquareLink(t.link, actor, id, { recentAuthAt: clock.now(), french: false })).authorize_url);
const code = (e: Promise<unknown>) => e.then(() => "OK", (x: { code?: string; details?: { reason?: string } }) => `${x.code}${x.details?.reason ? `:${x.details.reason}` : ""}`);

describe("asking Square", () => {
  it("only the owner, with a recent sign-in, for their own restaurant, while the switch is on", async () => {
    const go = (actor: typeof boba, id: string, at: Date | null) => code(startSquareLink(t.link, actor, id, { recentAuthAt: at, french: false }));
    expect(await go(owner(boba.userId, boba.merchantIds[0] as string, [BOBA], "MANAGER"), BOBA, clock.now())).toBe("ROLE_NOT_ALLOWED");
    expect(await go(boba, BOBA, new Date(clock.now().getTime() - 11 * MINUTE))).toBe("STEP_UP_REQUIRED");
    expect(await go(boba, BOBA, null)).toBe("STEP_UP_REQUIRED");
    expect(await go(boba, PHO, clock.now())).toBe("NOT_FOUND");
    // A role that names a store of another merchant is still stopped by the query itself.
    expect(await go(owner(boba.userId, boba.merchantIds[0] as string, [PHO]), PHO, clock.now())).toBe("NOT_FOUND");
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'pos.square'");
    expect(await go(boba, BOBA, clock.now())).toBe("PROVIDER_UNAVAILABLE:SWITCHED_OFF");
    await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.square'");
  });

  it("the state is stored as a hash, works once, for 10 minutes, for the person who started", async () => {
    const state = await start();
    const rows = (await db.owner.query("SELECT state_hash, verifier_enc, expires_at FROM provider_connect_states")).rows;
    expect(JSON.stringify(rows)).not.toContain(state);
    expect(rows[0].expires_at.getTime() - clock.now().getTime()).toBe(10 * MINUTE);
    const c = t.oauth.approve(state);
    expect(await code(finishSquareLink(t.link, pho, { state, code: c }))).toBe("NOT_FOUND"); // somebody else's browser
    expect(await code(finishSquareLink(t.link, boba, { state: "A".repeat(43), code: c }))).toBe("NOT_FOUND");
    const both = await Promise.all([code(finishSquareLink(t.link, boba, { state, code: c })), code(finishSquareLink(t.link, boba, { state, code: c }))]);
    expect(both.sort()).toEqual(["NOT_FOUND", "OK"]);
    expect(await code(finishSquareLink(t.link, boba, { state, code: c }))).toBe("NOT_FOUND");

    const late = await start();
    clock.advance(10 * MINUTE + 1);
    expect(await code(finishSquareLink(t.link, boba, { state: late, code: t.oauth.approve(late) }))).toBe("NOT_FOUND");
    // A refused code uses the state up too.
    const refused = await start();
    expect(await code(finishSquareLink(t.link, boba, { state: refused, code: "wrong" }))).toBe("PROVIDER_UNAVAILABLE:NOT_CONFIRMED");
    expect(await code(finishSquareLink(t.link, boba, { state: refused, code: t.oauth.approve(refused) }))).toBe("NOT_FOUND");
  });

  it("the tokens are sealed; nothing readable is in the link, the audit log or our logs", async () => {
    const c = await link(BOBA);
    expect(c).toMatchObject({ status: "PENDING", provider: "SQUARE", external_merchant_id: "SYNTH_MERCHANT" });
    const all = JSON.stringify([(await db.owner.query("SELECT * FROM pos_connections")).rows, (await db.owner.query("SELECT * FROM audit_log")).rows, (await db.owner.query("SELECT * FROM outbox")).rows, t.log]);
    expect(all).not.toMatch(/mock_access|mock_refresh|mock_code/);
    expect((await keys(c.credentials_secret_ref)).sealed.toString("latin1")).not.toContain("mock_access");
    await expect(db.poolAs("app_rw").query("SELECT * FROM provider_connect_states")).rejects.toThrow(/permission denied/);
    expect(JSON.stringify(await getPosLink(t.link, boba, BOBA))).not.toMatch(/mock_|SYNTH_MERCHANT|credential/);
  });
});

describe("one location, one restaurant", () => {
  it("two restaurants racing for a location: one gets it, the other reads why", async () => {
    await authorize(t, pho, PHO, "OTHER_MERCHANT");
    const pick = (actor: typeof boba, id: string) => code(bindSquareLocation(t.link, actor, id, { locationId: "SYNTH_LOC_MAIN", recentAuthAt: clock.now() }));
    const both = await Promise.all([pick(boba, BOBA), pick(pho, PHO)]);
    expect([...both].sort()).toEqual(["INVALID_TRANSITION:LOCATION_TAKEN", "OK"]);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM pos_connections WHERE external_location_id = 'SYNTH_LOC_MAIN'")).rows[0].n).toBe(1);
    const [loser, loserId, winnerId] = both[0] === "OK" ? [pho, PHO, BOBA] : [boba, BOBA, PHO];
    expect((await listSquareLocations(t.link, loser, loserId)).locations).toEqual([{ id: "SYNTH_LOC_MAIN", name: "Main", city: "Toronto", state: "TAKEN" }]);
    expect(await store(winnerId)).toMatchObject({ order_source: "POS" });
    expect(await store(loserId)).toMatchObject({ order_source: "DIRECT" });
  });

  it("a closed, foreign or invented location is refused", async () => {
    const [actor, id] = (await link(BOBA)).status === "PENDING" ? [boba, BOBA] as const : [pho, PHO] as const;
    t.pos.locations.push({ id: "CLOSED", name: "Old", city: null, active: false, country: "CA", currency: "CAD" }, { id: "US1", name: "Buffalo", city: null, active: true, country: "US", currency: "USD" }, { id: "SECOND", name: "Second", city: null, active: true, country: "CA", currency: "CAD" });
    for (const locationId of ["CLOSED", "US1", "NOPE"]) expect(await code(bindSquareLocation(t.link, actor, id, { locationId, recentAuthAt: clock.now() }))).toBe("VALIDATION_FAILED:LOCATION_UNUSABLE");
    await bindSquareLocation(t.link, actor, id, { locationId: "SECOND", recentAuthAt: clock.now() });
    expect((await link(id)).status).toBe("ACTIVE");
    expect(await code(startSquareLink(t.link, actor, id, { recentAuthAt: clock.now(), french: false }))).toBe("INVALID_TRANSITION:ALREADY_LINKED");
  });
});

const event = (type: string, over: Partial<InboundPosEvent> = {}): InboundPosEvent => ({ provider: "square", eventId: `ev-${type}-${Math.random()}`, type, account: "SYNTH_MERCHANT", objectId: "x", livemode: false, rawBody: new Uint8Array([1]), ...over });

describe("when access ends (EC-104, POS-007)", () => {
  it("a 'revoked' event is checked with Square first: a link that still works is left alone", async () => {
    const e = event("oauth.authorization.revoked");
    expect(await recordPosWebhook(db.poolAs("app_rw"), e, clock.now())).toBe(true);
    await processPosEvents(t.work);
    expect((await link(BOBA)).status).toBe("ACTIVE");
    expect(await recordPosWebhook(db.poolAs("app_rw"), e, clock.now())).toBe(false);
    expect((await processPosEvents(t.work)).checked).toBe(0);
  });

  it("the same event id about something else is a case for staff and is never processed", async () => {
    const e = event("catalog.version.updated", { eventId: "ev-same" });
    await recordPosWebhook(db.poolAs("app_rw"), e, clock.now());
    await recordPosWebhook(db.poolAs("app_rw"), { ...e, type: "oauth.authorization.revoked" }, clock.now());
    const row = (await db.owner.query("SELECT id::text, effect_key, payload FROM outbox WHERE topic = 'webhook.conflict_check' AND payload->>'event_id' = 'ev-same'")).rows[0];
    await checkWebhookConflict({ pool: system, clock, logger: t.log, payments: new MockPaymentsAdapter() }, { id: row.id, topic: "webhook.conflict_check", aggregateId: "x", effectKey: row.effect_key, payload: row.payload, attempts: 1 });
    expect((await db.owner.query("SELECT details->>'different' AS d FROM order_exceptions WHERE type = 'WEBHOOK_CONFLICT'")).rows).toEqual([{ d: "type" }]);
  });

  it("events that keep failing let newer ones pass, wait longer each time, and end with staff", async () => {
    const good = await link(BOBA);
    // Sixty for a seller whose till never answers, before one for a restaurant whose till does.
    const deaf: PosWorkDeps = { ...t.work, posToken: async (ref, p, s) => (ref === good.credentials_secret_ref ? t.work.posToken(ref, p, s) : "dead"),
      posAdapter: () => new Proxy(t.pos, { get: (o, k) => (k === "listLocations" ? async (token: string) => { if (token === "dead") { t.pos.down = true; try { return await o.listLocations(token); } finally { t.pos.down = false; } } return o.listLocations(token); } : Reflect.get(o, k, o)) }) };
    await db.owner.query("INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status) SELECT gen_random_uuid(), id, 'SQUARE', 'DEAF', 'DEAF-LOC', 'x', '{}', '{}', 'ACTIVE' FROM stores WHERE slug = 'slice-house-queen'").catch(async () => {
      await db.owner.query("UPDATE pos_connections SET provider = 'SQUARE', external_merchant_id = 'DEAF', external_location_id = 'DEAF-LOC' WHERE store_id = (SELECT id FROM stores WHERE slug = 'slice-house-queen')");
    });
    for (let i = 0; i < 60; i++) await recordPosWebhook(db.poolAs("app_rw"), event("oauth.authorization.revoked", { eventId: `deaf-${i}`, account: "DEAF" }), clock.now());
    await recordPosWebhook(db.poolAs("app_rw"), event("oauth.authorization.revoked", { eventId: "hears" }), clock.now());
    const row = async (id: string) => (await db.owner.query("SELECT processed_at, process_error FROM inbound_webhooks WHERE provider_event_id = $1", [id])).rows[0];
    await processPosEvents(deaf);
    expect((await row("hears")).processed_at).toBeNull(); // fifty at a time, first come first served …
    await processPosEvents(deaf);
    expect((await row("hears")).processed_at).not.toBeNull(); // … and those that failed stand behind it
    expect((await processPosEvents(deaf)).checked).toBe(0);
    await db.owner.query("DELETE FROM inbound_webhooks WHERE provider_event_id LIKE 'deaf-%' AND provider_event_id <> 'deaf-0'");
    for (let i = 0; i < 40; i++) { clock.advance(11 * 60_000); await processPosEvents(deaf); }
    const last = await row("deaf-0");
    expect(last.process_error).toMatch(/^30\|\d+\|/);
    expect(last.processed_at).not.toBeNull();
    const cases = (await db.owner.query("SELECT s.slug, x.severity, x.details FROM order_exceptions x JOIN stores s ON s.id = x.store_id WHERE x.type = 'POS_UNKNOWN'")).rows;
    expect(cases).toMatchObject([{ slug: "slice-house-queen", severity: "P2", details: { reason: "EVENT_GIVEN_UP", event_type: "oauth.authorization.revoked", tries: 30 } }]);
    await db.owner.query("UPDATE pos_connections SET status = 'REVOKED' WHERE external_merchant_id = 'DEAF'");
  });

  it("Square being down ends nothing", async () => {
    t.pos.down = true;
    await recordPosWebhook(db.poolAs("app_rw"), event("oauth.authorization.revoked"), clock.now());
    expect((await processPosEvents(t.work)).failed).toBe(1);
    await checkPosAccess(t.work, true);
    await checkPosAccess(t.work, true);
    t.pos.down = false;
    clock.advance(10_000);
    await processPosEvents(t.work);
    expect((await link(BOBA)).status).toBe("ACTIVE");
  });

  it("access really gone: keys erased, store paused, owner told once; connecting again brings the same link back", async () => {
    const before = await link(BOBA);
    t.oauth.live.clear();
    await checkPosAccess(t.work, true); // one refusal is not enough
    expect((await link(BOBA)).status).toBe("ACTIVE");
    await checkPosAccess(t.work, false);
    expect(await link(BOBA)).toMatchObject({ status: "REVOKED", id: before.id });
    expect(await store(BOBA)).toEqual({ status: "PAUSED", pause_reason: "POS_DISCONNECTED", order_source: "POS" });
    expect((await keys(before.credentials_secret_ref)).sealed).toBeNull();
    expect((await getPosLink(t.link, boba, BOBA)).link?.status).toBe("ENDED");
    const told = await notices("pos.disconnected");
    await checkPosAccess(t.work, true);
    expect(await notices("pos.disconnected")).toBe(told);

    await linkTill(t, boba, BOBA, { location: before.external_location_id, taxes: false });
    expect(await link(BOBA)).toMatchObject({ status: "ACTIVE", id: before.id });
    expect(await store(BOBA)).toEqual({ status: "LIVE", pause_reason: null, order_source: "POS" });
  });

  it("the store stays paused if card payments stopped meanwhile", async () => {
    t.oauth.live.clear();
    for (let i = 0; i < 2; i++) await checkPosAccess(t.work, true);
    await db.owner.query("UPDATE stripe_accounts SET card_payments_status = 'restricted' WHERE merchant_id = $1", [boba.merchantIds[0]]);
    await leavePos(t.link, boba, BOBA, clock.now());
    expect(await store(BOBA)).toEqual({ status: "PAUSED", pause_reason: "PAYMENTS_RESTRICTED", order_source: "DIRECT" });
    await db.owner.query("UPDATE stripe_accounts SET card_payments_status = 'active' WHERE merchant_id = $1", [boba.merchantIds[0]]);
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [BOBA]);
    expect(await getPosLink(t.link, boba, BOBA)).toEqual({ can_connect: ["SQUARE"], code_until: null, link: null });
  });
});

describe("tokens and going back to the tablet", () => {
  it("renews 7 days before the end, once; an unanswered renewal is asked again; a refusal asks the owner and keeps selling", async () => {
    await linkTill(t, boba, BOBA, { taxes: false, location: "SYNTH_LOC_MAIN" }).catch(async () => linkTill(t, boba, BOBA, { taxes: false, location: "SECOND" }));
    const ref = (await link(BOBA)).credentials_secret_ref;
    expect((await refreshPosTokens(t.work)).checked).toBe(0);
    clock.advance(24 * DAY);
    t.oauth.failRefresh = "UNKNOWN";
    expect((await refreshPosTokens(t.work)).failed).toBeGreaterThan(0);
    expect((await keys(ref)).expires_at.getTime() - clock.now().getTime()).toBeLessThan(7 * DAY);
    await refreshPosTokens(t.work);
    expect((await keys(ref)).expires_at.getTime() - clock.now().getTime()).toBe(30 * DAY);
    expect((await refreshPosTokens(t.work)).checked).toBe(0);

    clock.advance(24 * DAY);
    t.oauth.failRefresh = "REJECTED";
    for (let i = 0; i < 2; i++) await refreshPosTokens(t.work);
    expect(await store(BOBA)).toMatchObject({ status: "LIVE" });
    expect((await getPosLink(t.link, boba, BOBA)).link).toMatchObject({ status: "ACTIVE", reconnect_by: expect.any(String) });
    // Allowed again, from the same Square account only, on the same link.
    const id = (await link(BOBA)).id;
    const other = await start();
    expect(await code(finishSquareLink(t.link, boba, { state: other, code: t.oauth.approve(other, "SOMEONE_ELSE") }))).toBe("INVALID_TRANSITION:OTHER_ACCOUNT");
    await authorize(t, boba, BOBA);
    expect(await link(BOBA)).toMatchObject({ id, status: "ACTIVE", last_error: null });
    expect((await keys(ref)).sealed).toBeNull();
  });

  it("tablet only: new orders stop going there at once, the store keeps selling, and the permission ends at Square", async () => {
    const c = await link(BOBA);
    await leavePos(t.link, boba, BOBA, clock.now());
    expect(await store(BOBA)).toMatchObject({ status: "LIVE", order_source: "DIRECT" });
    expect((await getPosLink(t.link, boba, BOBA)).link?.status).toBe("ENDING");
    t.oauth.revoked.length = 0;
    await finishDisconnects(t.work);
    expect((await link(BOBA)).status).toBe("REVOKED");
    expect((await keys(c.credentials_secret_ref)).sealed).toBeNull();
    expect(t.oauth.revoked).toHaveLength(1);
    expect(await store(BOBA)).toMatchObject({ status: "LIVE" }); // the owner chose this: no pause
  });

  it("a seller with two restaurants here keeps the other one", async () => {
    await linkTill(t, pho, PHO, { taxes: false, location: "SECOND", merchant: "OTHER_MERCHANT" });
    await linkTill(t, boba, BOBA, { taxes: false, location: "SYNTH_LOC_MAIN", merchant: "OTHER_MERCHANT" });
    t.oauth.revoked.length = 0;
    await leavePos(t.link, boba, BOBA, clock.now());
    await finishDisconnects(t.work);
    expect(t.oauth.revoked).toMatchObject([{ wholeSeller: false }]);
  });

  it("a connection nobody finished is forgotten after a day", async () => {
    await authorize(t, boba, BOBA);
    await finishDisconnects(t.work);
    expect((await link(BOBA)).status).toBe("PENDING");
    clock.advance(DAY + MINUTE);
    await finishDisconnects(t.work);
    const c = await link(BOBA);
    expect(c.status).toBe("REVOKED");
    expect((await keys(c.credentials_secret_ref)).sealed).toBeNull();
  });
});
