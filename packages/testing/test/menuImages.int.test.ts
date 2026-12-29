// Dish photos over HTTP (specs/02 §5.1a, CAT-016): a manager uploads one, the kept copy is a new JPEG named by its hash,
// the team sees it at once, the public only once it is on the published menu, and another restaurant can neither add to
// this store, see its rows nor put its photo on their own menu.
import { MockPaymentsAdapter, cleanPhoto, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { sweepMenuImages } from "@maple/core";
import { withActor } from "@maple/db";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const PHO_LINH_STORE = "00000000-0000-7000-8000-000000002001";
// A real 1×1 PNG: the cleaner decodes it for real.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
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

const send = (id: string, file: Uint8Array<ArrayBuffer>, headers: Record<string, string> = { "X-CSRF-Token": owner.csrf }) => app.request(`/v1/merchant/stores/${id}/menu/images`,
  { method: "POST", headers: { "Content-Type": "application/octet-stream", Origin: ORIGIN, cookie: owner.cookie, ...headers }, body: file });
const rows = async () => (await db.owner.query<{ store_id: string; sha256: string; jpeg: Buffer }>("SELECT store_id, sha256, jpeg FROM menu_images")).rows;

describe("CAT-016 dish photos", () => {
  let url = "";

  it("a manager uploads a photo; what is kept is a new JPEG named by its own hash, once", async () => {
    const res = await send(storeId, PNG);
    expect(res.status).toBe(200);
    url = ((await res.json()) as { image_url: string }).image_url;
    expect(url).toMatch(/^\/v1\/menu-images\/[0-9a-f]{64}\.jpg$/);
    expect(((await (await send(storeId, PNG)).json()) as { image_url: string }).image_url).toBe(url);
    const kept = await rows();
    expect(kept).toHaveLength(1);
    expect(kept[0]?.store_id).toBe(storeId);
    expect(url).toContain(kept[0]?.sha256);
    expect(kept[0]?.jpeg.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // a JPEG, not the PNG that was sent
  });

  it("the team sees its own photo at once; the public gets nothing while it is on no published menu", async () => {
    const own = `/v1/merchant/stores/${storeId}/menu/images/${url.slice(16)}`;
    const res = await app.request(own, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("private, max-age=3600");
    expect((await app.request(own)).status).toBe(401);
    expect((await app.request(`/v1/merchant/stores/${PHO_LINH_STORE}/menu/images/${url.slice(16)}`, { headers: { cookie: owner.cookie } })).status).toBe(404);
    expect((await app.request(url)).status).toBe(404); // uploaded, not published: not ours to host
  });

  it("refuses what is not a photo, what is too large, a call without the CSRF token, and another restaurant's store (404)", async () => {
    const notPhoto = await send(storeId, Buffer.from("<script>alert(1)</script>"));
    expect(notPhoto.status).toBeGreaterThanOrEqual(400);
    expect(await notPhoto.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", details: { reason: "NOT_A_PHOTO" } } });
    expect((await send(storeId, new Uint8Array(10 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await send(storeId, PNG, {})).status).toBe(403);
    // Nobody without a session gets a body read: the answer comes before the 10 MB limit is even looked at.
    const stranger = await app.request(`/v1/merchant/stores/${storeId}/menu/images`, { method: "POST", headers: { "Content-Type": "application/octet-stream", Origin: ORIGIN }, body: new Uint8Array(10 * 1024 * 1024 + 1) });
    expect(stranger.status).toBe(401);
    expect((await send(PHO_LINH_STORE, PNG)).status).toBe(404);
    expect(await rows()).toHaveLength(1);
  });

  it("another restaurant's people see none of this store's photos and cannot add to it (RLS)", async () => {
    const { rows: [other] } = await db.owner.query<{ merchant_id: string; user_id: string }>(
      "SELECT s.merchant_id, m.user_id FROM stores s JOIN merchant_members m ON m.merchant_id = s.merchant_id WHERE s.id = $1 LIMIT 1", [PHO_LINH_STORE]);
    if (!other) throw new Error("no second restaurant in the seed");
    const them = { kind: "merchant_user" as const, userId: other.user_id, merchantIds: [other.merchant_id] };
    const pool = db.poolAs("app_rw");
    expect((await withActor(pool, them, (tx) => tx.query("SELECT 1 FROM menu_images"))).rowCount).toBe(0);
    await expect(withActor(pool, them, (tx) => tx.query(
      "INSERT INTO menu_images (store_id, sha256, jpeg, created_by, created_at) VALUES ($1, $2, $3, $4, now())", [storeId, "a".repeat(64), Buffer.from([1]), other.user_id])))
      .rejects.toThrow(/row-level security/);
  });

  const draftOf = async () => (await (await app.request(`/v1/merchant/stores/${storeId}/menu/draft`, { headers: { cookie: owner.cookie } })).json()) as
    { content_hash: string; draft_version_id: string; menu: { items: Record<string, unknown>[] } };
  const write = (method: string, path: string, body: unknown, extra: Record<string, string> = {}) => app.request(path, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, cookie: owner.cookie, "X-CSRF-Token": owner.csrf, ...extra }, body: JSON.stringify(body) });
  const setPhoto = async (image_url: string | null) => {
    const draft = await draftOf();
    const item = Object.fromEntries(Object.entries(draft.menu.items[0] ?? {}).filter(([k]) => k !== "sort"));
    return write("PATCH", `/v1/merchant/stores/${storeId}/menu/draft`, { expected_hash: draft.content_hash, operations: [{ op: "upsert_item", item: { ...item, image_url } }] });
  };

  it("an item takes only a photo this store uploaded: not a made-up name, not another restaurant's", async () => {
    const madeUp = await setPhoto(`/v1/menu-images/${"c".repeat(64)}.jpg`);
    expect(madeUp.status).toBeGreaterThanOrEqual(400);
    expect(await madeUp.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", details: { reason: "UNKNOWN_PHOTO" } } });
    const { rows: [mine] } = await db.owner.query<{ jpeg: Buffer; created_by: string }>("SELECT jpeg, created_by FROM menu_images LIMIT 1");
    await db.owner.query("INSERT INTO menu_images (store_id, sha256, jpeg, created_by, created_at) VALUES ($1, $2, $3, $4, now())", [PHO_LINH_STORE, "d".repeat(64), mine?.jpeg, mine?.created_by]);
    expect((await setPhoto(`/v1/menu-images/${"d".repeat(64)}.jpg`)).status).toBeGreaterThanOrEqual(400);
    await db.owner.query("DELETE FROM menu_images WHERE store_id = $1", [PHO_LINH_STORE]);
  });

  it("saved on an item it is the restaurant's own; published, anyone fetches it: a plain picture, cached for good, that can run nothing", async () => {
    expect((await setPhoto(url)).status).toBe(200);
    const saved = await db.owner.query<{ image_rights: string }>("SELECT image_rights FROM menu_items WHERE image_url = $1", [url]);
    expect(saved.rows.map((r) => r.image_rights)).toEqual(["MERCHANT_OWNED"]);
    expect((await app.request(url)).status).toBe(404); // in the draft only
    const published = await write("POST", `/v1/merchant/stores/${storeId}/menu/publish`, { draft_version_id: (await draftOf()).draft_version_id }, { "Idempotency-Key": "publish-photo-0001" });
    expect(published.status).toBe(200);
    const res = await app.request(url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    const { rows: [store] } = await db.owner.query<{ slug: string }>("SELECT slug FROM stores WHERE id = $1", [storeId]);
    expect(await (await app.request(`/v1/stores/${store?.slug}/menu`)).text()).toContain(url); // customers' menu names it, with no PHOTO_HOSTS set
    expect((await app.request(`/v1/menu-images/${"0".repeat(64)}.jpg`)).status).toBe(404);
    expect((await app.request("/v1/menu-images/..%2Fsecrets.jpg")).status).toBeGreaterThanOrEqual(400);
    // A restaurant that is not open to customers serves no photo to the public, whatever its menu says.
    const { rows: [was] } = await db.owner.query<{ status: string }>("SELECT status FROM stores WHERE id = $1", [storeId]);
    await db.owner.query("UPDATE stores SET status = 'SUSPENDED', version = version + 1 WHERE id = $1", [storeId]);
    expect((await app.request(url)).status).toBe(404);
    await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [storeId, was?.status]);
  });

  it("a photo neither the draft nor the live menu uses goes a month after it was last sent; sending it again keeps it", async () => {
    const hash = url.slice(16, 80);
    const age = () => db.owner.query("UPDATE menu_images SET created_at = now() - interval '40 days'");
    const sys = { pool: db.poolAs("app_system"), clock: { now: () => new Date() } };
    await db.owner.query("INSERT INTO menu_images (store_id, sha256, jpeg, created_by, created_at) SELECT store_id, $1, jpeg, created_by, created_at FROM menu_images WHERE sha256 = $2", ["b".repeat(64), hash]);
    await age();
    expect(await sweepMenuImages(sys)).toBe(1); // the one on no menu; the one on the live menu stays
    expect((await rows()).map((r) => r.sha256)).toEqual([hash]);

    // Taken off the item and published: only the replaced version still names it, and nothing brings that back.
    expect((await setPhoto(null)).status).toBe(200);
    expect((await write("POST", `/v1/merchant/stores/${storeId}/menu/publish`, { draft_version_id: (await draftOf()).draft_version_id }, { "Idempotency-Key": "publish-photo-0002" })).status).toBe(200);
    expect((await app.request(url)).status).toBe(404); // off the menu, off the public address
    expect((await send(storeId, PNG)).status).toBe(200); // the same picture again: its month starts over
    expect(await sweepMenuImages(sys)).toBe(0);
    await age();
    expect(await sweepMenuImages(sys)).toBe(1);
    expect(await rows()).toHaveLength(0);
  });
});
