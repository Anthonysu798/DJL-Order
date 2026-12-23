// Step 1 of passwordless sign-in (SEC-014). Same response whether or not the email has an account (no enumeration).
// The code is sent after commit and never stored in plain text, logged, or put in the outbox.
// SIGN_UP (08 §3 step 1) also sends to new addresses: an existing account simply signs in with that code.
import { AppError, type LocaleCodeValue } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { CodeSender, IdentityDeps, IdentityPolicy } from "./ports.ts";

export interface StartSignInInput {
  readonly email: string;
  readonly purpose: "SIGN_IN" | "STEP_UP" | "SIGN_UP";
  /** Language of the page that asked; the code email uses it (07 §8). */
  readonly locale?: LocaleCodeValue;
}
export interface StartSignInResult { readonly challengeId: string; readonly expiresAt: Date }

export async function startSignIn(
  deps: IdentityDeps & { sender: CodeSender }, policy: IdentityPolicy, input: StartSignInInput,
): Promise<StartSignInResult> {
  const email = deps.crypto.normalizeEmail(input.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Enter a valid email address", { fields: [{ path: "email", code: "invalid_format" }] });
  const now = deps.clock.now();
  const challengeId = uuidv7(now.getTime());
  const destination = deps.crypto.destinationHash(email);
  const { code, hash } = deps.crypto.issueOtp(challengeId);
  const expiresAt = new Date(now.getTime() + policy.otpTtlMs);
  const send = await withActor(deps.pool, { kind: "anonymous", challengeId }, async (tx) => {
    const recent = await tx.query<{ n: number }>("SELECT auth_recent_challenge_count($1, $2) AS n", [destination, new Date(now.getTime() - 3_600_000)]);
    if ((recent.rows[0]?.n ?? 0) >= policy.otpMaxPerHour) throw new AppError("RATE_LIMITED", "Too many codes requested. Try again later.", { retry_after_s: 900 });
    const user = await tx.query<{ id: string | null }>("SELECT auth_user_id_for_email($1) AS id", [email]);
    const userId = user.rows[0]?.id ?? null;
    await tx.query(
      `INSERT INTO auth_challenges (id, channel, destination_hash, user_id, purpose, code_hash, expires_at, created_at)
       VALUES ($1, 'EMAIL', $2, $3, $4, $5, $6, $7)`, [challengeId, destination, userId, input.purpose, hash, expiresAt, now]);
    return userId !== null || input.purpose === "SIGN_UP";
  });
  if (send) await deps.sender.sendSignInCode({ to: email, code, locale: input.locale ?? "en-CA" });
  return { challengeId, expiresAt };
}
