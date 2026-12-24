// Public surface of the state-machine module (specs/01 §4).
export { transitionOrder, TERMINAL_STATUSES } from "./orderTransitions.ts";
export type { OrderStatus, Actor, SideEffect, TransitionRequest, TransitionResult } from "./orderTransitions.ts";
export { assertTransition, canTransition, defineMachine, isTerminal, type Machine } from "./machine.ts";
export {
  PAYMENT_MACHINE, assertCaptureAmount, resolvePaymentFromProvider, transitionPayment,
  type ExpectedPayment, type PaymentStatus, type ProviderObservation, type Resolution, type StripePaymentIntentStatus,
} from "./payment.ts";
export {
  REFUND_DIMENSION_MACHINE, REFUND_MACHINE, deriveRefundDimension, reserveRefund, settleRefund, transitionRefund,
  type RefundDimension, type RefundLedger, type RefundStatus, type ReserveInput,
} from "./refund.ts";
export { POS_MACHINE, maySubmitToPos, transitionPos, type PosStatus, type PosTransition } from "./pos.ts";
export {
  DELIVERY_MACHINE, DELIVERY_TERMINAL, applyDeliveryEvent, isActiveDelivery, transitionDelivery,
  type DeliveryEventOutcome, type DeliveryStatus,
} from "./delivery.ts";
export {
  CART_MACHINE, closeCart, convertCart, lockCart, nextCartRevision, quoteMatchesCart, unlockCart, type CartStatus,
} from "./cart.ts";
export {
  CHECKOUT_MACHINE, completeCheckout, endCheckout, startPayment, supersedeCheckout,
  type AuthorizationSeen, type CheckoutExpectation, type CheckoutStatus,
} from "./checkout.ts";
export {
  STORE_MACHINE, liveBlockers, transitionStore,
  type LiveBlocker, type LiveFacts, type StoreActor, type StoreStatus, type StoreTransitionRequest,
} from "./store.ts";
export { chargedState, customerMayCancel, customerStage, type ChargedState, type CustomerStage, type OrderDimensions } from "./customerStage.ts";
export { PICKUP_LOCK_MS, PICKUP_MAX_FAILURES, verifyPickupCode, type PickupState, type PickupVerdict } from "./pickupCode.ts";
export { DROPOFF_MAX_FAILURES, verifyDropoffCode, type DropoffVerdict } from "./dropoffCode.ts";
