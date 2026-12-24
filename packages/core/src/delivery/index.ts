// Public surface of the delivery module (specs/05 §4).
export { applyDeliverySnapshot } from "./applySnapshot.ts";
export { externalIdFor, MAX_ATTEMPTS, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
export { askCourierAgain } from "./askCourierAgain.ts";
export { bookAnyway, type BookAnyway } from "./bookAnyway.ts";
export { cancelDelivery } from "./cancelDelivery.ts";
export { dispatchDelivery } from "./dispatchDelivery.ts";
export { moveOrder, type DeliveryMove } from "./orderDelivery.ts";
export { playMockCourier } from "./playMockCourier.ts";
export { pollDeliveries } from "./pollDeliveries.ts";
export { refreshDelivery } from "./refreshDelivery.ts";
