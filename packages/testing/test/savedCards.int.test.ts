// Saving a card for paying from a chat, over HTTP (04 §9, 07 §8.4): only after a fresh sign-in, only what the payment
// company confirmed, only the owner's, with proof of consent and an email; removing works at once.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { closeCardSetup, detachRemovedCard, eraseAccounts, exportAccount, forgetCardCustomer, sendCardNotice } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { drain, harness, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
const pepper = new Uint8Array(32).fill(7);
const codes: string[] = [];
const mails: { template: string; vars: Record<string, string> }[] = [];
interface Session { cookie: string; csrf: string }
interface Card { card_id: string; last4: string; chat_allowed: boolean; state: string }
interface Cards { cards: Card[]; chat_payment_available: boolean }
let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const handlers = h.handlers as Record<string, unknown>;
  handlers["card.close_setup"] = (row: never) => closeCardSetup(h.sys, row);
  handlers["card.detach"] = (row: never) => detachRemovedCard(h.sys, row);
  handlers["card.forget_customer"] = (row: never) => forgetCardCustomer(h.sys, row);
  handlers["account.card_notice"] = (row: never) => sendCardNotice({
    ...h.sys, tokenPepper: pepper, webOrigin: ORIGIN, sender: { supports: () => true, send: async () => ({ providerRef: "x" }) } as never,
    render: (_who, template, _locale, _channel, vars) => { mails.push({ template, vars }); return { subject: "s", body: "b" }; },
  }, row);
  app = buildApp({ config: loadConfig({}), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
    pool: db.poolAs("app_rw"), pepper, geocoder: { geocode: async () => null } as never, clock: h.clock, testCard: h.mock,
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } }, payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
  }) });
});
afterAll(async () => { await db.dispose(); });

