// Merchant payments endpoints (specs/04 §2). Owner session cookie; the store is passed as `store_id`, the same way
// the onboarding endpoints take it.
import type { AccountSessionResponse, EmbeddedComponent, PaymentsReadinessView, StoreFeeNotice } from "@maple/contracts";
import { apiData } from "../api/index.ts";

export type Component = (typeof EmbeddedComponent.options)[number];

export const paymentsApi = {
  /** A DJL Order fee change this restaurant was told about and that hasn't started (09 §6). MANAGER and up. */
  feeNotice: (storeId: string) => apiData<StoreFeeNotice>("GET", `/v1/merchant/stores/${encodeURIComponent(storeId)}/fee-notice`),
  readiness: (storeId: string) => apiData<PaymentsReadinessView>("GET", `/v1/merchant/payments?store_id=${encodeURIComponent(storeId)}`),
  connect: (storeId: string, idem: string) => apiData<PaymentsReadinessView>("POST", "/v1/merchant/payments/connect", { store_id: storeId }, idem),
  /** A fresh Account Session per call (Connect.js asks again when one expires); a new key each time is correct. */
  accountSession: (storeId: string, components: readonly Component[]) =>
    apiData<AccountSessionResponse>("POST", "/v1/merchant/payments/account-session", { store_id: storeId, components }, crypto.randomUUID()),
};
