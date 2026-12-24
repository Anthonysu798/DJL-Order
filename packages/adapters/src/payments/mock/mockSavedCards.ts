// Saved cards of the mock, mirroring 04 §9. `simulateCardSetup` plays the person typing a card: which one decides what
// happens later when it is charged from a chat (Stripe's test cards 4242…, 0341 and 3220 in the sandbox).
import type { CardSetupState, SavedCardCharge, SavedCardChargeResult } from "../savedCards.ts";
import { withIdempotency } from "./mockIdempotency.ts";
import { toIntentState } from "./mockIntents.ts";
import { mockError, nextMockId, resolveMockAccount, type MockIntent, type MockPaymentsState, type MockSavedCard } from "./mockState.ts";

export type MockCardKind = "works" | "declines" | "bank_check";
const LAST4: Record<MockCardKind, string> = { works: "4242", declines: "0341", bank_check: "3220" };

export function createMockCustomer(s: MockPaymentsState, userId: string, key: string): { customerId: string; livemode: boolean } {
  return withIdempotency(s, "platform|customers.create", key, { userId }, () => ({ customerId: nextMockId(s, "cus"), livemode: false }));
}

export function startMockSetup(s: MockPaymentsState, customerId: string, key: string, now: Date): { setupId: string; clientSecret: string } {
  return withIdempotency(s, "platform|setup_intents.create", key, { customerId }, () => {
    const id = nextMockId(s, "seti");
    s.setups = { ...s.setups, [id]: { id, customerId, methodId: null, createdAt: now.toISOString() } };
    return { setupId: id, clientSecret: `${id}_secret_mock` };
  });
}

export function findMockSetup(s: MockPaymentsState, setupId: string): CardSetupState {
  const setup = s.setups?.[setupId];
  if (!setup) throw mockError("NOT_FOUND", "No such setupintent", "resource_missing");
  const card = setup.methodId ? s.savedCards?.[setup.methodId] : undefined;
  return {
    id: setup.id, customerId: setup.customerId, livemode: false, createdAt: new Date(setup.createdAt), status: card ? "SUCCEEDED" : setup.closed ? "CANCELED" : "OPEN",
    card: card ? { methodId: card.id, customerId: setup.customerId, brand: "visa", last4: card.last4, expMonth: 12, expYear: card.expYear, fingerprint: `fp_${card.last4}` } : null,
  };
}

/** Dev only: the person types a card on our page and the bank accepts it. */
export function simulateMockSetup(s: MockPaymentsState, clientSecret: string, kind: MockCardKind, expYear: number): void {
  const setup = s.setups?.[clientSecret.replace(/_secret_mock$/, "")];
  if (!setup || setup.methodId || setup.closed) throw mockError("NOT_FOUND", "No open setupintent", "resource_missing");
  const card: MockSavedCard = { id: nextMockId(s, "pm"), customerId: setup.customerId, last4: LAST4[kind], kind, expYear };
  s.savedCards = { ...s.savedCards, [card.id]: card };
  s.setups = { ...s.setups, [setup.id]: { ...setup, methodId: card.id } };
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

export function closeMockSetup(s: MockPaymentsState, setupId: string): void {
  const setup = s.setups?.[setupId];
  if (setup && !setup.methodId) s.setups = { ...s.setups, [setupId]: { ...setup, closed: true } };
}

export function detachMockCard(s: MockPaymentsState, methodId: string): void {
  const card = s.savedCards?.[methodId];
  if (card) s.savedCards = { ...s.savedCards, [methodId]: { ...card, customerId: null } };
}

export function deleteMockCustomer(s: MockPaymentsState, customerId: string): void {
  s.savedCards = Object.fromEntries(Object.entries(s.savedCards ?? {}).map(([id, c]) => [id, c.customerId === customerId ? { ...c, customerId: null } : c]));
}
