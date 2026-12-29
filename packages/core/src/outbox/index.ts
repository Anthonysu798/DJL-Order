// Public surface of the outbox module.
export { mayRunAgain, onceOnlyTopics } from "./onceOnly.ts";
export { sweepOutbox } from "./sweepOutbox.ts";
export { enqueueEffect, type CustomerNotice, type Effect, type MerchantNotice, type OutboxTopic } from "./enqueueEffect.ts";
export { backoffMs, dispatchOnce, type DispatchOptions, type DispatchReport, type Outcome, type OutboxHandler, type OutboxHandlers, type OutboxRow } from "./dispatcher.ts";
