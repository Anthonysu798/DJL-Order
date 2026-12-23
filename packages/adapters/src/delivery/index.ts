// Public surface of the delivery module (specs/05 §4).
export {
  DeliveryAdapterError, type CourierProvider, type CourierStatus, type DeliveryAdapter, type DeliveryCreateRequest, type DeliveryQuote, type DeliveryQuoteRequest, type DeliveryErrorKind, type DeliverySnapshot,
} from "./types.ts";
export { MockDeliveryAdapter, straightLineKm } from "./MockDeliveryAdapter.ts";
