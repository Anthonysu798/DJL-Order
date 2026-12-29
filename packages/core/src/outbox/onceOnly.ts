// Which effects may simply run again. For most, the handler reads the state first or the row is only a message, so a crash or
// a thrown error costs nothing but a second look. The rest act at a payment company, a till or a courier: after a crash
// nobody knows whether it happened, so they wait for a look-up or a person (AGENTS §5, EC-222).
import type { OutboxTopic } from "./enqueueEffect.ts";

const ONCE_ONLY: ReadonlySet<OutboxTopic> = new Set<OutboxTopic>([
  "payment.capture", "payment.void", "payment.refund", "appfee.refund", "payment.saved_charge",
  "pos.submit", "pos.cancel", "delivery.create", "delivery.cancel",
]);
/** A ticket or a courier an hour late helps nobody: these give up after two minutes and tell people (02 §10.8, 05 §4.4). */
const SHORT_LIVED: ReadonlySet<OutboxTopic> = new Set<OutboxTopic>(["pos.submit", "pos.cancel", "delivery.create", "delivery.cancel", "delivery.refresh"]);

export const mayRunAgain = (topic: OutboxTopic): boolean => !ONCE_ONLY.has(topic);
export const onceOnlyTopics = (): OutboxTopic[] => [...ONCE_ONLY];
/** 14 tries reach a little over an hour, so an outage at the email, text or payment company is waited out. */
export const MOST_TRIES = 14;
export const triesFor = (topic: OutboxTopic): number => (SHORT_LIVED.has(topic) ? 8 : MOST_TRIES);
