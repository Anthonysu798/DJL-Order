// The waitlist (EC-003, 09 §3, CASL): joining tells nobody anything, the one email goes out only when it is true, and the
// address is gone after it.
import { MemoryNotifier, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { dispatchOnce, inviteWaitlist, listWaitlist, sendWaitlistInvite, sweepWaitlist, type AdminActor, type AdminDeps, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const KEY = new Uint8Array(32).fill(9);
const DAY = 86_400_000;
const REASON = "Opened there this morning";
const clock = fixedClock("2026-12-21T15:00:00Z");
let db: TestDb;
let app: ReturnType<typeof buildApp>;
let behindEdge: ReturnType<typeof buildApp>; // as in production, where the edge names the caller's address
let deps: AdminDeps;
let mail: MemoryNotifier;
let notify: NotifyDeps;

const as = (role: AdminActor["role"], recentAuthAt: Date | null = clock.now()): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000006", role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt });
const join = (body: Record<string, unknown>, ip?: string) => (ip ? behindEdge : app).request("/v1/waitlist", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(ip ? { "fly-client-ip": ip } : {}) },
  body: JSON.stringify({ kind: "CUSTOMER", email: "sam@example.test", place: "Toronto", province: "ON", locale: "fr-CA", ...body }),
});
const count = async (where = "true") => (await db.owner.query(`SELECT count(*)::int AS n FROM waitlist_entries WHERE ${where}`)).rows[0].n as number;
const drain = () => dispatchOnce({ pool: deps.pool, now: new Date(Date.now() + 60_000), logger: memoryLogger(), handlers: { "waitlist.invite": (row) => sendWaitlistInvite(notify, row) } });
const signUps = (enabled: boolean) => db.owner.query("UPDATE capabilities SET enabled = $1 WHERE key = 'signup.merchants'", [enabled]);

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const payments = new MockPaymentsAdapter();
  deps = { pool: db.poolAs("app_system"), clock, payments, logger: memoryLogger("api"), requireMfa: true };
  const build = (env: Record<string, string>) => buildApp({ config: loadConfig({ MAPLE_ENV: "local", ...env }), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
    pool: db.poolAs("app_rw"), pepper: KEY, geocoder: mockGeocoder(), clock, payments, piiKey: KEY, webOrigin: ORIGIN, env: "ci", sender: { sendSignInCode: async () => {} },
  }) });
  app = build({});
  behindEdge = build({ TRUSTED_IP_HEADER: "fly-client-ip" });
  mail = new MemoryNotifier();
  notify = { pool: deps.pool, clock, logger: memoryLogger(), piiKey: KEY, tokenPepper: KEY, sender: mail, webOrigin: "https://www.maple.test",
    render: (who, t, l, _c, v) => ({ subject: `${who} ${t} ${l}`, body: JSON.stringify(v) }) };
});
afterAll(async () => { await db.dispose(); });

describe("EC-003 joining", () => {
  it("answers the same for a new and a known address, keeps one row, and sends nothing", async () => {
    const [first, again, respelled] = [await join({}), await join({ email: "SAM@example.test" }), await join({ place: "TORONTO" })];
    expect([first.status, again.status, respelled.status]).toEqual([204, 204, 204]);
    expect(await count()).toBe(1);
    expect((await db.owner.query("SELECT 1 FROM outbox WHERE topic = 'waitlist.invite'")).rowCount).toBe(0);
    const { rows } = await db.owner.query("SELECT encode(email_enc, 'escape') AS e, encode(email_hash, 'escape') AS h FROM waitlist_entries");
    expect(JSON.stringify(rows)).not.toContain("sam@");
  });

  it("takes a city name and nothing else: no address, link, postal code or unknown field", async () => {
    for (const place of ["123 Main St", "H2X 1Y4", "win at evil.example", "a/b", "x"]) expect((await join({ place })).status, place).toBe(400);
    expect((await join({ province: "NY" })).status).toBe(400);
    expect((await join({ email: "not an email" })).status).toBe(400);
    expect((await join({ marketing: true })).status).toBe(400);
    for (const place of ["St. John's", "Montréal", "Salaberry-de-Valleyfield"]) expect((await join({ place, province: "QC" })).status, place).toBe(204);
  });

  it("stops one address after ten a day", async () => {
    const names = ["Ajax", "Barrie", "Cobourg", "Dundas", "Elora", "Fergus", "Guelph", "Hanover", "Ingersoll", "Jarvis", "Kenora"];
    const statuses: number[] = [];
    for (const place of names) statuses.push((await join({ email: "many@example.test", place })).status);
    expect(statuses).toEqual([...Array<number>(10).fill(204), 429]);
    await db.owner.query("DELETE FROM waitlist_entries WHERE place = ANY ($1)", [names]);
  });
});

