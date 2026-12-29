// Red team, track F (specs/14 RT-071, RT-210): what leaves us through a till or courier link, and where the keys end up. The
// real adapters run against one fake network that keeps every request; no provider is ever called. All keys are made up here.
// Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: deliverectTickets.int.test.ts (first name only, no address), posLink.int.test.ts and
// ownCourier.int.test.ts (sealed keys, none in the audit log), posConfig.test.ts (Square and Deliverect: live only in production).
import { createHash } from "node:crypto";
import { createSquareOAuth, DELIVERECT_CAPABILITIES, DeliverectAdapter, doorDashDriveFactory, mockGeocoder, readDeliverectHook, SQUARE_SCOPES, SquareAdapter, uberDirectFactory, verifyDoorDashDriveWebhook, verifyUberDirectWebhook, type CourierFetch } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  acceptOrder, connectCourier, createCart, createCheckout, createQuote, dispatchDelivery, finishDisconnects, leavePos, openCheckoutSession, ownCourierFor, payCheckout, posTokenReader, refreshPosTokens, runPosSyncs, setCheckoutAddress, setCheckoutContact, startDeliverectLink,
  submitToPos, trackingToken, updateCart, type CourierAccess, type CourierSettingsDeps, type CustomerActor, type DeliverectLinkDeps, type PosLinkDeps, type PosWorkDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { ORIGIN, registration, say, SECRET } from "./deliverect.fixture.ts";
