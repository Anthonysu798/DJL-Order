// Cards a person keeps with us (specs/04 §9), on OUR platform account: one customer per person, no name or email in it.
// Card numbers go from the browser to the provider; only the label and ids come back here.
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

export interface SavedCardsPort {
  createCardCustomer(userId: string, idempotencyKey: string): Promise<{ customerId: string; livemode: boolean }>;
  startCardSetup(customerId: string, idempotencyKey: string): Promise<{ setupId: string; clientSecret: string }>;
  retrieveCardSetup(setupId: string): Promise<CardSetupState>;
  /** Ends a setup nobody finished, so its form stops taking cards. One that is already finished or ended counts as done. */
  closeCardSetup(setupId: string): Promise<void>;
  /** Forgets the card. A card that is already gone counts as done. */
  detachCard(methodId: string): Promise<void>;
  /** Forgets the person and every card with them. Already gone counts as done. */
  deleteCardCustomer(customerId: string): Promise<void>;
}
