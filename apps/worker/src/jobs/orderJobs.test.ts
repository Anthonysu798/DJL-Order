import { describe, expect, it } from "vitest";
import { renderNotification } from "./orderJobs.ts";

const vars = { code: "K7P-2QX", store: "Boba Lab", name: "Ana", track_url: "https://www.maple.test/o/x#t=y", ready_at: "", amount_cents: "1250" };
const CUSTOMER = ["order.placed", "order.accepted", "order.accepted_with_changes", "order.rejected", "order.expired", "order.ready", "order.delayed.1", "order.delayed.2", "order.cancel_declined", "order.canceled_after_accept", "order.canceled_by_restaurant", "refund.issued"];
const CUSTOMER_SMS = ["order.placed", "order.accepted_with_changes", "order.rejected", "order.expired", "order.ready", "order.delayed.1", "order.delayed.2", "order.canceled_by_restaurant"];
const MERCHANT_EMAIL = ["merchant.store_in_review", "store.live", "store.stop_lifted_paused", "store.orders_off_permit", "store.orders_off_area", "store.changes_requested", "store.rejected", "store.suspended", "team.invite"];
const ADMIN_EMAIL = ["admin.switch_on", "admin.switch_off"];
const PERMIT_EMAIL = ["permit.food_ending", "permit.insurance_ending", "permit.food_refused", "permit.insurance_refused"];
const MERCHANT_SMS = ["order.new", "order.missed", "store.auto_paused_missed_orders", "merchant.store_in_review"];

