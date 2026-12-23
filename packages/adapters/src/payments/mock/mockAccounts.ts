// Connected accounts in the mock. New accounts are immediately card_payments: active, unless the display name
// contains "[restricted]" (test hook for 04 §12 scenario 14). Ids starting with `acct_mock_` that the store has never
// seen are dev-seed accounts and count as active (see resolveMockAccount).
import type { AccountReadiness, CardPaymentsStatus, CreateConnectedAccountInput } from "../types.ts";
import { withIdempotency } from "./mockIdempotency.ts";
import { mockError, nextMockId, resolveMockAccount, type MockAccount, type MockCardPayments, type MockPaymentsState } from "./mockState.ts";

export const RESTRICTED_HOOK = "[restricted]";
export const RESTRICTED_REQUIREMENT = "representative.verification.document";

export function createMockAccount(state: MockPaymentsState, input: CreateConnectedAccountInput, idempotencyKey: string): { accountId: string } {
  return withIdempotency(state, "platform|v2.core.accounts.create", idempotencyKey, input, () => {
    const restricted = input.displayName.includes(RESTRICTED_HOOK);
    const account: MockAccount = {
      id: nextMockId(state, "acct"),
      displayName: input.displayName,
      cardPayments: restricted ? "restricted" : "active",
      requirementsDue: restricted ? [RESTRICTED_REQUIREMENT] : [],
      paymentMethodDomains: [],
    };
    state.accounts[account.id] = account;
    return { accountId: account.id };
  });
}

function readinessStatus(status: MockCardPayments): CardPaymentsStatus {
  return status === "restricted" ? "inactive" : status;
}

export function mockReadiness(state: MockPaymentsState, accountId: string): AccountReadiness {
  const account = resolveMockAccount(state, accountId);
  return { cardPayments: readinessStatus(account.cardPayments), requirementsDue: [...account.requirementsDue] };
}

/** Marks an account (created or seeded) restricted and remembers it in the store. */
export function restrictMockAccount(state: MockPaymentsState, accountId: string): void {
  const account = resolveMockAccount(state, accountId);
  const due = account.requirementsDue.includes(RESTRICTED_REQUIREMENT) ? account.requirementsDue : [...account.requirementsDue, RESTRICTED_REQUIREMENT];
  state.accounts[accountId] = { ...account, cardPayments: "restricted", requirementsDue: due };
}

export function registerMockDomain(state: MockPaymentsState, accountId: string, domain: string, idempotencyKey: string): { enabled: boolean } {
  const account = resolveMockAccount(state, accountId);
  return withIdempotency(state, `${accountId}|payment_method_domains.create`, idempotencyKey, { domain }, () => {
    if (!/^[a-z0-9.-]{1,253}$/i.test(domain) || !domain.includes(".")) throw mockError("INVALID_REQUEST", "domain_name is not a valid domain");
    const domains = account.paymentMethodDomains.includes(domain) ? account.paymentMethodDomains : [...account.paymentMethodDomains, domain];
    state.accounts[accountId] = { ...account, paymentMethodDomains: domains };
    return { enabled: true };
  });
}