import { KEYS, owner, staff, STORE } from "./ownCourier.fixture.ts";
import { addressBody, BOBA_SLUG, deliver, drain, harness, MILK_TEA_OPTIONS, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { KEY, stateOf } from "./posLink.fixture.ts";

const chars = (label: string, n: number): string => createHash("sha512").update(`synthetic ${label}`).digest("base64url").replace(/[-_]/g, "x").slice(0, n);
const [CODE, APP_SECRET, HOOK_KEY] = [[["sq0", "cgp"].join(""), chars("code", 22)].join("-"), [["sq0", "csp"].join(""), chars("app", 43)].join("-"), chars("hook", 22)] as const;
const UBER = { ...KEYS, client_id: chars("uber-id", 32), client_secret: chars("uber-secret", 40) };
const DASH = { provider: "DOORDASH_DRIVE", developer_id: "dev-0001-wxyz", key_id: "key-0001-wxyz", signing_secret: chars("dash", 43) } as const;
const DV = { clientId: "djl-client", clientSecret: chars("deliverect", 40), token: chars("dv-token", 60) };
const [UBER_TOKEN, UBER_SIGN] = [chars("uber-token", 80), chars("uber-sign", 40)] as const;
/** Every key value that was in use; Square's tokens and verifiers are added as they are made. */
const secrets = new Set([CODE, APP_SECRET, HOOK_KEY, UBER.client_secret, UBER.client_id, DASH.signing_secret, DV.clientSecret, DV.token, UBER_TOKEN, UBER_SIGN, SECRET]);
const [PHONE, EMAIL, ALICE] = ["+14165550199", "weiwen.private@example.test", "00000000-0000-7000-8000-000000000001"] as const;
const PERSONAL = /Weiwen|Zhang|private|Queen's Park|Unit 4|M5S|Buzz|peanut|allerg/i;

interface Placed { readonly id: string; readonly shortCode: string }
const sent: { readonly host: string; readonly method: string; readonly path: string; readonly body: Record<string, unknown> }[] = [];
/** What the network does next: answer, or refuse and say back everything it was given. */
const net = { refuse: null as number | "THROW" | null, inCode: false, subtotal: 0, uberList: [] as unknown[], uberLive: false, tokens: 0 };
const log = memoryLogger("world");
const answers: string[] = []; // every HTTP answer and every error a caller would see
let db: TestDb, h: Harness, app: ReturnType<typeof buildApp>, settings: CourierSettingsDeps;
let codeInLog: string[] = [];
const orders: Record<"squareNoted" | "squarePlain" | "squarePlain2" | "dvNoted" | "dvPlain" | "dvPlain2", Placed> = {} as never;
const never = new Set<string>([EMAIL, ALICE, "alice@test.maple"]);

const later = (ms: number): string => new Date(h.clock.now().getTime() + ms).toISOString();
function reply(url: URL, method: string, body: Record<string, unknown>): unknown {
  const to = `${method} ${url.host}${url.pathname}`;
  if (to.endsWith("/oauth2/token")) {
    const [access, refresh] = [["EAAA", chars(`access${++net.tokens}`, 60)].join(""), ["EQAA", chars(`refresh${net.tokens}`, 60)].join("")];
    secrets.add(access).add(refresh);
    return { access_token: access, refresh_token: refresh, expires_at: later(30 * 86_400_000), merchant_id: "SYNTH_MERCHANT" };
  }
  if (to.endsWith("/v2/locations")) return { locations: [{ id: "LOC1", name: "Main", status: "ACTIVE", country: "CA", currency: "CAD" }] };
  if (to.endsWith("/v2/orders/calculate")) return { order: { line_items: [{ variation_total_price_money: { amount: net.subtotal, currency: "CAD" } }] } };
  if (to.endsWith("/v2/payments")) return { payment: { id: "PAY1" } };
  if (url.pathname.startsWith("/v2/orders")) return { order: { id: "SQ1", state: "OPEN", version: 1, total_money: { amount: net.subtotal, currency: "CAD" }, fulfillments: [{ uid: "F", type: "PICKUP", state: "PROPOSED" }], ...(url.pathname.endsWith("/pay") ? { tenders: [{ id: "T" }] } : {}) } };
  if (to.endsWith("auth.uber.com/oauth/v2/token")) return { access_token: UBER_TOKEN, expires_in: 2_592_000 };
  if (url.host === "api.uber.com" && method === "GET") return { data: net.uberList };
  if (to.endsWith("/delivery_quotes")) return { id: "dqt_1", fee: 889, currency: "cad", currency_type: "CAD", expires: later(900_000), dropoff_eta: later(2_400_000), pickup_duration: 12 };
  if (url.host === "api.uber.com") return { id: "del_1", status: "pending", external_id: body["external_id"], live_mode: net.uberLive, fee: 889, currency: "cad" };
  if (url.host === "openapi.doordash.com") return { external_delivery_id: body["external_delivery_id"], delivery_status: "created", currency: "CAD", fee: 975, pickup_time_estimated: later(900_000), dropoff_time_estimated: later(2_400_000) };
  if (url.host === "api.staging.deliverect.com") return url.pathname === "/oauth/token" ? { access_token: DV.token, expires_in: 3_600 } : {};
  return {};
}
const network: CourierFetch = async (address, init) => {
  const url = new URL(address);
  const raw = typeof init.body === "string" ? init.body : "";
  const body = raw.startsWith("{") ? (JSON.parse(raw) as Record<string, unknown>) : {};
  if (typeof body["code_verifier"] === "string") secrets.add(body["code_verifier"]);
  if (net.refuse !== null) {
    const auth = new Headers(init.headers).get("authorization") ?? "";
    const given = `${auth.split(" ").at(-1) ?? ""} was not accepted; ${auth} ${raw} ${address}`; // the bare key first
    if (net.refuse === "THROW") throw new Error(`socket closed: ${given}`);
    return Response.json({ code: "authentication_error", error: "invalid_client", message: given, errors: [{ category: "AUTHENTICATION_ERROR", code: net.inCode ? given : "NOT_ACCEPTED", detail: given, field: given }] }, { status: net.refuse, headers: { "www-authenticate": "Bearer" } });
  }
  sent.push({ host: url.host, method: init.method ?? "GET", path: url.pathname, body });
  if (url.host === "openapi.doordash.com" && init.method === "GET") return Response.json({ code: "unknown_delivery_id" }, { status: 404 });
  return Response.json(reply(url, init.method ?? "GET", body));
};
/** Runs `fn` against a provider that refuses in every way and repeats the keys in its answer. */
async function refusing(fn: () => Promise<unknown>): Promise<void> {
  for (const how of [400, 401, 500, "THROW"] as const) {
    net.refuse = how;
    try { await fn(); } catch (e) { answers.push(e instanceof Error ? `${e.name} ${e.message} ${JSON.stringify(e)}` : String(e)); } finally { net.refuse = null; }
  }
}

/** A delivery with a last name typed into the name field, an email, a phone, drop-off notes and, if asked, an allergy note. */
async function order(note: string | null, userId: string | null, refuse: typeof net.refuse = null): Promise<Placed> {
  const made = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "DELIVERY" }, channel: "WEB", userId });
  const cartId = made.cart.cart_id;
  const actor: CustomerActor = userId ? { kind: "user", userId } : { kind: "guest_cart", cartId };
  const cart = await updateCart(h.deps, actor, { cartId, idempotencyKey: `add-${cartId}`, body: { expected_revision: made.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA_OPTIONS, ...(note ? { special_instructions: note } : {}) }] } });
  const quote = await createQuote(h.deps, actor, { cartId, body: { expected_revision: cart.revision, fulfillment: "DELIVERY" } });
  const checkout = await createCheckout(h.deps, actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash });
  const key = new URL(checkout.checkout_url).hash.replace("#k=", "");
  await openCheckoutSession(h.deps, checkout.checkout_id, key);
  await setCheckoutContact(h.deps, actor, checkout.checkout_id, { email: EMAIL, phone: PHONE, first_name: "Weiwen Zhangworth", last_initial: "Q", marketing_opt_in: false });
  await setCheckoutAddress(h.deps, actor, checkout.checkout_id, { ...addressBody(), save: userId !== null }, userId);
  const pay = await payCheckout(h.deps, actor, checkout.checkout_id);
  await deliver(h, h.mock.simulateConfirm(pay.client_secret, "authorize"));
  const id = (await orderFor(db.owner, checkout.checkout_id))?.id ?? "";
  const row = (await db.owner.query("SELECT version, short_code, subtotal_cents::int AS food FROM orders WHERE id = $1", [id])).rows[0];
  net.subtotal = row.food;
  for (const x of [key, cartId, trackingToken(h.deps.tokenPepper, id, cartId), made.cart_token]) if (x) never.add(x);
  net.refuse = refuse; // after the price was given: the ticket and the courier are refused
  await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: id, expectedVersion: row.version, prepMinutes: 15 });
  for (let i = 0; i < 3; i++) await drain(h);
  net.refuse = null;
  return { id, shortCode: row.short_code };
}
const refusedOrders = async () => {
  for (const how of [400, 401, 500, "THROW"] as const) {
    await order(null, null, how);
    await db.owner.query("UPDATE courier_accounts SET status = 'ACTIVE' WHERE status = 'SUSPENDED'");
    await db.owner.query("UPDATE pos_connections SET status = 'ACTIVE' WHERE status = 'DEGRADED'");
  }
};
const step = () => ({ actor: owner, storeId: STORE, recentAuthAt: h.clock.now() });
const conn = async () => (await db.owner.query("SELECT id FROM pos_connections WHERE store_id = $1 AND status <> 'REVOKED'", [STORE])).rows[0].id as string;
const mapped = async (rows: readonly (readonly [string, string, string])[]) => { for (const r of rows) await db.owner.query("INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES ($1, $2, $3, $4)", [await conn(), ...r]); };

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key IN ('pos.square', 'pos.deliverect', 'delivery.uber_direct', 'delivery.doordash_drive') AND scope_kind = 'GLOBAL'");
  const plain = harness(db);
  const [clock, pool, now] = [plain.clock, plain.sys.pool, () => plain.clock.now()] as const;
  const access: CourierAccess = { key: KEY, uberDirect: uberDirectFactory({ fetch: network, now }), doorDashDrive: doorDashDriveFactory({ fetch: network, now }), mock: null };
  h = { ...plain, deps: { ...plain.deps, fulfillment: { geocodeAddress: null, resolvePostal: null, ...plain.deps.fulfillment, courier: null, ownCourier: ownCourierFor({ pool, clock }, access) } } };
  settings = { pool, clock, access, webOrigin: "https://www.maple.test", livemode: false };
  const square = new SquareAdapter({ environment: "sandbox", webhookSignatureKey: HOOK_KEY, webhookNotificationUrl: "https://api.maple.test/v1/webhooks/square", clock, fetch: network });
  const deliverect = new DeliverectAdapter({ environment: "staging", channelName: "djlorder", clientId: DV.clientId, clientSecret: DV.clientSecret, clock, fetch: network });
  const oauth = createSquareOAuth({ environment: "sandbox", applicationId: "sandbox-app", applicationSecret: APP_SECRET, fetch: network });
  const work: PosWorkDeps = { pool, clock, logger: log, credentialsKey: KEY, posToken: posTokenReader(pool, KEY), posAdapter: (p) => (p === "SQUARE" ? square : p === "DELIVERECT" ? deliverect : null), posOAuth: (p) => (p === "SQUARE" ? oauth : null) };
  const link: PosLinkDeps = { pool, clock, adapter: square, oauth, scopes: SQUARE_SCOPES, credentialsKey: KEY, piiKey: h.sys.piiKey };
  const dvLink: DeliverectLinkDeps = { pool, clock, logger: log, capabilities: DELIVERECT_CAPABILITIES, testStoresOnly: false };
  h.handlers["pos.submit"] = (row) => submitToPos(work, row);
  h.handlers["delivery.create"] = (row) => dispatchDelivery({ pool, clock, logger: log, piiKey: h.sys.piiKey, delivery: null, access }, row);
  const codes: string[] = [];
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: log, ready: async () => true, services: buildServices({
    pool: h.deps.pool, clock, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async (m) => { codes.push(m.code); } }, payments: h.mock, piiKey: h.sys.piiKey, webOrigin: ORIGIN, env: "ci",
    admin: { ...h.sys, requireMfa: false }, couriers: { access, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: false },
    pos: { till: work, square: link, livemode: false, deliverect: { link: dvLink, read: (kind, raw, headers) => readDeliverectHook(kind, raw, headers, { secret: SECRET, clock }), webhookBase: "https://api.maple.test" } },
  }) });
  // A signed-in owner over HTTP, keeping every answer.
  let head: Record<string, string> = { "Content-Type": "application/json", Origin: ORIGIN };
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: head, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await res.text();
    answers.push(text, JSON.stringify([...res.headers]));
    return { status: res.status, json: (text ? JSON.parse(text) : {}) as Record<string, unknown>, res };
  };
  const { json: { challenge_id } } = await call("POST", "/v1/auth/otp/start", { email: "owner@chatime.test", purpose: "SIGN_IN" });
  const jar = Object.fromEntries((await call("POST", "/v1/auth/otp/verify", { challenge_id, code: codes.at(-1) })).res.headers.getSetCookie().map((c) => { const pair = c.split(";")[0] ?? ""; const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
  head = { ...head, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), "X-CSRF-Token": jar["__Host-maple_csrf"] ?? "" };
  const must = async (what: string, r: Promise<{ status: number }>) => { const { status } = await r; if (status !== 200) throw new Error(`the ground failed: ${what} answered ${status}`); };
  // Square: refused in every way, then connected, used, and refused again.
  const base = `/v1/merchant/stores/${STORE}`, start = async () => stateOf(String((await call("POST", `${base}/pos/square/connect`)).json["authorize_url"]));
  const finish = async () => { const state = await start(); return call("POST", "/v1/merchant/pos/square/finish", { code: CODE, state }); };
  await refusing(finish);
  await must("connecting Square", finish());
  await refusing(() => call("GET", `${base}/pos/square/locations`));
  await must("choosing a location", call("POST", `${base}/pos/square/location`, { location_id: "LOC1" }));
  await mapped([["ITEM", "classic_milk_tea", "VAR"], ["MODIFIER_OPTION", "m", "M1"], ["MODIFIER_OPTION", "s70", "M2"], ["MODIFIER_OPTION", "regular", "M3"]]);
  // Uber Direct on the same store.
  await refusing(() => call("POST", `${base}/couriers`, UBER));
  await must("connecting Uber", call("POST", `${base}/couriers`, UBER));
  const uberId = (await db.owner.query("SELECT id FROM courier_accounts WHERE status = 'ACTIVE'")).rows[0].id as string;
  await must("Uber's signing key", call("PUT", `${base}/couriers/${uberId}/updates`, { signing_key: UBER_SIGN }));
  orders.squareNoted = await order("Peanut allergy, no nuts please", null);
  [orders.squarePlain, orders.squarePlain2] = [await order(null, null), await order(null, null)];
  await refusedOrders();
  await refusing(async () => { await db.owner.query("UPDATE pos_connections SET last_catalog_sync_at = NULL"); await runPosSyncs(work, new Map()); });
  await refusing(async () => { await db.owner.query("UPDATE provider_credentials SET expires_at = $1 WHERE provider = 'SQUARE' AND revoked_at IS NULL", [later(86_400_000)]); await refreshPosTokens(work); await db.owner.query("UPDATE pos_connections SET last_error = NULL"); });
  if ((await refreshPosTokens(work)).changed !== 1) throw new Error("the ground failed: no new tokens");
  await refusing(() => call("POST", `${base}/couriers/${uberId}/check`));
  // Webhooks that are refused, with keys where they don't belong.
  const hook = (path: string, headers: Record<string, string>, body: string) => Promise.resolve(app.request(path, { method: "POST", headers, body })).then(async (r) => { answers.push(await r.text()); return r.status; });
  const statuses = [await hook("/v1/webhooks/square", { "x-square-hmacsha256-signature": HOOK_KEY }, JSON.stringify({ key: [...secrets].join(" ") })),
    await hook(`/v1/webhooks/couriers/${uberId}`, { "x-uber-signature": UBER_SIGN }, JSON.stringify({ key: UBER.client_secret })),
    (await say(app, "menu", { key: SECRET, token: DV.token }, "another")).status];
  if (statuses.some((s) => s < 400 || s >= 500)) throw new Error(`the ground failed: webhooks answered ${statuses.join()}`);
  // A provider that puts what it was given into its error code as well; kept apart from the rest of the log.
  const mark = log.lines.length;
  await db.owner.query("UPDATE pos_connections SET status = 'ACTIVE', last_error = NULL WHERE store_id = $1", [STORE]);
  await db.owner.query("UPDATE orders SET pos_status = 'PENDING', version = version + 1 WHERE id = $1", [orders.squarePlain.id]);
  Object.assign(net, { inCode: true, refuse: 400 });
  await submitToPos(work, { payload: { order_id: orders.squarePlain.id }, effectKey: `pos:${orders.squarePlain.id}`, attempts: 1 } as never);
  Object.assign(net, { inCode: false, refuse: null });
  codeInLog = log.lines.splice(mark).map((l) => JSON.stringify(l));
  // The way out of Square and Uber, then Deliverect and DoorDash.
  await leavePos(link, owner, STORE, h.clock.now());
  await db.owner.query("UPDATE orders SET pos_status = 'FAILED', version = version + 1 WHERE pos_status IN ('PENDING', 'UNKNOWN')");
  await refusing(async () => { await finishDisconnects(work); });
  await finishDisconnects(work);
  await must("disconnecting Uber", call("DELETE", `${base}/couriers/${uberId}`));
  await db.owner.query("DELETE FROM rate_limit_windows");
  await refusing(() => call("POST", `${base}/couriers`, DASH));
  await must("connecting DoorDash", call("POST", `${base}/couriers`, DASH));
  const { code } = await startDeliverectLink(dvLink, owner, STORE, h.clock.now());
  secrets.add(code);
  await say(app, "register", registration("register", "DJL-AAAA-BBBB-CCCC-DDDD"));
  for (const status of ["register", "active"] as const) if ((await say(app, "register", registration(status, code))).status !== 200) throw new Error("the ground failed: Deliverect");
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [STORE]);
  await mapped([["ITEM", "classic_milk_tea", "TEA"], ["MODIFIER_OPTION", "m", '["S","M"]'], ["MODIFIER_OPTION", "s70", '["U","S70"]'], ["MODIFIER_OPTION", "regular", '["I","R"]']]);
  orders.dvNoted = await order("Peanut allergy, no nuts please", ALICE);
  [orders.dvPlain, orders.dvPlain2] = [await order(null, null), await order(null, null)];
  await refusedOrders();
});
afterAll(async () => { await db.dispose(); });
const to = (host: string) => sent.filter((s) => s.host === host);
const body = (host: string, o: Placed, path: RegExp) => to(host).find((s) => s.method === "POST" && path.test(s.path) && JSON.stringify(s.body).includes(o.id))?.body ?? {};
/** Every leaf that says something about the person. The phone is left out on purpose: specs/05 §4.2 sends it, specs/10 PRIV-009 masks it. */
/** Our own hash as Square's key for a step (derivedKey): letters by chance, now and then "m5s". Any other key is still looked at. */
const HASHED_KEY = /^(?:pay|payorder|cancel)-[\w-]{30,43}$/;
function personal(value: unknown, path = ""): Record<string, unknown> {
  if (typeof value === "object" && value !== null) return Object.assign({}, ...Object.entries(value).map(([k, v]) => personal(v, path ? `${path}.${k}` : k)));
  if (/(?:^|\.)idempotency_key$/.test(path) && HASHED_KEY.test(String(value))) return {};
  return PERSONAL.test(String(value)) || /dropoff_l(at|ong)itude/.test(path) ? { [path]: value } : {};
}

