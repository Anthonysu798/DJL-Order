// Pseudo-locale en-XA (07 §8, M8) on the customer tracking page: every word a person reads must come from the catalog,
// so it renders accented inside ⟦…⟧. Anything plain is a hard-coded string. Order data (store, items, code) is allowed.
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ORDER_ID, trackedOrder } from "./trackingFixture.ts";
import { LinkInvalid, LoadError, TestOrderNotice, TrackingSkeleton } from "./TrackingStates.tsx";
import { TrackingView } from "./TrackingView.tsx";

const DATA = /Chatime Yonge|Taro Milk Tea|Popcorn Chicken|K7P-2QX|DJL Order/g;
const pseudo = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")} pseudo>{node}</I18nProvider>);
/** Visible text with catalog strings (⟦…⟧), order data and attribute values removed; what is left must have no words. */
function plainWords(markup: string): string[] {
  const visible = markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  return visible.replace(/⟦[^⟧]*⟧/g, " ").replace(DATA, " ").match(/[A-Za-z]{3,}/g) ?? [];
}
const noop = () => undefined;

describe("tracking page in pseudo-locale (M8)", () => {
  it("has no hard-coded words in any state", () => {
    const order = trackedOrder();
    const views = [
      <TrackingView key="v" orderId={ORDER_ID} order={order} timeZone="America/Toronto" code="K7P-2QX" token={`${"a".repeat(32)}.${"b".repeat(43)}`}
        staleSinceMs={null} assistant="CLAUDE" cancelResult={null} onCancelResult={noop} courierChoice={null} onCourierChoice={noop} onGone={noop} />,
      <TrackingView key="n" orderId={ORDER_ID} order={trackedOrder({ fulfillment: "DELIVERY", stage: "PREPARING", no_courier: true })} timeZone="America/Toronto" code="K7P-2QX" token={null}
        staleSinceMs={null} assistant={null} cancelResult={null} onCancelResult={noop} courierChoice="PICKUP" onCourierChoice={noop} onGone={noop} />,
      <TestOrderNotice key="t" />, <TrackingSkeleton key="s" />, <LinkInvalid key="l" />, <LoadError key="e" onRetry={noop} />,
    ];
    for (const node of views) expect(plainWords(pseudo(node))).toEqual([]);
  });

  it("catches a hard-coded string (the check itself works)", () => {
    expect(plainWords(pseudo(<p>Order placed</p>))).toEqual(["Order", "placed"]);
  });
});
