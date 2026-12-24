// People with a DJL Order credit, ordering at a real store in the test database: price, checkout page, card, kitchen, refunds.
// Shared by the money tests (creditMoney) and the tests about earning one (growth*).
import {
  acceptOrder, addCreditEntry, cancelApproved, createCart, createCheckout, createQuote, ensureCreditAccount, issueMerchantRefund, openCheckoutSession, payCheckout, pickupInstead, setCheckoutContact, updateCart,
  type BoardDeps, type CustomerActor, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, deliver, drain, harness, MILK_TEA_OPTIONS, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

export const STORE = seedIds.bobaLab;
const MERCHANT = "00000000-0000-7000-8000-000000000100";
const memberOf = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [MERCHANT], roleFor: (id) => (id === STORE ? role : null) });
export const owner = memberOf(3, "OWNER");
export const manager = memberOf(8, "MANAGER");
export const staff = memberOf(4, "STAFF");

export interface Basket { readonly cartId: string; readonly page: CustomerActor; readonly quoteId: string; readonly quoteHash: string; readonly total: number; readonly credit: number }
export interface Opened extends Basket { readonly checkoutId: string }

export interface CreditWorld {
  readonly db: TestDb; readonly h: Harness; readonly board: BoardDeps;
  one<T = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T>;
  all<T = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  /** A person who signed up just now, with a credit if asked. */
  person(o?: { credit?: number; since?: Date }): Promise<string>;
  give(userId: string, cents: number): Promise<void>;
  /** available, reserved */
  balance(userId: string): Promise<[number, number]>;
  owed(storeId?: string): Promise<number>;
  /** Teas at $6.25, priced. */
  basket(userId: string | null, teas?: number): Promise<Basket>;
  checkout(b: Basket, phone?: string): Promise<Opened>;
  /** Pay pressed; the card form is open. */
  pay(o: Opened): Promise<string>;
  card(clientSecret: string, outcome?: "authorize" | "decline"): Promise<void>;
  /** From an empty cart to a paid order the kitchen hasn't seen. */
  placed(userId: string | null, teas?: number): Promise<{ id: string; checkoutId: string; total: number; credit: number }>;
  version(orderId: string): Promise<number>;
  accept(orderId: string): Promise<void>;
  refund(orderId: string, cents: number): Promise<void>;
  settle(): Promise<void>;
  /** The books of the whole test: every balance is the sum of its entries, and no invariant is broken. */
  check(): Promise<void>;
}

