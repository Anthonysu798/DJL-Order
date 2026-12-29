// Opening and closing places (09 §3.4, EC-242, S1), what a stopped or unlicensed restaurant answers (S2, S5), and the
// service fee in search (S4), against real Postgres with the same functions the API, the chat tools and the console call.
import { MemoryNotifier, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  acceptOrder, areaImpact, createCart, createCheckout, createQuote, dispatchOnce, getCart, listAreas, openCheckoutSession, payCheckout, readPublicMenu, restaurantSignUpOpen, searchStores, sendAdminAlert, setAreaCheck, setCheckoutContact, setCity,
  setProvince, updateCart, type AdminActor, type AdminDeps, type CustomerActor, type MerchantActor, type NotifyDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, deliver, guestReadyToPay, harness, MILK_TEA_OPTIONS, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const ADMIN = "00000000-0000-7000-8000-000000000005";
const OPS = "00000000-0000-7000-8000-000000000006";
const STAFF_MEMBER: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "STAFF" };
const REASON = "Asked for by the city today";
type Area = Awaited<ReturnType<typeof listAreas>>["areas"][number];
type AreaCheckKey = Area["checklist"][number]["key"];
let db: TestDb;
let h: Harness;
let deps: AdminDeps;

const as = (role: AdminActor["role"], recentAuthAt: Date | null = h.clock.now()): AdminActor => ({ userId: role === "ADMIN" ? ADMIN : OPS, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt });
const area = async (province: Area["province"]): Promise<Area> => {
  const found = (await listAreas(deps, as("OPS"))).areas.find((a) => a.province === province);
  if (!found) throw new Error(`no ${province}`);
  return found;
};
const province = async (p: Area["province"], change: { status: "OPEN" | "CLOSED"; city_rule?: "ALL" | "LISTED" }, who: AdminActor["role"] = "ADMIN") =>
  setProvince(deps, as(who), p, { ...change, reason: REASON, expected_version: (await area(p)).version });
const city = async (p: Area["province"], name: string, status: "OPEN" | "CLOSED", who: AdminActor["role"] = "ADMIN") =>
  setCity(deps, as(who), p, { city: name, status, reason: REASON, expected_version: (await areaImpact(deps, as("OPS"), { province: p, city: name, status })).city_version ?? 0 });
const tick = async (p: Area["province"], key: AreaCheckKey, done = true) => setAreaCheck(deps, as("ADMIN"), p, { key, done, reason: REASON, expected_version: (await area(p)).version });

const search = (over: Record<string, unknown> = {}) => searchStores({ pool: h.deps.pool, clock: h.clock, geocoder: mockGeocoder() }, { location: { postal_code: "M5T 2G4" }, fulfillment: "EITHER", page_size: 10, ...over });
const found = async () => (await search()).results.map((r) => r.slug);
const menu = (reviewer = false, slug = BOBA_SLUG) => readPublicMenu({ pool: h.deps.pool }, { slug, now: h.clock.now(), reviewer });
const cart = async (): Promise<{ id: string; actor: CustomerActor; revision: number }> => {
  const { cart: c } = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId: null });
  const actor: CustomerActor = { kind: "guest_cart", cartId: c.cart_id };
  const full = await updateCart(h.deps, actor, { cartId: c.cart_id, idempotencyKey: `add-${c.cart_id}`, body: { expected_revision: c.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS }] } });
  return { id: c.cart_id, actor, revision: full.revision };
};
const quote = (c: Awaited<ReturnType<typeof cart>>) => createQuote(h.deps, c.actor, { cartId: c.id, body: { expected_revision: c.revision, fulfillment: "PICKUP" } });

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: true };
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  // Every test starts as the seed leaves it: Ontario and Quebec open, no city with its own switch.
  await db.owner.query("DELETE FROM service_areas WHERE city_key <> ''");
  await db.owner.query("UPDATE service_areas SET city_rule = 'ALL', checklist = '{}', status = CASE WHEN province IN ('ON','QC') THEN 'OPEN' ELSE 'CLOSED' END, changed_by = $1", [ADMIN]);
  await db.owner.query("DELETE FROM outbox WHERE topic = 'admin.alert'");
  await db.owner.query("DELETE FROM audit_log WHERE target_kind = 'area'").catch(() => undefined); // append-only in some setups
  h.clock.advance(61_000); // the staff write limit is per minute
});

