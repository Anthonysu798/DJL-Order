// End-to-end through HTTP: OTP sign-in → session cookie → merchant routes with CSRF; tenancy returns 404.
// SEC-013/SEC-014, specs/08 §5 + §10.
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const PHO_LINH_STORE = "00000000-0000-7000-8000-000000002001";
let db: TestDb;
let app: ReturnType<typeof buildApp>;
const outbox: { to: string; code: string }[] = [];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(),
    sender: { sendSignInCode: async (m) => { outbox.push(m); } },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
});
afterAll(async () => { await db.dispose(); });

function cookiesFrom(res: Response): Record<string, string> {
  return Object.fromEntries(res.headers.getSetCookie().map((c) => {
    const pair = c.split(";")[0] ?? "";
    const at = pair.indexOf("=");
    return [pair.slice(0, at), pair.slice(at + 1)];
  }));
}
const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });

async function signIn(email: string): Promise<{ cookie: string; csrf: string }> {
  const start = await app.request("/v1/auth/otp/start", json({ email, purpose: "SIGN_IN" }));
  expect(start.status).toBe(200);
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const code = outbox.at(-1)?.code ?? "";
  const verify = await app.request("/v1/auth/otp/verify", json({ challenge_id, code }));
  expect(verify.status).toBe(204);
  const c = cookiesFrom(verify);
  const session = c["__Host-maple_session"] ?? "";
  const csrf = c["__Host-maple_csrf"] ?? "";
  expect(session.length).toBeGreaterThan(20);
  expect(verify.headers.getSetCookie().find((h) => h.startsWith("__Host-maple_session"))).toMatch(/HttpOnly.*Secure|Secure.*HttpOnly/);
  return { cookie: `__Host-maple_session=${session}; __Host-maple_csrf=${csrf}`, csrf };
}

describe("merchant API over HTTP", () => {
  let owner: { cookie: string; csrf: string };
  let storeId: string;

  it("signs in by email code and lists only the caller's stores", async () => {
    owner = await signIn("owner@chatime.test");
    const me = await app.request("/v1/merchant/me", { headers: { cookie: owner.cookie } });
    expect(me.status).toBe(200);
    const body = (await me.json()) as { stores: { id: string; name: string; role: string }[] };
    expect(body.stores.map((s) => s.name)).toEqual(["Boba Lab King St"]);
    storeId = body.stores[0]?.id ?? "";
  });

  it("unknown emails get the same answer and no email (no enumeration)", async () => {
    const before = outbox.length;
    const res = await app.request("/v1/auth/otp/start", json({ email: "nobody@example.test", purpose: "SIGN_IN" }));
    expect(res.status).toBe(200);
    expect(outbox.length).toBe(before);
  });

  it("requires a session: 401 without one", async () => {
    const res = await app.request("/v1/merchant/me");
    expect(res.status).toBe(401);
  });

  it("writes need the CSRF token; with it, busy mode applies", async () => {
    const put = (headers: Record<string, string>) => app.request(`/v1/merchant/stores/${storeId}/busy`, {
      method: "PUT", headers: { "Content-Type": "application/json", Origin: ORIGIN, cookie: owner.cookie, ...headers }, body: JSON.stringify({ extra_minutes: 20 }),
    });
    expect((await put({})).status).toBe(403);
    const ok = await put({ "X-CSRF-Token": owner.csrf });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { busy: { extra_minutes: number } }).busy.extra_minutes).toBe(20);
  });

  it("another merchant's store is 404, not 403", async () => {
    const res = await app.request(`/v1/merchant/stores/${PHO_LINH_STORE}`, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(404);
  });

  it("public search and menu need no session", async () => {
    const search = await app.request("/v1/search/stores", json({ query: "milk tea", location: { postal_code: "M5V 2T6" }, page_size: 5 }));
    expect(search.status).toBe(200);
    const menu = await app.request("/v1/stores/pho-linh-spadina/menu");
    expect(menu.status).toBe(200);
    expect(menu.headers.get("cache-control")).toBe("public, max-age=30");
    expect((await app.request("/v1/stores/maple-test-kitchen/menu")).status).toBe(404);
  });

  it("menu: edit a price in the draft, publish once with an Idempotency-Key, replay is a no-op", async () => {
    const write = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => app.request(path, {
      method, headers: { "Content-Type": "application/json", Origin: ORIGIN, cookie: owner.cookie, "X-CSRF-Token": owner.csrf, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const draftRes = await app.request(`/v1/merchant/stores/${storeId}/menu/draft`, { headers: { cookie: owner.cookie } });
    expect(draftRes.status).toBe(200);
    const draft = (await draftRes.json()) as { content_hash: string; draft_version_id: string; menu: { items: Record<string, unknown>[] } };
    const item = draft.menu.items[0] ?? {};
    const rest = Object.fromEntries(Object.entries(item).filter(([k]) => k !== "sort"));
    const patched = await write("PATCH", `/v1/merchant/stores/${storeId}/menu/draft`, {
      expected_hash: draft.content_hash, operations: [{ op: "upsert_item", item: { ...rest, price_cents: Number(item["price_cents"]) + 25 } }],
    });
    expect(patched.status).toBe(200);
    const body = { draft_version_id: draft.draft_version_id };
    expect((await write("POST", `/v1/merchant/stores/${storeId}/menu/publish`, body)).status).toBe(400);
    const first = await write("POST", `/v1/merchant/stores/${storeId}/menu/publish`, body, { "Idempotency-Key": "publish-test-0001" });
    expect(first.status).toBe(200);
    expect(((await first.json()) as { published: boolean }).published).toBe(true);
    const again = await write("POST", `/v1/merchant/stores/${storeId}/menu/publish`, body, { "Idempotency-Key": "publish-test-0001" });
    expect(again.headers.get("idempotent-replayed")).toBe("true");
  });

  it("CAT-015: a spreadsheet joins the draft, bad rows are listed by line, and another restaurant's menu stays out of reach", async () => {
    const send = (id: string, file: string, headers: Record<string, string> = { "X-CSRF-Token": owner.csrf }) => app.request(`/v1/merchant/stores/${id}/menu/import/csv`,
      { method: "POST", headers: { "Content-Type": "application/octet-stream", Origin: ORIGIN, cookie: owner.cookie, ...headers }, body: file });
    const res = await send(storeId, "category,item_name,price\nSnacks,Popcorn Chicken,9.50\nSnacks,Fries,cheap\n");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ added: 1, updated: 0, skipped_rows: 1, row_errors: [{ line: 3, column: "price", problem: "BAD_PRICE" }] });
    expect((await send(storeId, "x", {})).status).toBe(403);
    expect((await send(PHO_LINH_STORE, "category,item_name,price\nA,B,1")).status).toBe(404);
    expect((await send(storeId, "x".repeat(2 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it("sign-out ends the session server-side", async () => {
    const out = await app.request("/v1/auth/sign-out", { method: "POST", headers: { Origin: ORIGIN, cookie: owner.cookie, "X-CSRF-Token": owner.csrf } });
    expect(out.status).toBe(204);
    const me = await app.request("/v1/merchant/me", { headers: { cookie: owner.cookie } });
    expect(me.status).toBe(401);
  });
});
