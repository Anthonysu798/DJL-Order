// Connecting ChatGPT or Claude to an account (06 §11): the token's `sub` has to lead back to the very person who pressed Connect.
import { AccountLinkError, type AccountLinker, type SignedInPerson } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { resolveLinkedUser } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { harness, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const told: { attempt: string; person: SignedInPerson }[] = [];
let code = "";
let db: TestDb;
let h: Harness;
const linker: AccountLinker = { complete: async (attempt, person) => {
  if (attempt === "ext_auth_old") throw new AccountLinkError("EXPIRED");
  if (attempt === "ext_auth_down") throw new AccountLinkError("UNAVAILABLE");
  told.push({ attempt, person });
  return "https://auth.maple.test/oauth2/continue";
} };
const appWith = (accountLinker: AccountLinker | null) => buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
  pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: { geocode: async () => null } as never, clock: h.clock, sender: { sendSignInCode: async (m) => { code = m.code; } },
  payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci", accountLinker }) });
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); h = harness(db); });
afterAll(async () => { await db.dispose(); });

type App = ReturnType<typeof appWith>;
const post = (app: App, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...headers } });
async function signIn(app: App, email: string): Promise<Record<string, string>> {
  const { challenge_id } = (await (await post(app, "/v1/auth/otp/start", { email, purpose: "SIGN_IN" })).json()) as { challenge_id: string };
  const cookies = (await post(app, "/v1/auth/otp/verify", { challenge_id, code, surface: "CUSTOMER" })).headers.getSetCookie().map((c) => c.split(";")[0] ?? "");
  return { cookie: cookies.join("; "), "X-CSRF-Token": cookies.find((c) => c.includes("csrf"))?.split("=")[1] ?? "" };
}
const connect = (app: App, who: Record<string, string>, attempt = "ext_auth_01HXYZ") => post(app, "/v1/me/connect", { external_auth_id: attempt }, who);

describe("POST /v1/me/connect", () => {
  it("hands over the signed-in person, and the token's subject finds the same account", async () => {
    const app = appWith(linker);
    const res = await connect(app, await signIn(app, "alice@test.maple"));
    expect(await res.json()).toEqual({ redirect_url: "https://auth.maple.test/oauth2/continue" });
    expect(told).toMatchObject([{ attempt: "ext_auth_01HXYZ", person: { email: "alice@test.maple", firstName: "Alice" } }]);
    const alice = (await db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = 'alice@test.maple'")).rows[0]?.id;
    expect((await resolveLinkedUser({ pool: db.poolAs("app_rw"), clock: h.clock }, told[0]?.person.subject ?? ""))?.userId).toBe(alice);
  });

  it("RT-213: needs a person, their own page's token and a real attempt id", async () => {
    const app = appWith(linker);
    expect((await connect(app, {})).status).toBe(401);
    const alice = await signIn(app, "alice@test.maple");
    expect((await connect(app, { cookie: alice["cookie"] ?? "" })).status).toBe(403); // no CSRF token: somebody else's page
    for (const bad of ["x", "a b c d e f g h", "../../admin", "https://evil.example"]) expect((await connect(app, alice, bad)).status, bad).toBe(400);
  });

  it("RT-213: an old sign-in is not enough, the connection would outlive it", async () => {
    const app = appWith(linker);
    const alice = await signIn(app, "alice@test.maple");
    const before = told.length;
    h.clock.advance(11 * 60_000);
    expect(await (await connect(app, alice)).json()).toMatchObject({ error: { code: "STEP_UP_REQUIRED" } });
    expect(told).toHaveLength(before);
  });

  it("says when the attempt is over, when the service is away, and that it isn't offered without one", async () => {
    const app = appWith(linker);
    const bob = await signIn(app, "bob@test.maple");
    expect(await (await connect(app, bob, "ext_auth_old")).json()).toMatchObject({ error: { code: "INVALID_TRANSITION", details: { reason: "EXPIRED" } } });
    expect(await (await connect(app, bob, "ext_auth_down")).json()).toMatchObject({ error: { code: "PROVIDER_UNAVAILABLE" } });
    const without = appWith(null);
    expect((await connect(without, await signIn(without, "bob@test.maple"))).status).toBe(404);
  });
});