describe("EC-242: a closed place", () => {
  it("leaves search and its menu page, and takes no cart, quote, checkout or payment; a cart that is there can still be read", async () => {
    const before = await cart();
    const paying = await cart();
    const quoted = await quote(paying);
    const link = await createCheckout(h.deps, paying.actor, { quote_id: quoted.quote_id, quote_hash: quoted.quote_hash });
    await openCheckoutSession(h.deps, link.checkout_id, new URL(link.checkout_url).hash.replace("#k=", ""));
    await setCheckoutContact(h.deps, paying.actor, link.checkout_id, { email: "guest@example.test", phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false });
    expect(await found()).toContain(BOBA_SLUG);

    await city("ON", "Toronto", "CLOSED", "OPS");
    const empty = await search();
    expect(empty).toMatchObject({ results: [], empty_reason: "NO_LIVE_STORES_NEARBY" });
    await expect(menu()).rejects.toMatchObject({ code: "NOT_FOUND" });
    const closed = { code: "ORDERING_PAUSED", details: { reason: "AREA_CLOSED" } };
    await expect(cart()).rejects.toMatchObject(closed);
    await expect(quote(before)).rejects.toMatchObject(closed);
    await expect(createCheckout(h.deps, paying.actor, { quote_id: quoted.quote_id, quote_hash: quoted.quote_hash })).rejects.toMatchObject(closed);
    await expect(payCheckout(h.deps, paying.actor, link.checkout_id)).rejects.toMatchObject(closed);
    expect(Object.values(h.mock.store.read().sessions).filter((s) => s.metadata["checkout_id"] === link.checkout_id)).toEqual([]);
    expect(await getCart(h.deps, before.actor, before.id)).toMatchObject({ item_count: 1 });

    await city("ON", "Toronto", "OPEN");
    expect(await found()).toContain(BOBA_SLUG);
    await expect(menu()).resolves.toMatchObject({ store: { slug: BOBA_SLUG } });
    await expect(quote(before)).resolves.toBeDefined();
  });

  it("an order placed before the close is still accepted and paid", async () => {
    const paid = await guestReadyToPay(h, 900);
    await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
    const order = await orderFor(db.owner, paid.checkoutId);
    if (!order) throw new Error("no order");
    await city("ON", "Toronto", "CLOSED");
    const { version } = (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [order.id])).rows[0] ?? { version: 0 };
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, STAFF_MEMBER, { orderId: order.id, expectedVersion: version, prepMinutes: 15 });
    await deliver(h, []);
    expect(await orderFor(db.owner, paid.checkoutId)).toMatchObject({ payment_status: "CAPTURED", fulfillment_status: "ACCEPTED" });
  });

  it("a province closes every city in it, and a province without a row is closed", async () => {
    await province("ON", { status: "CLOSED" }, "OPS");
    expect(await found()).toEqual([]);
    await db.owner.query("BEGIN");
    await db.owner.query("DELETE FROM service_areas WHERE province = 'QC'");
    expect((await db.owner.query("SELECT place_open('QC', 'Montréal') AS open")).rows).toEqual([{ open: false }]);
    await db.owner.query("ROLLBACK");
  });

  it("'only the cities I choose' sells in the listed ones, by any of their names", async () => {
    await province("ON", { status: "OPEN", city_rule: "LISTED" }, "OPS"); // fewer places: OPS may
    expect(await found()).toEqual([]);
    await expect(province("ON", { status: "OPEN", city_rule: "ALL" }, "OPS")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const list = await city("ON", "Scarborough", "OPEN");
    expect(list.areas.find((a) => a.province === "ON")?.cities.filter((c) => c.status)).toMatchObject([{ city: "Toronto", city_key: "toronto", open: true, status: "OPEN", version: 1 }]);
    expect(await found()).toContain(BOBA_SLUG);
  });

  it("one city, however it is written: accents, hyphens, dots and spaces don't make a second one", async () => {
    await city("QC", "Trois-Rivières", "CLOSED", "OPS");
    const open = async (p: string, name: string) => (await db.owner.query<{ open: boolean }>("SELECT place_open($1, $2) AS open", [p, name])).rows[0]?.open;
    for (const name of ["Trois Rivieres", " trois-rivières ", "TROIS  RIVIÈRES"]) expect(await open("QC", name), name).toBe(false);
    expect(await open("QC", "Montréal")).toBe(true);
    await city("ON", "St. Catharines", "CLOSED", "OPS");
    expect(await open("ON", "St Catharines")).toBe(false);
  });

  it("a restaurant that wrote its part of Toronto is closed with Toronto, by its postal code; Markham is not", async () => {
    const where = (name: string, postal: string) => db.owner.query("UPDATE stores SET city = $2, postal_code = $3, version = version + 1 WHERE slug = $1", [BOBA_SLUG, name, postal]);
    const was = (await db.owner.query<{ city: string; postal_code: string }>("SELECT city, postal_code FROM stores WHERE slug = $1", [BOBA_SLUG])).rows[0];
    if (!was) throw new Error("no store");
    await city("ON", "Toronto", "CLOSED", "OPS");
    await where("Willowdale", "m2n 5p1");
    expect(await found()).not.toContain(BOBA_SLUG);
    await expect(cart()).rejects.toMatchObject({ code: "ORDERING_PAUSED" });
    await where("Markham", "L3R 0B1");
    expect(await found()).toContain(BOBA_SLUG);
    // The other city switches judge the store the same way (09 §3.1).
    await city("ON", "Toronto", "OPEN");
    await db.owner.query("INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason, changed_by) VALUES (gen_random_uuid(), 'orders.new', 'CITY', 'toronto', false, 'test', $1)", [ADMIN]);
    try {
      await quote(await cart()); // Markham sells
      await where("Willowdale", "m2n 5p1");
      const held = await cart();
      await expect(quote(held)).rejects.toMatchObject({ code: "ORDERING_PAUSED" });
    } finally { await db.owner.query("DELETE FROM capabilities WHERE scope_kind = 'CITY'"); }
    await where(was.city, was.postal_code);
  });

  it("the reviewers' test restaurant keeps working wherever it is", async () => {
    await province("ON", { status: "CLOSED" });
    await expect(menu(true, "maple-test-kitchen")).resolves.toBeDefined();
    const r = await searchStores({ pool: h.deps.pool, clock: h.clock, geocoder: mockGeocoder() }, { location: { postal_code: "M5T 2G4" }, fulfillment: "EITHER", page_size: 10 }, { reviewMode: true });
    expect(r.results.map((x) => x.slug)).toEqual(["maple-test-kitchen"]);
  });
});

