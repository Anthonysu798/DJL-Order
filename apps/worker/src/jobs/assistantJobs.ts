// Scheduled suggestions (specs/09 §9): every 5 minutes, open exceptions that have no suggestion for their present
// facts get one written. The model reads through four reads of our own data and is given nothing that writes.
// The same tick compares the month's tokens with the allowance: 80% emails every ADMIN once, 100% stops the asking.
import { suggestForExceptions, type SuggestDeps } from "@maple/core";
import type { Job } from "../schedule.ts";
import type { JobDeps } from "./deps.ts";

export type AssistantJobDeps = JobDeps & Pick<SuggestDeps, "suggester" | "monthlyTokenBudget">;

export function assistantJob(deps: AssistantJobDeps): Job {
  return {
    name: "assistant.suggest", everyMs: 300_000,
    run: async () => { const r = await suggestForExceptions(deps); if (r.changed + r.failed > 0) deps.logger.info("sweep.done", { job: "assistant.suggest", ...r }); },
  };
}
