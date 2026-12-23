// Cards kept for paying from a chat (04 §9, 06 §5.9b, 07 §8.4): /v1/me/cards. The card number and code go from the
// browser straight to Stripe; nothing here can carry them.
import { z } from "zod";
import { Uuid } from "../auth/index.ts";
import { LocaleCode } from "../locale/index.ts";
import { CardBrand } from "../mcp/index.ts";

export const SavedCard = z.strictObject({
  card_id: Uuid, brand: CardBrand, last4: z.string().regex(/^\d{4}$/),
  exp_month: z.number().int().min(1).max(12), exp_year: z.number().int().min(2020).max(2100),
  /** The person ticked "Allow payment from chat" for this card. */
  chat_allowed: z.boolean(),
  /** READY, or why a chat has to send them to the payment page: too old, or typed on our page more than 30 days ago. */
  state: z.enum(["READY", "EXPIRED", "CHECK_DUE"]),
});
export type SavedCard = z.infer<typeof SavedCard>;
export const SavedCards = z.strictObject({
  cards: z.array(SavedCard).max(10),
  /** Off while no assistant may use saved cards; the page then says so instead of offering a box that does nothing. */
  chat_payment_available: z.boolean(),
});
export type SavedCards = z.infer<typeof SavedCards>;

export const StartCardSetupResult = z.strictObject({
  provider: z.enum(["stripe", "mock"]), setup_id: z.string().max(255), client_secret: z.string().max(500), publishable_key: z.string().max(255).nullable(),
});
export type StartCardSetupResult = z.infer<typeof StartCardSetupResult>;

/** Sent after Stripe accepted the card. We read the result from Stripe again; the browser only names it. */
export const FinishCardSetupBody = z.strictObject({
  setup_id: z.string().regex(/^[A-Za-z0-9_]{8,255}$/),
  allow_chat: z.boolean().default(false),
  locale: LocaleCode,
});
export type FinishCardSetupBody = z.infer<typeof FinishCardSetupBody>;

export const SetCardChatBody = z.strictObject({ allowed: z.boolean(), locale: LocaleCode });
export type SetCardChatBody = z.infer<typeof SetCardChatBody>;
