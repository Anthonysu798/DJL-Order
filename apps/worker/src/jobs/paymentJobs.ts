// Payment effects and sweeps (specs/04 §5–7, §11). Outbox topics run through outbox.dispatch; the sweeps catch what a
// lost webhook or a crashed request left behind: unanswered checkouts every 2 min, stale checkouts and carts every 5.
import {
  alertDuty, remindDisputes, refreshRatings, sweepIdempotencyKeys, capturePayment, chargeSavedCard, settleSavedCharges, type SavedChargeDeps, detachRemovedCard, tidyCards, forgetCardCustomer, endPauses, eraseAccounts, closeClearedExceptions, expireCarts, finishOrders, flagLateOrders, stopCheckoutsWhenDown, warnExpiringHolds, reconcileFeesForDay, reconcileRefundedFees, sweepPasskeyChallenges, forgetExpiredSessionDevices, sweepStaffNotices, sweepReportPhotos, sweepMenuImages, sweepSharedLimits, sweepWaitlist, sweepFollowers, sweepGroupNames, expireCheckouts, expireOverdueOrders, expireUnaccepted, settlePendingRefunds, sweepOutbox, forgetOldData, processPaymentEvent, checkWebhookConflict, tellOrdersOff, warnExpiringPermits, raiseStuckEffects, reconcileCheckouts, refundPlatformFee, registerWalletDomains,
  isPayoutEvent, processPayoutEvent, recheckPayouts, submitRefund, voidPayment, warnStoresWithoutDevice, type AuthorizedDeps, type OutboxHandlers, type SweepReport,
} from "@maple/core";
import type { Job } from "../schedule.ts";

export function paymentHandlers(sys: SavedChargeDeps): OutboxHandlers {
  return {
    "webhook.process": (row) => (isPayoutEvent(row) ? processPayoutEvent(sys, row) : processPaymentEvent(sys, row)),
    "webhook.conflict_check": (row) => checkWebhookConflict(sys, row), // the same event id again (S8)
    "payment.saved_charge": (row) => chargeSavedCard(sys, row),
    "payment.capture": (row) => capturePayment(sys, row),
    "payment.void": (row) => voidPayment(sys, row),
    "payment.refund": (row) => submitRefund(sys, row),
    "appfee.refund": (row) => refundPlatformFee(sys, row),
    "card.tidy": (row) => tidyCards(sys, row),
    "card.detach": (row) => detachRemovedCard(sys, row),
    "card.forget_customer": (row) => forgetCardCustomer(sys, row),
    "order.deadline_timer": (row) => expireUnaccepted(sys, row),
  };
}

function sweep(name: string, everyMs: number, sys: AuthorizedDeps, run: () => Promise<SweepReport>): Job {
  return {
    name, everyMs,
    run: async () => {
      const report = await run();
      if (report.changed + report.failed > 0) sys.logger.info("sweep.done", { job: name, ...report });
    },
  };
}

