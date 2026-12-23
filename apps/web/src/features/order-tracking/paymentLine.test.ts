import type { useT } from "@maple/i18n";
import { getTranslator } from "@maple/i18n/server";
import { describe, expect, it } from "vitest";
import { paymentLine } from "./paymentLine.ts";

const t = getTranslator("en-CA") as unknown as ReturnType<typeof useT>;
const card = { brand: "visa", last4: "4242" } as const;

describe("payment line (07 UX-007)", () => {
  it("names the card once money moved", () => {
    expect(paymentLine(t, "charged", "$24.80", card)).toBe("Charged to Visa ••4242.");
    expect(paymentLine(t, "refunded", "$24.80", card)).toContain("Refunded in full to Visa ••4242.");
    expect(paymentLine(t, "charged", "$24.80", { brand: "other", last4: "0001" })).toBe("Charged to card ••0001.");
  });

  it("keeps the plain sentence without a card, and before the charge", () => {
    expect(paymentLine(t, "charged", "$24.80", undefined)).toBe("Your card was charged.");
    expect(paymentLine(t, "hold", "$24.80", card)).toBe("Your card is only held for $24.80. You're charged when the restaurant accepts.");
  });
});
