// Someone asks for one email when DJL Order opens in their city (EC-003). Nothing is sent now, so the form can't be used to
// mail other people, and the answer is the same whether the address was already on the list.
import { AppError, type WaitlistJoin } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import { capabilityEnabled, placeOpen } from "../access/index.ts";
import type { AuthCrypto } from "../identity/index.ts";
import { hitSharedLimit } from "../limits/index.ts";
import { encryptPii } from "../pii/index.ts";

export interface WaitlistDeps { readonly pool: Pool; readonly clock: Clock; readonly piiKey: Uint8Array; readonly crypto: Pick<AuthCrypto, "normalizeEmail" | "destinationHash"> }

/** The wording in packages/i18n `waitlist.*.promise`. Change it when that wording changes. */
export const WAITLIST_TEXT_VERSION = "2026-12-21";
const PER_EMAIL = { name: "waitlist-email", max: 10, windowMs: 86_400_000 } as const;
const PER_ADDRESS = { name: "waitlist-ip", max: 30, windowMs: 3_600_000 } as const; // one office or café, not one script
const EVERYONE = { name: "waitlist-all", max: 120, windowMs: 60_000 } as const;

export async function joinWaitlist(deps: WaitlistDeps, input: WaitlistJoin, ip: string | null): Promise<void> {
  const email = deps.crypto.normalizeEmail(input.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Check the email and the city.", { fields: [{ path: "email", code: "invalid" }] });
  const hash = deps.crypto.destinationHash(email);
  const { pool } = deps;
  const subject = (of: Buffer) => of.toString("hex").slice(0, 32); // counters never hold an email or an address in the clear
  const retry = (ip ? await hitSharedLimit({ pool }, PER_ADDRESS, subject(deps.crypto.destinationHash(ip))) : null)
    ?? await hitSharedLimit({ pool }, EVERYONE, "all") ?? await hitSharedLimit({ pool }, PER_EMAIL, subject(hash));
  if (retry) throw new AppError("RATE_LIMITED", "Try again in a little while.", { retry_after_s: retry });
  const now = deps.clock.now();
  await withActor(pool, { kind: "anonymous" }, async (tx) => {
    // The same key as the switches at /admin/areas and the restaurants there: "Montréal" is montreal, North York is toronto.
    const key = (await tx.query<{ key: string }>("SELECT left(city_key_of($1, $2), 60) AS key", [input.province, input.place])).rows[0]?.key ?? "";
    if (key.length < 2) throw new AppError("VALIDATION_FAILED", "Check the email and the city.", { fields: [{ path: "place", code: "invalid" }] });
    await tx.query("SELECT waitlist_join($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [uuidv7(now.getTime()), input.kind, encryptPii(deps.piiKey, email), hash, input.place, input.province, key, input.locale, WAITLIST_TEXT_VERSION, now]);
  });
}

/** Whether restaurants can sign up, and with a place, whether they could go live there. Sign-up in a closed place still
 *  works, as a draft (09 §3.4). */
export const restaurantSignUpOpen = (pool: Pool, place?: { readonly province: string; readonly city: string }): Promise<{ open: boolean; place_open?: boolean }> =>
  withActor(pool, { kind: "anonymous" }, async (tx) => ({
    open: await capabilityEnabled(tx, "signup.merchants"), ...(place ? { place_open: await placeOpen(tx, place.province, place.city) } : {}),
  }));
