// Calls for the driver's page (apps/api routes/driver.ts). The secret travels only in the X-Driver-Token header.
import type { DriverDelivery, DriverDeliverBody, DriverDeliverResult, DriverProblem } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

const auth = (token: string) => ({ "X-Driver-Token": token });
export const driverApi = {
  get: (token: string) => apiCall<DriverDelivery>("GET", "/v1/driver/delivery", undefined, auth(token)),
  pickedUp: (token: string) => apiCall<DriverDelivery>("POST", "/v1/driver/delivery/picked-up", undefined, auth(token)),
  delivered: (token: string, body: DriverDeliverBody) => apiCall<DriverDeliverResult>("POST", "/v1/driver/delivery/delivered", body, auth(token)),
  problem: (token: string, kind: DriverProblem) => apiCall<DriverDelivery>("POST", "/v1/driver/delivery/problem", { kind }, auth(token)),
};
