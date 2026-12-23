// The store's own drivers (05 §5): /v1/merchant/stores/{id}/drivers.
import type { AddDriverBody, DriverCodeSent, DriversResponse, StoreDriver } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

const base = (storeId: string) => `/v1/merchant/stores/${storeId}/drivers` as const;
export const driversApi = {
  list: async (storeId: string): Promise<readonly StoreDriver[]> => (await apiCall<DriversResponse>("GET", base(storeId))).drivers,
  add: (storeId: string, body: AddDriverBody) => apiCall<DriverCodeSent>("POST", base(storeId), body),
  resend: (storeId: string, driverId: string) => apiCall<DriverCodeSent>("POST", `${base(storeId)}/${driverId}/code`),
  confirm: (storeId: string, driverId: string, challengeId: string, code: string) =>
    apiCall<StoreDriver>("POST", `${base(storeId)}/${driverId}/confirm`, { challenge_id: challengeId, code }),
  remove: (storeId: string, driverId: string) => apiCall<{ removed: true }>("DELETE", `${base(storeId)}/${driverId}`),
};
