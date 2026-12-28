// What sign-in needs from the outside, injected by the composition root (core may not import @maple/auth or adapters).
import type { Pool } from "pg";
import type { Clock } from "@maple/domain";

export type SessionKind = "CUSTOMER" | "MERCHANT" | "ADMIN" | "DEVICE";

/** Implemented with @maple/auth (HMACs keyed by the server pepper). */
export interface AuthCrypto {
  normalizeEmail(email: string): string | null;
  destinationHash(normalized: string): Buffer;
  issueOtp(challengeId: string): { code: string; hash: Buffer };
  otpMatches(code: string, challengeId: string, storedHash: Uint8Array): boolean;
  issueSessionToken(): { token: string; hash: Buffer };
}

/** Sends the 6-digit code. Never logs it. Implemented by the email adapter (Mailpit locally, Postmark in prod). */
export interface CodeSender {
  sendSignInCode(input: { to: string; code: string; locale: string }): Promise<void>;
}

export interface IdentityDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly crypto: AuthCrypto;
  /** A sign-in code that could not be sent. The caller has its answer already, so this is the only sign of it. */
  readonly onSendFailed?: (error: unknown) => void;
}

export interface IdentityPolicy {
  readonly otpTtlMs: number;
  readonly otpMaxAttempts: number;
  readonly otpMaxPerHour: number;
  readonly sessionTtlMs: Readonly<Record<SessionKind, number>>;
}
