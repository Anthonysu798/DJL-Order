// AGENTS §5 "Secrets": Stripe access uses restricted keys per service, never a full secret key, and never live keys
// outside production. Messages name the rule, never the key (not even a prefix of its secret part).
// https://docs.stripe.com/keys/restricted-api-keys
import { PaymentsProviderError } from "./types.ts";

export function assertRestrictedKey(apiKey: string, allowLive: boolean): void {
  if (!apiKey.startsWith("rk_")) {
    throw new PaymentsProviderError("AUTH", "Stripe API key must be a restricted key (rk_…); secret keys (sk_…) are not allowed (AGENTS §5)");
  }
  if (!apiKey.startsWith("rk_test_") && !apiKey.startsWith("rk_live_")) {
    throw new PaymentsProviderError("AUTH", "Stripe restricted key has an unrecognised mode (expected rk_test_ or rk_live_)");
  }
  if (apiKey.startsWith("rk_live_") && !allowLive) {
    throw new PaymentsProviderError("AUTH", "Live Stripe keys are refused unless allowLive is set (production only; AGENTS §5)");
  }
}
