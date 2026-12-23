// How many codes may be texted (SEC-014): per number and per person, over store, driver and alert numbers together.
import { AppError } from "@maple/contracts";
import { hasContactDetails } from "@maple/domain";
import type { PoolClient } from "pg";

export const PHONE_CODES_PER_NUMBER_HOUR = 3;
export const PHONE_CODES_PER_PERSON_DAY = 10;

/** Call in the transaction that stores the new code. The locks make requests sent at the same moment count one by one. */
export async function assertPhoneCodeAllowed(tx: PoolClient, c: { readonly destination: Buffer; readonly userId: string; readonly now: Date }): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('phone-codes:' || $1::text, 0))", [c.userId]);
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('phone-number:' || encode($1::bytea, 'hex'), 0))", [c.destination]);
  const { rows } = await tx.query<{ number: number; person: number }>(
    "SELECT auth_recent_challenge_count($1, $2) AS number, store_phone_code_count($3, $4) AS person",
    [c.destination, new Date(c.now.getTime() - 3_600_000), c.userId, new Date(c.now.getTime() - 86_400_000)]);
  if ((rows[0]?.number ?? 0) >= PHONE_CODES_PER_NUMBER_HOUR || (rows[0]?.person ?? 0) >= PHONE_CODES_PER_PERSON_DAY) {
    throw new AppError("RATE_LIMITED", "Too many codes requested. Try again later.", { retry_after_s: 3600 });
  }
}

/** The code in the text only fits the store the text names. */
export const codeSubject = (challengeId: string, storeId: string): string => `${challengeId}:${storeId}`;

/** A draft store's name is not reviewed yet: one with a number or a link in it never reaches a stranger's phone. */
export const nameInText = (store: string): string => (hasContactDetails(store) ? "DJL Order" : store);
