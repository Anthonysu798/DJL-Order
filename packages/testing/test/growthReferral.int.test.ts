// Inviting a friend, and every way we could think of to get the $5 without a real, kept, paid order (M11 §4.4; EC-255 to EC-259,
// EC-267). Real Postgres, real checkout, payment, kitchen and refund code.
import { allowEarningAgain, confirmFriendPhone, decideReferral, findCreditProblems, getAdminGrowth, inSystemTx, joinReferral, onDispute, payWhatIsDue, readMyCredits, readMyInvite, readOffer, rejectOrder, sendFriendPhoneCode } from "@maple/core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { staff } from "./credits.fixture.ts";
import { growthWorld, type GrowthWorld } from "./growth.fixture.ts";

let w: GrowthWorld;
beforeAll(async () => { w = await growthWorld(); });
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => {
  w.line = "MOBILE";
  await w.db.owner.query("DELETE FROM rate_limit_windows");
  await w.db.owner.query("UPDATE capabilities SET enabled = true WHERE key LIKE 'growth.%'");
  await w.db.owner.query("INSERT INTO growth_budget_months (month, limit_cents) SELECT date_trunc('month', $1::timestamptz AT TIME ZONE 'America/Toronto')::date, 20000 ON CONFLICT DO NOTHING", [w.h.clock.now()]);
  await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = 100000");
});
afterEach(async () => {
  await w.check();
  expect(await inSystemTx(w.h.sys.pool, findCreditProblems)).toEqual([]);
});

const join = (code: string, userId: string) => joinReferral(w.growth, userId, code);
const approve = async (friendId: string, yes = true) => { const r = await w.referral(friendId); return decideReferral(w.admin, w.ops(), r.id, { approve: yes, expected_version: r.version, note: "looked at it" }); };
/** Joined, ordered, a week later, approved. */
async function paidPair() {
  const a = await w.inviter();
  const b = await w.friend(a.code);
  const order = await w.finished(b);
  await w.jobs();
  await w.days(7);
  await approve(b);
  return { a: a.id, b, order, code: a.code };
}

describe("the way it should go", () => {
  it("joined, ordered, a week, a person approves: both get $5.00 once, and can spend it", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    expect(await w.referral(b)).toMatchObject({ status: "JOINED" });
    await w.finished(b);
    const before = await w.used();
    await w.jobs();
    expect([(await w.referral(b)).status, await w.used() - before]).toEqual(["ORDERED", 1000]); // set aside now (EC-258)
    await w.days(6);
    expect([(await w.referral(b)).status, await w.balance(a.id), await w.balance(b)]).toEqual(["ORDERED", [0, 0], [0, 0]]);
    await w.days(1);
    expect((await w.referral(b)).status).toBe("REVIEW"); // the pilot: a person looks at every one
    expect((await getAdminGrowth(w.admin, w.ops())).reviews.map((r) => r.flags)).toEqual([[]]);
    await approve(b);
    await expect(approve(b)).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    await w.jobs();
    expect([await w.balance(a.id), await w.balance(b)]).toEqual([[500, 0], [500, 0]]);
    expect((await readMyInvite(w.growth, a.id)).friends.map((f) => f.step)).toEqual(["PAID"]);
    expect((await readMyCredits(w.growth, b)).lines).toMatchObject([{ kind: "WAS_INVITED", cents: 500 }]);
    expect(await w.basket(b)).toMatchObject({ credit: 500, total: 2438 });
  });

  it("without the pilot's rule a clean one is paid by itself, and two workers pay it once", async () => {
    await w.terms({ review_every_referral: false });
    try {
      const a = await w.inviter();
      const b = await w.friend(a.code);
      await w.finished(b);
      await w.jobs();
      w.h.clock.advance(8 * 86_400_000);
      await Promise.all([payWhatIsDue(w.growth), payWhatIsDue(w.growth), payWhatIsDue(w.growth)]);
      expect([await w.balance(a.id), await w.balance(b)]).toEqual([[500, 0], [500, 0]]);
    } finally { await w.terms({ review_every_referral: true }); }
  });

  it("no link before a finished order; before sign-in only the offer is readable", async () => {
    expect((await readMyInvite(w.growth, await w.person())).link).toBeNull();
    expect(await readOffer(w.growth)).toMatchObject({ invitations: "OPEN", each_cents: 500, min_food_cents: 2500, hold_days: 7, reward_cents: 300, reward_orders: 10 });
  });
});

