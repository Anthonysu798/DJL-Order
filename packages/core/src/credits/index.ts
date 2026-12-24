// Public surface of the credits module (M11 §4.3, 04 §3.4): a discount DJL Order pays for, from the price to the last refund.
// Earning one is the growth module's business. Nothing here calls a provider, and nothing here runs outside the caller's
// transaction.
export { priceWithCredit, reserveCredit } from "./useCredit.ts";
export { attachCredit, creditIsHeld, settleCredit, type CreditTrouble, type SettledPayment } from "./settleCredit.ts";
export { chargedFee, type FeeToCharge } from "./repayStore.ts";
export { creditAfterDispute, creditAfterRefund, type RefundedOrder } from "./refundCredit.ts";
export { addCreditEntry, addStoreEntry, ensureCreditAccount, lockCreditAccount, lockStoreDebt, type CreditEntry, type StoreEntry } from "./entries.ts";