describe("one script", () => {
  it("is stopped after thirty an hour from one address, without closing the list to everyone else", async () => {
    const from = (i: number, ip: string) => join({ email: `script${i}@example.test`, place: "Nowhere" }, ip);
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await from(i, "203.0.113.7")).status);
    expect(statuses).toEqual([...Array<number>(30).fill(204), 429]);
    expect((await from(99, "203.0.113.8")).status).toBe(204);
    expect(JSON.stringify((await db.owner.query("SELECT * FROM rate_limit_windows")).rows)).not.toContain("203.0.113");
    await db.owner.query("DELETE FROM waitlist_entries WHERE place = 'Nowhere'");
  });
});

describe("telling them", () => {
  const toronto = { kind: "CUSTOMER", province: "ON", place_key: "toronto", reason: REASON } as const;

  it("OPS sees counts by city, never an address; support sees nothing", async () => {
    await join({ email: "lee@example.test" });
    const places = await listWaitlist(deps, as("OPS"));
    expect(places[0]).toMatchObject({ place_key: "toronto", waiting: 2, can_invite: true });
    expect(places[0]?.live_stores).toBeGreaterThan(0);
    expect(places.find((p) => p.place_key === "montreal")).toMatchObject({ live_stores: 0, can_invite: false });
    expect(JSON.stringify(places)).not.toContain("@");
    await expect(listWaitlist(deps, as("SUPPORT"))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("refuses where no restaurant is live, and without a fresh check of the person", async () => {
    await expect(inviteWaitlist(deps, as("OPS"), { ...toronto, province: "QC", place_key: "montreal" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await expect(inviteWaitlist(deps, as("OPS", null), toronto)).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(inviteWaitlist(deps, as("OPS"), { ...toronto, place_key: "nowhere" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("sends each person one email in their language, then erases the address; pressing twice sends nothing more", async () => {
    const both = await Promise.allSettled([inviteWaitlist(deps, as("OPS"), toronto), inviteWaitlist(deps, as("ADMIN"), toronto)]);
    expect(both.some((r) => r.status === "fulfilled")).toBe(true);
    await drain();
    await drain();
    expect(mail.sent.map((m) => m.to).sort()).toEqual(["lee@example.test", "sam@example.test"]);
    expect(mail.sent[0]).toMatchObject({ subject: "CUSTOMER waitlist.open fr-CA", body: JSON.stringify({ place: "Toronto", url: "https://www.maple.test/search", leave_url: "https://www.maple.test/waitlist/leave" }) });
    expect(await count("place_key = 'toronto' AND email_enc IS NOT NULL")).toBe(0);
    expect((await listWaitlist(deps, as("OPS"))).some((p) => p.place_key === "toronto")).toBe(false);
    expect((await db.owner.query("SELECT after FROM audit_log WHERE action = 'waitlist.invited'")).rows).toEqual([{ after: { emails: 2 } }]);
    expect(JSON.stringify((await db.owner.query("SELECT * FROM notifications WHERE template = 'waitlist.open'")).rows)).not.toContain("@");
  });

  it("someone told once can ask again", async () => {
    expect((await join({})).status).toBe(204);
    expect(await count("place_key = 'toronto' AND invited_at IS NULL")).toBe(1);
  });
});

describe("leaving before the email", () => {
  const leave = (email: string, ip?: string) => (ip ? behindEdge : app).request("/v1/waitlist/leave", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(ip ? { "fly-client-ip": ip } : {}) }, body: JSON.stringify({ email }) });
  const toronto = { kind: "CUSTOMER", province: "ON", place_key: "toronto", reason: REASON } as const;

  it("erases that address everywhere it waits, leaves others alone, and answers the same for a stranger", async () => {
    const before = await count();
    for (const more of [{}, { place: "Windsor" }, { kind: "RESTAURANT", place: "Windsor" }]) await join({ email: "off@example.test", ...more });
    expect(await count()).toBe(before + 3);
    const [known, unknown] = [await leave(" OFF@example.test "), await leave("nobody@example.test")];
    expect([known.status, await known.text()]).toEqual([204, ""]);
    expect([unknown.status, await unknown.text()]).toEqual([204, ""]);
    expect(await count()).toBe(before);
    expect((await leave("not an email")).status).toBe(400);
  });

  it("still works after staff pressed the button but before the email went out; the proof of a sent one stays", async () => {
    await join({ email: "late@example.test" });
    await inviteWaitlist(deps, as("OPS"), toronto);
    expect((await leave("late@example.test")).status).toBe(204);
    const sent = mail.sent.length;
    await drain();
    expect(mail.sent.slice(sent).map((m) => m.to)).not.toContain("late@example.test");
    const proof = await count("email_enc IS NULL AND invited_at IS NOT NULL");
    expect(proof).toBeGreaterThan(0);
    await leave("lee@example.test");
    expect(await count("email_enc IS NULL AND invited_at IS NOT NULL")).toBe(proof);
    await join({}); // sam waits again, for the tests below
  });

  it("stops one script after thirty an hour", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await leave(`s${i}@example.test`, "203.0.113.9")).status);
    expect(statuses).toEqual([...Array<number>(30).fill(204), 429]);
    expect((await leave("s99@example.test", "203.0.113.10")).status).toBe(204);
  });
});

describe("one city, however it was written (09 §3.4)", () => {
  const toronto = { kind: "CUSTOMER", province: "ON", place_key: "toronto", reason: REASON } as const;

  it("a part of a city waits for that city, together with entries from before the places had switches, and gets one email", async () => {
    await join({ email: "north@example.test", place: "North York" });
    expect(await count("place_key = 'toronto' AND place = 'North York'")).toBe(1);
    // As they were stored before: their own spelling as the key. One of them asked again since.
    await db.owner.query(`INSERT INTO waitlist_entries (id, kind, email_enc, email_hash, place, province, place_key, locale, text_version, created_at)
      SELECT gen_random_uuid(), kind, email_enc, email_hash, place, province, 'north york', locale, text_version, created_at - interval '1 day' FROM waitlist_entries WHERE place = 'North York'`);
    await join({ email: "old@example.test", place: "Scarborough" });
    await db.owner.query("UPDATE waitlist_entries SET place_key = 'scarborough' WHERE place = 'Scarborough'");
    const here = (await listWaitlist(deps, as("OPS"))).filter((p) => ["toronto", "north york", "scarborough"].includes(p.place_key));
    expect(here).toMatchObject([{ place_key: "toronto", waiting: 3, can_invite: true }]); // sam waits there too
    expect(here[0]?.live_stores).toBeGreaterThan(0);
    const sent = mail.sent.length;
    await inviteWaitlist(deps, as("OPS"), toronto);
    await drain();
    expect(mail.sent.slice(sent).map((m) => m.to).sort()).toEqual(["north@example.test", "old@example.test", "sam@example.test"]);
    expect(await count("province = 'ON' AND kind = 'CUSTOMER' AND place_key IN ('toronto', 'north york', 'scarborough') AND (invited_at IS NULL OR email_enc IS NOT NULL)")).toBe(0);
    await db.owner.query("DELETE FROM waitlist_entries WHERE place IN ('North York', 'Scarborough')");
    await join({}); // sam waits again, for the tests below
  });
});

describe("restaurants while sign-ups are off (09 §3)", () => {
  const ottawa = { kind: "RESTAURANT", province: "ON", place_key: "ottawa", reason: REASON } as const;

  it("says so publicly, collects them, and tells them only once sign-ups are on", async () => {
    await signUps(false);
    expect(await (await app.request("/v1/restaurant-sign-up")).json()).toEqual({ open: false });
    expect((await join({ kind: "RESTAURANT", place: "Ottawa", email: "chef@example.test" })).status).toBe(204);
    await expect(inviteWaitlist(deps, as("OPS"), ottawa)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await signUps(true);
    expect(await (await app.request("/v1/restaurant-sign-up")).json()).toEqual({ open: true });
    await inviteWaitlist(deps, as("OPS"), ottawa);
    await drain();
    expect(mail.sent.at(-1)).toMatchObject({ to: "chef@example.test", subject: "MERCHANT waitlist.sign_up fr-CA" });
  });
});

describe("how long it is kept", () => {
  it("sign-ups switched off for Toronto also hold for people who wrote North York", async () => {
    await signUps(true);
    for (const n of [1, 2]) await join({ kind: "RESTAURANT", place: "North York", email: `north${n}@example.test` });
    const row = async () => (await listWaitlist(deps, as("OPS"))).find((p) => p.kind === "RESTAURANT" && p.place_key === "toronto");
    expect(await row()).toMatchObject({ place: "North York", can_invite: true });
    await db.owner.query("INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason, changed_by) VALUES (gen_random_uuid(), 'signup.merchants', 'CITY', 'toronto', false, 'test', '00000000-0000-7000-8000-000000000005')");
    try {
      expect(await row()).toMatchObject({ can_invite: false });
    } finally {
      await db.owner.query("DELETE FROM capabilities WHERE scope_kind = 'CITY'");
      await db.owner.query("DELETE FROM waitlist_entries WHERE place = 'North York' AND invited_at IS NULL");
    }
  });

  it("an unsent address goes after 30 days, a wait after two years, the proof after three", async () => {
    await inviteWaitlist(deps, as("OPS"), { kind: "CUSTOMER", province: "ON", place_key: "toronto", reason: REASON }); // the worker never gets to it
    clock.advance(31 * DAY);
    await sweepWaitlist(deps);
    expect(await count("invited_at IS NOT NULL AND email_enc IS NOT NULL")).toBe(0);
    expect(await count("invited_at IS NULL")).toBe(3);
    clock.advance(700 * DAY);
    await sweepWaitlist(deps);
    expect(await count("invited_at IS NULL")).toBe(0);
    expect(await count()).toBe(3);
    clock.advance(365 * DAY);
    await sweepWaitlist(deps);
    expect(await count()).toBe(0);
  });
});
