// Public surface of the session module (web sign-in and sessions).
export {
  destinationHash, hashSessionToken, issueOtp, issueSessionToken, normalizeEmail, otpMatches,
  OTP_MAX_ATTEMPTS, OTP_MAX_PER_HOUR, OTP_TTL_MS, RECENT_AUTH_MS, SESSION_COOKIE, SESSION_TTL_MS, type SessionKind,
} from "./webSession.ts";
