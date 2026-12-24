// The restaurant's own courier accounts: /v1/merchant/stores/{id}/couriers. Keys go out in the body and never come back.
import type { ConnectCourierBody, CourierUpdatesSet, StoreCouriers } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

const base = (storeId: string) => `/v1/merchant/stores/${storeId}/couriers` as const;
export const couriersApi = {
  get: (storeId: string) => apiCall<StoreCouriers>("GET", base(storeId)),
  connect: (storeId: string, body: ConnectCourierBody) => apiCall<StoreCouriers>("POST", base(storeId), body),
  check: (storeId: string, accountId: string) => apiCall<StoreCouriers>("POST", `${base(storeId)}/${accountId}/check`),
  disconnect: (storeId: string, accountId: string) => apiCall<StoreCouriers>("DELETE", `${base(storeId)}/${accountId}`),
  setUpdates: (storeId: string, accountId: string, signingKey?: string) =>
    apiCall<CourierUpdatesSet>("PUT", `${base(storeId)}/${accountId}/updates`, signingKey ? { signing_key: signingKey } : {}),
};
