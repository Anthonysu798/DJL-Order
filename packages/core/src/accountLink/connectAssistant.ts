// The person signed in on our page and pressed "Connect": ChatGPT or Claude may now act for this account (06 §11). Only a press counts,
// never the visit alone: the address comes from outside, and somebody could send a person their own unfinished attempt.
import { AppError } from "@maple/contracts";
import type { AccountLinker } from "@maple/adapters";
import type { Pool } from "pg";
import { withActor } from "@maple/db";
import { assertRecentSignIn } from "../account/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";

const TRIES: SharedLimit = { name: "connect.user", max: 10, windowMs: 3_600_000 };
export interface ConnectDeps { readonly pool: Pool; readonly linker: AccountLinker | null; readonly clock: { now(): Date } }

export async function connectAssistant(deps: ConnectDeps, userId: string, recentAuthAt: Date, externalAuthId: string): Promise<{ redirect_url: string }> {
  if (!deps.linker) throw new AppError("NOT_FOUND", "Accounts can't be connected here yet");
  assertRecentSignIn(recentAuthAt, deps.clock.now()); // the connection outlives this session by months
  const retry = await hitSharedLimit({ pool: deps.pool }, TRIES, userId);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a while, then try again.", { retry_after_s: retry });
  const me = await withActor(deps.pool, { kind: "customer", userId, actorKey: `user:${userId}` }, async (tx) => (await tx.query<{ subject: string; email: string | null; name: string | null }>(
    "SELECT auth_subject AS subject, email, display_name AS name FROM users WHERE id = $1 AND status = 'ACTIVE'", [userId])).rows[0]);
  if (!me?.email) throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
  try {
    return { redirect_url: await deps.linker.complete(externalAuthId, { subject: me.subject, email: me.email, firstName: me.name?.split(" ")[0] || null }) };
  } catch (error) {
    const kind = (error as { name?: unknown; kind?: unknown } | null)?.name === "AccountLinkError" ? (error as { kind: unknown }).kind : null;
    if (kind === "EXPIRED") throw new AppError("INVALID_TRANSITION", "This connection attempt is over. Start again in your assistant.", { reason: "EXPIRED" });
    if (kind === "UNAVAILABLE") throw new AppError("PROVIDER_UNAVAILABLE", "We couldn't reach the sign-in service. Try again.");
    throw error;
  }
}
