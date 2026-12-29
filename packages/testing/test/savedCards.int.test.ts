// Saving a card for paying from a chat, over HTTP (04 §9, 07 §8.4): only after a fresh sign-in, only what the payment
// company confirmed, only the owner's, with proof of consent and an email; removing works at once.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { detachRemovedCard, tidyCards, eraseAccounts, exportAccount, forgetCardCustomer, sendCardNotice } from "@maple/core";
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
  handlers["card.tidy"] = (row: never) => tidyCards(h.sys, row);
  handlers["card.detach"] = (row: never) => detachRemovedCard(h.sys, row);
  handlers["card.forget_customer"] = (row: never) => forgetCardCustomer(h.sys, row);
  handlers["account.card_notice"] = (row: never) => sendCardNotice({
    ...h.sys, tokenPepper: pepper, webOrigin: ORIGIN, sender: { supports: () => true, send: async () => ({ providerRef: "x" }) } as never,
    render: (_who, template, _locale, _channel, vars) => { mails.push({ template, vars }); return { subject: "s", body: "b" }; },
  }, row);
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
    pool: db.poolAs("app_rw"), pepper, geocoder: { geocode: async () => null } as never, clock: h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } }, payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
  }) });
});
afterAll(async () => { await db.dispose(); });

function send(method: string, path: string, s: Session | null, body?: unknown, key: string = crypto.randomUUID()) {
  return app.request(path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": key, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) },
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
/** What the payment company's form gives the page for one of the mock's cards. */
type TestCard = "works" | "declines" | "bank_check" | "refused" | "check_now";
const save = (s: Session | null, card: TestCard = "works", allow_chat = false, key?: string) => send("POST", "/v1/me/cards", s, { card_token: `ctoken_mock_${card}`, allow_chat, locale: "en-CA" }, key);
const reason = async (res: Response) => ((await res.json()) as { error: { details?: { reason?: string } } }).error.details?.reason;
const consents = async () => (await db.owner.query("SELECT granted FROM consent_records WHERE purpose = 'SAVED_PAYMENT_IN_CHAT' ORDER BY id")).rows.map((r) => r.granted);

describe("saved cards (04 §9)", () => {
  it("needs a personal session", async () => {
    for (const [m, p] of [["GET", "/v1/me/cards"], ["POST", "/v1/me/cards/form"], ["DELETE", `/v1/me/cards/${crypto.randomUUID()}`]] as const) expect((await send(m, p, null)).status, p).toBe(401);
    expect((await save(null)).status).toBe(401);
  });

  it("saves only a card the bank accepted, not allowed in chats until ticked, and says so by email", async () => {
    const alice = await signIn("alice@test.maple");
    expect(await reason(await save(alice, "refused"))).toBe("CARD_REFUSED");
    expect(await reason(await save(alice, "check_now"))).toBe("CARD_NEEDS_BANK"); // nobody could confirm it from a chat
    expect((await list(alice)).cards).toEqual([]);
    const after = await cards(await save(alice));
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
    expect(await code(await send("POST", "/v1/me/cards/form", alice))).toBe("STEP_UP_REQUIRED");
    expect(await code(await save(alice))).toBe("STEP_UP_REQUIRED");
    expect(await consents()).toEqual([true, false]);
    await drain(h);
    expect(mails.at(-1)?.template).toBe("account.card_chat_on");
  });

  it("the form's answer holds nothing a card could be tried with", async () => {
    const res = await send("POST", "/v1/me/cards/form", await signIn("alice@test.maple"));
    expect(await res.json()).toEqual({ provider: "mock", publishable_key: null });
  });

  it("another person can't see, allow or remove it", async () => {
    const alice = await signIn("alice@test.maple");
    const bob = await signIn("bob@test.maple");
    expect((await list(bob)).cards).toEqual([]);
    await cards(await save(bob, "bank_check"));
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
    const key = crypto.randomUUID();
    const again = await cards(await save(alice, "works", false, key));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: true, state: "READY" })]);
    expect((await cards(await save(alice, "works", false, key))).cards).toHaveLength(1); // sent twice
    await drain(h);
    expect(Object.values(h.mock.store.read().savedCards ?? {}).filter((c) => c.last4 === "4242" && c.customerId !== null)).toHaveLength(1);
  });

  it("words changed since they agreed: typed again without the box, the card no longer pays from chats", async () => {
    const alice = await signIn("alice@test.maple");
    await db.owner.query("UPDATE payment_methods_saved SET chat_text_version = '2025-01' WHERE chat_allowed_at IS NOT NULL AND last4 = '4242'");
    const again = await cards(await save(alice));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: false })]);
    expect((await consents()).at(-1)).toBe(false);
  });

  it("a known card typed again with the box newly ticked sends the email too", async () => {
    const owner = await signIn("staff@chatime.test");
    await cards(await save(owner));
    await drain(h);
    mails.length = 0;
    const again = await cards(await save(owner, "works", true));
    expect(again.cards).toEqual([expect.objectContaining({ last4: "4242", chat_allowed: true })]);
    await drain(h);
    expect(mails.map((m) => m.template)).toEqual(["account.card_chat_on"]);
  });

  it("a card the bank accepted but we could not keep is forgotten at the payment company too; the kept ones stay", async () => {
    const owner = await signIn("staff@chatime.test");
    const { rows: [who] } = await db.owner.query("SELECT u.id, c.provider_customer_id AS customer FROM users u JOIN payment_customers c ON c.user_id = u.id WHERE u.email = 'staff@chatime.test'");
    // Four other cards already, five with their own: the next one is one too many.
    await db.owner.query(`INSERT INTO payment_methods_saved (id, user_id, provider, livemode, provider_customer_id, provider_method_id, brand, last4, exp_month, exp_year, fingerprint, created_at, checked_at)
      SELECT gen_random_uuid(), $1, 'mock', false, $2, 'pm_other_' || n, 'visa', '100' || n, 12, 2030, 'other_' || n, $3, $3 FROM generate_series(1, 4) n`, [who.id, who.customer, h.clock.now()]);
    const mine = () => Object.values(h.mock.store.read().savedCards ?? {}).filter((c) => c.customerId === who.customer).map((c) => c.last4).sort();
    expect(await reason(await save(owner, "declines"))).toBe("TOO_MANY_CARDS");
    expect(mine()).toContain("0341"); // the provider has it already
    h.clock.advance(11 * 60_000);
    await drain(h);
    expect(mine()).toEqual(["4242"]);
    expect((await list(await signIn("staff@chatime.test"))).cards).toHaveLength(5);
  });

  it("removing works at once, also at the payment company, and the same request can't bring it back", async () => {
    const alice = await signIn("alice@test.maple");
    const key = crypto.randomUUID();
    const id = (await cards(await save(alice, "bank_check", true, key))).cards.find((c) => c.last4 === "3220")?.card_id;
    expect((await cards(await send("DELETE", `/v1/me/cards/${id}`, alice))).cards.map((c) => c.last4)).not.toContain("3220");
    expect((await consents()).at(-1)).toBe(false);
    const row = (await db.owner.query("SELECT brand, last4, fingerprint, chat_allowed_at FROM payment_methods_saved WHERE id = $1", [id])).rows[0];
    expect(row).toEqual({ brand: null, last4: null, fingerprint: null, chat_allowed_at: null });
    await drain(h);
    expect((await cards(await save(alice, "bank_check", true, key))).cards.map((c) => c.last4)).not.toContain("3220");
    expect((await send("DELETE", `/v1/me/cards/${id}`, alice)).status).toBe(404);
  });

  it("is refused while no assistant may use saved cards, and after ten tries in a day", async () => {
    const owner = await signIn("manager@chatime.test");
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'mcp.saved_method_pay'");
    try {
      expect((await list(owner)).chat_payment_available).toBe(false);
      expect(await code(await send("POST", "/v1/me/cards/form", owner))).toBe("CHANNEL_PAUSED");
      expect(await code(await save(owner))).toBe("CHANNEL_PAUSED");
    } finally {
      await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'mcp.saved_method_pay'");
    }
    for (let i = 0; i < 10; i++) expect(await reason(await save(owner, "refused"))).toBe("CARD_REFUSED"); // refused ones count too
    expect(await code(await save(owner))).toBe("RATE_LIMITED");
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
