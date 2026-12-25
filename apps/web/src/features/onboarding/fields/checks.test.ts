// The rules behind the red messages of setup: what counts as wrong, and which sentence says so.
import { describe, expect, it } from "vitest";
import { agreementProblems, businessProblems, storeProblems } from "./checks.ts";

const business = { legal: "Pho Linh Inc.", email: "owner@pholinh.test", phone: "416 555 0134", gst: "", bn: "" };
const store = { name: "Pho Linh", street: "12 Spadina Ave", city: "Toronto", postal: "m5v 2t6", phone: "(416) 555-0134" };

describe("business step", () => {
  it("passes a complete form, with the optional tax numbers left blank", () => {
    expect(Object.values(businessProblems(business)).every((p) => p === null)).toBe(true);
  });
  it("names each thing that is wrong", () => {
    expect(businessProblems({ legal: " ", email: "owner@", phone: "555", gst: "12345", bn: "1234" })).toEqual({
      legal: "onboarding.check.legalName", email: "onboarding.check.email", phone: "onboarding.check.phone", gst: "onboarding.check.gst", bn: "onboarding.check.bn",
    });
  });
  it("takes a well-formed GST/HST number and a nine-digit business number", () => {
    const p = businessProblems({ ...business, gst: "123456789 rt0001", bn: "123 456 789" });
    expect([p.gst, p.bn]).toEqual([null, null]);
  });
});

describe("store step", () => {
  it("passes a complete form", () => {
    expect(Object.values(storeProblems(store, "pho-linh")).every((p) => p === null)).toBe(true);
  });
  it("names each thing that is wrong", () => {
    expect(storeProblems({ name: "", street: "1", city: "", postal: "12345", phone: "" }, "ab")).toEqual({
      name: "onboarding.check.storeName", street: "onboarding.check.street", city: "onboarding.check.city", postal: "onboarding.check.postal",
      phone: "onboarding.check.phone", slug: "onboarding.check.slug",
    });
  });
});

describe("agreement step", () => {
  it("needs the box ticked and a name typed", () => {
    expect(agreementProblems({ accepted: false, name: " " })).toEqual({ accepted: "onboarding.check.accept", name: "onboarding.check.signature" });
    expect(agreementProblems({ accepted: true, name: "Linh Tran" })).toEqual({ accepted: null, name: null });
  });
});
