// Group orders through HTTP (03 CART-015): the friend's cookie, what it opens, the limits against guessing, and that no
// friend can send a name, a price or somebody else's line.
import { InMemoryMockPaymentsStore, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const NOW = new Date("2027-01-15T17:00:00Z");
const TEA = { op: "add", item_key: "classic_milk_tea", quantity: 1, options: [
  { group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 }] };
type Body = Record<string, unknown> & { error?: { code: string; message: string; details?: Record<string, unknown> } };

let db: TestDb;
let app: ReturnType<typeof buildApp>;
let withoutLogin: ReturnType<typeof buildApp>;
const log = memoryLogger("api");
let seq = 0;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const build = (groupPool: Parameters<typeof buildServices>[0]["groupPool"]) => buildServices({
    pool: db.poolAs("app_rw"), groupPool: groupPool ?? null, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), clock: { now: () => NOW }, secureCookies: false,
    sender: { sendSignInCode: async () => undefined }, payments: new MockPaymentsAdapter({ store: new InMemoryMockPaymentsStore(), clock: () => NOW }),
    piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  const make = (services: ReturnType<typeof buildServices>) => buildApp({ config: { ...loadConfig({ MAPLE_ENV: "local" }), trustedIpHeader: "fly-client-ip" }, logger: log, ready: async () => true, services });
  app = make(build(db.poolAs("app_system")));
  withoutLogin = make(build(null));
});
afterAll(async () => { await db.dispose(); });

async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, at = app) {
  const res = await at.request(path, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `group-http-${++seq}`, "fly-client-ip": "203.0.113.9", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Body, cookie: res.headers.get("set-cookie") ?? "", cache: res.headers.get("cache-control") };
}

async function group() {
  const made = await send("POST", "/v1/carts", { store_slug: "boba-lab-king", fulfillment: "PICKUP" });
  const cart = made.body["cart"] as { cart_id: string };
  const token = { "X-Cart-Token": String(made.body["cart_token"]) };
  const started = await send("POST", `/v1/carts/${cart.cart_id}/group`, { organizer_name: "Alex" }, token);
  expect(started.status).toBe(200);
  return { id: cart.cart_id, token, key: new URL(String(started.body["join_url"])).hash.slice(3), started: started.body };
}
async function join(g: { id: string; key: string }, name: string, headers: Record<string, string> = {}) {
  const r = await send("POST", `/v1/groups/${g.id}/join`, { key: g.key, name }, headers);
  return { ...r, as: { Cookie: r.cookie.split(";")[0] ?? "" } };
}

