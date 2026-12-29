// Order-board effects (08 §6, 02 §10, EC-163): customer and restaurant notifications, the POS ticket, and a
// restaurant-approved cancellation (cancel → refund). Text comes from @maple/i18n; nothing here logs PII.
import {
  alertUnwatchedOrder, callAboutOrder, autoAcceptTestOrder, cancelApproved, pickupInstead, openCaseItem, sendAdminAlert, sendCustomerNotification, sendDriverText, sendFarewell, sendDutyAlert, sendMerchantNotification, sendReceipt, type Duty, sendCardNotice, sendPasskeyNotice, sendWaitlistInvite, sendTeamInvite, resumeStoreOrders, stopStoreOrders, submitToPos, withdrawTicket,
  type AuthorizedDeps, type NotifyDeps, type OutboxHandlers, type PosDeps, type RenderNotification,
} from "@maple/core";
import { formatCents, formatDay, getTranslator, type MessageKey } from "@maple/i18n/server";

/** `order.delayed.1` + EMAIL → notify.customer.order_delayed_1.{subject,body}; SMS uses `.sms` and
 *  browsers `.push` when present. */
export const renderNotification: RenderNotification = (who, template, locale, channel, raw) => {
  const t = getTranslator(locale);
  const { amount_cents: cents, starts_at: starts, blockers, ...rest } = raw;
  const vars = {
    ...rest, ...(cents === undefined ? {} : { amount: formatCents(Number.parseInt(String(cents), 10), locale) }),
    ...(blockers === undefined ? {} : { missing: String(blockers).split(",").map((b) => `- ${t(`onboarding.blocker.${b}` as MessageKey)}`).join("\n") }),
    ...(starts === undefined ? {} : { date: formatDay(starts, locale, "America/Toronto") }), // fee changes start on DJL Order's own day
  };
  const id = template.replaceAll(".", "_");
  const audience = who === "CUSTOMER" ? "customer" : "merchant";
  // The assistant's alerts keep their words with the rest of its text (messages/<locale>/assistantOps.ts).
  const base = template.startsWith("admin.assistant_") ? "assistantOps.mail" : `notify.${audience}`;
  const key = (leaf: string) => `${base}.${id}.${leaf}` as MessageKey;
  const lookup = (leaf: string) => { const v = t(key(leaf), vars); return v === key(leaf) ? null : v; };
  if (channel === "VOICE") { const voice = lookup("voice"); return voice ? { subject: null, body: voice } : null; }
  if (channel === "SMS") { const sms = lookup("sms"); return sms ? { subject: null, body: sms } : null; }
  if (channel === "PUSH") { const push = lookup("push"); return push ? { subject: t("notify.push_title", { code: String(raw["code"] ?? "") }), body: push } : null; }
  const subject = lookup("subject");
  const body = lookup("body");
  if (subject && body) return { subject, body };
  // A text to a restaurant that has to go by email (no text provider): the same words under a plain subject.
  const sms = who === "MERCHANT" && typeof raw["store"] === "string" ? lookup("sms") : null;
  return sms ? { subject: t("notify.about_store", { store: raw["store"] ?? "" }), body: sms } : null;
};

export function orderHandlers(sys: AuthorizedDeps, notify: NotifyDeps, pos: PosDeps, duty: Duty = { emails: [], phones: [] }): OutboxHandlers {
  return {
    "duty.alert": (row) => sendDutyAlert(notify, duty, row),
    "notify.send": (row) => sendCustomerNotification(notify, row),
    "merchant.notify": (row) => sendMerchantNotification(notify, row),
    "customer.receipt": (row) => sendReceipt(notify, row),
    "driver.notify": (row) => sendDriverText(notify, row),
    "team.invite": (row) => sendTeamInvite(notify, row),
    "admin.alert": (row) => sendAdminAlert(notify, row),
    "account.farewell": (row) => sendFarewell(notify, row),
    "account.passkey_added": (row) => sendPasskeyNotice(notify, row),
    "account.card_notice": (row) => sendCardNotice(notify, row),
    "waitlist.invite": (row) => sendWaitlistInvite(notify, row),
    "support.case": (row) => openCaseItem(sys, row),
    "pos.submit": (row) => submitToPos(pos, row),
    "pos.cancel": (row) => withdrawTicket(pos, row), // 02 §10.9
    "order.call_store": (row) => callAboutOrder(notify, row),
    "order.unwatched": (row) => alertUnwatchedOrder(sys, row),
    "order.auto_accept": (row) => autoAcceptTestOrder(sys, row),
    "order.cancel_approved": (row) => cancelApproved(sys, row),
    "store.stop_orders": (row) => stopStoreOrders(sys, row), // EC-243
    "store.resume_orders": (row) => resumeStoreOrders(sys, row),
    "order.pickup_instead": (row) => pickupInstead(sys, row),
  };
}
