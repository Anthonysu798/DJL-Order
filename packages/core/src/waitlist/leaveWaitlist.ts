// Someone changes their mind before the one email (EC-003, CASL). An address is enough: asking for proof would mean
// writing to people who want no mail, and the worst a stranger can do is spare someone one email they can ask for
// again. The answer is the same whether the address was on the list. No limit per address: a stranger could use it up
// and keep its owner on the list.
import { AppError, type WaitlistLeave } from "@maple/contracts";
import { withActor } from "@maple/db";
import { hitSharedLimit } from "../limits/index.ts";
import type { WaitlistDeps } from "./joinWaitlist.ts";

const PER_ADDRESS = { name: "waitlist-leave-ip", max: 30, windowMs: 3_600_000 } as const;
const EVERYONE = { name: "waitlist-leave-all", max: 1_200, windowMs: 60_000 } as const; // high on purpose: one busy stranger must not keep others on the list

export async function leaveWaitlist(deps: WaitlistDeps, input: WaitlistLeave, ip: string | null): Promise<void> {
  const email = deps.crypto.normalizeEmail(input.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Check the email.", { fields: [{ path: "email", code: "invalid" }] });
  const { pool } = deps;
  const retry = (ip ? await hitSharedLimit({ pool }, PER_ADDRESS, deps.crypto.destinationHash(ip).toString("hex").slice(0, 32)) : null)
    ?? await hitSharedLimit({ pool }, EVERYONE, "all");
  if (retry) throw new AppError("RATE_LIMITED", "Try again in a little while.", { retry_after_s: retry });
  await withActor(pool, { kind: "anonymous" }, (tx) => tx.query("SELECT waitlist_leave($1)", [deps.crypto.destinationHash(email)]));
}
