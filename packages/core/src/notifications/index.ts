// Public surface of the notifications module (08 §6, W4.3).
export type { NotificationLocale, NotifyDeps, RenderedMessage, RenderNotification, RenderReceipt } from "./notifyDeps.ts";
export { MAX_PER_ADDRESS_DAY, sendTeamInvite } from "./sendTeamInvite.ts";
export { sendFarewell } from "./sendFarewell.ts";
export { alertDuty, alertDutyOfInvariants, sendDutyAlert, type Duty } from "./alertDuty.ts";
export { sendReceipt } from "./sendReceipt.ts";
export { sendWaitlistInvite } from "./sendWaitlistInvite.ts";
export { sendCardNotice } from "./sendCardNotice.ts";
export { sendPasskeyNotice } from "./sendPasskeyNotice.ts";
export { sendAdminAlert } from "./sendAdminAlert.ts";
export { sendCustomerNotification, sendMerchantNotification } from "./sendNotification.ts";
export { sendOne } from "./deliverNotice.ts";
export { callAboutOrder } from "./callStore.ts";
