// Browser calls for /account (apps/api routes/account.ts). Everything here is the signed-in person's own data.
import type { AccountOrders, AddAddressBody, DeletionResult, SetMarketingBody, WebReorderResult } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

export const accountApi = {
  orders: (cursor: string) => apiCall<AccountOrders>("GET", `/v1/me/orders?cursor=${encodeURIComponent(cursor)}`),
  addAddress: (body: AddAddressBody) => apiCall<{ address_id: string }>("POST", "/v1/me/addresses", body),
  editAddress: (id: string, body: AddAddressBody) => apiCall<{ address_id: string }>("PUT", `/v1/me/addresses/${encodeURIComponent(id)}`, body),
  makeDefault: (id: string) => apiCall("POST", `/v1/me/addresses/${encodeURIComponent(id)}/default`),
  /** `idem` is held by the caller, so a retried tap finds the same cart instead of filling another. */
  reorder: (orderId: string, idem: string) => apiCall<WebReorderResult>("POST", `/v1/me/orders/${encodeURIComponent(orderId)}/reorder`, undefined, { "Idempotency-Key": idem }),
  removeAddress: (id: string) => apiCall("DELETE", `/v1/me/addresses/${encodeURIComponent(id)}`),
  setOffers: (body: SetMarketingBody) => apiCall("PUT", "/v1/me/marketing", body),
  copy: () => apiCall<Record<string, unknown>>("POST", "/v1/me/export"),
  requestDeletion: () => apiCall<DeletionResult>("POST", "/v1/me/deletion"),
  signOut: () => apiCall("POST", "/v1/auth/sign-out"),
};
