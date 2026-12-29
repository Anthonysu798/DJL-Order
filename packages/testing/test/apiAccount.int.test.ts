// The customer's account over HTTP (07 UX-008), "Get help" with an order (UX-009) and what staff see of it (09 §4, §12):
// a guest's order appears after signing in with the same email, nobody reads another person's data, an allergy report is
// a P0 item with an alert, and a phone number is revealed once, with an audited reason.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { openCaseItem, trackingToken } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const pepper = new Uint8Array(32).fill(7);
const codes: { to: string; code: string }[] = [];
interface Session { cookie: string; csrf: string }
let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  (h.handlers as Record<string, unknown>)["support.case"] = (row: never) => openCaseItem(h.sys, row);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper, geocoder: { geocode: async () => null } as never, clock: h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m); } }, payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
    admin: { ...h.sys, requireMfa: false }, ...(h.deps.fulfillment ? { fulfillment: h.deps.fulfillment } : {}),
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
});
afterAll(async () => { await db.dispose(); });

function send(method: string, path: string, s: Session | null, body?: unknown, extra: Record<string, string> = {}) {
  return app.request(path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}), ...extra },
  });
}
async function signIn(email: string, surface: "CUSTOMER" | "MERCHANT" = "CUSTOMER"): Promise<Session> {
  const { challenge_id } = (await (await send("POST", "/v1/auth/otp/start", null, { email })).json()) as { challenge_id: string };
  const verify = await send("POST", "/v1/auth/otp/verify", null, { challenge_id, code: codes.at(-1)?.code ?? "", surface });
  expect(verify.status).toBe(204);
  const c = Object.fromEntries(verify.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}
async function placed(n: number): Promise<{ id: string; token: string }> {
  const c = await guestReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { id: o.id, token: trackingToken(pepper, o.id, c.cartId) };
}
const HOME = { label: "Home", line1: "100 Queen's Park", line2: "Unit 4", city: "Toronto", province: "ON", postal_code: "m5s1a1", notes: "Buzz 104" };

describe("account (07 UX-008)", () => {
  it("needs a personal session, and a customer session never opens the restaurant dashboard", async () => {
    for (const path of ["/v1/me", "/v1/me/orders", "/v1/me/addresses"]) expect((await send("GET", path, null)).status).toBe(401);
    const alice = await signIn("alice@test.maple");
    const me = await send("GET", "/v1/me", alice);
    expect(me.status).toBe(200);
    expect(me.headers.get("cache-control")).toBe("no-store");
    expect(await me.text()).not.toContain("alice@test.maple"); // masked
    const owner = await signIn("owner@chatime.test");
    expect((await send("GET", "/v1/merchant/me", owner)).status).toBe(401);
  });

  it("EC-201: shows a guest's order once they sign in with the same email, to them only", async () => {
    const o = await placed(901);
    const guest = await signIn("guest901@example.test");
    const list = (await (await send("GET", "/v1/me/orders", guest)).json()) as { orders: { order_id: string }[] };
    expect(list.orders.map((x) => x.order_id)).toEqual([o.id]);
    expect((await send("GET", `/v1/orders/${o.id}/track`, guest)).status).toBe(200); // no link needed
    const alice = await signIn("alice@test.maple");
    expect((await send("GET", `/v1/orders/${o.id}/track`, alice)).status).toBe(404);
    expect((await send("POST", `/v1/orders/${o.id}/track/issue`, alice, { category: "LATE", description: "x" })).status).toBe(404);
    expect((await send("GET", `/v1/orders/${o.id}/track`, guest, undefined, { "X-Tracking-Token": "wrong.token.wrong.token" })).status).toBe(404);
  });

  it("keeps an address book: encrypted at rest, own rows only, removed by archiving", async () => {
    const alice = await signIn("alice@test.maple");
    const added = await send("POST", "/v1/me/addresses", alice, HOME);
    expect(added.status).toBe(201);
    const { address_id } = (await added.json()) as { address_id: string };
    const mine = (await (await send("GET", "/v1/me/addresses", alice)).json()) as { addresses: { address_id: string }[] };
    expect(mine.addresses.find((a) => a.address_id === address_id)).toMatchObject({ label: "Home", line1: "100 Queen's Park", line2: "Unit 4", postal_code: "M5S 1A1", notes: "Buzz 104" });
    const raw = (await db.owner.query("SELECT line1_enc FROM addresses WHERE id = $1", [address_id])).rows[0].line1_enc as Buffer;
    expect(raw.toString("latin1")).not.toContain("Queen");

    const other = await signIn("guest901@example.test");
    expect(((await (await send("GET", "/v1/me/addresses", other)).json()) as { addresses: unknown[] }).addresses).toEqual([]);
    expect((await send("DELETE", `/v1/me/addresses/${address_id}`, other)).status).toBe(404);
    expect((await send("DELETE", `/v1/me/addresses/${address_id}`, { ...alice, csrf: "" })).status).toBe(403);
    expect((await send("DELETE", `/v1/me/addresses/${address_id}`, alice)).status).toBe(204);
    expect((await send("DELETE", `/v1/me/addresses/${address_id}`, alice)).status).toBe(404);
    expect((await send("POST", "/v1/me/addresses", alice, { ...HOME, province: "QC" })).status).toBe(400);
  });

  it("EC-204: records every change of the offers choice with proof (CASL)", async () => {
    const alice = await signIn("alice@test.maple");
    const set = (email: boolean) => send("PUT", "/v1/me/marketing", alice, { email, locale: "en-CA" });
    expect((await set(true)).status).toBe(204);
    expect((await set(true)).status).toBe(204); // no second record
    expect(await (await send("GET", "/v1/me", alice)).json()).toMatchObject({ marketing_email: true });
    expect((await set(false)).status).toBe(204);
    const { rows } = await db.owner.query("SELECT c.granted, c.method FROM consent_records c JOIN users u ON u.id = c.user_id WHERE u.email = 'alice@test.maple' ORDER BY c.id");
    expect(rows).toEqual([{ granted: true, method: "ACCOUNT_SETTINGS" }, { granted: false, method: "ACCOUNT_SETTINGS" }]);
  });

  it("a ticked box at checkout is recorded with the order, but never switches offers back on", async () => {
    const buy = async () => {
      const c = await guestReadyToPay(h, 906);
      await db.owner.query("UPDATE checkouts SET marketing_opt_in = true, marketing_consent_at = $2, version = version + 1 WHERE id = $1", [c.checkoutId, h.clock.now()]);
      await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
      expect(await orderFor(db.owner, c.checkoutId)).toBeDefined();
    };
    await buy();
    const guest = await signIn("guest906@example.test");
    expect(await (await send("GET", "/v1/me", guest)).json()).toMatchObject({ marketing_email: true });
    expect((await send("PUT", "/v1/me/marketing", guest, { email: false, locale: "fr-CA" })).status).toBe(204);
    await buy();
    expect(await (await send("GET", "/v1/me", guest)).json()).toMatchObject({ marketing_email: false });
  });

  it("hands over a copy of the data and takes one deletion request, both only soon after sign-in", async () => {
    const guest = await signIn("guest901@example.test");
    for (const email of ["guest901@example.test", "neighbour@example.test"]) {
      expect((await send("POST", "/v1/waitlist", null, { kind: "CUSTOMER", email, place: "Halifax", province: "NS", locale: "en-CA" })).status).toBe(204);
    }
    const copy = (await (await send("POST", "/v1/me/export", guest)).json()) as { orders: unknown[]; profile: { email: string }; waitlist: unknown[]; problem_reports: unknown[] };
    expect(copy.waitlist).toMatchObject([{ kind: "CUSTOMER", place: "Halifax", province: "NS", invited_at: null }]); // not the neighbour's
    expect(copy.problem_reports).toEqual([]);
    expect(copy.orders).toHaveLength(1);
    expect(copy.profile.email).toBe("guest901@example.test");

    const alice = await signIn("alice@test.maple");
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED' WHERE user_id = (SELECT id FROM users WHERE email = 'alice@test.maple')").catch(() => undefined);
    const first = await send("POST", "/v1/me/deletion", alice);
    expect(first.status).toBe(200);
    expect(await (await send("POST", "/v1/me/deletion", alice)).json()).toEqual(await first.json());
    expect((await db.owner.query("SELECT count(*)::int AS n FROM data_subject_requests")).rows[0].n).toBe(1);
    expect((await db.owner.query("SELECT payload FROM outbox WHERE effect_key LIKE 'deletion.alert:%'")).rows).toHaveLength(1);
  });
});

describe("get help with an order (07 UX-009, 09 §4)", () => {
  it("takes a guest's report by tracking link, needs our origin, and is limited per order", async () => {
    const o = await placed(902);
    const proof = { "X-Tracking-Token": o.token };
    const body = { category: "MISSING_ITEM", description: "One tea is missing\u202E" };
    expect((await send("POST", `/v1/orders/${o.id}/track/issue`, null, body)).status).toBe(404);
    expect((await send("POST", `/v1/orders/${o.id}/track/issue`, null, body, { ...proof, Origin: "https://evil.example" })).status).toBe(403);
    const ok = await send("POST", `/v1/orders/${o.id}/track/issue`, null, body, proof);
    expect(ok.status).toBe(201);
    expect(await ok.json()).toMatchObject({ priority: "NORMAL", reference: expect.stringMatching(/^[0-9a-f]{8}$/) });
    for (let i = 0; i < 4; i++) expect((await send("POST", `/v1/orders/${o.id}/track/issue`, null, { ...body, category: "WRONG_ITEM" }, proof)).status).toBe(201);
    expect((await send("POST", `/v1/orders/${o.id}/track/issue`, null, body, proof)).status).toBe(429);
    await drain(h);
    const { rows } = await db.owner.query("SELECT type, severity, details FROM order_exceptions WHERE order_id = $1", [o.id]);
    expect(rows).toEqual([{ type: "CUSTOMER_REPORT", severity: "P1", details: { category: "MISSING_ITEM", channel: "WEB", reports: 5 } }]);
    expect((await db.owner.query("SELECT description FROM support_cases WHERE order_id = $1 LIMIT 1", [o.id])).rows[0].description).toBe("One tea is missing");
  });

  it("a guest link can only write reports for its own order, and can't read any (RLS)", async () => {
    const o = await placed(903);
    const other = await placed(904);
    const rw = db.poolAs("app_rw");
    const cart = (await db.owner.query("SELECT cart_id FROM orders WHERE id = $1", [o.id])).rows[0].cart_id as string;
    const as = async (sql: string, args: unknown[]) => {
      const tx = await rw.connect();
      try {
        await tx.query("BEGIN");
        await tx.query("SELECT set_config('app.guest_cart_ids', $1, true)", [`{${cart}}`]);
        return await tx.query(sql, args);
      } finally { await tx.query("ROLLBACK"); tx.release(); }
    };
    const insert = "INSERT INTO support_cases (id, order_id, store_id, category, channel) VALUES (gen_random_uuid(), $1, $2, 'OTHER', 'WEB')";
    expect((await as(insert, [o.id, seedIds.bobaLab])).rowCount).toBe(1);
    await expect(as(insert, [other.id, seedIds.bobaLab])).rejects.toThrow(/row-level security/);
    await expect(as(insert, [o.id, "00000000-0000-7000-8000-000000002001"])).rejects.toThrow(/row-level security/);
    expect((await as("SELECT 1 FROM support_cases", [])).rowCount).toBe(0);
  });

  it("allergy: P0 in 5 minutes with an alert; support takes it, sees the words, reveals the phone once, closes the case", async () => {
    const o = await placed(905);
    const res = await send("POST", `/v1/orders/${o.id}/track/issue`, null, { category: "ALLERGY_REACTION", description: "Hives after the tea" }, { "X-Tracking-Token": o.token });
    expect(await res.json()).toMatchObject({ priority: "URGENT" });
    await drain(h);
    const x = (await db.owner.query("SELECT id, type, severity, version, EXTRACT(EPOCH FROM sla_due_at - created_at)::int AS sla FROM order_exceptions WHERE order_id = $1", [o.id])).rows[0];
    expect(x).toMatchObject({ type: "ALLERGY_REPORT", severity: "P0", sla: 300 });
    const alert = (await db.owner.query("SELECT payload FROM outbox WHERE effect_key LIKE 'allergy.alert:%'")).rows[0].payload;
    expect(alert).toMatchObject({ template: "admin.allergy" });
    expect(JSON.stringify(alert)).not.toContain("Hives");

    const support = await signIn("support@test.maple", "MERCHANT");
    const reveal = (s: Session) => send("POST", `/v1/admin/orders/${o.id}/reveal-pii`, s, { field: "PHONE", reason: "Calling about the allergic reaction" });
    expect((await reveal(support)).status).toBe(403); // not their case yet
    expect((await send("POST", `/v1/admin/exceptions/${x.id}/actions`, support, { action: "assign", expected_version: x.version })).status).toBe(200);
    expect(await (await reveal(support)).json()).toEqual({ field: "PHONE", name: "Wei L.", value: "+14165550199" });
    const audit = (await db.owner.query("SELECT after, reason FROM audit_log WHERE action = 'order.reveal_pii'")).rows;
    expect(audit).toEqual([{ after: { field: "PHONE", found: true }, reason: "Calling about the allergic reaction" }]);
    const customer = await signIn("guest905@example.test");
    expect((await reveal(customer)).status).toBe(404);

    const page = (await (await send("GET", `/v1/admin/orders/${o.id}/timeline`, support)).json()) as { reports: { description: string }[] };
    expect(page.reports.map((r) => r.description)).toEqual(["Hives after the tea"]);
    const done = await send("POST", `/v1/admin/exceptions/${x.id}/actions`, support, { action: "resolve", expected_version: x.version + 1, code: "CUSTOMER_CONTACTED", note: "Customer is fine, store told" });
    expect(done.status).toBe(200);
    expect((await db.owner.query("SELECT status FROM support_cases WHERE order_id = $1", [o.id])).rows[0].status).toBe("RESOLVED");

    // Security review M9 M1: a closed report can't be taken again to read the contact details, nor a colleague's open one.
    const act = (body: object) => send("POST", `/v1/admin/exceptions/${x.id}/actions`, support, body);
    expect((await act({ action: "assign", expected_version: x.version + 2 })).status).toBe(400);
    expect((await reveal(support)).status).toBe(403);
    await db.owner.query("UPDATE order_exceptions SET status = 'IN_PROGRESS', assigned_to = '00000000-0000-7000-8000-000000000006', version = version + 1 WHERE id = $1", [x.id]);
    expect((await act({ action: "assign", expected_version: x.version + 3 })).status).toBe(403);
    expect((await reveal(support)).status).toBe(403);
  });
});

// Last: moving the clock lets the unanswered orders above expire, which pauses the store.
describe("recent sign-in", () => {
  it("copy and deletion need a sign-in from the last 10 minutes", async () => {
    const guest = await signIn("guest902@example.test");
    h.clock.advance(11 * 60_000);
    for (const path of ["/v1/me/export", "/v1/me/deletion"]) {
      expect(await (await send("POST", path, guest)).json()).toMatchObject({ error: { code: "STEP_UP_REQUIRED" } });
    }
    expect((await send("GET", "/v1/me", guest)).status).toBe(200);
  });
});
