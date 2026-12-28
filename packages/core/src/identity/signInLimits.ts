// SEC-070, RT-211: how often sign-in codes may be asked for and tried. Per address alone is not enough: one visitor trying a
// few codes at each of many accounts would get into one of them sooner or later, and could make us email strangers.
import { AppError } from "@maple/contracts";
import type { Pool, PoolClient } from "pg";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import type { AuthCrypto } from "./ports.ts";

const HOUR_MS = 3_600_000;
export const WRONG_CODES_PER_DAY = 15;
/** A restaurant's staff share one address, so this counts people behind it, not one person's typing mistakes. */
export const STARTS_PER_VISITOR: SharedLimit = { name: "otp.start.ip", max: 20, windowMs: HOUR_MS };
export const TRIES_PER_VISITOR: SharedLimit = { name: "otp.try.ip", max: 40, windowMs: HOUR_MS };
/** Codes to addresses without an account, from everyone together: a flood would cost us our email sender, and with it every sign-in. */
export const NEW_ADDRESSES: SharedLimit = { name: "otp.new.all", max: 300, windowMs: HOUR_MS };

/** `visitor` is null where the edge vouches for no address (local development). */
export async function limitVisitor(deps: { readonly pool: Pool; readonly crypto: AuthCrypto }, limit: SharedLimit, visitor: string | null | undefined): Promise<void> {
  if (!visitor) return;
  refuseIf(await hitSharedLimit(deps, limit, deps.crypto.destinationHash(visitor).toString("hex").slice(0, 32)));
}

export async function limitNewAddresses(pool: Pool): Promise<void> {
  refuseIf(await hitSharedLimit({ pool }, NEW_ADDRESSES, "all"));
}

/** Counted over all codes of the address. A passkey still works, so nobody can lock a person out completely. */
export async function tooManyWrongCodes(tx: PoolClient, destination: Buffer, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ n: number }>("SELECT auth_recent_wrong_codes($1, $2) AS n", [destination, new Date(now.getTime() - 24 * HOUR_MS)]);
  return (rows[0]?.n ?? 0) >= WRONG_CODES_PER_DAY;
}

function refuseIf(retryAfterS: number | null): void {
  if (retryAfterS !== null) throw new AppError("RATE_LIMITED", "Too many tries from your connection. Wait a while, then try again.", { retry_after_s: retryAfterS });
}
