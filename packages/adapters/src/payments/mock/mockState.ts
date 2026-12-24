// State of the mock payments provider: plain JSON so the file store can share it between the api and worker
// processes. Holds ids, amounts, statuses and metadata only — no customer email or other PII is stored.
import type { StripePaymentIntentStatus } from "@maple/domain";
import { PaymentsProviderError, type CheckoutSessionStatus, type PayoutState, type ProviderRefundStatus } from "../types.ts";

export type MockCardPayments = "active" | "pending" | "restricted";

export interface MockAccount {
  readonly id: string;
  readonly displayName: string | null;
  readonly cardPayments: MockCardPayments;
  readonly requirementsDue: readonly string[];
  readonly paymentMethodDomains: readonly string[];
}

export interface MockSession {
  readonly id: string;
  readonly accountId: string;
  readonly status: CheckoutSessionStatus;
  readonly clientSecret: string;
  readonly paymentIntentId: string | null;
  readonly metadata: Readonly<Record<string, string>>;
  readonly paymentIntentMetadata: Readonly<Record<string, string>>;
  readonly amountTotal: number;
  readonly applicationFeeCents: number;
  /** Unix seconds. */
  readonly expiresAt: number;
}

export interface MockIntent {
  readonly id: string;
  readonly accountId: string;
  /** Null for a payment with a kept card: there is no page behind it. */
  readonly sessionId: string | null;
  readonly cardLast4?: string;
  /** Set by tests that compare cards; the mock has no card numbers. */
  readonly cardFingerprint?: string;
  readonly status: StripePaymentIntentStatus;
  readonly amount: number;
  readonly amountCapturable: number;
  readonly amountReceived: number;
  readonly currency: "cad";
  readonly metadata: Readonly<Record<string, string>>;
  readonly applicationFeeAmount: number;
  readonly latestChargeId: string | null;
  readonly applicationFeeId: string | null;
  readonly lastErrorCode: string | null;
}

export interface MockRefund {
  readonly id: string;
  readonly accountId: string;
  readonly paymentIntentId: string;
  readonly amount: number;
  readonly status: ProviderRefundStatus;
  readonly refundId: string | null;
}

export interface MockFee {
  readonly id: string;
  readonly accountId: string;
  readonly amount: number;
  readonly refunded: number;
  /** Absent in dev state files written before M6. */
  readonly paymentIntentId?: string;
  /** Unix seconds. */
  readonly createdAt?: number;
}

export interface MockIdempotencyRecord {
  readonly fingerprint: string;
  readonly result: unknown;
}

/** A card kept on the platform account; `customerId` null once it was removed. */
export interface MockSavedCard {
  readonly id: string;
  readonly customerId: string | null;
  readonly last4: string;
  readonly kind: "works" | "declines" | "bank_check";
  readonly expYear: number; readonly createdAt?: string;
}

/** Dates as ISO text, so the file store can keep it. */
export type PayoutRecord = Omit<PayoutState, "createdAt"> & { readonly accountId: string; readonly createdAt: string };

export interface MockPaymentsState {
  version: 1;
  seq: number;
  accounts: Record<string, MockAccount>;
  sessions: Record<string, MockSession>;
  intents: Record<string, MockIntent>;
  refunds: Record<string, MockRefund>;
  fees: Record<string, MockFee>;
  idempotency: Record<string, MockIdempotencyRecord>;
  /** Added after v1 shipped; absent in older dev files (treated as empty). */
  savedCards?: Record<string, MockSavedCard>;
  payouts?: Record<string, PayoutRecord>;
  disputes?: Record<string, { readonly id: string; readonly accountId: string; readonly paymentIntentId: string; readonly amount: number; readonly status: string; readonly evidenceDueBy?: string | null }>;
}

export function emptyMockState(): MockPaymentsState {
  return { version: 1, seq: 0, accounts: {}, sessions: {}, intents: {}, refunds: {}, fees: {}, idempotency: {} };
}

/** Sequential ids (`pi_mock_000007`) keep test output stable; the store makes them unique across processes. */
export function nextMockId(state: MockPaymentsState, prefix: string): string {
  state.seq += 1;
  return `${prefix}_mock_${String(state.seq).padStart(6, "0")}`;
}

export const SEEDED_ACCOUNT_PREFIX = "acct_mock_";

/**
 * The account behind an id. Ids starting with `acct_mock_` that the store has never seen are accounts the dev seed
 * inserted straight into the database: they exist, card_payments active, nothing due. Any other id is unknown.
 */
export function resolveMockAccount(state: MockPaymentsState, accountId: string): MockAccount {
  const known = state.accounts[accountId];
  if (known) return known;
  if (accountId.startsWith(SEEDED_ACCOUNT_PREFIX) && accountId.length > SEEDED_ACCOUNT_PREFIX.length) {
    return { id: accountId, displayName: null, cardPayments: "active", requirementsDue: [], paymentMethodDomains: [] };
  }
  throw mockError("NOT_FOUND", "No such account", "resource_missing");
}

export function mockError(kind: PaymentsProviderError["kind"], message: string, code: string | null = null): PaymentsProviderError {
  return new PaymentsProviderError(kind, `Mock payments: ${message}`, code);
}

/** Objects on a connected account are only visible with that account's header, like Stripe (404 otherwise). */
export function ownedBy<T extends { readonly accountId: string }>(record: T | undefined, accountId: string, what: string): T {
  if (record === undefined || record.accountId !== accountId) throw mockError("NOT_FOUND", `No such ${what}`, "resource_missing");
  return record;
}
