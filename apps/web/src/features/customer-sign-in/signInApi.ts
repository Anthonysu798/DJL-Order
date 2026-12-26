// The calls behind customer sign-in (SEC-014) and how their answers are read. One-time code by email only.
// The code is asked for with purpose SIGN_UP: the API then emails known and unknown addresses alike and answers the same
// for both, so nothing here can tell whether an address has an account. Only somebody who typed the right code learns
// it: a known address is signed in, a new one is asked for a name (VALIDATION_FAILED on `sign_up`), and that answer
// neither spends the code nor counts as a try (packages/core/identity/verifySignIn.ts).
import type { Locale } from "@maple/i18n";
import { ApiFailure, apiCall } from "../api/index.ts";

export interface SignUpNames { readonly first: string; readonly last: string }

/** Why a step could not go on, in terms the page can say. `minutes` is the API's wait, when it gave one. */
export type Problem =
  | { readonly kind: "rateLimited"; readonly minutes: number | null }
  | { readonly kind: "offline" | "generic" | "email" | "name" };

export type StartResult = { readonly ok: true; readonly challengeId: string } | { readonly ok: false; readonly problem: Problem };
export type VerifyResult =
  | { readonly kind: "signedIn" }
  | { readonly kind: "nameNeeded" }
  | { readonly kind: "wrong" }
  | { readonly kind: "expired" }
  | { readonly kind: "problem"; readonly problem: Problem };

function hasField(details: Record<string, unknown>, path: string): boolean {
  const fields = details["fields"];
  return Array.isArray(fields) && fields.some((f) => typeof f === "object" && f !== null && (f as { path?: unknown }).path === path);
}

export function problemOf(e: unknown): Problem {
  if (!(e instanceof ApiFailure)) return { kind: "generic" };
  if (e.code === "OFFLINE") return { kind: "offline" };
  if (e.code === "RATE_LIMITED") {
    const wait = e.details["retry_after_s"];
    return { kind: "rateLimited", minutes: typeof wait === "number" && wait > 0 ? Math.ceil(wait / 60) : null };
  }
  if (e.code === "VALIDATION_FAILED" && hasField(e.details, "email")) return { kind: "email" };
  return { kind: "generic" };
}

/** `withNames`: the request carried the profile, so "a name is required" can no longer be the answer to act on. */
export function verifyOutcome(e: unknown, withNames: boolean): VerifyResult {
  if (e instanceof ApiFailure && e.code === "OTP_INVALID") return { kind: e.details["reason"] === "EXPIRED" ? "expired" : "wrong" };
  if (e instanceof ApiFailure && e.code === "VALIDATION_FAILED") {
    if (!withNames && hasField(e.details, "sign_up")) return { kind: "nameNeeded" };
    if (withNames) return { kind: "problem", problem: { kind: "name" } };
  }
  return { kind: "problem", problem: problemOf(e) };
}

export const signInApi = {
  async start(email: string, locale: Locale): Promise<StartResult> {
    try {
      const r = await apiCall<{ challenge_id: string }>("POST", "/v1/auth/otp/start", { email, purpose: "SIGN_UP", locale });
      return { ok: true, challengeId: r.challenge_id };
    } catch (e) {
      return { ok: false, problem: problemOf(e) };
    }
  },
  /** With `names`, a new address gets its account in the same call; for a known address the names are ignored. */
  async verify(input: { readonly challengeId: string; readonly code: string; readonly email: string; readonly locale: Locale; readonly names?: SignUpNames }): Promise<VerifyResult> {
    const { names } = input;
    const profile = names ? { sign_up: { email: input.email, first_name: names.first.trim(), last_name: names.last.trim(), locale: input.locale } } : {};
    try {
      await apiCall("POST", "/v1/auth/otp/verify", { challenge_id: input.challengeId, code: input.code, surface: "CUSTOMER", ...profile });
      return { kind: "signedIn" };
    } catch (e) {
      return verifyOutcome(e, Boolean(names));
    }
  },
  /** Offers by email, asked after the account exists (CASL: an express yes, stored with proof). True when it was saved. */
  async allowOffers(locale: Locale): Promise<boolean> {
    try {
      await apiCall("PUT", "/v1/me/marketing", { email: true, locale });
      return true;
    } catch {
      return false;
    }
  },
};
