// Paying from a chat with a saved card, through the MCP server and the worker (06 §5.9b, 04 §9). The person taps a button
// on our card; every other way in, and every way the payment can go wrong, must end with no order and nothing held.
import { chargeSavedCard, confirmSavedPayment, createCheckout, dispatchOnce, saveCard, payCheckout, processPaymentEvent, removeSavedCard, settleSavedCharges, setCardChat, voidPayment, type OutboxHandlers, type SavedChargeDeps } from "@maple/core";
import { PaymentsProviderError } from "@maple/adapters";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ALICE, BOB, BOBA, call, connected, createWorld, errorCode, MILK_TEA, type Structured, type World } from "./mcpFixture.ts";

/** A value the story says must be there. */
function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("expected a value");
  return value;
}
type Client = Awaited<ReturnType<typeof connected>>;
interface Offer { payment_method_ref: string; last4: string; amount_cents: number; confirm_nonce: string; expires_at: string }
const SCOPE = "orders:read orders:write addresses:read payments:use_saved";
const CLAUDE = { sub: ALICE, scope: SCOPE, userAgent: "Claude-User/1.0" };
let w: World;
let sys: SavedChargeDeps;
let alice: Client;
let aliceId: string;
/** What the payment company does next, in order; then it works normally again. */
let faults: Array<"lost" | "done_but_lost" | "key_refused"> = [];
let charges = 0;

beforeAll(async () => {
  w = await createWorld();
  const payments = new Proxy(w.mock, { get(target, name) {
    const value = Reflect.get(target, name, target) as unknown;
    if (name !== "chargeSavedCard") return typeof value === "function" ? value.bind(target) : value;
    return async (...args: Parameters<typeof target.chargeSavedCard>) => {
      charges++;
      const fault = faults.shift();
      if (fault === "lost") throw new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout");
      if (fault === "key_refused") throw new PaymentsProviderError("AUTH", "no");
      const result = await target.chargeSavedCard(...args);
      if (fault === "done_but_lost") throw new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout");
      return result;
    };
  } });
  sys = { ...w.sys, payments, env: "ci" };
  await w.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'saved_pay.chatgpt'"); // as in production until OpenAI confirms
  alice = await connected(w, CLAUDE);
  const { rows } = await w.db.owner.query("SELECT id, email FROM users WHERE auth_subject = $1", [ALICE]);
  aliceId = rows[0].id;
  await w.db.owner.query("UPDATE users SET email_hash = $2, version = version + 1 WHERE id = $1", [aliceId, w.commerce.emailHash(rows[0].email)]); // as signing in does
});
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => { // a new day: limits count per 24 hours, and Boba Lab is open
  w.clock.advance(86_400_000);
  await w.db.owner.query("DELETE FROM rate_limit_windows"); // counted on the database's own clock
  await w.db.owner.query("UPDATE carts SET status = 'ABANDONED' WHERE status = 'OPEN'"); // an open cart would be picked up again
  faults = [];
  charges = 0;
  for (const c of (await w.db.owner.query("SELECT id FROM payment_methods_saved WHERE user_id = $1 AND removed_at IS NULL", [aliceId])).rows) await removeSavedCard(w.commerce, aliceId, c.id);
});

const owner = () => ({ userId: aliceId, recentAuthAt: w.clock.now() });
async function keepCard(kind: "works" | "declines" | "bank_check" = "works", allow = true): Promise<string> {
  const { cards } = await saveCard(w.commerce, owner(), { card_token: `ctoken_mock_${kind}`, allow_chat: allow, locale: "en-CA" }, crypto.randomUUID());
  return need(cards[0]).card_id;
}
async function worker(): Promise<void> {
  const handlers: OutboxHandlers = {
    "payment.saved_charge": (row) => chargeSavedCard(sys, row), "payment.void": (row) => voidPayment(sys, row), "webhook.process": (row) => processPaymentEvent(sys, row),
  };
  for (let i = 0; i < 10; i++) if ((await dispatchOnce({ pool: sys.pool, now: w.clock.now(), logger: memoryLogger(), handlers })).claimed === 0) return;
}
async function total(client: Client = alice, quantity = 2, people = 1) {
  const made = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
  const cart_id = made.data.cart_id as string;
  const cart = await call(client, "update_cart", { cart_id, expected_revision: made.data.revision, operations: Array.from({ length: people }, (_, i) => ({ op: "add", item_key: "classic_milk_tea", quantity, options: MILK_TEA, for_person: `Person ${i + 1}` })) });
  expect(cart.isError, JSON.stringify(cart.data)).toBe(false);
  const quote = await call(client, "quote_order", { cart_id, expected_revision: cart.data.revision, fulfillment: "PICKUP" });
  expect(quote.isError, JSON.stringify(quote.data)).toBe(false);
  const offer = quote.meta["maple/saved_pay"] as Offer | undefined;
  const args = { cart_id, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash, payment_method_ref: offer?.payment_method_ref ?? crypto.randomUUID() } as Structured;
  return { cart_id, quote, offer, args, tap: { ...args, confirm_nonce: offer?.confirm_nonce } as Structured };
}
const pay = (args: Structured, client: Client = alice) => call(client, "pay_with_saved_method", args);
const holds = (cartId: string) => {
  const checkouts = w.db.owner.query("SELECT id FROM checkouts WHERE cart_id = $1", [cartId]);
  return checkouts.then(({ rows }) => Object.values(w.mock.store.read().intents).filter((i) => i.metadata["checkout_id"] === rows[0]?.id && i.status === "requires_capture").length);
};
const orders = async (cartId: string) => (await w.db.owner.query("SELECT o.id, o.payment_status, o.total_cents::int AS total FROM orders o JOIN checkouts c ON c.id = o.checkout_id WHERE c.cart_id = $1", [cartId])).rows;

