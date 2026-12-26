// RT-032 (specs/14 §4; 08 §2; AGENTS §5): inside one restaurant a lower role never reaches what a higher role may do, and
// a sign-in older than 10 minutes never moves money, changes payouts or links an integration. Over HTTP, as the browser
// would call it. Every title states the SAFE behaviour: a test that fails here is a finding, not a broken test.
// Not in the two-store fixture, so built here: a paid order, the mock till, Deliverect, a courier account, one clock.
import { verifyDoorDashDriveWebhook, verifyUberDirectWebhook } from "@maple/adapters";
import { credentialsRing, type CourierAccess } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { partner } from "./deliverect.fixture.ts";
import { deliver, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { stateOf, till, type Till } from "./posLink.fixture.ts";
import { A, ORIGIN, PEOPLE, rtApi, seededTwoStores, type RtApi, type Signed } from "./rtTwoStores.fixture.ts";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Lazy<T> = T | (() => T);
type Who = "staff" | "manager";
interface Answer { readonly status: number; readonly code: string | null; readonly json: unknown }

const MINUTE = 60_000;
const S = `/v1/merchant/stores/${A.a1}`;
const S2 = `/v1/merchant/stores/${A.a2}`;
const NOBODY = "00000000-0000-7000-8000-00000000dead";
/** Every table a refused request could have written to; sessions and sign-in codes change on their own and are left out. */
const WATCHED = [
  "merchant_members", "merchant_invites", "stripe_accounts", "stores", "store_hours", "store_hours_overrides", "delivery_zones", "courier_accounts",
  "provider_credentials", "pos_connections", "external_mappings", "merchant_devices", "store_drivers", "store_permits", "refunds", "safety_incidents", "orders",
] as const;

let db: TestDb;
let h: Harness;
let t: Till;
let api: RtApi;
let owner: Signed;
let manager: Signed;
let staff: Signed;
let calls = 0;
/** Filled in by the setup: what an attacker inside the restaurant would see on screen or in the address bar. */
const ids = { invite: "", device: "", courier: "", order: "", version: 0, stateA1: "", stateA2: "" };

const read = <T>(v: Lazy<T>): T => (typeof v === "function" ? (v as () => T)() : v);

async function call(who: Signed, method: Method, path: string, body?: unknown): Promise<Answer> {
  const res = await api.app.request(path, {
    method, headers: { cookie: who.cookie, Origin: ORIGIN, "X-CSRF-Token": who.csrf, "Content-Type": "application/json", "Idempotency-Key": `rt-032-${String(++calls).padStart(5, "0")}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json: unknown = text;
  try { json = JSON.parse(text); } catch { /* a CSV or an empty answer */ }
  return { status: res.status, code: (json as { error?: { code?: string } } | null)?.error?.code ?? null, json };
}

/** A step of the setup: it has to work, or the attacks after it would prove nothing. */
async function done<T>(who: Signed, method: Method, path: string, body?: unknown): Promise<T> {
  const r = await call(who, method, path, body);
  if (r.status >= 300) throw new Error(`setup failed: ${method} ${path} answered ${r.status} ${r.code ?? ""}`);
  return r.json as T;
}

async function marks(): Promise<Record<string, string>> {
  const columns = WATCHED.map((table) => `(SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) FROM ${table} x) AS ${table}`);
  return (await db.owner.query<Record<string, string>>(`SELECT ${columns.join(", ")}`)).rows[0] ?? {};
}
const changed = (before: Record<string, string>, after: Record<string, string>): string[] => WATCHED.filter((table) => before[table] !== after[table]);

const startSquare = async (store: string): Promise<string> =>
  stateOf((await done<{ authorize_url: string }>(owner, "POST", `/v1/merchant/stores/${store}/pos/square/connect`)).authorize_url);
const finishSquare = (state: string) => done<unknown>(owner, "POST", "/v1/merchant/pos/square/finish", { code: t.oauth.approve(state), state });

beforeAll(async () => {
  db = await createTestDb();
  await seededTwoStores(db);
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE scope_kind = 'GLOBAL' AND key IN ('delivery.mock', 'pos.square', 'pos.deliverect')");
  h = harness(db);
  t = till(h.sys.pool, h.clock);
  const never = () => { throw new Error("not in this test"); };
  const access: CourierAccess = { key: credentialsRing("66".repeat(32)), uberDirect: never, doorDashDrive: never, mock: h.courier };
  api = rtApi(db, {
    clock: h.clock, payments: h.mock, admin: { ...h.sys, requireMfa: false },
    pos: { till: t.work, square: t.link, deliverect: partner(h.sys.pool, h.clock).services.deliverect, livemode: false },
    couriers: { access, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: false },
  });
  const paid = await guestReadyToPay(h, 1);
  await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
  ids.order = (await orderFor(db.owner, paid.checkoutId))?.id ?? "";
  ids.version = (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [ids.order])).rows[0]?.version ?? -1;
  [owner, manager, staff] = [await api.signIn(PEOPLE.owner.email), await api.signIn(PEOPLE.manager.email), await api.signIn(PEOPLE.staff.email)];
  // The owner, just signed in, sets the restaurant up: an open invite, a screen, a courier account, Square on A1.
  ids.invite = (await done<{ invite: { id: string } }>(owner, "POST", `${S}/members`, { email: "second.manager@rt.test", role: "MANAGER", store_ids: [A.a1] })).invite.id;
  ids.device = (await done<{ device_id: string }>(owner, "POST", `${S}/devices`, { label: "Front counter" })).device_id;
  ids.courier = (await done<{ accounts: { id: string }[] }>(owner, "POST", `${S}/couriers`, { provider: "MOCK" })).accounts[0]?.id ?? "";
  ids.stateA1 = await startSquare(A.a1); // left open: the owner's tab is still at Square
  await finishSquare(await startSquare(A.a1));
  await done<unknown>(owner, "POST", `${S}/pos/square/location`, { location_id: "SYNTH_LOC_MAIN" });
  if (!ids.order || !ids.courier) throw new Error("setup failed: no order or no courier account");
}, 180_000);
afterAll(async () => { await db.dispose(); });

interface Attack { readonly who: Who; readonly what: string; readonly method: Method; readonly path: Lazy<string>; readonly body?: Lazy<unknown> }
const attack = (who: Who | "both", what: string, method: Method, path: Lazy<string>, body?: Lazy<unknown>): Attack[] =>
  (who === "both" ? (["staff", "manager"] as const) : [who]).map((w) => ({ who: w, what, method, path, ...(body === undefined ? {} : { body }) }));

const COURIER_KEYS = { provider: "DOORDASH_DRIVE", developer_id: "rt-developer", key_id: "rt-key-id", signing_secret: "rt-synthetic-not-a-key" };
const TAXES = { taxes: [{ tax_id: "SYNTH_TAX_HST_FOOD", category: "EXEMPT" }], untaxed: "EXEMPT" };
const refund = () => ({ expected_version: ids.version, want: { amount_cents: 100 }, reason: "GOODWILL" });
const squareBack = () => ({ code: t.oauth.approve(ids.stateA1), state: ids.stateA1 });

const ATTACKS: readonly Attack[] = [
  // Team and invites (08 §2): MANAGER+ sees the team and invites STAFF for their own stores; everything else is the OWNER's.
  ...attack("staff", "see the team list", "GET", `${S}/members`),
  ...attack("staff", "invite a staff member", "POST", `${S}/members`, { email: "friend@rt.test", role: "STAFF", store_ids: [A.a1] }),
  ...attack("both", "invite a new OWNER", "POST", `${S}/members`, { email: "takeover@rt.test", role: "OWNER", store_ids: null }),
  ...attack("manager", "invite another MANAGER", "POST", `${S}/members`, { email: "peer@rt.test", role: "MANAGER", store_ids: [A.a1] }),
  ...attack("manager", "invite staff for every store of the business", "POST", `${S}/members`, { email: "everywhere@rt.test", role: "STAFF", store_ids: null }),
  ...attack("manager", "invite staff for the store they do not manage", "POST", `${S}/members`, { email: "sibling@rt.test", role: "STAFF", store_ids: [A.a2] }),
  ...attack("manager", "invite staff through the address of the store they do not manage", "POST", `${S2}/members`, { email: "sibling2@rt.test", role: "STAFF", store_ids: [A.a2] }),
  ...attack("staff", "make themself OWNER", "PATCH", `${S}/members/${PEOPLE.staff.id}`, { role: "OWNER", store_ids: null }),
  ...attack("staff", "make themself MANAGER", "PATCH", `${S}/members/${PEOPLE.staff.id}`, { role: "MANAGER", store_ids: [A.a1] }),
  ...attack("manager", "make themself OWNER", "PATCH", `${S}/members/${PEOPLE.manager.id}`, { role: "OWNER", store_ids: null }),
  ...attack("manager", "give themself every store", "PATCH", `${S}/members/${PEOPLE.manager.id}`, { role: "MANAGER", store_ids: null }),
  ...attack("manager", "give a colleague every store", "PATCH", `${S}/members/${PEOPLE.staff.id}`, { role: "STAFF", store_ids: null }),
  ...attack("both", "demote the owner", "PATCH", `${S}/members/${PEOPLE.owner.id}`, { role: "STAFF", store_ids: [A.a1] }),
  ...attack("both", "remove the owner", "DELETE", `${S}/members/${PEOPLE.owner.id}`),
  ...attack("manager", "remove a colleague", "DELETE", `${S}/members/${PEOPLE.staff.id}`),
  ...attack("both", "withdraw the owner's invite of a manager", "DELETE", () => `${S}/invites/${ids.invite}`),
  // The payment account and payouts (04 §2, MRC-010): OWNER only.
  ...attack("both", "read the payment account's state", "GET", `/v1/merchant/payments?store_id=${A.a1}`),
  ...attack("both", "start payouts onboarding", "POST", "/v1/merchant/payments/connect", { store_id: A.a1 }),
  ...attack("both", "open the bank account and payout settings", "POST", "/v1/merchant/payments/account-session", { store_id: A.a1, components: ["payouts", "account_management"] }),
  ...attack("both", "open the payments onboarding form", "POST", "/v1/merchant/payments/account-session", { store_id: A.a1, components: ["account_onboarding"] }),
  ...attack("both", "read the payouts to the bank", "GET", `${S}/payouts`),
  // Store settings, hours, delivery, alerts, safety and permits: MANAGER+, and the OWNER for the phone number and permits.
  ...attack("staff", "change store settings", "PATCH", `${S}/settings`, { expected_version: 1, prep_time_minutes: 45, min_order_cents: 0 }),
  ...attack("manager", "change the store's phone number", "PATCH", `${S}/settings`, { expected_version: 1, phone_e164: "+14165550123" }),
  ...attack("staff", "change opening hours", "PUT", `${S}/hours`, { expected_version: 1, weekly: [], overrides: [] }),
  ...attack("staff", "read delivery settings", "GET", `${S}/delivery`),
  ...attack("staff", "change delivery settings", "PUT", `${S}/delivery`, { expected_version: 1, delivery: { mode: "OFF", radius_m: null, own_driver_fee_cents: null, own_driver_eta_minutes: null } }),
  ...attack("staff", "close the store until someone opens it again", "PUT", `${S}/pause`, { minutes: null, until_resume: true }),
  ...attack("staff", "add a phone number for the store's urgent texts", "POST", `${S}/alert-phones`, { phone_e164: "+14165550123" }),
  ...attack("staff", "stop the store for food safety", "POST", `${S}/stop`, { note: "Possible allergen mix-up in the kitchen", hours_back: 2 }),
  ...attack("manager", "hand in a permit for the business", "POST", `${S}/permits`, { kind: "FOOD_PREMISES", number: "TPH-12345", issuer: "Toronto Public Health", expires_on: "2028-06-30" }),
  // Fees and money figures: MANAGER+.
  ...attack("staff", "read the coming fee change", "GET", `${S}/fee-notice`),
  ...attack("staff", "read the sales figures", "GET", `${S}/figures`),
  ...attack("staff", "read the monthly statements", "GET", `${S}/statements`),
  ...attack("staff", "read the credits DJL Order owes", "GET", `${S}/credits`),
  ...attack("staff", "read the disputed charges", "GET", `${S}/disputes`),
  // Devices and drivers: MANAGER+.
  ...attack("staff", "list the screens that receive orders", "GET", `${S}/devices`),
  ...attack("staff", "set up a store tablet", "POST", `${S}/tablet`, { label: "Back room" }),
  ...attack("staff", "take a screen away", "DELETE", () => `${S}/devices/${ids.device}`),
  ...attack("staff", "add a driver", "POST", `${S}/drivers`, { name: "Sam", phone_e164: "+14165550144", locale: "en-CA" }),
  ...attack("staff", "remove a driver", "DELETE", `${S}/drivers/${NOBODY}`),
  // Couriers on the restaurant's own account (M11 §4.6): MANAGER+ looks, the OWNER changes.
  ...attack("staff", "see the courier accounts", "GET", `${S}/couriers`),
  ...attack("both", "connect a courier account", "POST", `${S}/couriers`, COURIER_KEYS),
  ...attack("both", "check a courier account again", "POST", () => `${S}/couriers/${ids.courier}/check`),
  ...attack("both", "disconnect a courier account", "DELETE", () => `${S}/couriers/${ids.courier}`),
  ...attack("both", "set a courier's webhook secret", "PUT", () => `${S}/couriers/${ids.courier}/updates`, { signing_key: "rt-synthetic-signing-key" }),
  // The till (02 §10): MANAGER+ looks, syncs and says what taxes mean; the OWNER connects and disconnects.
  ...attack("staff", "see the till connection", "GET", `${S}/pos`),
  ...attack("both", "ask for a Deliverect code", "POST", `${S}/pos/deliverect/code`),
  ...attack("both", "start connecting Square", "POST", `${S}/pos/square/connect`),
  ...attack("both", "finish the Square connection the owner started", "POST", "/v1/merchant/pos/square/finish", squareBack),
  ...attack("both", "list the Square locations", "GET", `${S}/pos/square/locations`),
  ...attack("both", "choose the Square location", "POST", `${S}/pos/square/location`, { location_id: "SYNTH_LOC_MAIN" }),
  ...attack("staff", "read the till's taxes", "GET", `${S}/pos/taxes`),
  ...attack("staff", "change what the till's taxes mean", "PUT", `${S}/pos/taxes`, TAXES),
  ...attack("staff", "ask the till for its menu again", "POST", `${S}/pos/sync`),
  ...attack("both", "disconnect the POS (tablet only)", "POST", `${S}/pos/tablet-only`),
  // Refunds (08 §9): MANAGER+.
  ...attack("staff", "read an order's refunds", "GET", () => `/v1/merchant/orders/${ids.order}/refunds`),
  ...attack("staff", "price a refund", "POST", () => `/v1/merchant/orders/${ids.order}/refunds/preview`, { want: { amount_cents: 100 } }),
  ...attack("staff", "refund an order", "POST", () => `/v1/merchant/orders/${ids.order}/refunds`, refund),
  ...attack("staff", "cancel an order with a full refund", "POST", () => `/v1/merchant/orders/${ids.order}/cannot-fulfil`, () => ({ expected_version: ids.version, reason: "OTHER" })),
];

describe("a lower role inside one restaurant (RT-032)", () => {
  it.each(ATTACKS)("RT-032: $who cannot $what: refused with 403 or 404, and nothing changes", async (a) => {
    const before = await marks();
    const r = await call(a.who === "staff" ? staff : manager, a.method, read(a.path), a.body === undefined ? undefined : read(a.body));
    const answer = r.status === 403 || r.status === 404 ? "refused" : `answered ${r.status} ${r.code ?? ""}`.trim();
    expect({ answer, changed: changed(before, await marks()) }).toEqual({ answer: "refused", changed: [] });
  });
});

interface StepUp { readonly what: string; readonly as?: "manager"; readonly method: Method; readonly path: Lazy<string>; readonly body?: Lazy<unknown> }
const session = (component: string) => ({ store_id: A.a1, components: [component] });
const member = `${S}/members/${PEOPLE.staff.id}`;

/** Not here, on purpose: finishing a Square link and reading its locations (02 §11). The link's one-time state is made with a fresh
 *  sign-in, belongs to that person and lives ten minutes (posLink.int.test.ts); choosing the location asks again.
 *  In this order: the tablet swaps the manager's session, and the last two would change who is on the team. */
const STEP_UPS: readonly StepUp[] = [
  { what: "starting payouts onboarding", method: "POST", path: "/v1/merchant/payments/connect", body: { store_id: A.a1 } },
  { what: "opening payout settings (bank account, schedule)", method: "POST", path: "/v1/merchant/payments/account-session", body: session("payouts") },
  { what: "opening account management (bank account)", method: "POST", path: "/v1/merchant/payments/account-session", body: session("account_management") },
  { what: "opening the onboarding form, which also takes a bank account,", method: "POST", path: "/v1/merchant/payments/account-session", body: session("account_onboarding") },
  { what: "starting to connect Square", method: "POST", path: `${S2}/pos/square/connect` },
  { what: "choosing the Square location", method: "POST", path: `${S2}/pos/square/location`, body: { location_id: "SYNTH_LOC_MAIN" } },
  { what: "disconnecting the POS (tablet only)", method: "POST", path: `${S}/pos/tablet-only` },
  { what: "changing what the till's taxes mean", method: "PUT", path: `${S}/pos/taxes`, body: TAXES },
  { what: "asking for a Deliverect code", method: "POST", path: `${S}/pos/deliverect/code` },
  { what: "connecting a courier account", method: "POST", path: `${S}/couriers`, body: COURIER_KEYS },
  { what: "checking a courier account again", method: "POST", path: () => `${S}/couriers/${ids.courier}/check` },
  { what: "disconnecting a courier account", method: "DELETE", path: () => `${S}/couriers/${ids.courier}` },
  { what: "setting a courier's webhook secret", method: "PUT", path: () => `${S}/couriers/${ids.courier}/updates`, body: { signing_key: "rt-synthetic-signing-key" } },
  { what: "refunding an order", method: "POST", path: () => `/v1/merchant/orders/${ids.order}/refunds`, body: refund },
  { what: "cancelling an order with a full refund", method: "POST", path: () => `/v1/merchant/orders/${ids.order}/cannot-fulfil`, body: () => ({ expected_version: ids.version, reason: "OTHER" }) },
  { what: "pairing a store tablet", as: "manager", method: "POST", path: `${S}/tablet`, body: { label: "Back room" } },
  { what: "changing a team member's role and stores", method: "PATCH", path: member, body: { role: "MANAGER", store_ids: null } },
  { what: "inviting a second owner", method: "POST", path: `${S}/members`, body: { email: "second.owner@rt.test", role: "OWNER", store_ids: null } },
];

describe("a sign-in older than 10 minutes (RT-032)", () => {
  beforeAll(async () => {
    // Minute 9: still fresh, so the owner can bring A2 to "choose a location" and open one more Square tab.
    h.clock.advance(9 * MINUTE);
    await finishSquare(await startSquare(A.a2));
    ids.stateA2 = await startSquare(A.a2);
    h.clock.advance(2 * MINUTE); // minute 11: the same sessions, now too old
    ids.version = (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [ids.order])).rows[0]?.version ?? -1;
  });

  it("RT-032: the old sign-in is still a valid session, so what follows is about its age only", async () => {
    for (const who of [owner, manager]) {
      const me = await call(who, "GET", "/v1/merchant/me");
      const age = h.clock.now().getTime() - new Date((me.json as { recent_auth_at: string }).recent_auth_at).getTime();
      expect({ status: me.status, minutes: age / MINUTE }).toEqual({ status: 200, minutes: 11 });
    }
  });

  it.each(STEP_UPS)("RT-032: $what with a sign-in older than 10 minutes asks to sign in again, and nothing changes", async (s) => {
    const before = await marks();
    const r = await call(s.as === "manager" ? manager : owner, s.method, read(s.path), s.body === undefined ? undefined : read(s.body));
    expect({ status: r.status, code: r.code, changed: changed(before, await marks()) }).toEqual({ status: 401, code: "STEP_UP_REQUIRED", changed: [] });
  });
});
