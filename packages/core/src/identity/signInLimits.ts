// SEC-070, RT-211: how often sign-in codes may be asked for and tried. Per address alone is not enough: one visitor trying a
// few codes at each of many accounts would get into one of them sooner or later, and could make us email strangers.
import { AppError } from "@maple/contracts";
import type { Pool, PoolClient } from "pg";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import type { AuthCrypto } from "./ports.ts";

const HOUR_MS = 3_600_000;
export const WRONG_CODES_BEFORE_ONE_TRY = 15;
/** A restaurant's staff share one address, so this counts people behind it, not one person's typing mistakes. */
export const STARTS_PER_VISITOR: SharedLimit = { name: "otp.start.ip", max: 20, windowMs: HOUR_MS };
export const TRIES_PER_VISITOR: SharedLimit = { name: "otp.try.ip", max: 40, windowMs: HOUR_MS };
/** New accounts from one visitor: far fewer, or a few dozen connections would use up everybody's share below. */
export const SIGN_UPS_PER_VISITOR: SharedLimit = { name: "otp.sign_up.ip", max: 10, windowMs: HOUR_MS };
/** Sign-ups from everyone together. Past it, addresses without an account get no email: a flood would cost us our email sender,
 * and with it every sign-in. */
export const SIGN_UPS: SharedLimit = { name: "otp.sign_up.all", max: 600, windowMs: HOUR_MS };

/** `visitor` is null where the edge vouches for no address (local development). */
export async function limitVisitor(deps: { readonly pool: Pool; readonly crypto: AuthCrypto }, limit: SharedLimit, visitor: string | null | undefined): Promise<void> {
  if (!visitor) return;
  refuseIf(await hitSharedLimit(deps, limit, deps.crypto.destinationHash(visitor).toString("hex").slice(0, 32)));
}

/** False once there were too many. Known addresses are counted as well, on a line of their own: that takes nothing from newcomers, and
 *  the answer takes as long, so its time doesn't tell which addresses have an account. */
export const mayWriteToStrangers = async (pool: Pool, known: boolean): Promise<boolean> => (await hitSharedLimit({ pool }, SIGN_UPS, known ? "known" : "all")) === null;

/**
 * How many tries this code gets. After 15 wrong ones at the address within a day, on whatever codes, each further code gets one:
 * guessing slows to the five codes an hour, and the owner still signs in with the code they were sent. Refusing outright would
 * let any stranger lock a restaurant out.
 */
export async function triesPerCode(tx: PoolClient, code: { readonly destination: Buffer; readonly attempts: number }, usual: number, now: Date): Promise<number> {
  const { rows } = await tx.query<{ n: number }>("SELECT auth_recent_wrong_codes($1, $2) AS n", [code.destination, new Date(now.getTime() - 24 * HOUR_MS)]);
  return (rows[0]?.n ?? 0) - code.attempts >= WRONG_CODES_BEFORE_ONE_TRY ? 1 : usual;
}

function refuseIf(retryAfterS: number | null): void {
  if (retryAfterS !== null) throw new AppError("RATE_LIMITED", "Too many tries from your connection. Wait a while, then try again.", { retry_after_s: retryAfterS });
}