describe("group orders over HTTP", () => {
  it("the link's key is in the fragment, and the friend's cookie is httpOnly and only for this group", async () => {
    const g = await group();
    expect(String(g.started["join_url"])).toMatch(new RegExp(`^${ORIGIN}/g/${g.id}#k=[A-Za-z0-9_-]{43}$`));
    const look = await send("POST", `/v1/groups/${g.id}/look`, { key: g.key });
    expect(look.body).toMatchObject({ organizer_name: "Alex", store: { slug: "boba-lab-king" } });
    const mei = await join(g, "Mei");
    expect(mei).toMatchObject({ status: 200, cache: "no-store" });
    expect(mei.cookie).toMatch(/HttpOnly/);
    expect(mei.cookie).toContain(`Path=/v1/groups/${g.id}`);
    expect(mei.cookie).toMatch(/SameSite=Lax/);
    const added = await send("PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA] }, mei.as);
    expect(added.body).toMatchObject({ stage: "OPEN", lines: [{ for_person: "Mei" }] });
    expect((await send("PUT", `/v1/groups/${g.id}/done`, { done: true }, mei.as)).body).toMatchObject({ you: { done: true } });
    const host = await send("GET", `/v1/carts/${g.id}/group`, undefined, g.token);
    expect(host.body).toMatchObject({ offered: true, group: { people: [{ name: "Mei", done: true, item_count: 1 }] } });
    expect(JSON.stringify(host.body)).not.toContain(g.key);
  });

  it("without the api's system login no group is offered and no link is made, neither a first one nor a new one", async () => {
    const g = await group();
    const made = await send("POST", "/v1/carts", { store_slug: "boba-lab-king" }, {}, withoutLogin);
    const id = (made.body["cart"] as { cart_id: string }).cart_id;
    const token = { "X-Cart-Token": String(made.body["cart_token"]) };
    expect((await send("GET", `/v1/carts/${id}/group`, undefined, token, withoutLogin)).body).toEqual({ offered: false, group: null });
    expect((await send("GET", `/v1/carts/${id}/group`, undefined, token)).body).toEqual({ offered: true, group: null });
    expect((await send("POST", `/v1/carts/${id}/group`, { organizer_name: "Alex" }, token, withoutLogin)).body.error?.code).toBe("ORDERING_PAUSED");
    expect((await send("POST", `/v1/carts/${g.id}/group/link`, { keep: [] }, g.token, withoutLogin)).body.error?.code).toBe("ORDERING_PAUSED");
    expect((await send("POST", `/v1/groups/${g.id}/look`, { key: g.key })).status).toBe(200); // its link was left alone
    expect((await db.owner.query("SELECT 1 FROM group_carts WHERE cart_id = $1", [id])).rowCount).toBe(0);
  });

  it("RT: a friend can't send a name, a price, a revision or the other cart operations", async () => {
    const g = await group();
    const mei = await join(g, "Mei");
    for (const operations of [
      [{ ...TEA, for_person: "Alex" }], [{ ...TEA, unit_price_cents: 1 }], [{ ...TEA, group_member_id: g.id }], [{ op: "set_fulfillment", fulfillment: "DELIVERY" }], [{ op: "set_kitchen_note", note: "hi" }],
    ]) expect(await send("PATCH", `/v1/groups/${g.id}/lines`, { operations }, mei.as)).toMatchObject({ status: 400, body: { error: { code: "VALIDATION_FAILED" } } });
    expect((await send("PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA], expected_revision: 0 }, mei.as)).status).toBe(400);
  });

  it("RT: the friend's cookie and the link's key open no cart, price, checkout or order", async () => {
    const g = await group();
    const mei = await join(g, "Mei");
    const secret = mei.as.Cookie.split("=")[1] ?? "";
    for (const proof of [mei.as, { "X-Cart-Token": secret }, { "X-Cart-Token": g.key }]) {
      for (const [method, path, body] of [
        ["GET", `/v1/carts/${g.id}`, undefined], ["PATCH", `/v1/carts/${g.id}`, { expected_revision: 0, cutlery: true }], ["GET", `/v1/carts/${g.id}/group`, undefined],
        ["PATCH", `/v1/carts/${g.id}/group`, { closed: true }], ["POST", `/v1/carts/${g.id}/group/link`, { keep: [] }],
        ["POST", `/v1/carts/${g.id}/quotes`, { expected_revision: 0, fulfillment: "PICKUP" }],
        ["POST", `/v1/carts/${g.id}/checkouts`, { quote_id: g.id, quote_hash: "0".repeat(64) }], ["GET", `/v1/checkouts/${g.id}`, undefined], ["GET", `/v1/orders/${g.id}/track`, undefined],
      ] as const) expect((await send(method, path, body, proof)).status, `${method} ${path}`).toBe(404);
    }
  });

  it("RT: wrong key, no cookie, another group's cookie and a removed person read exactly the same", async () => {
    const [a, b] = [await group(), await group()];
    const mei = await join(a, "Mei");
    const people = (await send("GET", `/v1/carts/${a.id}/group`, undefined, a.token)).body["group"] as { people: { member_id: string }[] };
    expect((await send("DELETE", `/v1/carts/${a.id}/group/people/${people.people[0]?.member_id}`, undefined, a.token)).status).toBe(200);
    const ids = `maple_grp_${b.id.replaceAll("-", "")}=${mei.as.Cookie.split("=")[1]}`;
    const answers = [
      await send("POST", `/v1/groups/${a.id}/look`, { key: "A".repeat(43) }), await send("POST", `/v1/groups/${a.id}/join`, { key: b.key, name: "Zed" }),
      await send("GET", `/v1/groups/${a.id}`), await send("GET", `/v1/groups/${b.id}`, undefined, { Cookie: ids }), await send("GET", `/v1/groups/${a.id}`, undefined, mei.as),
      await send("PATCH", `/v1/groups/${a.id}/lines`, { operations: [TEA] }, mei.as),
    ];
    expect(new Set(answers.map((x) => `${x.status} ${JSON.stringify(x.body.error)}`)).size).toBe(1);
    expect(answers[0]?.status).toBe(404);
  });

  it("writes need our own Origin, and guessing keys is slowed down per address and per key", async () => {
    const g = await group();
    expect((await send("POST", `/v1/groups/${g.id}/join`, { key: g.key, name: "Mei" }, { Origin: "https://evil.example" })).body.error?.code).toBe("CSRF_FAILED");
    const from = { "fly-client-ip": "198.51.100.77" };
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await send("POST", `/v1/groups/${g.id}/look`, { key: `${String(i).padStart(3, "0")}${"B".repeat(40)}` }, from)).status;
    expect(last).toBe(429);
    expect((await send("POST", `/v1/groups/${g.id}/look`, { key: g.key }, from)).status).toBe(429); // also the right key, from there
    expect((await send("POST", `/v1/groups/${g.id}/look`, { key: g.key })).status).toBe(200);
  });

  it("a private reason never reaches a friend, and names, notes and keys are never logged", async () => {
    const g = await group();
    const mei = await join(g, "Meiling");
    await send("PATCH", `/v1/groups/${g.id}/lines`, { operations: [{ ...TEA, special_instructions: "sesame allergy" }] }, mei.as);
    await db.owner.query("UPDATE service_areas SET status = 'CLOSED' WHERE province = 'ON' AND city_key = ''");
    try {
      const no = await send("PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA] }, mei.as);
      expect(no.body.error).toMatchObject({ code: "ORDERING_PAUSED" });
      expect(no.body.error?.details ?? {}).not.toHaveProperty("reason");
    } finally { await db.owner.query("UPDATE service_areas SET status = 'OPEN' WHERE province = 'ON' AND city_key = ''"); }
    const lines = JSON.stringify(log.lines);
    for (const secret of ["Meiling", "sesame", g.key, mei.as.Cookie.split("=")[1] ?? "-"]) expect(lines).not.toContain(secret);
  });
});
