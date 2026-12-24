// The restaurant reads on the order who bills it for the courier, and what a price rise cost on top (M11 §4.6).
import type { BoardOrder } from "@maple/contracts";
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliveryLine } from "./DeliveryPart.tsx";
import { testOrder } from "./testOrder.ts";

const text = (locale: "en-CA" | "fr-CA" | "zh-Hans" | "zh-Hant", own_bill?: NonNullable<BoardOrder["delivery"]>["own_bill"]) => {
  const order: BoardOrder = { ...testOrder(), status: "ACCEPTED", fulfillment_type: "DELIVERY", delivery: { by: "COURIER", step: "WAITING", driver_id: null, person: null, eta: null, can_assign: false, problems: [], ...(own_bill ? { own_bill } : {}) } };
  return renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}><DeliveryLine order={order} timeZone="America/Toronto" /></I18nProvider>).replace(/<[^>]+>/g, " ");
};

describe("who the courier company bills", () => {
  it("names the company, and the amount only when there is one, in four languages", () => {
    expect(text("en-CA")).not.toContain("bills you");
    expect(text("en-CA", { company: "UBER_DIRECT", extra_cents: 0 })).toMatch(/Uber Direct bills you for this courier\.\s*$/);
    for (const locale of ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"] as const) {
      const said = text(locale, { company: "UBER_DIRECT", extra_cents: 250 });
      expect(said, locale).toContain("Uber Direct");
      expect(said, locale).toMatch(/2[.,]50/);
      expect(said, locale).not.toContain("couriers.bill");
    }
  });
});
