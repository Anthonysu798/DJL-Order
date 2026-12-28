// Real money needs two things: the production tier, and terms a lawyer has approved. A customer who pays agrees to the text of
// that version, so while it still ends in "-draft" live keys are refused at start (04 §1, LEGAL-004).
import { PaymentsProviderError } from "./types.ts";
import type { PaymentsAdapterConfig } from "./createPaymentsAdapter.ts";

export function forTier(config: PaymentsAdapterConfig, tier: { readonly mapleEnv: string; readonly termsVersion: string }): PaymentsAdapterConfig {
  if (config.provider !== "stripe") return config;
  if (config.apiKey.startsWith("rk_live_") && tier.termsVersion.endsWith("-draft")) {
    throw new PaymentsProviderError("AUTH", "Live payments are refused while the terms of use are a draft (packages/i18n/src/messages/termsVersion.ts)");
  }
  return { ...config, allowLive: tier.mapleEnv === "production" };
}
