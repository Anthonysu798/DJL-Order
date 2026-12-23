// Public surface of the notification module.
export type { NotificationSender, OutboundChannel, OutboundMessage } from "./types.ts";
export { mailpitNotifier, mailpitSmsNotifier, MemoryNotifier, routingNotifier } from "./senders.ts";
export { NotifyProviderError, postOrUnknown, type NotifyErrorKind } from "./notifyError.ts";
export { postmarkNotifier, type PostmarkConfig } from "./postmarkSender.ts";
export { twilioNotifier, type TwilioConfig } from "./twilioSender.ts";
