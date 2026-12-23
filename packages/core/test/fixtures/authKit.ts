// Test doubles for the identity ports (HMAC with a random key) and a sign-in helper that returns the merchant actor.
import { createHmac, randomBytes } from "node:crypto";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import type { MerchantActor } from "../../src/access/index.ts";
import {
  loadMerchantAccess, startSignIn, verifySignIn, type AuthCrypto, type IdentityPolicy, type SignUpProfileInput,
} from "../../src/identity/index.ts";

export interface AuthKit {
  readonly crypto: AuthCrypto;
  readonly policy: IdentityPolicy;
  readonly sent: string[];
  /** OTP sign-in (or sign-up) for `email`; returns the fresh merchant actor for the resulting user. */
  signIn(email: string, signUp?: Omit<SignUpProfileInput, "email">): Promise<{ userId: string; actor: MerchantActor; created: boolean }>;
  actorFor(userId: string): Promise<MerchantActor>;
}

export function authKit(deps: { pool: Pool; clock: Clock }): AuthKit {
  const key = randomBytes(32);
  const mac = (...p: string[]) => createHmac("sha256", key).update(p.join("\u0000")).digest();
  let lastCode = "";
  const crypto: AuthCrypto = {
    normalizeEmail: (e) => (e.includes("@") ? e.trim().toLowerCase() : null),
    destinationHash: (n) => mac("d", n),
    issueOtp: (id) => {
      lastCode = String(Number(BigInt(`0x${randomBytes(4).toString("hex")}`) % 1_000_000n)).padStart(6, "0");
      return { code: lastCode, hash: mac("o", id, lastCode) };
    },
    otpMatches: (code, id, stored) => mac("o", id, code).equals(Buffer.from(stored)),
    issueSessionToken: () => { const token = randomBytes(32).toString("base64url"); return { token, hash: mac("s", token) }; },
  };
  const policy: IdentityPolicy = {
    otpTtlMs: 600_000, otpMaxAttempts: 5, otpMaxPerHour: 50,
    sessionTtlMs: { CUSTOMER: 2_592_000_000, MERCHANT: 43_200_000, ADMIN: 28_800_000, DEVICE: 2_592_000_000 },
  };
  const sent: string[] = [];
  const sender = { sendSignInCode: async (m: { to: string }) => { sent.push(m.to); } };
  const full = { ...deps, crypto };
  const actorFor = async (userId: string) => (await loadMerchantAccess(deps.pool, userId)).actor;
  return {
    crypto, policy, sent, actorFor,
    async signIn(email, signUp) {
      const start = await startSignIn({ ...full, sender }, policy, { email, purpose: signUp ? "SIGN_UP" : "SIGN_IN" });
      const r = await verifySignIn(full, policy, {
        challengeId: start.challengeId, code: lastCode, kind: "MERCHANT", ...(signUp ? { signUp: { ...signUp, email } } : {}),
      });
      return { userId: r.userId, actor: await actorFor(r.userId), created: r.created };
    },
  };
}
