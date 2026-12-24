// @vitest-environment jsdom
// Paying with a saved card from the card in the chat (06 §5.9b): one tap, one payment, and a plain sentence for every end.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "@maple/i18n/agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeBridge, ok, paidStates, sampleCart, sampleCheckout, sampleOffer, sampleOrder, samplePay, sampleQuote, toolError, type FakeBridge,
} from "../../samples/index.ts";
import { CheckoutCard } from "../checkout-card/CheckoutCard.tsx";
import { CartView } from "./CartView.tsx";

const PAY = "Pay $40.67 with Visa ••4242";
const quoted = (offer: unknown = sampleOffer, quote: unknown = sampleQuote) => ok(quote, { "maple/cart": sampleCart, "maple/saved_pay": offer });
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const payments = (b: FakeBridge) => b.calls.filter((c) => c.name === "pay_with_saved_method");
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function tapPay(bridge: FakeBridge) {
  render(<CartView outcome={quoted()} bridge={bridge} />);
  fireEvent.click(screen.getByRole("button", { name: PAY }));
  await pass(0);
}

/** No way to start another payment is on the card. */
function expectNoSecondPayment() {
  for (const name of [/^Pay/, /^Checkout/, "Use another way to pay", "Get total"]) expect(button(name)).toBeNull();
}

beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-23T17:00:00Z") }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the offer", () => {
  it("shows amount and card on the button, with the link as the quiet second way", async () => {
    const bridge = fakeBridge({ create_checkout_link: ok(sampleCheckout) });
    render(<CartView outcome={quoted()} bridge={bridge} />);
    expect(button(PAY)).toBeTruthy();
    expect(button(/Checkout ·/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use another way to pay" }));
    await pass(0);
    expect(bridge.links).toEqual([sampleCheckout.checkout_url]);
    expect(payments(bridge)).toEqual([]);
  });

  it("S6: names the legal seller and its address above the button; without them there is no button", () => {
    render(<CartView outcome={quoted()} bridge={fakeBridge()} />);
    const seller = screen.getByText("Sold by Maple Noodle Bar Inc., 120 King St W, Toronto, ON M5H 1J9");
    expect(seller.compareDocumentPosition(screen.getByRole("button", { name: PAY })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    render(<CartView outcome={quoted({ ...sampleOffer, seller: undefined })} bridge={fakeBridge()} />);
    expect(button(PAY)).toBeNull();
  });

  it("S6: the terms stand with the button and open in the browser; without them there is no button", async () => {
    const bridge = fakeBridge();
    render(<CartView outcome={quoted()} bridge={bridge} />);
    expect(screen.getByText(/By paying, you agree to the DJL Order terms of use/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Read the terms" }));
    await pass(0);
    expect(bridge.links).toEqual([sampleOffer.terms_url]);
    cleanup();
    render(<CartView outcome={quoted({ ...sampleOffer, terms_url: undefined })} bridge={bridge} />);
    expect(button(PAY)).toBeNull();
  });

  it.each([
    ["no offer", null, sampleQuote],
    ["another amount", { ...sampleOffer, amount_cents: 4066 }, sampleQuote],
    ["an expired offer", { ...sampleOffer, expires_at: "2026-12-23T16:59:59Z" }, sampleQuote],
    ["a malformed offer", { ...sampleOffer, last4: "<b>1" }, sampleQuote],
    ["a delivery estimate", sampleOffer, { ...sampleQuote, quote_kind: "PROVISIONAL" }],
  ])("%s: the card stays as it was", (_name, offer, quote) => {
    render(<CartView outcome={quoted(offer, quote)} bridge={fakeBridge()} />);
    expect(button(/^Pay/)).toBeNull();
    expect(button("Checkout · $40.67")).toBeTruthy();
  });

  it("comes with a new total asked for in the card, and in the card quote_order opens", async () => {
    const bridge = fakeBridge({ quote_order: quoted() });
    render(<CartView outcome={ok(sampleCart)} bridge={bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Get total" }));
    await pass(0);
    expect(button(PAY)).toBeTruthy();
    cleanup();
    render(<CheckoutCard outcome={quoted()} bridge={fakeBridge()} timeZone={undefined} />);
    expect(button(PAY)).toBeTruthy();
  });

  it("reads right in every language", () => {
    for (const [locale, name] of [["fr-CA", /^Payer 40,67\s\$ avec Visa ••4242$/], ["zh-Hans", "用 Visa ••4242 支付 $40.67"], ["zh-Hant", "用 Visa ••4242 支付 $40.67"]] as const) {
      render(<I18nProvider locale={locale}><CartView outcome={quoted()} bridge={fakeBridge()} /></I18nProvider>);
      expect(button(name)).toBeTruthy();
      cleanup();
    }
  });
});

describe("the tap", () => {
  it("a double tap sends once, with exactly what the server offered, and locks the card", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: samplePay.sending });
    render(<CartView outcome={quoted()} bridge={bridge} />);
    const pay = screen.getByRole("button", { name: PAY });
    act(() => { pay.click(); pay.click(); });
    await pass(0);
    expect(payments(bridge)).toEqual([{ name: "pay_with_saved_method", args: {
      cart_id: sampleCart.cart_id, quote_id: sampleQuote.quote_id, quote_hash: sampleQuote.quote_hash,
      payment_method_ref: sampleOffer.payment_method_ref, confirm_nonce: sampleOffer.confirm_nonce,
    } }]);
    expect(screen.getByRole("button", { name: PAY })).toHaveProperty("disabled", true);
    expect(button("Use another way to pay")).toBeNull();
    expect(screen.getByRole("button", { name: "Remove Dan dan noodles" })).toHaveProperty("disabled", true);
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("Sending your order. This takes a few seconds.");
    expect(document.body.textContent).not.toMatch(/paid|with the restaurant/i);
  });

  it("asks again with the same code every two seconds until the order exists, then shows the order", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: [samplePay.sending, samplePay.sending, samplePay.placed], get_order_status: ok({ ...sampleOrder, stage: "WAITING_FOR_RESTAURANT" }) });
    await tapPay(bridge);
    await pass(2_000);
    expect(payments(bridge)).toHaveLength(2);
    expect(document.body.textContent).not.toContain("M-4821");
    await pass(2_000);
    expect(new Set(payments(bridge).map((c) => c.args.confirm_nonce))).toEqual(new Set([sampleOffer.confirm_nonce]));
    expect(screen.getByRole("heading", { name: "Sent to the restaurant, waiting for them to accept" })).toBeTruthy();
    expect(screen.getByText(/Order M-4821/)).toBeTruthy();
    expect(bridge.calls.at(-1)).toEqual({ name: "get_order_status", args: { order_id: sampleOrder.order_id } });
    await pass(30_000);
    expect(payments(bridge)).toHaveLength(3);
    expectNoSecondPayment();
  });

  it("shows the order from the payment's own answer when its status can't be read", async () => {
    await tapPay(fakeBridge({ pay_with_saved_method: samplePay.placed }));
    expect(screen.getByRole("heading", { name: "Your order is with the restaurant" })).toBeTruthy();
    expect(screen.getByText(/Order M-4821/)).toBeTruthy();
    expect(screen.getByText("A hold is on the card; it is charged when the restaurant accepts")).toBeTruthy();
  });

  it("says so when it is slow, and stops asking after three minutes without offering another payment", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: samplePay.sending });
    await tapPay(bridge);
    await pass(21_000);
    expect(screen.getByText("Still waiting for the bank. Please don't pay again; this updates by itself.")).toBeTruthy();
    await pass(180_000);
    expect(screen.getByText(/We don't know yet if the payment went through/)).toBeTruthy();
    expectNoSecondPayment();
    const asked = payments(bridge).length;
    expect(asked).toBeLessThanOrEqual(45);
    await pass(60_000);
    expect(payments(bridge)).toHaveLength(asked);
  });
});