describe("RT-210: what each company is told about one delivery order", () => {
  it("RT-210: Square gets a first name and nothing else about the person, in any request", () => {
    const ticket = body("connect.squareupsandbox.com", orders.squareNoted, /^\/v2\/orders$/);
    expect(personal(ticket)).toEqual({ "order.fulfillments.0.pickup_details.recipient.display_name": "Weiwen" });
    for (const s of to("connect.squareupsandbox.com")) expect(Object.values(personal(s.body)).filter((v) => v !== "Weiwen")).toEqual([]);
    expect(JSON.stringify(to("connect.squareupsandbox.com"))).not.toContain(PHONE.slice(2));
  });
  it("RT-210: Deliverect gets a first name and nothing else about the person", () => {
    const ticket = body("api.staging.deliverect.com", orders.dvNoted, /order/);
    expect(personal(ticket)).toEqual({ "customer.name": "Weiwen" });
    expect(JSON.stringify(to("api.staging.deliverect.com"))).not.toContain(PHONE.slice(2));
  });
  it("RT-210: Uber gets the name as first name and one letter, the address and the drop-off notes; no allergy note", () => {
    const made = body("api.uber.com", orders.squareNoted, /\/deliveries$/);
    expect(personal(made)).toEqual({
      dropoff_name: "Weiwen Q.", dropoff_address: JSON.stringify({ street_address: ["100 Queen's Park", "Unit 4"], city: "Toronto", state: "ON", zip_code: "M5S 1A1", country: "CA" }),
      dropoff_notes: "Buzz 104", dropoff_latitude: expect.any(Number) as unknown, dropoff_longitude: expect.any(Number) as unknown,
    });
    for (const s of to("api.uber.com").filter((x) => x.path.endsWith("/delivery_quotes"))) expect(Object.keys(personal(s.body)).sort()).toEqual(["dropoff_address", "dropoff_latitude", "dropoff_longitude"]);
  });
  it("RT-210: DoorDash gets the name as first name and one letter, the address and the drop-off notes; no allergy note", () => {
    const made = body("openapi.doordash.com", orders.dvNoted, /\/deliveries$/);
    expect(personal(made)).toEqual({ dropoff_contact_given_name: "Weiwen", dropoff_address: "100 Queen's Park, Unit 4, Toronto, ON M5S 1A1, Canada", dropoff_instructions: "Buzz 104" });
    expect(made).toMatchObject({ dropoff_contact_family_name: "Q.", dropoff_contact_send_notifications: false });
    for (const s of to("openapi.doordash.com").filter((x) => x.path.endsWith("/quotes"))) expect(Object.keys(personal(s.body))).toEqual(["dropoff_address"]);
  });
  it("RT-210: no email, user id, cart id or token, checkout key, tracking token or saved address id is in any request", async () => {
    for (const r of (await db.owner.query("SELECT id::text FROM addresses WHERE user_id = $1", [ALICE])).rows) never.add(r.id as string);
    expect(never.size).toBeGreaterThan(20);
    const all = JSON.stringify(sent);
    expect([...never].filter((x) => all.includes(x))).toEqual([]);
  });
  it.each([["Square", "connect.squareupsandbox.com", "square"], ["Deliverect", "api.staging.deliverect.com", "dv"]] as const)(
    "RT-210: a customer's allergy note leaves a visible sign on the %s ticket", (_name, host, key) => {
      const [noted, plain, plain2] = [orders[`${key}Noted`], orders[`${key}Plain`], orders[`${key}Plain2`]];
      const ticket = (o: Placed) => JSON.stringify(body(host, o, /order/)).replaceAll(o.id, "ID").replaceAll(o.shortCode, "CODE").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "TIME");
      expect(ticket(plain)).toContain("CODE");
      expect(ticket(plain)).toBe(ticket(plain2)); // the ground: two orders without a note give the same ticket
      expect(ticket(noted)).not.toBe(ticket(plain));
    });
});

