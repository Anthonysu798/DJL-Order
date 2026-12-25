// What a failed second step leaves behind (09 §1, ADM-001): `mfa.code_wrong` for each wrong code or passkey, `mfa.locked`
// when the lock starts. Never the code, the secret or the credential.
//
// These rows go straight into audit_log, the way system writers do (providerHealth/callHealth.ts), not through writeAudit:
//  - writeAudit throws over 60 writes a minute, and a throw here would roll back the miss it stands beside. Wrong codes
//    would then go uncounted and the lock (adminMfa.ts) would never start.
//  - They are written by SYSTEM about the person, not as the person. Whoever typed the code has only the mailbox so far,
//    so it may not be them; and rows with the person as actor would be counted against the write budget of their real
//    session, which a stranger could then use up.
// A passkey has no lock, so the rows themselves are capped per person: past the cap a miss is still refused, only not noted.
// For the same reason the address goes through cleanIp: a value the inet column refuses must not undo the count either.
import type { PoolClient } from "pg";
import { cleanIp } from "../identity/index.ts";

export type SecondStep = "totp" | "passkey";
export interface TrailCaller { readonly userId: string; readonly requestId: string; readonly ip: string | null }

export const WRONG_STEP_ROWS_MAX = 20;
export const WRONG_STEP_ROWS_WINDOW_MS = 15 * 60_000;

const COLUMNS = "(occurred_at, actor_kind, actor_id, actor_ip, channel, action, target_kind, target_id, before, after, reason, request_id)";
const VALUES = "$1::timestamptz, 'SYSTEM', NULL, $2::inet, 'admin', $3::text, 'user', $4::text, NULL, $5::jsonb, NULL, $6::text";

export async function noteWrongSecondStep(tx: PoolClient, who: TrailCaller, after: { factor: SecondStep; failed?: number }, now: Date): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log ${COLUMNS} SELECT ${VALUES}
      WHERE (SELECT count(*) FROM audit_log WHERE target_kind = 'user' AND target_id = $4::text AND action = $3::text AND occurred_at > $7) < $8`,
    [now, cleanIp(who.ip), "mfa.code_wrong", who.userId, JSON.stringify(after), who.requestId, new Date(now.getTime() - WRONG_STEP_ROWS_WINDOW_MS), WRONG_STEP_ROWS_MAX]);
}

/** At most one per lock, so it needs no cap of its own. */
export async function noteSecondStepLocked(tx: PoolClient, who: TrailCaller, after: { factor: SecondStep; minutes: number }, now: Date): Promise<void> {
  await tx.query(`INSERT INTO audit_log ${COLUMNS} VALUES (${VALUES})`, [now, cleanIp(who.ip), "mfa.locked", who.userId, JSON.stringify(after), who.requestId]);
}