export function paymentSweepJobs(sys: SavedChargeDeps, webOrigin: string): Job[] {
  return [
    sweep("reconcile.checkouts", 120_000, sys, () => reconcileCheckouts(sys)),
    sweep("saved_pay.settle", 60_000, sys, () => settleSavedCharges(sys)), // 06 §5.9b: paid from a chat, no answer yet
    sweep("checkouts.expire", 300_000, sys, () => expireCheckouts(sys)),
    sweep("carts.expire", 300_000, sys, () => expireCarts(sys)),
    sweep("group.names", 6 * 3_600_000, sys, () => sweepGroupNames(sys)), // 10 §8: friends' names, 30 days
    sweep("devices.watch", 60_000, sys, () => warnStoresWithoutDevice(sys)), // MRC-017: open, and no screen receiving
    sweep("stores.resume", 15_000, sys, () => endPauses(sys)), // 08 §5: a timed pause ends by itself
    sweep("duty.alerts", 30_000, sys, () => alertDuty(sys)), // 13 §6.3: P0 and P1 to the person on duty
    sweep("orders.overdue", 30_000, sys, () => expireOverdueOrders(sys)), // INV-4: under each order's own timer
    sweep("refunds.pending", 6 * 3_600_000, sys, () => settlePendingRefunds(sys)), // 04 §7: the bank's slow ones, if their event was lost
    sweep("privacy.forget", 3_600_000, sys, () => forgetOldData(sys)), // 01 §7: addresses 90 days, courier positions 30, unused guest carts 7
    sweep("outbox.sweep", 6 * 3_600_000, sys, async () => ({ checked: 0, changed: await sweepOutbox(sys), failed: 0 })), // messages, timers and events half a year old
    sweep("orders.finish", 60_000, sys, () => finishOrders(sys)), // DLV-003, EC-142: ends by itself, no refund
    sweep("orders.late", 60_000, sys, () => flagLateOrders(sys)), // 05 §7.4, 09 §4 LATE_ORDER
    sweep("exceptions.close", 120_000, sys, () => closeClearedExceptions(sys)), // ADM-010
    sweep("permits.expiry", 3_600_000, sys, () => warnExpiringPermits(sys)), // EC-245: 30, 7 and 0 days before, once each
    sweep("stores.orders_off", 300_000, sys, () => tellOrdersOff(sys)), // EC-242, EC-245: the owner hears once when orders stop
    sweep("disputes.due", 3_600_000, sys, () => remindDisputes(sys)), // 04 §8: 3 days and 1 day before, once each
    sweep("payments.holds", 3_600_000, sys, () => warnExpiringHolds(sys)), // EC-075
    sweep("payments.health", 60_000, sys, () => stopCheckoutsWhenDown(sys)), // EC-074
    sweep("accounts.erase", 900_000, sys, () => eraseAccounts(sys)), // EC-200: a week after the last order
    sweep("wallets.register", 3_600_000, sys, () => registerWalletDomains(sys, webOrigin)), // 04 §2: Apple Pay on our checkout
    sweep("effects.stuck", 120_000, sys, () => raiseStuckEffects(sys)), // 09 §4: unknown money/POS outcomes → ops queue
    // 06 §10: drop rate-limit windows older than a day (0019); counters are UNLOGGED and never hold PII.
    sweep("ratelimit.sweep", 3_600_000, sys, async () => ({ checked: 0, changed: await sweepSharedLimits(sys.pool), failed: 0 })),
    sweep("passkeys.sweep", 3_600_000, sys, async () => ({ checked: 0, changed: await sweepPasskeyChallenges(sys), failed: 0 })),
    sweep("sessions.devices", 3_600_000, sys, async () => ({ checked: 0, changed: await forgetExpiredSessionDevices(sys), failed: 0 })), // 0066, SEC-013
    sweep("photos.sweep", 6 * 3_600_000, sys, async () => ({ checked: 0, changed: await sweepReportPhotos(sys), failed: 0 })), // 10 §8: 180 days
    sweep("menuimages.sweep", 24 * 3_600_000, sys, async () => ({ checked: 0, changed: await sweepMenuImages(sys), failed: 0 })), // 02 §5.1a: unused for a month
    sweep("waitlist.sweep", 6 * 3_600_000, sys, async () => ({ checked: 0, changed: await sweepWaitlist(sys), failed: 0 })),
    sweep("push.sweep", 3_600_000, sys, async () => ({ checked: 0, changed: await sweepFollowers(sys), failed: 0 })), // 07 §14: a day after the order ends
    sweep("ratings.refresh", 6 * 3_600_000, sys, () => refreshRatings(sys)), // 07 §15
    sweep("payouts.recheck", 6 * 3_600_000, sys, () => recheckPayouts(sys)), // 04 §11: one that should have arrived and never said so
    // 04 §11 finance.daily: yesterday's fees (Toronto's day) vs our payments; idempotent, so every 6 h is safe and self-healing.
    sweep("finance.daily", 6 * 3_600_000, sys, () => reconcileFeesForDay(sys, new Date(sys.clock.now().getTime() - 86_400_000))),
    sweep("finance.refunds", 24 * 3_600_000, sys, () => reconcileRefundedFees(sys)), // 04 §11: what we gave back, five weeks
    sweep("notices.sweep", 6 * 3_600_000, sys, async () => ({ checked: 0, changed: await sweepStaffNotices(sys), failed: 0 })), // 09 §17: the bell forgets after 30 days
    sweep("idempotency.sweep", 3_600_000, sys, async () => ({ checked: 0, changed: await sweepIdempotencyKeys(sys), failed: 0 })), // 01 §3: keys whose time ran out
  ];
}
