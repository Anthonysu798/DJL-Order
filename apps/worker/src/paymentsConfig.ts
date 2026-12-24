// Payments environment for the worker (specs/04 §1). The worker holds only STRIPE_RK_WORKER (PaymentIntents read,
// capture and cancel; Refunds; Application fee refunds; Checkout Sessions read and expire; Accounts read; Disputes read)
// and never a webhook secret. Mock shares its JSON state with the API; mock and the dev PII key exist only for
// MAPLE_ENV local/ci (security review M2).
import { piiRing } from "@maple/core";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  PAYMENTS_ADAPTER: z.enum(["mock", "stripe"]).default("mock"),
  STRIPE_RK_WORKER: z.string().startsWith("rk_").optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().startsWith("pk_").optional(),
  MOCK_PAYMENTS_DIR: z.string().default(join(tmpdir(), "maple-mock-payments")),
  PII_KEY_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** The key PII_KEY_HEX replaced, only while stored details move to the new one (runbook leaked-key). */
  PII_KEY_PREVIOUS_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

// Same public dev-only key as the API (apps/api/src/paymentsConfig.ts): both must decrypt the same checkout contacts.
const DEV_PII_KEY_HEX = "6d61706c652d6465762d6f6e6c792d7069692d6b65792d6e6f742d7365637265";

/** Same shape as @maple/adapters' PaymentsAdapterConfig; container.ts hands it to createPaymentsAdapter. */
export type WorkerPaymentsSettings =
  | { readonly provider: "mock"; readonly storeDir: string }
  | { readonly provider: "stripe"; readonly apiKey: string; readonly publishableKey: string };

export interface WorkerPaymentsEnv {
  /** Goes into the metadata of payments the worker starts. */
  readonly env: string;
  readonly adapter: WorkerPaymentsSettings;
  readonly piiKey: Uint8Array;
}

export function loadWorkerPaymentsEnv(raw: Record<string, string | undefined>): WorkerPaymentsEnv {
  const e = Env.parse(raw);
  const mapleEnv = e.MAPLE_ENV ?? (e.NODE_ENV === "production" ? "production" : "local");
  const devShortcuts = (mapleEnv === "local" || mapleEnv === "ci") && e.NODE_ENV !== "production";
  if (!devShortcuts && (e.PAYMENTS_ADAPTER === "mock" || !e.PII_KEY_HEX)) {
    throw new Error("Outside local development, set PAYMENTS_ADAPTER=stripe and PII_KEY_HEX");
  }
  // The key in this file is public: only a machine that says it is local or ci gets it, never one that forgot to say anything.
  if (!e.PII_KEY_HEX && !e.MAPLE_ENV) throw new Error("Set PII_KEY_HEX, or MAPLE_ENV=local on your own machine");
  const piiKey = piiRing(e.PII_KEY_HEX ?? DEV_PII_KEY_HEX, e.PII_KEY_PREVIOUS_HEX);
  if (e.PAYMENTS_ADAPTER === "mock") return { piiKey, env: mapleEnv, adapter: { provider: "mock", storeDir: e.MOCK_PAYMENTS_DIR } };
  if (!e.STRIPE_RK_WORKER || !e.STRIPE_PUBLISHABLE_KEY) throw new Error("PAYMENTS_ADAPTER=stripe needs STRIPE_RK_WORKER and STRIPE_PUBLISHABLE_KEY");
  return { piiKey, env: mapleEnv, adapter: { provider: "stripe", apiKey: e.STRIPE_RK_WORKER, publishableKey: e.STRIPE_PUBLISHABLE_KEY } };
}
