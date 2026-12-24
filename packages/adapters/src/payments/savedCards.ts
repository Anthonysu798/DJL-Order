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

export interface CardSetupState {
  readonly id: string;
  /** SUCCEEDED: the bank accepted it and it belongs to the customer. OPEN: the person hasn't finished. */
  readonly status: "SUCCEEDED" | "OPEN" | "CANCELED";
  readonly customerId: string | null;
  readonly livemode: boolean;
  readonly createdAt: Date;
  /** Set only when SUCCEEDED. */
  readonly card: SavedCardFacts | null;
}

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
  startCardSetup(customerId: string, idempotencyKey: string): Promise<{ setupId: string; clientSecret: string }>;
  retrieveCardSetup(setupId: string): Promise<CardSetupState>;
  /** Ends a setup nobody finished, so its form stops taking cards. One that is already finished or ended counts as done. */
  closeCardSetup(setupId: string): Promise<void>;
  /** Same key, same answer: asking again after a timeout never holds the money twice. */
  chargeSavedCard(req: SavedCardCharge, idempotencyKey: string): Promise<SavedCardChargeResult>;
  /** Forgets the card. A card that is already gone counts as done. */
  detachCard(methodId: string): Promise<void>;
  /** Forgets the person and every card with them. Already gone counts as done. */
  deleteCardCustomer(customerId: string): Promise<void>;
}
