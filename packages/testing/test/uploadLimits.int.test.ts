// Upload routes read the file only after they know who is asking (SEC, review of 2026-12-24). A body sent without a
// length used to be read to the route's limit (2 to 10 MB) by the limit itself, before sign-in was looked at: here each
// body counts how much of it was taken.
import { MockPaymentsAdapter, cleanPhoto, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const PHO_LINH_STORE = "00000000-0000-7000-8000-000000002001";
const NOBODY = "00000000-0000-7000-8000-00000000dead";
const CHUNK = 64 * 1024;
const MB = 1024 * 1024;
let db: TestDb;
let app: ReturnType<typeof buildApp>;
let owner: { cookie: string; csrf: string };
let storeId: string;
const outbox: { to: string; code: string }[] = [];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), cleanPhoto,
    sender: { sendSignInCode: async (m) => { outbox.push(m); } },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  const post = (path: string, body: unknown) => app.request(path, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
  const { challenge_id } = (await (await post("/v1/auth/otp/start", { email: "owner@chatime.test", purpose: "SIGN_IN" })).json()) as { challenge_id: string };
  const verify = await post("/v1/auth/otp/verify", { challenge_id, code: outbox.at(-1)?.code ?? "" });
  const jar = Object.fromEntries(verify.headers.getSetCookie().map((c) => { const pair = c.split(";")[0] ?? ""; const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
  owner = { cookie: `__Host-maple_session=${jar["__Host-maple_session"]}; __Host-maple_csrf=${jar["__Host-maple_csrf"]}`, csrf: jar["__Host-maple_csrf"] ?? "" };
  const me = (await (await app.request("/v1/merchant/me", { headers: { cookie: owner.cookie } })).json()) as { stores: { id: string }[] };
  storeId = me.stores[0]?.id ?? "";
});
afterAll(async () => { await db.dispose(); });

/** A body with no stated length (sent in pieces), `size` bytes long, that counts what was taken from it. */
function pieces(size: number) {
  let taken = 0;
  const body = new ReadableStream<Uint8Array>({ pull(c) { if (taken >= size) return c.close(); taken += CHUNK; c.enqueue(new Uint8Array(CHUNK)); } });
  return { body, taken: () => taken };
}
async function send(path: string, size: number, headers: Record<string, string>) {
  const file = pieces(size);
  const res = await app.request(path, { method: "POST", headers: { "Content-Type": "application/octet-stream", Origin: ORIGIN, ...headers }, body: file.body, duplex: "half" } as RequestInit);
  return { status: res.status, taken: file.taken() };
}
const signedIn = () => ({ cookie: owner.cookie, "X-CSRF-Token": owner.csrf });
/** A stream hands over its first piece or two before anyone reads; megabytes means somebody read it. */
const UNREAD = 2 * CHUNK;

describe("upload bodies are read after the caller is known", () => {
  it.each([
    ["menu spreadsheet", (id: string) => `/v1/merchant/stores/${id}/menu/import/csv`, 2 * MB],
    ["dish photo", (id: string) => `/v1/merchant/stores/${id}/menu/images`, 10 * MB],
  ] as const)("%s: nothing is read without a session or for another restaurant's store; one's own is cut off at the limit", async (_name, path, limit) => {
    const stranger = await send(path(storeId), limit, {});
    expect(stranger.status).toBe(401);
    expect(stranger.taken).toBeLessThanOrEqual(UNREAD);
    const elsewhere = await send(path(PHO_LINH_STORE), limit, signedIn());
    expect(elsewhere.status).toBe(404);
    expect(elsewhere.taken).toBeLessThanOrEqual(UNREAD);
    const tooBig = await send(path(storeId), limit + 4 * MB, signedIn());
    expect(tooBig.status).toBe(413);
    expect(tooBig.taken).toBeLessThanOrEqual(limit + 2 * CHUNK); // stopped at the limit, not read to the end
  });

  it("report photo: nothing is read for an order the caller cannot see", async () => {
    const got = await send(`/v1/orders/${NOBODY}/track/issues/${NOBODY}/photos`, 10 * MB, { "Idempotency-Key": "photo-key-0000000001" });
    expect(got.status).toBeGreaterThanOrEqual(400);
    expect(got.status).toBeLessThan(500);
    expect(got.status).not.toBe(413);
    expect(got.taken).toBeLessThanOrEqual(UNREAD);
  });

  it("a stated length over the limit is refused without reading, once the caller is known", async () => {
    const res = await app.request(`/v1/merchant/stores/${storeId}/menu/import/csv`, { method: "POST",
      headers: { "Content-Type": "application/octet-stream", Origin: ORIGIN, ...signedIn() }, body: new Uint8Array(2 * MB + 1) });
    expect(res.status).toBe(413);
  });
});
