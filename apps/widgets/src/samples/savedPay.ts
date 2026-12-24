// Paying with a saved card, made up: the offer, every answer of pay_with_saved_method, and one ready-made card per state
// for previews (06 §5.9b). `tap` names the button that leads to the state.
import type { ToolOutcome } from "../host/index.ts";
import type { PayAnswer, SavedPayOffer } from "../payloads/index.ts";
import { fakeBridge, ok, toolError, type FakeBridge } from "./fakeBridge.ts";
import { sampleCart, sampleOrder, sampleQuote } from "./payloads.ts";

export const sampleOffer: SavedPayOffer = {
  payment_method_ref: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a88", brand: "visa", last4: "4242", amount_cents: 4067,
  confirm_nonce: "SAMPLE-ONE-TIME-CODE-NOT-REAL-0000000000000", expires_at: "2030-01-01T00:00:00Z",
  terms_url: "https://maple.test/legal/terms",
  seller: { legal_name: "Maple Noodle Bar Inc.", address: "120 King St W, Toronto, ON M5H 1J9" },
};

const answer = (a: Partial<PayAnswer>): ToolOutcome => ok({ state: "SENDING", charged: "NOT_CHARGED", total_cents: 4067, message: "English text for the log", ...a });

export const samplePay = {
  sending: answer({}),
  placed: answer({ state: "PLACED", charged: "AUTHORIZED_HOLD", order: { order_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a87", short_code: "M-4821" } }),
  declined: answer({ state: "PAY_ON_PAGE", reason: "DECLINED" }),
  bankCheck: answer({ state: "PAY_ON_PAGE", reason: "BANK_CHECK" }),
  notSent: answer({ state: "PAY_ON_PAGE", reason: "NOT_SENT" }),
} as const;

interface PaidState {
  readonly outcome: ToolOutcome;
  readonly bridge: () => FakeBridge;
  readonly tap: boolean;
}

const quoted = ok(sampleQuote, { "maple/cart": sampleCart, "maple/saved_pay": sampleOffer });
const after = (reply: ToolOutcome): PaidState => ({
  outcome: quoted, tap: true, bridge: () => fakeBridge({ pay_with_saved_method: reply, get_cart: ok(sampleCart), get_order_status: ok({ ...sampleOrder, stage: "WAITING_FOR_RESTAURANT" }) }),
});

export const paidStates = {
  offered: { ...after(samplePay.sending), tap: false },
  "no offer": { ...after(samplePay.sending), outcome: ok(sampleQuote, { "maple/cart": sampleCart }), tap: false },
  sending: after(samplePay.sending),
  placed: after(samplePay.placed),
  declined: after(samplePay.declined),
  "bank check": after(samplePay.bankCheck),
  "not sent": after(samplePay.notSent),
  "not allowed": after(toolError("REQUIRES_CHECKOUT_PAGE", "x")),
  expired: after(toolError("QUOTE_EXPIRED", "x")),
  "price changed": after(toolError("QUOTE_MISMATCH", "x")),
  "dish gone": after(toolError("ITEM_UNAVAILABLE", "x")),
  "restaurant paused": after(toolError("STORE_PAUSED", "x")),
  "already paying": after(toolError("CART_LOCKED", "x")),
  unknown: after(toolError("HOST_CALL_FAILED", "")),
  "no tools": after(toolError("HOST_CANNOT_CALL", "")),
} as const satisfies Record<string, PaidState>;
