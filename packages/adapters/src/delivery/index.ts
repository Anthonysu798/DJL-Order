// Public surface of the delivery module (specs/05 §4).
export {
  DeliveryAdapterError, type CourierAccountRef, type CourierAdapterFactory, type CourierProvider, type CourierStatus, type CourierWebhookEvent,
  type CourierWebhookHeaders, type CourierWebhookRefusal, type CourierWebhookResult, type DeliveryAdapter, type DeliveryCreateRequest,
  type DeliveryErrorKind, type DeliveryLookupHint, type DeliveryQuote, type DeliveryQuoteRequest, type DeliverySnapshot,
  type DoorDashDriveAccountRef, type DoorDashDriveCredentials, type UberDirectAccountRef, type UberDirectCredentials, type VerifyCourierWebhook,
} from "./types.ts";
export type { CourierFetch, CourierHttpOptions } from "./courierHttp.ts";
export { MockDeliveryAdapter, straightLineKm } from "./MockDeliveryAdapter.ts";
export { uberDirectFactory, verifyUberDirectWebhook } from "./uberDirect/index.ts";
export { doorDashDriveFactory, verifyDoorDashDriveWebhook } from "./doordashDrive/index.ts";