describe("notification templates (08 §6)", () => {
  for (const locale of ["en-CA", "zh-Hans", "zh-Hant", "fr-CA"] as const) {
    it(`every template renders in ${locale}, with the code and no unfilled placeholder`, () => {
      for (const t of CUSTOMER) {
        const m = renderNotification("CUSTOMER", t, locale, "EMAIL", vars);
        expect(m?.subject, t).toBeTruthy();
        expect(m?.body, t).toContain("K7P-2QX");
        expect(`${m?.subject} ${m?.body}`, t).not.toMatch(/\{[a-z_]+\}/);
      }
      for (const t of CUSTOMER_SMS) expect(renderNotification("CUSTOMER", t, locale, "SMS", vars)?.body, t).toContain("Boba Lab");
      const more = { ...vars, note: "Add photos", dashboard_url: "https://www.maple.test/en/m", sign_in_url: "https://www.maple.test/en/sign-in", key: "orders.new", scope: "GLOBAL" };
      for (const t of [...MERCHANT_EMAIL, ...ADMIN_EMAIL]) {
        const m = renderNotification("MERCHANT", t, locale, "EMAIL", more);
        expect(`${m?.subject} ${m?.body}`, t).toContain(MERCHANT_EMAIL.includes(t) ? "Boba Lab" : "orders.new");
        expect(`${m?.subject} ${m?.body}`, t).not.toMatch(/\{[a-z_]+\}/);
      }
      for (const t of PERMIT_EMAIL) { // EC-245: the day on the paper, not the day before it
        const m = renderNotification("MERCHANT", t, locale, "EMAIL", { ...more, starts_at: "2027-03-31T12:00:00.000Z", message: "Wrong number" });
        expect(`${m?.subject} ${m?.body}`, t).toMatch(t.endsWith("ending") ? /31/ : /Wrong number/);
        expect(`${m?.subject} ${m?.body}`, t).not.toMatch(/\{[a-z_]+\}/);
      }
      const off = renderNotification("MERCHANT", "store.stop_lifted_blocked", locale, "EMAIL", { ...more, blockers: "FOOD_PERMIT,AREA_CLOSED" });
      expect(off?.body.match(/^- .+$/gm)).toHaveLength(2); // what is missing, in words
      expect(off?.body).not.toMatch(/FOOD_PERMIT|\{[a-z_]+\}/);
      expect(renderNotification("MERCHANT", "admin.food_safety", locale, "EMAIL", more)?.body).toContain("GLOBAL");
      for (const t of MERCHANT_SMS) expect(renderNotification("MERCHANT", t, locale, "SMS", vars)?.body, t).toContain("Boba Lab");
    });
  }

  it("browser notices say the code and the stage only, in every language (07 §7)", () => {
    const facts = { ...vars, dropoff_code: "4821" };
    const steps = [...CUSTOMER.filter((t) => t !== "order.placed"), "order.out_for_delivery", "order.out_for_delivery_code", "order.delivered", "order.delivery_failed"];
    for (const locale of ["en-CA", "zh-Hans", "zh-Hant", "fr-CA"] as const) {
      for (const t of steps) {
        const m = renderNotification("CUSTOMER", t, locale, "PUSH", facts);
        expect(m?.subject, `${t} ${locale}`).toContain("K7P-2QX");
        expect(m?.body, `${t} ${locale}`).toBeTruthy();
        expect(`${m?.subject} ${m?.body}`, `${t} ${locale}`).not.toMatch(/\{|Boba|Ana|12[.,]50|4821|https?:/);
      }
      for (const t of ["order.placed", "support.reply"]) expect(renderNotification("CUSTOMER", t, locale, "PUSH", facts), t).toBeNull();
    }
  });

  it("staff messages, fee changes, food safety and account deletion have a full text in every language", () => {
    const facts = { ...vars, leave_url: "https://www.maple.test/waitlist/leave", place: "Ottawa", url: "https://www.maple.test/search", message: "Two teas are on us.", help_url: "https://www.maple.test/help/orders/x#t=y", dashboard_url: "https://www.maple.test/en/m", starts_at: "2027-02-01T05:00:00.000Z", key: "req-1", scope: "2027-02-01", last4: "4242", cards_url: "https://www.maple.test/account/payment-methods" };
    for (const locale of ["en-CA", "zh-Hans", "zh-Hant", "fr-CA"] as const) {
      for (const [who, t] of [["CUSTOMER", "support.reply"], ["CUSTOMER", "account.farewell"], ["CUSTOMER", "account.card_added"], ["CUSTOMER", "account.card_chat_on"], ["MERCHANT", "account.passkey_added"], ["MERCHANT", "admin.mfa_reset"], ["CUSTOMER", "waitlist.open"], ["MERCHANT", "waitlist.sign_up"], ["MERCHANT", "support.message"], ["MERCHANT", "payment.disputed"], ["MERCHANT", "payment.disputed_no_date"], ["MERCHANT", "fee.change_customer"], ["MERCHANT", "fee.change_merchant"],
        ["MERCHANT", "fee.change_off"], ["MERCHANT", "store.suspended_food_safety"], ["MERCHANT", "admin.deletion_blocked"]] as const) {
        const m = renderNotification(who, t, locale, "EMAIL", facts);
        expect(m?.subject, `${t} ${locale}`).toBeTruthy();
        expect(`${m?.subject} ${m?.body}`, `${t} ${locale}`).not.toMatch(/\{[a-z_]+\}/);
      }
    }
    expect(renderNotification("MERCHANT", "fee.change_merchant", "en-CA", "EMAIL", facts)?.subject).toBe("DJL Order's fee changes on Mon, Feb 1");
    expect(renderNotification("CUSTOMER", "support.reply", "en-CA", "EMAIL", facts)?.body).toContain("Two teas are on us.");
  });

  it("the person whose staff role changed is told what changed and who to ask, in every language", () => {
    for (const locale of ["en-CA", "zh-Hans", "zh-Hant", "fr-CA"] as const) {
      for (const t of ["admin.staff_granted_you", "admin.staff_role_changed_you", "admin.staff_revoked_you"]) {
        const m = renderNotification("MERCHANT", t, locale, "EMAIL", { role: "FINANCE" });
        expect(m?.subject, `${t} ${locale}`).toBeTruthy();
        expect(m?.body, `${t} ${locale}`).toContain("FINANCE");
        expect(`${m?.subject} ${m?.body}`, `${t} ${locale}`).not.toMatch(/\{[a-z_]+\}|https?:/);
      }
    }
    expect(renderNotification("MERCHANT", "admin.staff_revoked_you", "en-CA", "EMAIL", { role: "OPS" })?.body).toContain("reply to this email or ask a DJL Order admin");
  });

  it("a refund says how much, in the reader's own money format", () => {
    expect(renderNotification("CUSTOMER", "refund.issued", "en-CA", "EMAIL", vars)?.subject).toBe("$12.50 refunded for order K7P-2QX");
    expect(renderNotification("CUSTOMER", "refund.issued", "fr-CA", "EMAIL", vars)?.subject).toMatch(/12,50\s\$ remboursés/);
  });

  it("unknown templates send nothing rather than a raw key", () => {
    expect(renderNotification("CUSTOMER", "order.unknown", "en-CA", "EMAIL", vars)).toBeNull();
    expect(renderNotification("CUSTOMER", "order.accepted", "en-CA", "SMS", vars)).toBeNull(); // email-only template
  });
});
