// Inviters, friends and finished orders for the tests about earning a credit (growthReferral, growthRewards).
import { destinationHash } from "@maple/app-api/testkit";
import {
  collectFinishedOrders, confirmFriendPhone, eraseAccounts, finishOrders, handoverOverride, joinReferral, markPreparing, markReady, payWhatIsDue, readMyInvite, rememberOrder, requestDeletion, sendFriendPhoneCode, undoEarned, verifyPickup,
  type AdminActor, type AdminDeps, type FriendPhoneDeps, type GrowthJobDeps, type MyGrowthDeps, type PhoneLineAnswer,
} from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { deliver } from "./paymentsFlow.fixture.ts";
import { creditWorld, manager, staff, type CreditWorld } from "./credits.fixture.ts";

const CODE = "123456";
export type Handover = "CODE" | "OVERRIDE" | "NOBODY";
export interface OrderOptions { readonly teas?: number; readonly phone?: string; readonly card?: string | null; readonly handover?: Handover }

export interface GrowthWorld extends CreditWorld {
  readonly growth: GrowthJobDeps & MyGrowthDeps & FriendPhoneDeps;
  readonly admin: AdminDeps;
  readonly texts: Array<{ to: string }>;
  line: PhoneLineAnswer;
  /** Staff: 5 is the ADMIN of the seed, 6 OPS, 7 FINANCE. */
  ops(role?: AdminActor["role"], n?: number): AdminActor;
  /** From cart to handed over. */
  finished(userId: string | null, o?: OrderOptions): Promise<string>;
  /** Somebody with one finished order, and their code. */
  inviter(): Promise<{ id: string; code: string }>;
  phone(userId: string, e164: string): Promise<void>;
  /** New person, joined with the code, number confirmed. */
  friend(code: string, e164?: string): Promise<string>;
  referral(friendId: string): Promise<{ id: string; status: string; reason: string | null; month: string | null; flags: string[]; version: number }>;
  debt(userId: string): Promise<number>;
  jobs(): Promise<void>;
  days(n: number): Promise<void>;
  used(month?: string): Promise<number>;
  terms(change: Record<string, unknown>): Promise<void>;
  erase(userId: string): Promise<void>;
}

export async function growthWorld(): Promise<GrowthWorld> {
  const base = await creditWorld();
  const { h, db, one } = base;
  const pepper = h.deps.tokenPepper;
  const texts: Array<{ to: string }> = [];
  h.handlers["growth.order_placed"] = (row) => rememberOrder({ ...h.sys, tokenPepper: pepper }, row);
  let numbers = 0;
  const w: GrowthWorld = {
    ...base, texts, line: "MOBILE",
    admin: { ...h.sys, requireMfa: false },
    growth: {
      pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), testOrders: true, webOrigin: "https://www.maple.test", tokenPepper: pepper,
      crypto: {
        normalizeEmail: (e) => e, destinationHash: (n) => destinationHash(n, pepper), issueOtp: () => ({ code: CODE, hash: Buffer.from(CODE) }), otpMatches: (code) => code === CODE,
        issueSessionToken: () => { throw new Error("not in this test"); },
      },
      policy: { otpTtlMs: 600_000, otpMaxAttempts: 5, otpMaxPerHour: 5, sessionTtlMs: { CUSTOMER: 1, MERCHANT: 1, ADMIN: 1, DEVICE: 1 } } as FriendPhoneDeps["policy"],
      phoneCodes: { sendStorePhoneCode: async (m) => { texts.push({ to: m.to }); } }, lineOf: async () => w.line,
    },
    ops: (role = "ADMIN", n = 5) => ({ userId: `00000000-0000-7000-8000-00000000000${n}`, role, requestId: "req_test", ip: null, recentAuthAt: h.clock.now() }),
    async finished(userId, { teas = 4, phone = `+1416555${String(1000 + ++numbers)}`, card = `fp_${numbers}`, handover = "CODE" } = {}) {
      const o = await w.checkout(await w.basket(userId, teas), phone);
      const secret = await w.pay(o);
      const events = h.mock.simulateConfirm(secret, "authorize");
      if (card) h.mock.store.transact((s) => { for (const i of Object.values(s.intents)) if (i.metadata["checkout_id"] === o.checkoutId) s.intents[i.id] = { ...i, cardFingerprint: card }; });
      await deliver(h, events);
      const { id, code } = await one<{ id: string; code: string }>("SELECT id, pickup_code AS code FROM orders WHERE checkout_id = $1", [o.checkoutId]);
      await w.accept(id);
      const tap = async () => ({ orderId: id, expectedVersion: await w.version(id) });
      await markPreparing(w.board, staff, await tap());
      await markReady(w.board, staff, await tap());
      if (handover === "CODE") await verifyPickup(w.board, staff, id, code);
      if (handover === "OVERRIDE") await handoverOverride(w.board, manager, { ...await tap(), reason: "no code" });
      if (handover === "NOBODY") { h.clock.advance(61 * 60_000); await finishOrders(h.sys); }
      return id;
    },
    async inviter() {
      const id = await w.person({ since: new Date("2026-11-01T12:00:00Z") });
      await w.finished(id);
      const { link } = await readMyInvite(w.growth, id);
      if (!link) throw new Error("no link after a finished order");
      return { id, code: link.slice(-8) };
    },
    async phone(userId, e164) {
      const { challenge_id } = await sendFriendPhoneCode(w.growth, userId, e164, "en-CA");
      await confirmFriendPhone(w.growth, userId, { challenge_id, phone_e164: e164, code: CODE });
    },
    async friend(code, e164 = `+1647555${String(1000 + ++numbers)}`) {
      const id = await w.person();
      await joinReferral(w.growth, id, code);
      await w.phone(id, e164);
      return id;
    },
    referral: (friendId) => one("SELECT id, status, refuse_reason AS reason, budget_month::text AS month, flags, version FROM referrals WHERE friend_id = $1", [friendId]),
    async debt(userId) { return (await one<{ d: number } | undefined>("SELECT debt_cents AS d FROM credit_accounts WHERE user_id = $1", [userId]))?.d ?? 0; },
    async jobs() { await undoEarned(w.growth); await collectFinishedOrders(w.growth); await payWhatIsDue(w.growth); },
    async days(n) { h.clock.advance(n * 86_400_000); await db.owner.query("DELETE FROM rate_limit_windows"); await w.jobs(); },
    async used(month = "2027-01-01") { return (await one<{ u: number } | undefined>("SELECT used_cents AS u FROM growth_budget_months WHERE month = $1", [month]))?.u ?? 0; },
    async terms(change) {
      const sets = Object.keys(change);
      const { rows } = await db.owner.query("SELECT * FROM growth_terms ORDER BY effective_from DESC LIMIT 1");
      const next: Record<string, unknown> = { ...rows[0], ...change, id: crypto.randomUUID(), effective_from: h.clock.now(), changed_by: null, approved_by: null, reason: `test: ${sets.join()}` };
      const cols = Object.keys(next);
      await db.owner.query(`INSERT INTO growth_terms (${cols.join()}) VALUES (${cols.map((_, i) => `$${i + 1}`).join()})`, cols.map((c) => next[c]));
      h.clock.advance(1_000);
    },
    async erase(userId) {
      await requestDeletion(h.deps, userId, h.clock.now());
      h.clock.advance(8 * 86_400_000);
      await eraseAccounts(h.sys); // the goodbye email first
      h.clock.advance(61 * 60_000);
      await eraseAccounts(h.sys);
    },
  };
  return w;
}
