// Component smoke tests rendered to static markup (react-dom/server), as the board does: apps/web has no jsdom, so
// these check what each state renders; token, poll and view-model logic are covered by the tests beside them.
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ORDER_ID, trackedOrder } from "./trackingFixture.ts";
import type { CancelResult, TrackedOrder } from "./trackingModel.ts";
import { LinkInvalid, LoadError, TestOrderNotice, TrackingSkeleton } from "./TrackingStates.tsx";
import { TrackingView } from "./TrackingView.tsx";

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const noop = () => undefined;
const TOKEN = `${"a".repeat(32)}.${"b".repeat(43)}`;

function view(order: TrackedOrder, extra: { cancelResult?: CancelResult; token?: string | null; locale?: Locale; stale?: number } = {}) {
  return html(
    <TrackingView orderId={ORDER_ID} order={order} timeZone="America/Toronto" code={order.short_code ?? null}
      token={extra.token === undefined ? TOKEN : extra.token} staleSinceMs={extra.stale ?? null} assistant="CLAUDE"
      cancelResult={extra.cancelResult ?? null} onCancelResult={noop} courierChoice={null} onCourierChoice={noop} onGone={noop} />,
    extra.locale,
  );
}

describe("TrackingView", () => {
  it("waiting: store, code, big status line, at the first step, the hold in words, total from the server, cancel offered", () => {
    const out = view(trackedOrder());
    const words = text(out);
    expect(words).toContain("Chatime Yonge");
    expect(words).toContain("Order K7P-2QX");
    expect(out).toMatch(/<h1[^>]*>Waiting for Chatime Yonge to accept<\/h1>/);
    expect(words).toContain("Ready around 1:42");
    expect(out).toMatch(/aria-current="step"[^>]*>.*?Order sent/);
    expect(words).toContain("Your card is only held for $57.23");
    expect(words).toContain("Total $57.23");
    expect(words).toContain("Cancel order");
    expect(words).toContain("Your chat in Claude can track this order too");
    expect(out).toContain('aria-live="polite"');
    expect(out).not.toContain(TOKEN); // the capability never reaches the markup
  });
  it("ready: the pickup code is prominent with counter instructions; no cancel", () => {
    const out = view(trackedOrder({ stage: "READY_FOR_PICKUP", pickup_code: "4821", charged: "CHARGED", can_cancel: false }));
    const words = text(out);
    expect(words).toContain("Your order is ready");
    // One box per character, read out one by one.
    expect(words).toContain("Pickup code Show this code at the counter. 4 8 2 1");
    expect(out).toMatch(/<p class="code">.*?<b aria-hidden="true"[^>]*>4<\/b>/);
    expect(words).toContain("Your card was charged.");
    expect(words).not.toContain("Ready around");
    expect(words).not.toContain("Cancel order");
  });
  it("EC-121: no courier found: says so, drops the old arrival time and offers pickup or a full refund", () => {
    const words = text(view(trackedOrder({ fulfillment: "DELIVERY", stage: "COURIER_ON_THE_WAY_TO_RESTAURANT", charged: "CHARGED", can_cancel: false, no_courier: true })));
    expect(words).toContain("We couldn't find a courier");
    expect(words).toContain("Pick it up instead");
    expect(words).toContain("Cancel for a full refund");
    expect(words).not.toContain("heading to");
    expect(words).not.toContain("Arriving around");
  });
  it("canceled with a voided hold: red end step and 'you weren't charged'", () => {
    const out = view(trackedOrder({ stage: "CANCELED", charged: "NOT_CHARGED", can_cancel: false, eta: undefined }));
    const words = text(out);
    expect(words).toContain("Order canceled");
    expect(words).toContain("You weren't charged. Any hold on your card will disappear in a few days.");
    expect(out).toMatch(/<li class="pg-s end">.*?Canceled/);
    expect(out).not.toContain("oc-stage"); // no picture for an order that ended early
    expect(words).not.toContain("Ready around");
  });
  it("shows the cancel outcome in plain words", () => {
    const requested = text(view(trackedOrder({ stage: "PREPARING", can_cancel: false }), { cancelResult: { result: "CANCEL_REQUESTED", stage: "PREPARING" } }));
    expect(requested).toContain("We asked Chatime Yonge to cancel. They've already started, so it's their call.");
    const done = text(view(trackedOrder({ stage: "CANCELED", charged: "NOT_CHARGED" }), { cancelResult: { result: "CANCELED_NOT_CHARGED", stage: "CANCELED" } }));
    expect(done).toContain("Your order is canceled. You weren't charged.");
  });
  it("the restaurant's own driver: never 'courier', their first name, and the code for the door until it is over (DLV-017)", () => {
    const own = { fulfillment: "DELIVERY", charged: "CHARGED", can_cancel: false, delivered_by: "RESTAURANT", courier_name: "Sam", dropoff_code: "9090" } as const;
    const ready = text(view(trackedOrder({ ...own, stage: "COURIER_ON_THE_WAY_TO_RESTAURANT" })));
    expect(ready).toContain("Your order is ready for the driver");
    const out = text(view(trackedOrder({ ...own, stage: "OUT_FOR_DELIVERY" })));
    expect(out).toContain("Sam from Chatime Yonge has your order.");
    expect(out).toContain("9 0 9 0");
    expect(out).toContain("Sam Driver from Chatime Yonge");
    expect(ready + out).not.toMatch(/courier/i);
    expect(text(view(trackedOrder({ ...own, stage: "DELIVERED" })))).not.toContain("9 0 9 0");
  });
  it("delivery shows status text on the five-stop green line", () => {
    const out = view(trackedOrder({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY", charged: "CHARGED", can_cancel: false }));
    expect(text(out)).toContain("Your order is on the way");
    expect(text(out)).toContain("Arriving around");
    expect((out.match(/<li/g) ?? []).length).toBe(5);
  });
  it("the pill names the stage, the picture is decorative, and a platform courier is named once known", () => {
    const out = view(trackedOrder({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY", charged: "CHARGED", can_cancel: false, delivered_by: "COURIER", courier_name: "Ana" }));
    expect(out).toMatch(/<p class="oc-st live"><span class="oc-dot"><\/span>On the way<\/p>/);
    expect(out).toMatch(/<span class="oc-stage" aria-hidden="true"><img class="oc-art"[^>]*alt=""/);
    expect(text(out)).toContain("Ana Your courier");
    expect(out).not.toMatch(/<svg[^>]*class="[^"]*map|class="lm/); // no map: the API has no positions
  });
  it("the receipt waits until the card is charged; order again is for a signed-in customer only", () => {
    expect(view(trackedOrder())).not.toContain("/receipt");
    const charged = view(trackedOrder({ stage: "PREPARING", charged: "CHARGED", can_cancel: false }));
    expect(charged).toContain(`href="/o/${ORDER_ID}/receipt"`);
    expect(text(charged)).not.toContain("Order again"); // nobody is signed in outside the frame
  });
  it("help opens our own page whatever support_url says; without a link token the signed-in person can still cancel", () => {
    const out = view(trackedOrder({ support_url: "javascript:alert(1)" }), { token: null });
    expect(out).not.toContain("javascript:");
    expect(out).toContain(`href="/help/orders/${ORDER_ID}"`);
    expect(text(out)).toContain("Cancel order");
  });
  it("a stale refresh says so with the time it last worked", () => {
    expect(text(view(trackedOrder(), { stale: Date.parse("2026-12-21T18:30:00.000Z") }))).toContain("Couldn't refresh. Showing the status from 1:30");
  });
  it("renders in Chinese", () => {
    expect(text(view(trackedOrder({ stage: "PREPARING", can_cancel: false }), { locale: "zh-Hans" }))).toContain("Chatime Yonge 正在制作您的订单");
  });
});

describe("tracking states", () => {
  it("invalid link: one calm message for wrong, expired or unknown", () => {
    expect(text(html(<LinkInvalid />))).toContain("This link has expired or isn't valid");
  });
  it("load error offers a retry; skeleton announces loading; test notice is visible", () => {
    expect(text(html(<LoadError onRetry={noop} />))).toContain("Try again");
    expect(html(<TrackingSkeleton />)).toContain('aria-busy="true"');
    expect(text(html(<TestOrderNotice />))).toContain("Test order, no real charge");
  });
});