describe("/admin/areas (09 §3.4)", () => {
  it("shows all 13, with who changed what, and the tax warning only where the tax is unconfirmed", async () => {
    const { areas, may_open } = await listAreas(deps, as("OPS"));
    expect(may_open).toBe(false);
    expect(areas).toHaveLength(13);
    expect(areas.filter((a) => a.provincial_tax_unconfirmed).map((a) => a.province)).toEqual(["BC", "MB", "SK"]);
    expect(areas.find((a) => a.province === "QC")?.checklist.map((c) => c.key)).toEqual(["LEGAL", "TAX", "CITY_LICENCE", "FOOD_ROLE", "QC_BILLING", "QC_FRENCH", "QC_PRIVACY"]);
    const on = areas.find((a) => a.province === "ON");
    expect(on).toMatchObject({ status: "OPEN", city_rule: "ALL", changed_by: "admin@test.maple" });
    expect(on?.cities.find((c) => c.city_key === "toronto")).toMatchObject({ city: "Toronto", open: true, status: null, version: 0 });
    for (const role of ["SUPPORT", "FINANCE"] as const) await expect(listAreas(deps, as(role))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("a province opens only with every check ticked, by an ADMIN; the tick says who and when", async () => {
    await expect(province("AB", { status: "OPEN" })).rejects.toMatchObject({ code: "INVALID_TRANSITION", details: { missing: ["LEGAL", "TAX", "CITY_LICENCE", "FOOD_ROLE"] } });
    for (const key of ["LEGAL", "TAX", "CITY_LICENCE"] as const) await tick("AB", key);
    await expect(province("AB", { status: "OPEN" })).rejects.toMatchObject({ details: { missing: ["FOOD_ROLE"] } });
    await tick("AB", "FOOD_ROLE");
    expect((await area("AB")).checklist[0]).toEqual({ key: "LEGAL", done: true, by: "admin@test.maple", at: h.clock.now().toISOString() });
    await expect(province("AB", { status: "OPEN" }, "OPS")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await province("AB", { status: "OPEN" });
    expect(await area("AB")).toMatchObject({ status: "OPEN", reason: REASON });
    await expect(tick("AB", "LEGAL", false)).rejects.toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "PLACE_OPEN" } });
    await expect(tick("AB", "QC_FRENCH")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(setAreaCheck(deps, as("OPS"), "NS", { key: "LEGAL", done: true, reason: REASON, expected_version: 0 })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("OPS may close but not open; an old page and an old sign-in are refused; nothing changes when refused", async () => {
    await city("ON", "Ottawa", "CLOSED", "OPS");
    await expect(city("ON", "Kanata", "OPEN", "OPS")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(setCity(deps, as("ADMIN"), "ON", { city: "Ottawa", status: "OPEN", reason: REASON, expected_version: 0 })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    const { version } = await area("ON");
    await expect(setProvince(deps, as("ADMIN"), "ON", { status: "CLOSED", reason: REASON, expected_version: version + 1 })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    const old = new Date(h.clock.now().getTime() - 6 * 60_000);
    await expect(setProvince(deps, as("ADMIN", old), "ON", { status: "CLOSED", reason: REASON, expected_version: version })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(await area("ON")).toMatchObject({ status: "OPEN", version });
    expect((await area("ON")).cities.find((c) => c.city_key === "ottawa")).toMatchObject({ status: "CLOSED", open: false, changed_by: "ops@test.maple" });
  });

  it("each change is on the audit log and emails the admins, as a place and not as a link", async () => {
    await city("ON", "evil.example/x", "CLOSED", "OPS");
    const audit = (await db.owner.query("SELECT action, target_id, before, after, reason FROM audit_log WHERE target_kind = 'area' ORDER BY id DESC LIMIT 1")).rows[0];
    expect(audit).toEqual({ action: "area.city", target_id: "ON:evil example x", before: null, after: { status: "CLOSED" }, reason: REASON });
    const mail = new MemoryNotifier();
    const notify: NotifyDeps = { pool: deps.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender: mail, webOrigin: "https://www.maple.test", render: (_w, t, _l, _c, v) => ({ subject: t, body: JSON.stringify(v) }) };
    await dispatchOnce({ pool: deps.pool, now: new Date(h.clock.now().getTime() + 60_000), logger: memoryLogger(), handlers: { "admin.alert": (row) => sendAdminAlert(notify, row) } });
    expect(mail.sent.map((m) => [m.to, m.subject, m.body])).toEqual([["admin@test.maple", "admin.switch_off", JSON.stringify({ key: "/admin/areas", scope: "CITY evil example x, ON" })]]);
  });

  it("the impact counts the restaurants that would come or go, and the carts open at them", async () => {
    const q = (over: Record<string, unknown>) => areaImpact(deps, as("OPS"), { province: "ON", status: "CLOSED", ...over });
    const all = await q({});
    expect(all.stores).toBeGreaterThan(3);
    await cart();
    expect((await q({})).open_carts).toBe(all.open_carts + 1);
    expect(await q({ city: "Etobicoke" })).toMatchObject({ city: "Toronto", city_version: 0, stores: all.stores });
    expect(await q({ city: "Sudbury" })).toEqual({ city: "Sudbury", city_version: 0, stores: 0, open_carts: 0 });
    expect(await q({ status: "OPEN", city_rule: "LISTED" })).toMatchObject({ stores: all.stores });
    expect(await q({ status: "OPEN" })).toMatchObject({ stores: 0 }); // already open: nothing comes or goes
  });

  it("over HTTP: staff only, one address per action, nothing unknown in the body", async () => {
    const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
      pool: h.deps.pool, pepper: new Uint8Array(32).fill(9), geocoder: mockGeocoder(), clock: h.clock, payments: h.mock, piiKey: new Uint8Array(32).fill(9), webOrigin: "http://localhost:3000", env: "ci",
      sender: { sendSignInCode: async () => {} }, admin: deps,
    }) });
    expect((await app.request("/v1/admin/areas")).status).toBe(404); // a stranger: no such page
    expect(await (await app.request("/v1/restaurant-sign-up?province=BC&city=Vancouver")).json()).toEqual({ open: true, place_open: false });
    expect(await (await app.request("/v1/restaurant-sign-up")).json()).toEqual({ open: true });
    expect(await restaurantSignUpOpen(h.deps.pool, { province: "ON", city: "Toronto" })).toEqual({ open: true, place_open: true });
  });
});

describe("a restaurant that may not sell (S2, S5)", () => {
  const storeId = "(SELECT id FROM stores WHERE slug = 'boba-lab-king')";
  it("closed place first, then a food-safety stop, then the licence; none of it is in the words a customer reads", async () => {
    const c = await cart();
    const reasonOf = async () => quote(c).then(() => null, (e: { code: string; message: string; details?: { reason?: string } }) => {
      expect(e.message).not.toMatch(/permit|licen|safety/i);
      return `${e.code}:${e.details?.reason}`;
    });
    await db.owner.query(`UPDATE store_permits SET expires_on = '2027-01-14' WHERE store_id = ${storeId}`);
    await db.owner.query(`INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at) VALUES (gen_random_uuid(), ${storeId}, 'STAFF', $1, 'Fridge failed overnight', now(), now())`, [ADMIN]);
    await city("ON", "Toronto", "CLOSED");
    expect(await reasonOf()).toBe("ORDERING_PAUSED:AREA_CLOSED");
    await city("ON", "Toronto", "OPEN");
    expect(await reasonOf()).toBe("STORE_PAUSED:SAFETY_STOP");
    await db.owner.query("DELETE FROM safety_incidents");
    expect(await reasonOf()).toBe("STORE_PAUSED:PERMIT");
    // Search and the menu page say the same, so nobody builds an order that would be refused.
    expect(await found()).not.toContain(BOBA_SLUG);
    expect((await menu()).store).toMatchObject({ ordering: "PAUSED", open_now: false });
    await db.owner.query(`UPDATE store_permits SET expires_on = '2027-01-15' WHERE store_id = ${storeId}`); // EC-245: its last day still counts
    expect(await reasonOf()).toBeNull();
    await db.owner.query(`UPDATE store_permits SET expires_on = '2035-12-31' WHERE store_id = ${storeId}`);
  });
});

describe("S4: the service fee in search", () => {
  it("is what the customer pays at that store: the platform's fee, or 0 when the restaurant pays it", async () => {
    const fee = async () => (await search()).results.find((r) => r.slug === BOBA_SLUG)?.service_fee_cents;
    expect(await fee()).toBe(100);
    await db.owner.query("INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, approved_by) SELECT gen_random_uuid(), id, 'MERCHANT', 100, '2027-01-01', $1 FROM stores WHERE slug = $2", [ADMIN, BOBA_SLUG]);
    expect(await fee()).toBe(0);
    await db.owner.query("DELETE FROM fee_policies WHERE store_id = (SELECT id FROM stores WHERE slug = $1)", [BOBA_SLUG]);
  });
});
