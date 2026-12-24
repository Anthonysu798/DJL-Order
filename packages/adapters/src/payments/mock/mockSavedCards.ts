// Saved cards of the mock, mirroring 04 §9. The card's token decides what happens when it is saved, and later when it is
// charged from a chat (Stripe's test cards 4242…, 0341 and 3220 in the sandbox).
import type { CardSaveResult, SavedCardCharge, SavedCardChargeResult } from "../savedCards.ts";
import { withIdempotency } from "./mockIdempotency.ts";
import { toIntentState } from "./mockIntents.ts";
import { mockError, nextMockId, resolveMockAccount, type MockIntent, type MockPaymentsState, type MockSavedCard } from "./mockState.ts";

export type MockCardKind = "works" | "declines" | "bank_check";
const LAST4: Record<MockCardKind, string> = { works: "4242", declines: "0341", bank_check: "3220" };
const isCardKind = (kind: string): kind is MockCardKind => Object.hasOwn(LAST4, kind);

export function createMockCustomer(s: MockPaymentsState, userId: string, key: string): { customerId: string; livemode: boolean } {
  return withIdempotency(s, "platform|customers.create", key, { userId }, () => ({ customerId: nextMockId(s, "cus"), livemode: false }));
}

/** Plays the provider's form and the bank: the token names the test card. `ctoken_mock_refused` and `ctoken_mock_check_now`
 *  are answered at once; the other cards are kept, and show what they do when they are charged. */
export function saveMockCard(s: MockPaymentsState, customerId: string, token: string, key: string, now: Date): CardSaveResult {
  return withIdempotency(s, "platform|setup_intents.create", key, { customerId, token }, (): CardSaveResult => {
    const kind = token.replace(/^ctoken_mock_/, "");
    if (kind === "refused") return { kind: "REFUSED", reason: "DECLINED" };
    if (kind === "check_now") return { kind: "REFUSED", reason: "BANK_CHECK" };
    if (!isCardKind(kind)) throw mockError("INVALID_REQUEST", "No such confirmation token", "resource_missing");
    const card: MockSavedCard = { id: nextMockId(s, "pm"), customerId, last4: LAST4[kind], kind, expYear: now.getUTCFullYear() + 3, createdAt: now.toISOString() };
    s.savedCards = { ...s.savedCards, [card.id]: card };
    return {
      kind: "SAVED", livemode: false, checkedAt: now,
      card: { methodId: card.id, customerId, brand: "visa", last4: card.last4, expMonth: 12, expYear: card.expYear, fingerprint: `fp_${card.last4}` },
    };
  });
}

export function chargeMockCard(s: MockPaymentsState, req: SavedCardCharge, key: string): SavedCardChargeResult {
  const account = resolveMockAccount(s, req.accountId);
  return withIdempotency(s, `${req.accountId}|payment_intents.create`, key, req, (): SavedCardChargeResult => {
    const card = s.savedCards?.[req.methodId];
    if (!card || card.customerId !== req.customerId) throw mockError("NOT_FOUND", "No such payment method", "resource_missing");
    if (account.cardPayments !== "active") throw mockError("INVALID_REQUEST", "Account cannot accept card payments", "account_invalid");
    if (card.kind === "bank_check") return { kind: "REFUSED", reason: "BANK_CHECK", code: "authentication_not_handled" };
    if (card.kind === "declines") return { kind: "REFUSED", reason: "DECLINED", code: "generic_decline" };
    const intent: MockIntent = {
      id: nextMockId(s, "pi"), accountId: req.accountId, sessionId: null, cardLast4: card.last4, status: "requires_capture", amount: req.amountCents,
      amountCapturable: req.amountCents, amountReceived: 0, currency: "cad", applicationFeeAmount: req.applicationFeeCents, latestChargeId: nextMockId(s, "ch"),
      metadata: { checkout_id: req.checkoutId, quote_id: req.quoteId, store_id: req.storeId, env: req.env }, applicationFeeId: null, lastErrorCode: null,
    };
    s.intents[intent.id] = intent;
    return { kind: "INTENT", intent: toIntentState(intent) };
  });
}

export function listMockCards(s: MockPaymentsState, customerId: string): { methodId: string; createdAt: Date }[] {
  return Object.values(s.savedCards ?? {}).filter((c) => c.customerId === customerId).map((c) => ({ methodId: c.id, createdAt: new Date(c.createdAt ?? 0) }));
}

export function detachMockCard(s: MockPaymentsState, methodId: string): void {
  const card = s.savedCards?.[methodId];
  if (card) s.savedCards = { ...s.savedCards, [methodId]: { ...card, customerId: null } };
}

export function deleteMockCustomer(s: MockPaymentsState, customerId: string): void {
  s.savedCards = Object.fromEntries(Object.entries(s.savedCards ?? {}).map(([id, c]) => [id, c.customerId === customerId ? { ...c, customerId: null } : c]));
}