export async function creditWorld(): Promise<CreditWorld> {
  const db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key IN ('growth.spend', 'growth.earn') AND scope_kind = 'GLOBAL'");
  const h = harness(db);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  h.handlers["order.pickup_instead"] = (row) => pickupInstead(h.sys, row);
  const board: BoardDeps = { pool: h.deps.pool, clock: h.clock };
  const all = async <T>(sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows as T[];
  const one = async <T>(sql: string, args: unknown[] = []) => (await all<T>(sql, args))[0] as T;
  const settle = async () => { for (let i = 0; i < 4; i++) await drain(h); };
  let people = 0;
  const version = async (id: string) => (await one<{ version: number }>("SELECT version FROM orders WHERE id = $1", [id])).version;

  const w: CreditWorld = {
    db, h, board, one, all, settle, version,
    async person({ credit = 0, since = h.clock.now() } = {}) {
      const id = crypto.randomUUID();
      const email = `person${++people}@example.test`;
      await db.owner.query("INSERT INTO users (id, auth_subject, email, email_hash, display_name, created_at, updated_at) VALUES ($1, $2, $3, $4, 'Mei Lin', $5, $5)", [id, `test|${id}`, email, h.deps.emailHash(email), since]);
      if (credit > 0) await w.give(id, credit);
      return id;
    },
    async give(userId, cents) {
      await ensureCreditAccount(db.owner, userId);
      const id = crypto.randomUUID();
      await addCreditEntry(db.owner, { userId, kind: "EARN", cents, source: "STAFF", sourceId: id, key: `test:${id}`, now: h.clock.now() });
    },
    async balance(userId) {
      const r = await one<{ a: number; r: number } | undefined>("SELECT available_cents AS a, reserved_cents AS r FROM credit_accounts WHERE user_id = $1", [userId]);
      return [r?.a ?? 0, r?.r ?? 0];
    },
    async owed(storeId = STORE) { return Number((await one<{ o: string } | undefined>("SELECT owed_cents AS o FROM store_credit_accounts WHERE store_id = $1", [storeId]))?.o ?? 0); },
    async basket(userId, teas = 4) {
      await db.owner.query("UPDATE stores SET status = 'LIVE', paused_until = NULL, version = version + 1 WHERE id = $1 AND status = 'PAUSED'", [STORE]); // it pauses itself after three missed orders
      const actor: CustomerActor | null = userId ? { kind: "user", userId } : null;
      const made = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId });
      const cartId = made.cart.cart_id;
      const page: CustomerActor = { kind: "guest_cart", cartId };
      const cart = await updateCart(h.deps, actor ?? page, { cartId, idempotencyKey: `add-${cartId}`, body: { expected_revision: made.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: teas, options: MILK_TEA_OPTIONS }] } });
      const q = await createQuote(h.deps, actor ?? page, { cartId, body: { expected_revision: cart.revision, fulfillment: "PICKUP" } });
      return { cartId, page, quoteId: q.quote_id, quoteHash: q.quote_hash, total: q.total_cents, credit: q.credit_cents ?? 0 };
    },
    async checkout(b, phone = "+14165550199") {
      const c = await createCheckout(h.deps, b.page, { quote_id: b.quoteId, quote_hash: b.quoteHash });
      await openCheckoutSession(h.deps, c.checkout_id, new URL(c.checkout_url).hash.replace("#k=", ""));
      const who = await one<{ email: string } | undefined>("SELECT u.email FROM carts k JOIN users u ON u.id = k.user_id WHERE k.id = $1", [b.cartId]);
      await setCheckoutContact(h.deps, b.page, c.checkout_id, { email: who?.email ?? `guest-${b.cartId}@example.test`, phone, first_name: "Mei", last_initial: "L", marketing_opt_in: false });
      return { ...b, checkoutId: c.checkout_id };
    },
    async pay(o) { return (await payCheckout(h.deps, o.page, o.checkoutId)).client_secret; },
    async card(secret, outcome = "authorize") { await deliver(h, h.mock.simulateConfirm(secret, outcome)); },
    async placed(userId, teas) {
      const o = await w.checkout(await w.basket(userId, teas));
      await w.card(await w.pay(o));
      const order = await orderFor(db.owner, o.checkoutId);
      if (!order) throw new Error("no order was made");
      return { id: order.id, checkoutId: o.checkoutId, total: o.total, credit: o.credit };
    },
    async accept(id) { await acceptOrder(board, staff, { orderId: id, expectedVersion: await version(id), prepMinutes: 15 }); await settle(); },
    async refund(id, cents) {
      await issueMerchantRefund(board, owner, { orderId: id, expectedVersion: await version(id), want: { amount_cents: cents }, reason: "QUALITY", recentAuthAt: h.clock.now() });
      await settle();
    },
    async check() {
      const wrong = await all(`
        SELECT 'person' AS what, a.user_id::text AS id FROM credit_accounts a LEFT JOIN credit_entries e ON e.user_id = a.user_id GROUP BY a.user_id, a.available_cents, a.reserved_cents
          HAVING a.available_cents <> COALESCE(sum(e.available_delta_cents), 0) OR a.reserved_cents <> COALESCE(sum(e.reserved_delta_cents), 0)
        UNION ALL SELECT 'store', a.store_id::text FROM store_credit_accounts a LEFT JOIN store_credit_entries e ON e.store_id = a.store_id GROUP BY a.store_id, a.owed_cents HAVING a.owed_cents <> COALESCE(sum(e.delta_cents), 0)
        UNION ALL SELECT 'order', o.id::text FROM orders o WHERE o.total_cents <> o.subtotal_cents + o.service_fee_cents + o.delivery_fee_cents + o.tax_cents + o.tip_cents - o.discount_cents - o.credit_cents
        UNION ALL SELECT 'reserved', a.user_id::text FROM credit_accounts a WHERE a.reserved_cents <> COALESCE((SELECT sum(c.reserved_cents) FROM order_credits c WHERE c.user_id = a.user_id AND c.status = 'RESERVED'), 0)`);
      if (wrong.length > 0) throw new Error(`the books are wrong: ${JSON.stringify(wrong)}`);
    },
  };
  return w;
}
