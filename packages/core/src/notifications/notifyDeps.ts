// Worker dependencies for notifications (08 §6, W4.3). `render` turns a template + locale + vars into text from
// @maple/i18n (wired in the worker); returning null means "this template sends nothing on this channel".
import type { NotificationSender, OutboundChannel, PushSender } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";
import type { LocaleCodeValue, OrderReceipt } from "@maple/contracts";

export type NotificationLocale = LocaleCodeValue;

/** PUSH goes to browsers that follow the order, through its own port. */
export type NoticeChannel = OutboundChannel | "PUSH";

export interface RenderedMessage { readonly subject: string | null; readonly body: string }

export type RenderNotification = (
  audience: "CUSTOMER" | "MERCHANT", template: string, locale: NotificationLocale, channel: NoticeChannel, vars: Readonly<Record<string, string>>,
) => RenderedMessage | null;

/** The receipt email (sendReceipt.ts). */
export type RenderReceipt = (locale: NotificationLocale, receipt: OrderReceipt, vars: { readonly name: string; readonly track_url: string }) => RenderedMessage;

export interface NotifyDeps {
  /** app_system pool. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly piiKey: Uint8Array;
  readonly sender: NotificationSender;
  /** Absent: no VAPID keys, so nothing is pushed. */
  readonly push?: PushSender;
  readonly render: RenderNotification;
  /** Absent: no receipt emails (tests about other notices). */
  readonly renderReceipt?: RenderReceipt;
  /** Signs the tracking link (`/o/{order}#t=`); the same pepper as the API's token hashing. */
  readonly tokenPepper: Uint8Array;
  /** Origin of the customer site, for tracking links (https). */
  readonly webOrigin: string;
}
