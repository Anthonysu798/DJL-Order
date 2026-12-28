// Payments environment for the API (specs/04 §1, decision "Mock now, keys later"). The API holds only its own restricted
// key (STRIPE_RK_API: Checkout Sessions, Accounts v2, Account Sessions, PaymentIntents read) plus the two webhook signing
// secrets. Mock (and the public dev PII key) exist only when the API config allows dev shortcuts (local/ci on loopback,
// security review M2); everywhere else PAYMENTS_ADAPTER=stripe and PII_KEY_HEX are required. Live keys are refused.
import { piiRing } from "@maple/core";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const Env = z.object({
  PAYMENTS_ADAPTER: z.enum(["mock", "stripe"]).default("mock"),
  STRIPE_RK_API: z.string().startsWith("rk_").optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().startsWith("pk_").optional(),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
  STRIPE_V2_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
  /** Shared JSON state for the mock adapter so the API and the worker see the same sessions and intents. */
  MOCK_PAYMENTS_DIR: z.string().default(join(tmpdir(), "maple-mock-payments")),
  /** 32 bytes, hex: AES-256-GCM key for guest contact details on checkouts (CHK-007). Required in production. */
  PII_KEY_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** The key PII_KEY_HEX replaced, only while stored details move to the new one (runbook leaked-key). */
  PII_KEY_PREVIOUS_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Public web origin used in checkout links (https://www.maple…/c/{id}#k=…). */
  WEB_PUBLIC_ORIGIN: z.string().url().default("http://localhost:3000"),
});

// Local development only: a fixed, public key so dev checkouts survive restarts. Refused outside dev shortcuts.
const DEV_PII_KEY_HEX = "6d61706c652d6465762d6f6e6c792d7069692d6b65792d6e6f742d7365637265";

/** Same shape as @maple/adapters' PaymentsAdapterConfig; container.ts hands it to createPaymentsAdapter. */
export type PaymentsAdapterSettings =
  | { readonly provider: "mock"; readonly storeDir: string }
  | { readonly provider: "stripe"; readonly apiKey: string; readonly publishableKey: string; readonly webhookSecret: string; readonly thinWebhookSecret: string };

export interface PaymentsEnv {
  readonly adapter: PaymentsAdapterSettings;
  readonly piiKey: Uint8Array;
  readonly webOrigin: string;
  readonly env: string;
}

export function loadPaymentsEnv(raw: Record<string, string | undefined>, mode: { readonly devShortcuts: boolean; readonly mapleEnv: string }): PaymentsEnv {
  const e = Env.parse(raw);
  if (!mode.devShortcuts && (e.PAYMENTS_ADAPTER === "mock" || !e.PII_KEY_HEX)) {
    throw new Error("Outside local development, set PAYMENTS_ADAPTER=stripe and PII_KEY_HEX");
  }
  // Checkout and return links are made from it; forgotten, customers would be sent to their own computer with the key to their order.
  if (!mode.devShortcuts && !e.WEB_PUBLIC_ORIGIN.startsWith("https://")) throw new Error("WEB_PUBLIC_ORIGIN must be https outside local development");
  // The key in this file is public: only a machine that says it is local or ci gets it, never one that forgot to say anything.
  if (!e.PII_KEY_HEX && raw["MAPLE_ENV"] !== "local" && raw["MAPLE_ENV"] !== "ci") throw new Error("Set PII_KEY_HEX, or MAPLE_ENV=local on your own machine");
  const piiKey = piiRing(e.PII_KEY_HEX ?? DEV_PII_KEY_HEX, e.PII_KEY_PREVIOUS_HEX);
  const base = { piiKey, webOrigin: e.WEB_PUBLIC_ORIGIN, env: mode.mapleEnv };
  if (e.PAYMENTS_ADAPTER === "mock") return { ...base, adapter: { provider: "mock", storeDir: e.MOCK_PAYMENTS_DIR } };
  if (!e.STRIPE_RK_API || !e.STRIPE_PUBLISHABLE_KEY || !e.STRIPE_WEBHOOK_SECRET || !e.STRIPE_V2_WEBHOOK_SECRET) {
    throw new Error("PAYMENTS_ADAPTER=stripe needs STRIPE_RK_API, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_V2_WEBHOOK_SECRET");
  }
  return {
    ...base,
    adapter: {
      provider: "stripe", apiKey: e.STRIPE_RK_API, publishableKey: e.STRIPE_PUBLISHABLE_KEY,
      webhookSecret: e.STRIPE_WEBHOOK_SECRET, thinWebhookSecret: e.STRIPE_V2_WEBHOOK_SECRET,
    },
  };
}