describe("tricks", () => {
  it("inviting yourself: your own link, or a second account with your phone, email or card", async () => {
    const a = await w.inviter();
    await expect(join(a.code, a.id)).rejects.toMatchObject({ details: { reason: "YOURSELF" } });
    const mine = "+14165557001";
    await w.finished(a.id, { phone: mine, card: "fp_mine" });
    const phone = await w.person();
    await join(a.code, phone);
    await expect(w.phone(phone, mine)).rejects.toMatchObject({ details: { reason: "SEEN_BEFORE" } });
    expect(await w.referral(phone)).toMatchObject({ status: "REFUSED", reason: "SAME_PERSON" });
    const card = await w.friend(a.code);
    await w.finished(card, { card: "fp_mine" });
    await w.jobs();
    expect(await w.referral(card)).toMatchObject({ status: "REFUSED", reason: "SAME_PERSON", month: null });
    const typed = await w.friend(a.code); // the inviter's number only in the order's contact details
    await w.finished(typed, { phone: mine });
    expect(await w.referral(typed)).toMatchObject({ status: "REFUSED", reason: "SAME_PERSON" });
  });

  it("EC-255: somebody who ordered as a guest before is not new, by phone, by card or by email", async () => {
    const a = await w.inviter();
    await w.finished(null, { phone: "+14165557002", card: "fp_guest" });
    const byPhone = await w.person();
    await join(a.code, byPhone);
    await expect(w.phone(byPhone, "+14165557002")).rejects.toMatchObject({ details: { reason: "SEEN_BEFORE" } });
    const byCard = await w.friend(a.code);
    await w.finished(byCard, { card: "fp_guest" });
    expect(await w.referral(byCard)).toMatchObject({ status: "REFUSED", reason: "SEEN_BEFORE" });
    const guest = await w.one<{ user_id: string }>("SELECT o.user_id FROM orders o JOIN users u ON u.id = o.user_id WHERE u.auth_subject LIKE 'light:%' ORDER BY o.placed_at DESC LIMIT 1");
    await expect(join(a.code, guest.user_id)).rejects.toMatchObject({ details: { reason: "ALREADY_CUSTOMER" } }); // signing in with that email is the same account
    await expect(join(a.code, await w.person({ since: new Date(w.h.clock.now().getTime() - 25 * 3_600_000) }))).rejects.toMatchObject({ details: { reason: "ALREADY_CUSTOMER" } });
  });

  it("EC-256: one number earns once, ever, whoever types it", async () => {
    const [a, c] = [await w.inviter(), await w.inviter()];
    await w.friend(a.code, "+16475557003");
    const other = await w.person();
    await join(c.code, other);
    await expect(w.phone(other, "+16475557003")).rejects.toMatchObject({ details: { reason: "SEEN_BEFORE" } });
    expect(await w.referral(other)).toMatchObject({ status: "REFUSED", reason: "SEEN_BEFORE" });
  });

  it("EC-257: two links, even at the same moment: the first counts and there is never a second", async () => {
    const [a, c] = [await w.inviter(), await w.inviter()];
    const b = await w.person();
    const answers = await Promise.all([join(a.code, b), join(c.code, b), join(a.code, b)]);
    expect(answers.filter((x) => x.joined)).toHaveLength(1);
    expect(await w.all("SELECT 1 FROM referrals WHERE friend_id = $1", [b])).toHaveLength(1);
  });

  it("internet numbers, foreign numbers and guessing the code", async () => {
    const a = await w.inviter();
    const b = await w.person();
    await join(a.code, b);
    w.line = "INTERNET";
    const sent = w.texts.length;
    await expect(sendFriendPhoneCode(w.growth, b, "+16475557010", "en-CA")).rejects.toMatchObject({ details: { reason: "INTERNET_NUMBER" } });
    await expect(sendFriendPhoneCode(w.growth, b, "+447700900123", "en-CA")).rejects.toMatchObject({ details: { reason: "INVALID_NUMBER" } });
    expect(w.texts).toHaveLength(sent);
    w.line = "UNKNOWN"; // not refused, but a person sees it
    const { challenge_id } = await sendFriendPhoneCode(w.growth, b, "+16475557010", "en-CA");
    for (let i = 0; i < 5; i++) await expect(confirmFriendPhone(w.growth, b, { challenge_id, phone_e164: "+16475557010", code: "000000" })).rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(confirmFriendPhone(w.growth, b, { challenge_id, phone_e164: "+16475557010", code: "123456" })).rejects.toMatchObject({ details: { reason: "EXPIRED" } });
    const again = await sendFriendPhoneCode(w.growth, b, "+16475557010", "en-CA");
    await expect(confirmFriendPhone(w.growth, b, { ...again, phone_e164: "+16475557011", code: "123456" })).rejects.toMatchObject({ details: { reason: "EXPIRED" } }); // another number than the one texted
    await expect(confirmFriendPhone(w.growth, a.id, { ...again, phone_e164: "+16475557010", code: "123456" })).rejects.toMatchObject({ code: "NOT_FOUND" }); // another person
    await confirmFriendPhone(w.growth, b, { ...again, phone_e164: "+16475557010", code: "123456" });
    expect((await w.referral(b)).flags).toEqual(["PHONE_TYPE_UNKNOWN"]);
  });

  it("an order that is too small, not the first, unconfirmed, or never made", async () => {
    const a = await w.inviter();
    const small = await w.friend(a.code);
    await w.finished(small, { teas: 3 });
    await w.jobs();
    expect(await w.referral(small)).toMatchObject({ status: "REFUSED", reason: "FOOD_TOO_LITTLE" });
    await w.finished(small);
    await w.jobs();
    expect((await w.referral(small)).status).toBe("REFUSED");
    const quiet = await w.person();
    await join(a.code, quiet);
    await w.finished(quiet);
    await w.jobs();
    expect(await w.referral(quiet)).toMatchObject({ status: "REFUSED", reason: "PHONE_NOT_CONFIRMED" });
    const refused = await w.friend(a.code);
    const o = await w.placed(refused);
    await rejectOrder(w.board, staff, { orderId: o.id, expectedVersion: await w.version(o.id), reason: "TOO_BUSY" });
    await w.jobs();
    expect((await w.referral(refused)).status).toBe("JOINED"); // nothing was eaten or paid; the next one is the first
  });

  it("handed over without the code, or nobody came: a person has to look", async () => {
    await w.terms({ review_every_referral: false });
    try {
      const a = await w.inviter();
      const flags: string[][] = [];
      for (const handover of ["OVERRIDE", "NOBODY"] as const) {
        const b = await w.friend(a.code);
        await w.finished(b, { handover, card: null });
        await w.jobs();
        await w.days(8);
        const r = await w.referral(b);
        expect(r.status).toBe("REVIEW");
        flags.push(r.flags.filter((f) => f !== "MANY_AT_ONE_STORE")); // every test here orders at the same restaurant
        await approve(b, false);
        expect(await w.referral(b)).toMatchObject({ status: "REFUSED", reason: "STAFF", month: null });
      }
      expect(flags).toEqual([["HANDED_OVER_WITHOUT_CODE", "CARD_NOT_COMPARED"], ["CLOSED_BY_ITSELF", "CARD_NOT_COMPARED"]]);
      expect(await w.balance(a.id)).toEqual([0, 0]);
    } finally { await w.terms({ review_every_referral: true }); }
  });

  it("people who work at the restaurant earn nothing there", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    await w.db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role, created_at) SELECT merchant_id, $1, 'STAFF', now() FROM stores WHERE slug = 'boba-lab-king'", [b]);
    await w.finished(b);
    await w.jobs();
    expect(await w.referral(b)).toMatchObject({ status: "REFUSED", reason: "OWN_RESTAURANT" });
  });

  it("order, wait a day, refund: refused, and the money set aside is free again", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    const order = await w.finished(b);
    const before = await w.used();
    await w.jobs();
    await w.refund(order, 100);
    await w.days(1);
    expect(await w.referral(b)).toMatchObject({ status: "REFUSED", reason: "REFUNDED", month: null });
    expect(await w.used()).toBe(before);
    await w.days(10);
    expect([await w.balance(a.id), await w.balance(b)]).toEqual([[0, 0], [0, 0]]);
  });

  it("a refund that starts while a person approves: nothing is paid", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    const order = await w.finished(b);
    await w.jobs();
    await w.days(7);
    await w.refund(order, 2938);
    await approve(b);
    expect([(await w.referral(b)).status, await w.balance(a.id), await w.balance(b)]).toEqual(["REFUSED", [0, 0], [0, 0]]);
  });

  it("EC-267: refunded on day 8: what isn't spent goes, both stop earning until somebody allows it", async () => {
    const { a, b, order } = await paidPair();
    await w.accept((await w.placed(b)).id); // the friend already used theirs
    expect(await w.balance(b)).toEqual([0, 0]);
    await w.refund(order, 2938);
    await w.jobs();
    await w.jobs();
    expect([(await w.referral(b)).status, await w.balance(a), await w.balance(b)]).toEqual(["REVERSED", [0, 0], [0, 0]]);
    expect((await readMyInvite(w.growth, a)).link).toBeNull();
    const seen = (await getAdminGrowth(w.admin, w.ops())).stopped.map((s) => s.user_id);
    expect(seen).toEqual(expect.arrayContaining([a, b]));
    await allowEarningAgain(w.admin, w.ops(), a, "the restaurant forgot the drinks");
    expect((await readMyInvite(w.growth, a)).link).not.toBeNull();
    expect(await w.balance(a)).toEqual([0, 0]);
  });

  it("hiding the $5 in an open order, or getting it back through a refund, before the first order is refunded", async () => {
    const one = await paidPair();
    const open = await w.placed(one.b); // set aside for an order nobody answered yet
    await w.refund(one.order, 2938);
    await w.jobs();
    expect(await w.balance(one.b)).toEqual([0, 500]);
    await rejectOrder(w.board, staff, { orderId: open.id, expectedVersion: await w.version(open.id), reason: "TOO_BUSY" });
    await w.settle();
    await w.jobs();
    expect(await w.balance(one.b)).toEqual([0, 0]);
    const two = await paidPair();
    const eaten = await w.placed(two.b);
    await w.accept(eaten.id);
    await w.refund(two.order, 2938);
    await w.jobs();
    await w.refund(eaten.id, 2438);
    await w.jobs();
    expect(await w.balance(two.b)).toEqual([0, 0]);
  });

  it("a chargeback weeks later counts like a refund", async () => {
    const { a, b, order } = await paidPair();
    const p = await w.one<{ pi: string; account: string }>("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [order]);
    await w.days(20);
    await onDispute(w.h.sys, `dp_${order}`, p.pi, p.account, { amountCents: 2938, reason: "fraudulent", status: "needs_response", evidenceDueBy: null });
    await w.jobs();
    expect([(await w.referral(b)).status, await w.balance(a), await w.balance(b)]).toEqual(["REVERSED", [0, 0], [0, 0]]);
  });

  it("EC-259: delete the account and come back with the same phone or card: no second $5, and nothing is left behind", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code, "+16475557020");
    await w.finished(b, { phone: "+16475557020", card: "fp_again" });
    const before = await w.used();
    await w.jobs();
    await w.erase(b);
    await w.jobs();
    expect(await w.referral(b)).toMatchObject({ status: "REFUSED", reason: "ACCOUNT_DELETED", month: null });
    expect(await w.used()).toBe(before);
    const again = await w.person();
    await join(a.code, again);
    await expect(w.phone(again, "+16475557020")).rejects.toMatchObject({ details: { reason: "SEEN_BEFORE" } });
    const card = await w.friend(a.code);
    await w.finished(card, { card: "fp_again" });
    expect(await w.referral(card)).toMatchObject({ status: "REFUSED", reason: "SEEN_BEFORE" });
    await w.days(30);
    expect(await w.balance(a.id)).toEqual([0, 0]);
  });
});

