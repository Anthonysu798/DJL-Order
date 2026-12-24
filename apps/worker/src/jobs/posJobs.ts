// Tills (specs/02 §10.3, §10.7, §11). Their own jobs, not the outbox: a slow menu or a till that is down never holds up a
// payment. Tickets go through outbox.dispatch (orderJobs.ts).
import { askAboutQuietTickets, checkPosAccess, finishDisconnects, processPosEvents, queueWithdrawals, recoverDegraded, refreshPosTokens, runPosSyncs, type PosWorkDeps, type SweepReport, type SyncWaits } from "@maple/core";
import type { Job } from "../schedule.ts";

export function posJobs(deps: PosWorkDeps): Job[] {
  const waits: SyncWaits = new Map();
  const job = (name: string, everyMs: number, run: () => Promise<SweepReport>): Job => ({
    name, everyMs, run: async () => { const r = await run(); if (r.changed + r.failed > 0) deps.logger.info("sweep.done", { job: name, ...r }); },
  });
  return [
    job("pos.events", 5_000, () => processPosEvents(deps)),
    job("pos.withdraw", 5_000, () => queueWithdrawals(deps)), // 02 §10.9: a canceled or unpaid order's ticket is taken back
    job("pos.quiet", 60_000, () => askAboutQuietTickets(deps)), // sent, and never a yes from the till
    job("pos.sync", 10_000, () => runPosSyncs(deps, waits)), // within a minute of a change at the till; nightly at 03:30 store time
    job("pos.disconnect", 60_000, () => finishDisconnects(deps)), // EC-262
    job("pos.refused", 60_000, () => checkPosAccess(deps, false)),
    job("pos.recover", 60_000, () => recoverDegraded(deps)),
    job("pos.access", 900_000, () => checkPosAccess(deps, true)), // EC-104, also when the event was lost
    job("pos.tokens", 3_600_000, () => refreshPosTokens(deps)),
  ];
}
