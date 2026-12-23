import { describe, expect, it } from "vitest";
import { assertFeeNotice, feeChangeNeedsNotice, type FeeTerms } from "./feeChange.ts";

const terms = (payer: FeeTerms["payer"], cents: number): FeeTerms => ({ payer, amountCents: BigInt(cents) });
const start = new Date("2027-02-01T05:00:00Z");
const daysBefore = (n: number) => new Date(start.getTime() - n * 86_400_000);

describe("ADM-011: which fee changes need notice", () => {
  it.each([
    ["more for the customer", terms("CUSTOMER", 100), terms("CUSTOMER", 150), true],
    ["the restaurant starts paying the same amount", terms("CUSTOMER", 100), terms("MERCHANT", 100), true],
    ["the restaurant starts paying less than customers did", terms("CUSTOMER", 100), terms("MERCHANT", 50), true],
    ["nothing in force before", null, terms("CUSTOMER", 100), true],
    ["from free to paid", terms("NONE", 0), terms("CUSTOMER", 1), true],
    ["less for the customer", terms("CUSTOMER", 100), terms("CUSTOMER", 50), false],
    ["the customer pays instead of the restaurant", terms("MERCHANT", 100), terms("CUSTOMER", 100), false],
    ["free", terms("MERCHANT", 100), terms("NONE", 0), false],
  ])("%s", (_name, current, next, needed) => { expect(feeChangeNeedsNotice(current, next)).toBe(needed); });

  it("14 days to the second is enough; one second less, or no notice, is not", () => {
    expect(() => assertFeeNotice(true, daysBefore(14), start)).not.toThrow();
    expect(() => assertFeeNotice(true, new Date(daysBefore(14).getTime() + 1_000), start)).toThrow(/14 days/);
    expect(() => assertFeeNotice(true, null, start)).toThrow(/14 days/);
    expect(() => assertFeeNotice(false, null, start)).not.toThrow();
  });
});
