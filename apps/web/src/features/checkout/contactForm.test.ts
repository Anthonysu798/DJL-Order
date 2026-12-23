import { describe, expect, it } from "vitest";
import { toE164 } from "../phone-number/index.ts";
import { EMPTY_CONTACT, validateContact } from "./contactForm.ts";

describe("toE164", () => {
  it("normalises Canadian numbers", () => {
    expect(toE164("416-555-0100")).toBe("+14165550100");
    expect(toE164("(416) 555 0100")).toBe("+14165550100");
    expect(toE164("1 416 555 0100")).toBe("+14165550100");
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
  });
  it("rejects what can't be a number", () => {
    expect(toE164("555-0100")).toBeNull();
    expect(toE164("+0123")).toBeNull();
    expect(toE164("")).toBeNull();
  });
});

describe("validateContact (CHK-007)", () => {
  const good = { ...EMPTY_CONTACT, firstName: " Sam ", lastInitial: "k", email: "sam@example.com" };
  it("builds the body, phone optional for pickup, marketing off by default", () => {
    const r = validateContact(good, false);
    expect(r).toEqual({ ok: true, body: { email: "sam@example.com", phone: null, first_name: "Sam", last_initial: "K", marketing_opt_in: false } });
  });
  it("requires a phone for delivery and flags bad fields", () => {
    expect(validateContact(good, true)).toEqual({ ok: false, errors: { phone: "phoneRequired" } });
    const bad = validateContact({ ...EMPTY_CONTACT, lastInitial: "Ko", email: "nope", phone: "12" }, false);
    expect(bad).toEqual({ ok: false, errors: { firstName: "firstName", lastInitial: "lastInitial", email: "email", phone: "phone" } });
  });
  it("accepts a non-Latin initial and keeps an explicit opt-in", () => {
    const r = validateContact({ ...good, lastInitial: "王", marketing: true, phone: "4165550100" }, true);
    expect(r.ok && r.body.marketing_opt_in).toBe(true);
    expect(r.ok && r.body.phone).toBe("+14165550100");
  });
});