describe("how it can end without an order", () => {
  it.each([
    ["declined", "Your bank declined this card. Nothing was charged. Use another way to pay.", "Use another way to pay"],
    ["bank check", "Your bank wants to check that it's you. Nothing was charged. Finish on the payment page.", "Pay securely on DJL Order"],
    ["not sent", "The payment didn't go through and nothing was charged. Use the payment page.", "Pay securely on DJL Order"],
    ["not allowed", "This order can't be paid with your saved card here. Nothing was charged. Use the payment page.", "Pay securely on DJL Order"],
    ["expired", "This total ran out before you paid. Nothing was charged. Get a new total, then pay.", "Get total"],
    ["price changed", "The price or the menu changed. Nothing was charged. Get a new total, then pay.", "Get total"],
    ["dish gone", "Something in your cart is no longer available. Nothing was charged. Remove it, then get a new total.", "Get total"],
    ["restaurant paused", "The restaurant has paused orders for now. Nothing was charged. Try again later or ask for another restaurant.", "Get total"],
    ["already paying", "A payment for this cart has already started. Please don't pay again. Ask about your order.", "Ask about my order"],
    ["unknown", "We don't know yet if the payment went through. Please don't pay again. Check again, or ask about your order.", "Check again"],
    ["no tools", "This chat app can't take the payment here. Nothing was charged. Ask for the payment link.", "Ask for the payment link"],
  ] as const)("%s", async (state, sentence, next) => {
    const bridge = paidStates[state].bridge();
    await tapPay(bridge);
    expect(screen.getByRole(state === "declined" ? "alert" : "status").textContent).toBe(sentence);
    expect(button(next)).toBeTruthy();
    expect(button(PAY)).toBeNull();
    expect(document.querySelectorAll(".w-btn--primary").length).toBeLessThanOrEqual(1);
    expect(payments(bridge)).toHaveLength(1);
    if (state === "unknown" || state === "already paying") expectNoSecondPayment();
  });

  it("keeps the keyboard in the card when the tapped button is gone, and leaves it alone when the person moved on", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: samplePay.declined });
    render(<><CartView outcome={quoted()} bridge={bridge} /><input aria-label="elsewhere" /></>);
    screen.getByRole("button", { name: PAY }).focus();
    fireEvent.click(screen.getByRole("button", { name: PAY }));
    await pass(0);
    expect(document.activeElement?.className).toBe("w-pay");
    cleanup();
    render(<><CartView outcome={quoted()} bridge={fakeBridge({ pay_with_saved_method: samplePay.declined })} /><input aria-label="elsewhere" /></>);
    screen.getByRole("textbox").focus();
    fireEvent.click(screen.getByRole("button", { name: PAY }));
    await pass(0);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("declined: the link pays for the same total", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: samplePay.declined, create_checkout_link: ok(sampleCheckout) });
    await tapPay(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Use another way to pay" }));
    await pass(0);
    expect(bridge.calls.at(-1)?.args).toMatchObject({ quote_id: sampleQuote.quote_id, quote_hash: sampleQuote.quote_hash });
    expect(bridge.links).toEqual([sampleCheckout.checkout_url]);
  });

  it("expired: a new total brings a new offer", async () => {
    const next = { ...sampleOffer, amount_cents: 4100, confirm_nonce: "N".repeat(43) };
    const bridge = fakeBridge({ pay_with_saved_method: [toolError("QUOTE_EXPIRED", "x"), samplePay.sending], get_cart: ok(sampleCart), quote_order: quoted(next, { ...sampleQuote, total_cents: 4100 }) });
    await tapPay(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Get total" }));
    await pass(0);
    fireEvent.click(screen.getByRole("button", { name: "Pay $41.00 with Visa ••4242" }));
    await pass(0);
    expect(payments(bridge).map((c) => c.args.confirm_nonce)).toEqual([sampleOffer.confirm_nonce, next.confirm_nonce]);
  });

  it("unknown: Check again uses the same code and can still find the order", async () => {
    const bridge = fakeBridge({ pay_with_saved_method: [toolError("HOST_CALL_FAILED", ""), toolError("CONFIRMATION_REQUIRED", "x"), samplePay.placed] });
    await tapPay(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await pass(0);
    expect(screen.getByText(/We don't know yet/)).toBeTruthy(); // this refusal can't rule out the first call
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await pass(0);
    expect(screen.getByText("Your order is with the restaurant")).toBeTruthy();
    expect(new Set(payments(bridge).map((c) => c.args.confirm_nonce)).size).toBe(1);
  });
});

describe("the one-time code", () => {
  it("is never on the page, in a log, the widget state or what the model reads", async () => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    for (const [name, state] of Object.entries(paidStates)) {
      const bridge = state.bridge();
      render(<CartView outcome={state.outcome} bridge={bridge} />);
      if (state.tap) fireEvent.click(screen.getByRole("button", { name: PAY }));
      await pass(5_000);
      const seen = JSON.stringify([document.documentElement.outerHTML, bridge.saved, bridge.contexts, bridge.messages, bridge.links, logs.map((l) => l.mock.calls)]);
      expect(seen, name).not.toContain(sampleOffer.confirm_nonce);
      expect(bridge.calls.filter((c) => c.name !== "pay_with_saved_method" && JSON.stringify(c.args).includes(sampleOffer.confirm_nonce)), name).toEqual([]);
      cleanup();
    }
    logs.forEach((l) => l.mockRestore());
  });
});
