// A credit in a chat: the total shows it, nothing promotes it, and paying there with a kept card behaves like the payment page
// (M11 §4.3, 06 §5.9b; EC-251).
import { addCreditEntry, chargeSavedCard, dispatchOnce, ensureCreditAccount, processPaymentEvent, removeSavedCard, saveCard, voidPayment, type OutboxHandlers, type SavedChargeDeps } from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ALICE, BOBA, call, connected, createWorld, errorCode, MILK_TEA, type Structured, type World } from "./mcpFixture.ts";

let w: World;
let sys: SavedChargeDeps;
let alice: Awaited<ReturnType<typeof connected>>;
let aliceId = "";
let earlier = 0; // set aside by the test before, whose order nobody answered
beforeAll(async () => {
  w = await createWorld();
  sys = { ...w.sys, env: "ci" };
  await w.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'growth.spend' AND scope_kind = 'GLOBAL'");
  alice = await connected(w, { sub: ALICE, scope: "orders:read orders:write addresses:read payments:use_saved", userAgent: "Claude-User/1.0" });
  const { rows } = await w.db.owner.query("SELECT id, email FROM users WHERE auth_subject = $1", [ALICE]);
  aliceId = rows[0].id;
  await w.db.owner.query("UPDATE users SET email_hash = $2, version = version + 1 WHERE id = $1", [aliceId, w.commerce.emailHash(rows[0].email)]);
});
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => {
  w.clock.advance(86_400_000);
  await w.db.owner.query("DELETE FROM rate_limit_windows");
  await w.db.owner.query("UPDATE carts SET status = 'ABANDONED' WHERE status IN ('OPEN', 'LOCKED')");
  for (const c of (await w.db.owner.query("SELECT id FROM payment_methods_saved WHERE user_id = $1 AND removed_at IS NULL", [aliceId])).rows) await removeSavedCard(w.commerce, aliceId, c.id);
  await ensureCreditAccount(w.db.owner, aliceId);
  const have = await balance();
  earlier += have[1];
  const id = crypto.randomUUID();
  await addCreditEntry(w.db.owner, { userId: aliceId, kind: "EARN", cents: 500 - have[0], source: "STAFF", sourceId: id, key: `test:${id}`, now: w.clock.now() });
});

const balance = async (): Promise<[number, number]> => { const r = (await w.db.owner.query("SELECT available_cents AS a, reserved_cents AS r FROM credit_accounts WHERE user_id = $1", [aliceId])).rows[0]; return [r.a, r.r - earlier]; };
async function worker(): Promise<void> {
  const handlers: OutboxHandlers = { "payment.saved_charge": (row) => chargeSavedCard(sys, row), "payment.void": (row) => voidPayment(sys, row), "webhook.process": (row) => processPaymentEvent(sys, row) };
  for (let i = 0; i < 10; i++) if ((await dispatchOnce({ pool: sys.pool, now: w.clock.now(), logger: memoryLogger(), handlers })).claimed === 0) return;
}
const keepCard = (kind: "works" | "declines") => saveCard(w.commerce, { userId: aliceId, recentAuthAt: w.clock.now() }, { card_token: `ctoken_mock_${kind}`, allow_chat: true, locale: "en-CA" }, crypto.randomUUID());
async function total(client = alice) {
  const made = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
  const cart_id = made.data["cart_id"] as string;
  const cart = await call(client, "update_cart", { cart_id, expected_revision: made.data["revision"], operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 4, options: MILK_TEA }] });
  const quote = await call(client, "quote_order", { cart_id, expected_revision: cart.data["revision"], fulfillment: "PICKUP" });
  expect(quote.isError, JSON.stringify(quote.data)).toBe(false);
  const offer = quote.meta["maple/saved_pay"] as { payment_method_ref: string; amount_cents: number; confirm_nonce: string } | undefined;
  return { quote, offer, tap: { cart_id, quote_id: quote.data["quote_id"], quote_hash: quote.data["quote_hash"], payment_method_ref: offer?.payment_method_ref, confirm_nonce: offer?.confirm_nonce } as Structured };
}
const orders = async () => (await w.db.owner.query("SELECT total_cents::int AS total, credit_cents AS credit FROM orders WHERE user_id = $1 AND credit_cents > 0 AND placed_at = $2", [aliceId, w.clock.now()])).rows;

describe("a credit in a chat", () => {
  it("the total has its own line for the credit and no word that sells anything", async () => {
    const { quote } = await total();
    expect(quote.data).toMatchObject({ credit_cents: 500, total_cents: 2438 });
    expect(String(quote.data["display_text"])).toContain("DJL credit   -$5.00\nTotal   $24.38 CAD");
    expect(JSON.stringify(quote)).not.toMatch(/invite|referral|reward|earn/iu);
  });

  it("one tap with a kept card: held for the lowered total, the credit set aside, and tapping again does nothing more", async () => {
    await keepCard("works");
    const t = await total();
    expect(t.offer?.amount_cents).toBe(2438);
    const [a, b] = await Promise.all([call(alice, "pay_with_saved_method", t.tap), call(alice, "pay_with_saved_method", t.tap)]);
    expect([a?.isError, b?.isError]).toEqual([false, false]);
    expect(await balance()).toEqual([0, 500]);
    await worker();
    expect(await orders()).toEqual([{ total: 2438, credit: 500 }]);
    expect(await balance()).toEqual([0, 500]); // spent only when the restaurant accepts and the card is charged
  });

  it("the card is declined: the credit is free again for the payment page", async () => {
    await keepCard("declines");
    const t = await total();
    await call(alice, "pay_with_saved_method", t.tap);
    expect(await balance()).toEqual([0, 500]);
    await worker();
    expect([await orders(), await balance()]).toEqual([[], [500, 0]]);
  });

  it("EC-251: the credit was used elsewhere between the total and the tap: a new total, nothing held", async () => {
    await keepCard("works");
    const t = await total();
    await addCreditEntry(w.db.owner, { userId: aliceId, kind: "CANCEL", cents: 500, source: "STAFF", sourceId: aliceId, key: `gone:${crypto.randomUUID()}`, now: w.clock.now() });
    expect(errorCode(await call(alice, "pay_with_saved_method", t.tap))).toBe("QUOTE_MISMATCH");
    await worker();
    expect([await orders(), await balance()]).toEqual([[], [0, 0]]);
  });
});