describe("paying from a chat with a saved card", () => {
  it("one tap: total → order at the restaurant, held not charged, and the email goes to the person's own address", async () => {
    await keepCard();
    const t = await total();
    expect(t.offer).toMatchObject({ last4: "4242", amount_cents: t.quote.data.total_cents });
    expect(JSON.stringify(t.quote.data)).not.toContain(need(t.offer).confirm_nonce); // the model never sees the code
    expect(await pay(t.tap)).toMatchObject({ isError: false, data: { state: "SENDING", charged: "NOT_CHARGED" } });
    await worker();
    const done = await pay(t.tap);
    expect(done.data).toMatchObject({ state: "PLACED", charged: "AUTHORIZED_HOLD", total_cents: need(t.offer).amount_cents, order: { short_code: expect.any(String) } });
    expect(await orders(t.cart_id)).toEqual([expect.objectContaining({ payment_status: "AUTHORIZED", total: need(t.offer).amount_cents })]);
    expect(await holds(t.cart_id)).toBe(1);
    const { rows } = await w.db.owner.query(`SELECT c.contact_email_hash = u.email_hash AS own, a.status, (SELECT count(*)::int FROM outbox o WHERE o.topic = 'notify.send' AND o.aggregate_id = ord.id) AS mails
      FROM checkouts c JOIN users u ON u.id = c.user_id JOIN saved_payment_attempts a ON a.checkout_id = c.id JOIN orders ord ON ord.checkout_id = c.id WHERE c.cart_id = $1`, [t.cart_id]);
    expect(rows).toEqual([{ own: true, status: "AUTHORIZED", mails: 1 }]);
  });

  it("EC-243: a food-safety stop between the tap and the charge: no order, nothing held, and the chat says not charged", async () => {
    await keepCard();
    const t = await total();
    expect(await pay(t.tap)).toMatchObject({ data: { state: "SENDING" } });
    await w.db.owner.query("INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at) SELECT gen_random_uuid(), id, 'STAFF', $2, 'Two people got sick.', now(), now() FROM stores WHERE slug = $1", [BOBA, "00000000-0000-7000-8000-000000000005"]);
    try {
      await worker();
      expect(charges).toBe(1); // it was on its way already; the hold is released
      expect((await pay(t.tap)).data).toMatchObject({ state: "PAY_ON_PAGE", charged: "NOT_CHARGED", reason: "NOT_SENT" });
      expect(await orders(t.cart_id)).toEqual([]);
      expect(await holds(t.cart_id)).toBe(0);
      expect((await w.db.owner.query("SELECT c.status, k.status AS cart FROM checkouts c JOIN carts k ON k.id = c.cart_id WHERE k.id = $1", [t.cart_id])).rows).toEqual([{ status: "ABANDONED", cart: "OPEN" }]);
    } finally { await w.db.owner.query("DELETE FROM safety_incidents"); }
  });

  it("AT-102 / EC-181: called without the tap, nothing is paid", async () => {
    await keepCard();
    const t = await total();
    for (const args of [t.args, { ...t.args, confirm_nonce: "A".repeat(43) }]) expect(errorCode(await pay(args))).toBe("CONFIRMATION_REQUIRED");
    const terminal = await connected(w, { ...CLAUDE, userAgent: "claude-code/2.1" });
    expect((await total(terminal)).offer).toBeUndefined();
    expect(errorCode(await pay(t.tap, terminal))).toBe("CONFIRMATION_REQUIRED");
    await worker();
    expect(charges).toBe(0);
  });

  it("the tool is marked for our card only", async () => {
    const tool = (await alice.listTools()).tools.find((x) => x.name === "pay_with_saved_method");
    expect(tool).toMatchObject({ annotations: { destructiveHint: true, openWorldHint: true }, _meta: { ui: { visibility: ["app"] } } });
  });

  it("no button without a card, without the box ticked, without the permission, or with the switch off", async () => {
    expect((await total()).offer).toBeUndefined();
    await keepCard("works", false);
    expect((await total()).offer).toBeUndefined();
    await keepCard();
    const narrow = await connected(w, { ...CLAUDE, scope: "orders:read orders:write" });
    const t = await total(narrow);
    expect(t.offer).toBeUndefined();
    await expect(pay({ ...t.args, confirm_nonce: "A".repeat(43) }, narrow)).rejects.toThrow(/payments:use_saved/); // refused before the tool runs
    const chatgpt = await connected(w, { ...CLAUDE, userAgent: "openai-mcp/1.0" });
    expect((await total(chatgpt)).offer).toBeUndefined(); // its own switch is off
  });

  it("another app that calls itself Claude gets no button and can't use a code", async () => {
    await keepCard();
    const t = await total();
    const known = w.services;
    const unlisted: string[] = [];
    w.services = () => ({ ...known(), savedPayClients: { CLAUDE: new Set(["the-real-claude"]), CHATGPT: new Set() }, onUnlistedApp: (app, id) => { unlisted.push(`${app} ${id}`); } });
    const fake = await connected(w, CLAUDE);
    w.services = known;
    expect((await total(fake)).offer).toBeUndefined();
    expect(errorCode(await pay(t.tap, fake))).toBe("CONFIRMATION_REQUIRED");
    expect(unlisted[0]).toBe("CLAUDE test-client"); // so its id can be found and, if it is the real one, added
  });

  it("double tap and repeats: one charge, one order", async () => {
    await keepCard();
    const t = await total();
    const both = await Promise.all([pay(t.tap), pay(t.tap), pay(t.tap)]);
    expect(both.map((r) => r.data.state)).toEqual(["SENDING", "SENDING", "SENDING"]);
    await worker();
    await pay(t.tap);
    await worker();
    expect([charges, (await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([1, 1, 1]);
  });

  it("a second tap that arrives while the first is being written down reads how it goes, and is no error", async () => {
    await keepCard();
    const t = await total();
    const offer = need(t.offer);
    const tap = { userId: aliceId, app: "CLAUDE" as const, cartId: t.cart_id, quoteId: String(t.args["quote_id"]), quoteHash: String(t.args["quote_hash"]), cardId: offer.payment_method_ref, code: offer.confirm_nonce };
    let connects = 0;
    // The second tap has read "not used yet"; before its next look at the database the first one goes through.
    const pool = new Proxy(w.commerce.pool, { get(target, name) {
      const value = Reflect.get(target, name, target) as unknown;
      if (name !== "connect") return typeof value === "function" ? value.bind(target) : value;
      return async () => { if (++connects === 2) expect((await confirmSavedPayment(w.commerce, tap)).state).toBe("SENDING"); return target.connect(); };
    } });
    expect((await confirmSavedPayment({ ...w.commerce, pool }, tap)).state).toBe("SENDING");
    await worker();
    expect([charges, (await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([1, 1, 1]);
  });

  it("a code from another person, cart, card or price is refused", async () => {
    await keepCard();
    const t = await total();
    const other = await total();
    const bob = await connected(w, { ...CLAUDE, sub: BOB });
    expect(errorCode(await pay(t.tap, bob))).toBe("CONFIRMATION_REQUIRED");
    expect(errorCode(await pay({ ...other.args, confirm_nonce: need(t.offer).confirm_nonce }))).toBe("CONFIRMATION_REQUIRED");
    expect(errorCode(await pay({ ...t.tap, payment_method_ref: crypto.randomUUID() }))).toBe("CONFIRMATION_REQUIRED");
    expect(errorCode(await pay({ ...t.tap, quote_hash: "0".repeat(64) }))).toBe("QUOTE_MISMATCH");
    await worker();
    expect(charges).toBe(0);
  });

  it("cart changed, price expired, sold out or restaurant paused between the total and the tap: nothing is paid", async () => {
    await keepCard();
    const changed = await total();
    const cart = await call(alice, "get_cart", { cart_id: changed.cart_id });
    await call(alice, "update_cart", { cart_id: changed.cart_id, expected_revision: cart.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }] });
    expect(errorCode(await pay(changed.tap))).toBe("QUOTE_MISMATCH");
    const paused = await total();
    await w.db.owner.query("UPDATE stores SET status = 'PAUSED', version = version + 1 WHERE slug = $1", [BOBA]);
    expect(errorCode(await pay(paused.tap))).toBe("STORE_PAUSED");
    await w.db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE slug = $1", [BOBA]);
    const sold = await total();
    await w.db.owner.query("INSERT INTO item_availability (store_id, stable_key, kind) SELECT id, 'classic_milk_tea', 'ITEM' FROM stores WHERE slug = $1", [BOBA]);
    expect(errorCode(await pay(sold.tap))).toBe("ITEM_UNAVAILABLE");
    await w.db.owner.query("DELETE FROM item_availability WHERE stable_key = 'classic_milk_tea'");
    const late = await total();
    w.clock.advance(3_600_000);
    expect(errorCode(await pay(late.tap))).toBe("QUOTE_EXPIRED");
    await worker();
    expect(charges).toBe(0);
  });

  it("refused by the bank, or the bank wants a check: nothing held, and the payment link works for the same total", async () => {
    for (const [kind, reason] of [["declines", "DECLINED"], ["bank_check", "BANK_CHECK"]] as const) {
      const card = await keepCard(kind);
      const t = await total();
      await pay(t.tap);
      await worker();
      expect((await pay(t.tap)).data, kind).toMatchObject({ state: "PAY_ON_PAGE", charged: "NOT_CHARGED", reason });
      expect([(await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([0, 0]);
      const link = await call(alice, "create_checkout_link", { cart_id: t.cart_id, quote_id: t.quote.data.quote_id, quote_hash: t.quote.data.quote_hash });
      expect(link.isError, JSON.stringify(link.data)).toBe(false);
      await removeSavedCard(w.commerce, aliceId, card);
    }
  });

  it("while the bank is answering, no link and no page payment can start for the same cart", async () => {
    await keepCard();
    const t = await total();
    faults = ["lost"];
    await pay(t.tap);
    const { rows } = await w.db.owner.query("SELECT id FROM checkouts WHERE cart_id = $1", [t.cart_id]);
    const actor = { kind: "user", userId: aliceId } as const;
    await expect(createCheckout(w.commerce, actor, { quote_id: t.quote.data.quote_id as string, quote_hash: t.quote.data.quote_hash as string })).rejects.toMatchObject({ code: "CART_LOCKED" });
    await expect(payCheckout(w.commerce, actor, rows[0].id)).rejects.toMatchObject({ code: "CART_LOCKED" });
  });

  it("a payment page left open is closed first", async () => {
    await keepCard();
    const t = await total();
    const actor = { kind: "user", userId: aliceId } as const;
    const link = await createCheckout(w.commerce, actor, { quote_id: t.quote.data.quote_id as string, quote_hash: t.quote.data.quote_hash as string });
    const page = await payCheckout(w.commerce, actor, link.checkout_id);
    await pay(t.tap);
    expect(() => w.mock.simulateConfirm(page.client_secret, "authorize")).toThrow();
    await worker();
    expect([(await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([1, 1]);
  });

  it("no answer, although the bank said yes: asked again with the same key, one hold and one order", async () => {
    await keepCard();
    const t = await total();
    faults = ["done_but_lost", "key_refused"];
    await pay(t.tap);
    await worker();
    expect((await pay(t.tap)).data.state).toBe("SENDING");
    for (let i = 0; i < 3; i++) { w.clock.advance(61_000); await settleSavedCharges(sys); }
    expect((await pay(t.tap)).data.state).toBe("PLACED");
    expect([(await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([1, 1]);
  });

  it("an answer after ten minutes makes no surprise order: the hold is released, and staff were told", async () => {
    await keepCard();
    const t = await total();
    faults = Array.from({ length: 30 }, () => "done_but_lost" as const);
    await pay(t.tap);
    await worker();
    w.clock.advance(11 * 60_000);
    await settleSavedCharges(sys);
    expect((await w.db.owner.query("SELECT count(*)::int AS n FROM order_exceptions WHERE type = 'PAYMENT_UNKNOWN' AND order_id IS NULL")).rows[0].n).toBe(1);
    faults = [];
    w.clock.advance(61_000);
    await settleSavedCharges(sys);
    expect((await pay(t.tap)).data).toMatchObject({ state: "PAY_ON_PAGE", reason: "NOT_SENT", charged: "NOT_CHARGED" });
    expect([(await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([0, 0]);
  });

  it("card removed, box unticked or the switch turned off after the tap: not sent", async () => {
    for (const change of ["remove", "untick", "off", "app off"] as const) {
      const card = await keepCard();
      const t = await total();
      await pay(t.tap);
      if (change === "remove") await removeSavedCard(w.commerce, aliceId, card);
      if (change === "untick") await setCardChat(w.commerce, owner(), card, { allowed: false, locale: "en-CA" });
      const flag = change === "off" ? "mcp.saved_method_pay" : change === "app off" ? "saved_pay.claude" : null;
      if (flag) await w.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = $1", [flag]);
      await worker();
      if (flag) {
        expect((await total()).offer).toBeUndefined();
        await w.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = $1", [flag]);
      }
      expect((await pay(t.tap)).data, change).toMatchObject({ state: "PAY_ON_PAGE", reason: "NOT_SENT" });
    }
    expect(charges).toBe(0);
  });

  it("a code works for ten minutes, though the price holds for fifteen", async () => {
    await keepCard();
    const t = await total();
    expect(Date.parse(t.offer?.expires_at ?? "") - w.clock.now().getTime()).toBe(10 * 60_000);
    w.clock.advance(10 * 60_000);
    expect(errorCode(await pay(t.tap))).toBe("QUOTE_EXPIRED");
    expect(charges).toBe(0);
  });

  it("limits: three a day, $150 an order, and the card typed again after 30 days", async () => {
    await keepCard();
    expect((await total(alice, 9, 2)).offer).toBeDefined(); // $140
    expect((await total(alice, 9)).offer).toBeUndefined(); // the same cart, now 27 teas
    await w.db.owner.query("UPDATE carts SET status = 'ABANDONED' WHERE status = 'OPEN'");
    for (let i = 0; i < 2; i++) await pay((await total()).tap);
    const third = await total();
    // Another payment of today finishes between the total and the tap.
    await w.db.owner.query("UPDATE saved_payment_attempts SET created_at = $1 WHERE id = (SELECT id FROM saved_payment_attempts WHERE status = 'AUTHORIZED' LIMIT 1)", [w.clock.now()]);
    expect(errorCode(await pay(third.tap))).toBe("REQUIRES_CHECKOUT_PAGE");
    await worker();
    expect(charges).toBe(2);
    expect((await total()).offer).toBeUndefined();
    w.clock.advance(31 * 86_400_000);
    expect((await total()).offer).toBeUndefined();
  });

  it("an authorization we did not write down waits, and one that isn't ours is released", async () => {
    await keepCard();
    const t = await total();
    faults = ["done_but_lost"];
    await pay(t.tap);
    await worker();
    const { rows } = await w.db.owner.query("SELECT c.id, c.stripe_account_id AS account, a.id AS attempt FROM checkouts c JOIN saved_payment_attempts a ON a.id = c.saved_attempt_id WHERE c.cart_id = $1", [t.cart_id]);
    const pi = need(Object.values(w.mock.store.read().intents).find((i) => i.metadata["checkout_id"] === rows[0].id));
    const event = { id: "1", topic: "webhook.process", aggregateId: rows[0].id, effectKey: "x", attempts: 1, payload: { provider: "stripe", event_id: "evt_x", event_type: "payment_intent.amount_capturable_updated", account: rows[0].account, object_id: pi.id } } as const;
    expect(await processPaymentEvent(sys, event)).toMatchObject({ kind: "RETRY" });
    expect((await orders(t.cart_id)).length).toBe(0);
    await w.db.owner.query("UPDATE saved_payment_attempts SET provider_payment_intent_id = 'pi_other' WHERE id = $1", [rows[0].attempt]);
    expect(await processPaymentEvent(sys, event)).toMatchObject({ kind: "DONE" });
    expect([(await orders(t.cart_id)).length, await holds(t.cart_id)]).toEqual([0, 0]);
  });

  it("somebody else's user id with a real code gets nothing", async () => {
    await keepCard();
    const t = await total();
    const bobId = (await w.db.owner.query("SELECT id FROM users WHERE auth_subject = $1", [BOB])).rows[0].id;
    await expect(confirmSavedPayment(w.commerce, {
      userId: bobId, app: "CLAUDE", cartId: t.cart_id, quoteId: t.quote.data.quote_id as string, quoteHash: t.quote.data.quote_hash as string, cardId: need(t.offer).payment_method_ref, code: need(t.offer).confirm_nonce,
    })).rejects.toMatchObject({ code: "CONFIRMATION_REQUIRED" });
  });
});
