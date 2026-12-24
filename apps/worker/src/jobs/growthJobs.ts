// Credits, invitations and rewards (M11 §4.3 to §4.5). Sweeps, so no order, refund or webhook ever waits for them; each can run
// again at any time without paying twice.
import { checkCredits, collectFinishedOrders, payWhatIsDue, rememberOrder, undoEarned, type GrowthJobDeps, type IdentityJobDeps, type OutboxHandlers, type SweepReport } from "@maple/core";
import type { Job } from "../schedule.ts";

export const growthHandlers = (deps: IdentityJobDeps): OutboxHandlers => ({ "growth.order_placed": (row) => rememberOrder(deps, row) }); // EC-255

export function growthJobs(deps: GrowthJobDeps): Job[] {
  const job = (name: string, everyMs: number, run: () => Promise<SweepReport>): Job => ({
    name, everyMs, run: async () => { const r = await run(); if (r.changed + r.failed > 0) deps.logger.info("sweep.done", { job: name, ...r }); },
  });
  return [
    job("growth.undo", 60_000, () => undoEarned(deps)), // EC-267: refunded or disputed afterwards
    job("growth.orders", 60_000, () => collectFinishedOrders(deps)), // a friend's first order, and stamps
    job("growth.pay", 300_000, () => payWhatIsDue(deps)), // the week is over, or a new month has room
    job("growth.check", 86_400_000, () => checkCredits(deps)), // also at every start; a difference switches earning off
  ];
}
