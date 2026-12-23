import { describe, expect, it } from "vitest";
import { dayStart, readFeeForm, today, type FeeForm } from "./feeForm.ts";

const ZONE = "America/Toronto";
const NOW = Date.parse("2027-01-15T17:00:00Z");
const form = (over: Partial<FeeForm> = {}): FeeForm => ({ oneStore: false, storeId: "", payer: "CUSTOMER", amount: "1.50", first: "2027-02-01", last: "", ...over });

describe("fee form (09 §6)", () => {
  it("days start at midnight in Toronto, in winter, in summer and around the clock changes", () => {
    const at = (d: string) => new Date(dayStart(d, ZONE)).toISOString();
    expect(at("2027-02-01")).toBe("2027-02-01T05:00:00.000Z");
    expect(at("2027-07-01")).toBe("2027-07-01T04:00:00.000Z");
    expect(at("2027-03-14")).toBe("2027-03-14T05:00:00.000Z");
    expect(at("2027-03-15")).toBe("2027-03-15T04:00:00.000Z");
    expect(at("2027-11-07")).toBe("2027-11-07T04:00:00.000Z");
    expect(at("2027-11-08")).toBe("2027-11-08T05:00:00.000Z");
    expect(today(Date.parse("2027-01-16T03:00:00Z"), ZONE)).toBe("2027-01-15");
  });

  it("turns the form into exact terms; the last day counts in full and today starts now", () => {
    expect(readFeeForm(form({ last: "2027-02-10" }), NOW, ZONE).terms).toEqual({ store_id: null, payer: "CUSTOMER", amount_cents: 150, effective_from: "2027-02-01T05:00:00.000Z", effective_to: "2027-02-11T05:00:00.000Z" });
    expect(readFeeForm(form({ payer: "NONE", amount: "", first: "2027-01-15" }), NOW, ZONE).terms).toMatchObject({ payer: "NONE", amount_cents: 0, effective_from: new Date(NOW).toISOString() });
  });

  it("names every field that is wrong", () => {
    expect(readFeeForm(form({ oneStore: true, storeId: "boba", amount: "5.01", first: "2027-01-14" }), NOW, ZONE).problems).toEqual(["store", "amount", "first"]);
    expect(readFeeForm(form({ amount: "0", last: "2027-01-31" }), NOW, ZONE)).toEqual({ problems: ["amount", "last"], terms: null });
  });
});
