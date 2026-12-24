// Public surface of the merchant order board (specs/08 §4, §10).
export { acceptOrder, type AcceptInput } from "./acceptOrder.ts";
export { acceptWithChanges, previewChanges, type AcceptWithChangesInput, type Removal } from "./acceptWithChanges.ts";
export { autoAcceptTestOrder } from "./autoAccept.ts";
export { answerCancelRequest, assertRecentRefundAuth } from "./cancelRequest.ts";
export { getBoard, storeEventsSince, type BoardView } from "./getBoard.ts";
export { handoverOverride, verifyPickup, type PickupResult } from "./pickup.ts";
export { adjustPrep, markPreparing, markReady, MAX_PREP_ADJUSTMENTS, type StepInput } from "./progressOrder.ts";
export { rejectOrder, type RejectInput, type RejectReason } from "./rejectOrder.ts";
export { onOrder, orderEvent, readBack, type ActionContext, type BoardDeps } from "./orderAction.ts";
export { posMarksReady } from "./posReady.ts";
export { markCanceledAtTill } from "./tillCancels.ts";