function send(method: string, path: string, s: Session | null, body?: unknown) {
  return app.request(path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) },
  });
}
async function signIn(email: string): Promise<Session> {
  h.clock.advance(61_000);
  const { challenge_id } = (await (await send("POST", "/v1/auth/otp/start", null, { email })).json()) as { challenge_id: string };
  const res = await send("POST", "/v1/auth/otp/verify", null, { challenge_id, code: codes.at(-1), surface: "CUSTOMER" });
  expect(res.status).toBe(204);
  const c = Object.fromEntries(res.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const cards = async (res: Response): Promise<Cards> => { expect(res.status, await res.clone().text()).toBe(200); return (await res.json()) as Cards; };
const list = async (s: Session) => cards(await send("GET", "/v1/me/cards", s));
async function begin(s: Session, card: "works" | "declines" | "bank_check" = "works"): Promise<string> {
  const res = await send("POST", "/v1/me/cards/setup", s);
  expect(res.status, await res.clone().text()).toBe(200);
  const setup = (await res.json()) as { setup_id: string; client_secret: string };
  expect((await send("POST", "/v1/dev/mock-payments/card", s, { client_secret: setup.client_secret, card })).status).toBe(200);
  return setup.setup_id;
}
const finish = (s: Session, setup_id: string, allow_chat = false) => send("POST", "/v1/me/cards", s, { setup_id, allow_chat, locale: "en-CA" });
const consents = async () => (await db.owner.query("SELECT granted FROM consent_records WHERE purpose = 'SAVED_PAYMENT_IN_CHAT' ORDER BY id")).rows.map((r) => r.granted);

describe("saved cards (04 §9)", () => {
  it("needs a personal session", async () => {
    for (const [m, p] of [["GET", "/v1/me/cards"], ["POST", "/v1/me/cards/setup"], ["DELETE", `/v1/me/cards/${crypto.randomUUID()}`]] as const) expect((await send(m, p, null)).status, p).toBe(401);
  });

  it("saves only what the payment company confirmed, not allowed in chats until ticked, and says so by email", async () => {
    const alice = await signIn("alice@test.maple");
    const open = (await (await send("POST", "/v1/me/cards/setup", alice)).json()) as { setup_id: string };
    expect(await code(await finish(alice, open.setup_id))).toBe("INVALID_TRANSITION"); // the browser says done, the bank doesn't
    const after = await cards(await finish(alice, await begin(alice)));
    expect(after).toMatchObject({ chat_payment_available: true, cards: [{ last4: "4242", chat_allowed: false, state: "READY" }] });
    expect(JSON.stringify(after)).not.toMatch(/pm_mock|cus_mock|fp_/);
    await drain(h);
    expect(mails.at(-1)).toMatchObject({ template: "account.card_added", vars: { last4: "4242", cards_url: `${ORIGIN}/account/payment-methods` } });
    expect(await consents()).toEqual([]);
  });

  it("allowing chats records proof, emails, and needs a sign-in from the last 10 minutes; stopping never does", async () => {
    const alice = await signIn("alice@test.maple");
    const id = (await list(alice)).cards[0]?.card_id ?? "";
    const set = (allowed: boolean) => send("PUT", `/v1/me/cards/${id}/chat`, alice, { allowed, locale: "en-CA" });
    expect((await cards(await set(true))).cards[0]?.chat_allowed).toBe(true);
    await set(true); // no second record
    h.clock.advance(11 * 60_000);
    expect((await cards(await set(false))).cards[0]?.chat_allowed).toBe(false);
    expect(await code(await set(true))).toBe("STEP_UP_REQUIRED");
    expect(await code(await send("POST", "/v1/me/cards/setup", alice))).toBe("STEP_UP_REQUIRED");
    expect(await consents()).toEqual([true, false]);
    await drain(h);
    expect(mails.at(-1)?.template).toBe("account.card_chat_on");
  });

  it("another person can't see, finish, allow or remove it", async () => {
    const alice = await signIn("alice@test.maple");
    const setup = await begin(alice, "declines");
    const bob = await signIn("bob@test.maple");
    expect((await list(bob)).cards).toEqual([]);
    expect((await finish(bob, setup)).status).toBe(404); // no card customer of their own yet
    await cards(await finish(bob, await begin(bob, "bank_check")));
    expect((await finish(bob, setup)).status).toBe(404); // and with one
    const id = (await list(alice)).cards[0]?.card_id;
    expect((await send("PUT", `/v1/me/cards/${id}/chat`, bob, { allowed: true, locale: "en-CA" })).status).toBe(404);
    expect((await send("DELETE", `/v1/me/cards/${id}`, bob)).status).toBe(404);
  });

  it("typing the same card again keeps one card, its answer about chats, and restarts the 30 days", async () => {
    let alice = await signIn("alice@test.maple");
    const first = (await list(alice)).cards.find((c) => c.last4 === "4242");
    await send("PUT", `/v1/me/cards/${first?.card_id}/chat`, alice, { allowed: true, locale: "en-CA" });
    h.clock.advance(31 * 86_400_000);
    alice = await signIn("alice@test.maple");
    expect((await list(alice)).cards[0]?.state).toBe("CHECK_DUE");
    const setup = await begin(alice);
    const again = await cards(await finish(alice, setup));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: true, state: "READY" })]);
    expect((await cards(await finish(alice, setup))).cards).toHaveLength(1); // sent twice
    await drain(h);
    expect(Object.values(h.mock.store.read().savedCards ?? {}).filter((c) => c.last4 === "4242" && c.customerId !== null)).toHaveLength(1);
  });

  it("words changed since they agreed: typed again without the box, the card no longer pays from chats", async () => {
    const alice = await signIn("alice@test.maple");
    await db.owner.query("UPDATE payment_methods_saved SET chat_text_version = '2025-01' WHERE chat_allowed_at IS NOT NULL AND last4 = '4242'");
    const again = await cards(await finish(alice, await begin(alice)));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: false })]);
    expect((await consents()).at(-1)).toBe(false);
  });

  it("a known card typed again with the box newly ticked sends the email too", async () => {
    const owner = await signIn("staff@chatime.test");
    await cards(await finish(owner, await begin(owner)));
    await drain(h);
    mails.length = 0;
    const again = await cards(await finish(owner, await begin(owner), true));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: true })]);
    await drain(h);
    expect(mails.map((m) => m.template)).toEqual(["account.card_chat_on"]);
  });

  it("the card form stops working after 15 minutes", async () => {
    const owner = await signIn("staff@chatime.test");
    const open = (await (await send("POST", "/v1/me/cards/setup", owner)).json()) as { setup_id: string; client_secret: string };
    h.clock.advance(15 * 60_000);
    await drain(h);
    expect((await h.mock.retrieveCardSetup(open.setup_id)).status).toBe("CANCELED");
    expect((await send("POST", "/v1/dev/mock-payments/card", owner, { client_secret: open.client_secret, card: "works" })).status).not.toBe(200);
  });

  it("removing works at once, also at the payment company, and an old setup can't bring it back", async () => {
    const alice = await signIn("alice@test.maple");
    const setup = await begin(alice, "bank_check");
    const id = (await cards(await finish(alice, setup, true))).cards.find((c) => c.last4 === "3220")?.card_id;
    expect((await cards(await send("DELETE", `/v1/me/cards/${id}`, alice))).cards.map((c) => c.last4)).not.toContain("3220");
    expect((await consents()).at(-1)).toBe(false);
    const row = (await db.owner.query("SELECT brand, last4, fingerprint, chat_allowed_at FROM payment_methods_saved WHERE id = $1", [id])).rows[0];
    expect(row).toEqual({ brand: null, last4: null, fingerprint: null, chat_allowed_at: null });
    await drain(h);
    expect((await cards(await finish(alice, setup, true))).cards.map((c) => c.last4)).not.toContain("3220");
    expect((await send("DELETE", `/v1/me/cards/${id}`, alice)).status).toBe(404);
  });

  it("is refused while no assistant may use saved cards, and after ten tries in a day", async () => {
    const owner = await signIn("manager@chatime.test");
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'mcp.saved_method_pay'");
    try {
      expect((await list(owner)).chat_payment_available).toBe(false);
      expect(await code(await send("POST", "/v1/me/cards/setup", owner))).toBe("CHANNEL_PAUSED");
    } finally {
      await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'mcp.saved_method_pay'");
    }
    for (let i = 0; i < 10; i++) expect((await send("POST", "/v1/me/cards/setup", owner)).status).toBe(200);
    expect(await code(await send("POST", "/v1/me/cards/setup", owner))).toBe("RATE_LIMITED");
  });

  it("is in the copy of someone's data without any payment id, and goes with the account (PRIV-005)", async () => {
    const { rows: [bob] } = await db.owner.query("SELECT id FROM users WHERE email = 'bob@test.maple'");
    const copy = await exportAccount(h.deps, bob.id, h.clock.now());
    expect(copy["saved_cards"]).toEqual([expect.objectContaining({ brand: "visa", last4: "3220" })]);
    expect(JSON.stringify(copy)).not.toMatch(/pm_mock|cus_mock/);
    await db.owner.query("INSERT INTO data_subject_requests (id, user_id, kind, due_at, created_at) VALUES (gen_random_uuid(), $1, 'DELETION', $2, $2)", [bob.id, h.clock.now()]);
    h.clock.advance(8 * 86_400_000); // a quiet week first
    await eraseAccounts(h.sys);
    h.clock.advance(61 * 60_000);
    expect(await eraseAccounts(h.sys)).toMatchObject({ changed: 1, failed: 0 });
    await drain(h);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM payment_methods_saved WHERE user_id = $1 AND removed_at IS NULL", [bob.id])).rows[0].n).toBe(0);
    expect(Object.values(h.mock.store.read().savedCards ?? {}).filter((c) => c.last4 === "3220" && c.customerId !== null)).toEqual([]);
  });
});
