// Step 2 of sign-in (SEC-014): check the code, spend the challenge, open a web session.
// Wrong codes are counted in a committed transaction before the error is raised, so retries cannot reset the counter.
// A SIGN_UP challenge for a new address creates the account here (08 §3 step 1). Any SIGN_IN/SIGN_UP claims the
// address's open team invites (0014 claim_merchant_invites): the spent code proves the invitee controls the address.
import { AppError } from "@maple/contracts";
import { applyActorContext, withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { openSession } from "./openSession.ts";
import type { IdentityDeps, IdentityPolicy, SessionKind } from "./ports.ts";
import type { SessionDevice } from "./sessionDevice.ts";
import { limitVisitor, tooManyWrongCodes, TRIES_PER_VISITOR } from "./signInLimits.ts";
import { signUpUser, type SignUpProfileInput } from "./signUpUser.ts";

export interface VerifySignInInput {
  readonly challengeId: string;
  readonly code: string;
  readonly kind: SessionKind;
  /** Required to finish a SIGN_UP for an address without an account; ignored otherwise. */
  readonly signUp?: SignUpProfileInput;
  /** Where the request came from, remembered with the new session (SEC-013). */
  readonly device?: SessionDevice;
  /** Who tries, for the limit per visitor (visitorOf). */
  readonly visitor?: string | null;
}
export interface VerifySignInResult { readonly token: string; readonly userId: string; readonly expiresAt: Date; readonly created: boolean }

interface ChallengeRow {
  user_id: string | null; purpose: string; destination_hash: Buffer; code_hash: Buffer; attempts: number; expires_at: Date; consumed_at: Date | null;
}
type Failure = { ok: false; reason: "EXPIRED" | "WRONG_CODE" | "PROFILE_REQUIRED"; message: string };
type Outcome = { ok: true; result: VerifySignInResult } | Failure;

const EXPIRED: Failure = { ok: false, reason: "EXPIRED", message: "This code has expired. Request a new one." };
const WRONG: Failure = { ok: false, reason: "WRONG_CODE", message: "That code is not right. Check the latest email and try again." };

export async function verifySignIn(deps: IdentityDeps, policy: IdentityPolicy, input: VerifySignInInput): Promise<VerifySignInResult> {
  await limitVisitor(deps, TRIES_PER_VISITOR, input.visitor);
  const outcome = await withActor(deps.pool, { kind: "anonymous", challengeId: input.challengeId }, (tx) => attempt(tx, deps, policy, input));
  if (outcome.ok) return outcome.result;
  if (outcome.reason === "PROFILE_REQUIRED") {
    throw new AppError("VALIDATION_FAILED", outcome.message, { fields: [{ path: "sign_up", code: "required" }] });
  }
  throw new AppError("OTP_INVALID", outcome.message, { reason: outcome.reason });
}

async function attempt(tx: PoolClient, deps: IdentityDeps, policy: IdentityPolicy, input: VerifySignInInput): Promise<Outcome> {
  const now = deps.clock.now();
  const found = await tx.query<ChallengeRow>(
    `SELECT user_id, purpose, destination_hash, code_hash, attempts, expires_at, consumed_at FROM auth_challenges
     WHERE id = $1 AND purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP') FOR UPDATE`, [input.challengeId]);
  const ch = found.rows[0];
  if (!ch || ch.consumed_at || ch.expires_at <= now || ch.attempts >= policy.otpMaxAttempts) return EXPIRED;
  if (await tooManyWrongCodes(tx, ch.destination_hash, now)) return EXPIRED; // also for the right code: a guess may be right
  const matches = deps.crypto.otpMatches(input.code, input.challengeId, ch.code_hash);
  const signUpPossible = matches && ch.user_id === null && ch.purpose === "SIGN_UP";
  if (!matches || (ch.user_id === null && !signUpPossible)) {
    await tx.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [input.challengeId]);
    return WRONG;
  }
  let userId = ch.user_id;
  if (userId === null) {
    // The code matched, so this is the address owner: a missing profile is a form error, not a failed attempt.
    if (!input.signUp) return { ok: false, reason: "PROFILE_REQUIRED", message: "Add your name to finish creating your account." };
    userId = await signUpUser(tx, deps, { id: input.challengeId, destinationHash: ch.destination_hash }, input.signUp);
    if (userId === null) return { ok: false, reason: "PROFILE_REQUIRED", message: "Use the same email address the code was sent to." };
  }
  await applyActorContext(tx, { kind: "customer", userId, actorKey: `user:${userId}`, challengeId: input.challengeId });
  await tx.query("UPDATE auth_challenges SET consumed_at = $2, user_id = $3 WHERE id = $1", [input.challengeId, now, userId]);
  await tx.query("SELECT claim_merchant_invites($1)", [now]);
  const { token, expiresAt } = await openSession(tx, deps, policy, { userId, kind: input.kind, now, device: input.device });
  return { ok: true, result: { token, userId, expiresAt, created: ch.user_id === null } };
}
