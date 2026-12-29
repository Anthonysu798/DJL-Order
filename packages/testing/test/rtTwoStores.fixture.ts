// Red-team ground (specs/14 §4): one merchant with two stores and staff limited to one of them, beside another merchant.
// Seed data alone has one store per merchant, so nothing could show a member of store A1 reaching sibling store A2.
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { loadMerchantAccess, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import type { TestDb } from "../src/index.ts";

const id = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
export const ORIGIN = "http://localhost:3000";
/** Merchant A (Boba Lab): A1 is its seeded store, A2 a seeded store of another merchant moved under it. */
export const A = { merchant: id(100), a1: id(101), a2: id(6001), a2Slug: "soldout-sushi" } as const;
/** Merchant B (Pho Linh), a stranger to A. */
export const B = { merchant: id(2000), store: id(2001), owner: id(12), ownerEmail: "owner@pholinh.test" } as const;
/** OWNER sees both stores of A; MANAGER and STAFF are limited to A1 by `store_ids`. */
export const PEOPLE = {
  owner: { id: id(3), email: "owner@chatime.test" }, manager: { id: id(8), email: "manager@chatime.test" }, staff: { id: id(4), email: "staff@chatime.test" },
} as const;

/** Call after the seed (or after another fixture that seeds): gives A its second store and narrows the two members. */
export async function splitStores(db: TestDb): Promise<void> {
  await db.owner.query("UPDATE stores SET merchant_id = $1, version = version + 1 WHERE id = $2", [A.merchant, A.a2]);
  await db.owner.query("UPDATE merchant_members SET store_ids = ARRAY[$1]::uuid[] WHERE merchant_id = $2 AND user_id = ANY($3::uuid[])",
    [A.a1, A.merchant, [PEOPLE.manager.id, PEOPLE.staff.id]]);
}

export async function seededTwoStores(db: TestDb): Promise<void> {
  await seedProfile(db.owner, "dev");
  await splitStores(db);
}

/** The actor exactly as a signed-in request gets it (roles from the database, not written by the test). */
export const actorOf = async (db: TestDb, userId: string): Promise<MerchantActor> => (await loadMerchantAccess(db.poolAs("app_rw"), userId)).actor;

export interface Signed { readonly cookie: string; readonly csrf: string }
export interface RtApi {
  readonly app: ReturnType<typeof buildApp>;
  signIn(email: string): Promise<Signed>;
  get(who: Signed | null, path: string): Promise<Response>;
  send(who: Signed | null, method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<Response>;
}

/** The API over HTTP with mock payments; `extra` adds what a track needs (`pos`, courier parts) to buildServices. */
export function rtApi(db: TestDb, extra: Partial<Parameters<typeof buildServices>[0]> = {}): RtApi {
  const codes: string[] = [];
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async (m) => { codes.push(m.code); } },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci", ...extra,
  });
  const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  const json = (method: string, body: unknown, headers: Record<string, string> = {}) =>
    ({ method, headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return {
    app,
    async signIn(email) {
      const start = await app.request("/v1/auth/otp/start", json("POST", { email, purpose: "SIGN_IN" }));
      const { challenge_id } = (await start.json()) as { challenge_id: string };
      const res = await app.request("/v1/auth/otp/verify", json("POST", { challenge_id, code: codes.at(-1) }));
      const jar = Object.fromEntries(res.headers.getSetCookie().map((c) => { const [pair = ""] = c.split(";"); const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
      const csrf = jar["__Host-maple_csrf"] ?? "";
      return { cookie: `__Host-maple_session=${jar["__Host-maple_session"] ?? ""}; __Host-maple_csrf=${csrf}`, csrf };
    },
    get: (who, path) => Promise.resolve(app.request(path, { headers: who ? { cookie: who.cookie } : {} })),
    send: (who, method, path, body) => Promise.resolve(app.request(path, json(method, body, who ? { cookie: who.cookie, "X-CSRF-Token": who.csrf } : {}))),
  };
}
