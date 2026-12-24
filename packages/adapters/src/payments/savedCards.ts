// Cards a person keeps with us (specs/04 §9), on OUR platform account: one customer per person, no name or email in it.
// Card numbers go from the browser to the provider; only the label and ids come back here.
import type { PaymentIntentState } from "./types.ts";

export interface SavedCardFacts {
  readonly methodId: string;
  readonly customerId: string;
  /** As the provider spells it ("visa"); core maps it to our own list. */
  readonly brand: string;
  readonly last4: string;
  readonly expMonth: number;
  readonly expYear: number;
  /** Same value for the same card number, so a card typed twice is stored once. */
  readonly fingerprint: string | null;
}

/** REFUSED: the bank said no, or wants the person to confirm each time, which nobody can do from a chat. Nothing is kept. */
export type CardSaveResult =
  | { readonly kind: "SAVED"; readonly livemode: boolean; readonly checkedAt: Date; readonly card: SavedCardFacts }
  | { readonly kind: "REFUSED"; readonly reason: "DECLINED" | "BANK_CHECK" };

/** One payment with a kept card, held on the restaurant's account like any other order (ADR-007). */
export interface SavedCardCharge {
  readonly accountId: string;
  /** The card on OUR account; the adapter copies it to the restaurant's account for this one payment. */
  readonly customerId: string;
  readonly methodId: string;
  readonly checkoutId: string;
  readonly quoteId: string;
  readonly storeId: string;
  readonly amountCents: number;
  readonly applicationFeeCents: number;
  readonly statementDescriptorSuffix: string | null;
  readonly env: string;
}

/** REFUSED is an answer, not a failure: nothing is held, and the same card will not work without the person. */
export type SavedCardChargeResult =
  | { readonly kind: "INTENT"; readonly intent: PaymentIntentState }
  | { readonly kind: "REFUSED"; readonly reason: "BANK_CHECK" | "DECLINED"; readonly code: string | null };

export interface SavedCardsPort {
  createCardCustomer(userId: string, idempotencyKey: string): Promise<{ customerId: string; livemode: boolean }>;
  /** Asks the bank about the card behind a one-time token from the provider's own form, and keeps it for this customer. Our
   *  server asks, never the browser, so every card somebody tries passes our limits. Same key, same answer. */
  saveCard(customerId: string, cardToken: string, idempotencyKey: string): Promise<CardSaveResult>;
  /** Same key, same answer: asking again after a timeout never holds the money twice. */
  chargeSavedCard(req: SavedCardCharge, idempotencyKey: string): Promise<SavedCardChargeResult>;
  /** Every card the provider keeps for this customer, whether we know it or not. A customer that is gone has none. */
  listCards(customerId: string): Promise<readonly { readonly methodId: string; readonly createdAt: Date }[]>;
  /** Forgets the card. A card that is already gone counts as done. */
  detachCard(methodId: string): Promise<void>;
  /** Forgets the person and every card with them. Already gone counts as done. */
  deleteCardCustomer(customerId: string): Promise<void>;
}