describe("limits", () => {
  it("at most the month's number of friends per person, also when several finish at once", async () => {
    await w.terms({ per_month_max: 2 });
    try {
      const a = await w.inviter();
      const friends = [await w.friend(a.code), await w.friend(a.code), await w.friend(a.code)];
      for (const f of friends) await w.finished(f);
      await Promise.all([w.jobs(), w.jobs()]);
      const states = await Promise.all(friends.map((f) => w.referral(f)));
      expect(states.map((s) => s.reason ?? s.status).sort()).toEqual(["LIMIT", "ORDERED", "ORDERED"]);
    } finally { await w.terms({ per_month_max: 5 }); }
  });

  it("EC-258: the month runs out after the order: that money was already set aside, so both are paid", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    await w.finished(b);
    await w.jobs();
    await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = used_cents");
    await w.days(7);
    await approve(b);
    expect([await w.balance(a.id), await w.balance(b)]).toEqual([[500, 0], [500, 0]]);
  });

  it("the month's money is used up: they wait, invitations pause, and the next month pays the oldest first", async () => {
    const a = await w.inviter();
    const [b, c] = [await w.friend(a.code), await w.friend(a.code)];
    const { month } = await w.one<{ month: string }>("SELECT max(month)::text AS month FROM growth_budget_months");
    await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = used_cents + 999 WHERE month = $1", [month]);
    const used = await w.used(month);
    await w.finished(b);
    w.h.clock.advance(60_000);
    await w.finished(c);
    await w.jobs();
    expect([(await w.referral(b)).status, (await w.referral(c)).status, await w.used(month)]).toEqual(["QUEUED", "QUEUED", used]);
    expect((await readOffer(w.growth)).invitations).toBe("PAUSED");
    await w.db.owner.query("INSERT INTO growth_budget_months (month, limit_cents) SELECT (max(month) + interval '1 month')::date, 1500 FROM growth_budget_months"); // room for one
    w.h.clock.advance(31 * 86_400_000);
    await w.jobs();
    expect([(await w.referral(b)).status, (await w.referral(c)).status]).toEqual(["REVIEW", "QUEUED"]);
    await approve(b);
    expect(await w.balance(b)).toEqual([500, 0]);
  });

  it("the switch: nobody joins and nothing is paid, by a job or by a person; what waits goes on afterwards", async () => {
    const a = await w.inviter();
    const b = await w.friend(a.code);
    await w.finished(b);
    await w.jobs();
    await w.days(7);
    await w.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'growth.earn'");
    await expect(join(a.code, await w.person())).rejects.toMatchObject({ details: { reason: "PAUSED" } });
    await w.jobs();
    await expect(approve(b)).rejects.toMatchObject({ details: { reason: "EARNING_OFF" } });
    await w.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'growth.earn'");
    await approve(b);
    expect(await w.balance(b)).toEqual([500, 0]);
  });

  it("staff can't approve their own invitation", async () => {
    const { b } = await (async () => { const a = await w.inviter(); const x = await w.friend(a.code); await w.finished(x); await w.jobs(); await w.days(7); return { b: x }; })();
    const r = await w.referral(b);
    await expect(decideReferral(w.admin, { ...w.ops(), userId: b }, r.id, { approve: true, expected_version: r.version, note: "me" })).rejects.toMatchObject({ details: { reason: "COSIGN_REQUIRED" } });
    await expect(decideReferral(w.admin, w.ops("FINANCE"), r.id, { approve: true, expected_version: r.version, note: "no" })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });
});
