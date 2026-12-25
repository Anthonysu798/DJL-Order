// Staff passkeys (SEC-015: phishing-resistant, preferred over codes). Kept apart from sign-in passkeys by their scope and,
// in production, by the console's own address. The device unlock is required, so a stolen laptop alone is not enough.
import { AppError, type PasskeyRow } from "@maple/contracts";
import type { PoolClient } from "pg";
import { insertPasskey, listPasskeyRows, passkeyRefused, spendChallenge, toWire, touchPasskey } from "../passkeys/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { assertRecentAdminAuth, writeAudit, type AdminActor } from "./adminAccess.ts";
import { noteWrongSecondStep } from "./signInTrail.ts";
import { assertMayEnrol, openAdminSession, readFactors, requireStaff, type AdminMfaDeps, type MfaCaller } from "./staffFactors.ts";

const SCOPE = "STAFF" as const;

export async function startStaffPasskey(deps: AdminMfaDeps, caller: MfaCaller): Promise<Record<string, unknown>> {
  const now = deps.clock.now();
  const { existing, name } = await inSystemTx(deps.pool, async (tx) => {
    const role = await requireStaff(tx, caller.userId);
    assertMayEnrol(caller, role, await readFactors(tx, caller.userId), now);
    const { rows } = await tx.query<{ display_name: string | null }>("SELECT display_name FROM users WHERE id = $1", [caller.userId]);
    return { existing: await listPasskeyRows(tx, caller.userId, SCOPE), name: rows[0]?.display_name };
  });
  return deps.passkeys.creationOptions({ scope: SCOPE, userId: caller.userId, userName: name ?? "DJL Order", existing, now });
}

/** The first one also signs the person in: making it proved the same thing using it would. null → the session stays. */
export async function addStaffPasskey(
  deps: AdminMfaDeps, caller: MfaCaller, input: { label: string; credential: unknown }, sessionHashHex: string,
): Promise<{ token: string; expiresAt: Date } | null> {
  const now = deps.clock.now();
  const passkey = await deps.passkeys.verifyCreation({ scope: SCOPE, userId: caller.userId, response: input.credential, now });
  return inSystemTx(deps.pool, async (tx) => {
    const role = await requireStaff(tx, caller.userId);
    assertMayEnrol(caller, role, await readFactors(tx, caller.userId), now);
    if (!passkey) throw passkeyRefused();
    const id = await insertPasskey(tx, { userId: caller.userId, scope: SCOPE, label: input.label, passkey, now });
    if (caller.sessionKind !== "ADMIN") return openAdminSession(tx, deps, caller, { role, factor: "passkey", enrolment: "admin.passkey_added", sessionHashHex, now });
    await writeAudit(tx, { ...caller, role }, { action: "admin.passkey_added", targetKind: "passkey", targetId: id, before: null, after: null, reason: null, now });
    return null;
  });
}

export async function startStaffPasskeyCheck(deps: AdminMfaDeps, caller: MfaCaller): Promise<Record<string, unknown>> {
  const allow = await inSystemTx(deps.pool, async (tx) => { await requireStaff(tx, caller.userId); return listPasskeyRows(tx, caller.userId, SCOPE); });
  if (allow.length === 0) throw passkeyRefused();
  return deps.passkeys.requestOptions({ scope: SCOPE, userId: caller.userId, allow, now: deps.clock.now() });
}

/** Also the fresh proof a sensitive change asks for. A passkey that is not theirs, does not verify or answers a used
 *  challenge leaves `mfa.code_wrong`; that row commits before the refusal is raised (signInTrail.ts). */
export async function verifyStaffPasskey(deps: AdminMfaDeps, caller: MfaCaller, credential: { readonly id: string }, sessionHashHex: string): Promise<{ token: string; expiresAt: Date }> {
  const now = deps.clock.now();
  const opened = await inSystemTx(deps.pool, async (tx) => {
    const role = await requireStaff(tx, caller.userId);
    const mine = (await listPasskeyRows(tx, caller.userId, SCOPE)).find((k) => k.credentialId === credential.id);
    const ok = mine ? await deps.passkeys.verifyAssertion({ scope: SCOPE, userId: caller.userId, response: credential, passkey: mine, now }) : null;
    if (!mine || !ok || !(await challengeIsFresh(tx, ok.challenge, now))) {
      await noteWrongSecondStep(tx, caller, { factor: "passkey" }, now);
      return null;
    }
    await touchPasskey(tx, mine.id, ok.signCount, now);
    return openAdminSession(tx, deps, caller, { role, factor: "passkey", enrolment: null, sessionHashHex, now });
  });
  if (!opened) throw passkeyRefused();
  return opened;
}

/** spendChallenge refuses a replay by throwing; here a replay is one more wrong check to note, so it becomes an answer. */
async function challengeIsFresh(tx: PoolClient, challenge: string, now: Date): Promise<boolean> {
  try {
    await spendChallenge(tx, challenge, now);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === "OTP_INVALID") return false;
    throw error;
  }
}

export async function listStaffPasskeys(deps: Pick<AdminMfaDeps, "pool">, actor: AdminActor): Promise<PasskeyRow[]> {
  return inSystemTx(deps.pool, async (tx) => (await listPasskeyRows(tx, actor.userId, SCOPE)).map(toWire));
}

/** Never the last way in: that would leave the account open to whoever has the mailbox. Another ADMIN can reset instead. */
export async function removeStaffPasskey(deps: Pick<AdminMfaDeps, "pool" | "clock">, actor: AdminActor, id: string): Promise<PasskeyRow[]> {
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    await requireStaff(tx, actor.userId);
    const mine = await listPasskeyRows(tx, actor.userId, SCOPE);
    if (!mine.some((k) => k.id === id)) throw new AppError("NOT_FOUND", "Not found");
    const { totp } = await readFactors(tx, actor.userId);
    if (!totp && mine.length === 1) throw new AppError("INVALID_TRANSITION", "This is your only second step. Add another one first.", { reason: "LAST_FACTOR" });
    await tx.query("DELETE FROM passkeys WHERE id = $1", [id]);
    await writeAudit(tx, actor, { action: "admin.passkey_removed", targetKind: "passkey", targetId: id, before: null, after: null, reason: null, now });
    return mine.filter((k) => k.id !== id).map(toWire);
  });
}