describe("RT-071: the keys of a link stay in the sealed store", () => {
  const leaks = (text: string) => [...secrets].filter((s) => text.includes(s)).map((s) => `${s.slice(0, 4)}… (${s.length})`);
  it("RT-071: the ground: the providers refused in every step, tokens were made and logs were written", () => {
    expect(net.tokens).toBeGreaterThanOrEqual(2);
    expect(secrets.size).toBeGreaterThan(16);
    expect(log.lines.map((l) => String(l["msg"]))).toEqual(expect.arrayContaining(["pos.sync_failed", "pos.renew_failed", "pos.submit_failed", "webhook.signature_rejected"]));
  });
  it("RT-071: no key is in any log line or HTTP answer, also when the provider repeats it in its error", () => {
    expect(leaks(JSON.stringify(log.lines))).toEqual([]);
    expect(leaks(answers.join("\n"))).toEqual([]);
  });
  it("RT-071: no key is in any table: audit log, outbox, last errors, webhooks, orders", async () => {
    const tables = (await db.owner.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).rows.map((r) => r.t as string);
    expect(tables).toEqual(expect.arrayContaining(["audit_log", "outbox", "pos_connections", "courier_accounts", "inbound_webhooks"]));
    const found: string[] = [];
    for (const t of tables) {
      const text = (await db.owner.query(`SELECT string_agg(to_jsonb(x)::text, ' ') AS all FROM "${t}" x`)).rows[0].all as string | null;
      found.push(...leaks(text ?? "").map((s) => `${t}: ${s}`));
    }
    expect(found).toEqual([]);
  });
  it("RT-071: a provider that repeats a key in its error code doesn't get it into our log", () => {
    expect(codeInLog.join()).toContain("pos.submit_failed");
    expect(leaks(codeInLog.join())).toEqual([]);
  });
});

describe("RT-210: test and live accounts never mix", () => {
  const tryKeys = async (serverLive: boolean, accountLive: boolean) => {
    await db.owner.query("DELETE FROM rate_limit_windows");
    await db.owner.query("UPDATE courier_accounts SET status = 'DISCONNECTED' WHERE provider = 'UBER_DIRECT'");
    net.uberList = [{ id: "del_old", status: "delivered", external_id: "x", live_mode: accountLive }]; // what the check reads anyway
    return connectCourier({ ...settings, livemode: serverLive }, step(), UBER).then(() => "CONNECTED", () => "REFUSED");
  };
  it.each([["live are refused on a server that isn't", false], ["tests are refused in production, where no courier would come", true]] as const)("RT-210: Uber keys whose own deliveries are %s", async (_what, server) => {
    expect(await tryKeys(server, server)).toBe("CONNECTED");
    expect(await tryKeys(server, !server)).toBe("REFUSED");
  });
});
