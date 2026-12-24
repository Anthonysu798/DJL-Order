// pay_with_saved_method (specs/06 §5.9b). Only the card our own widget draws may call it: the one-time code it needs
// travels in quote_order's `_meta`, which hosts don't show to the model.
import { z } from "zod";
import { Uuid } from "../auth/index.ts";
import { QuoteHash } from "../cart/index.ts";
import { CardBrand, ChargedState } from "./common.ts";

/** 256 random bits, base64url. */
export const ConfirmNonce = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** `_meta["maple/saved_pay"]` of quote_order: what the Pay button says, and the code that proves it was tapped. */
export const SavedPayOffer = z.strictObject({
  payment_method_ref: Uuid, brand: CardBrand, last4: z.string().regex(/^\d{4}$/),
  amount_cents: z.number().int().positive(), confirm_nonce: ConfirmNonce, expires_at: z.iso.datetime(),
  /** The terms the person agrees to by tapping Pay (S6). */
  terms_url: z.url().max(300),
  /** Who sells the food (04 §3.1). Only here, for our card: never in structuredContent or text. */
  seller: z.strictObject({ legal_name: z.string().max(200), address: z.string().max(300) }),
});
export type SavedPayOffer = z.infer<typeof SavedPayOffer>;

export const PayWithSavedMethodInput = z.strictObject({
  cart_id: Uuid, quote_id: Uuid, quote_hash: QuoteHash, payment_method_ref: Uuid,
  /** From the Pay button. Sending the same code again reads how that payment is going; it never pays twice. */
  confirm_nonce: ConfirmNonce.optional(),
});

/** Why the payment has to finish on our page. Fixed words; the bank's own reason is never passed on. */
export const SavedPayPageReason = z.enum(["DECLINED", "BANK_CHECK", "NOT_SENT"]);

export const PayWithSavedMethodOutput = z.strictObject({
  /** SENDING: no answer yet, ask again. PLACED: the restaurant has the order. PAY_ON_PAGE: nothing is held, use the link. */
  state: z.enum(["SENDING", "PLACED", "PAY_ON_PAGE"]),
  charged: ChargedState,
  total_cents: z.number().int(),
  order: z.strictObject({ order_id: Uuid, short_code: z.string().max(12) }).optional(),
  reason: SavedPayPageReason.optional(),
  message: z.string().max(240),
});
export type PayWithSavedMethodOutput = z.infer<typeof PayWithSavedMethodOutput>;
