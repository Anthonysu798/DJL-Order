// Payments environment for the MCP edge (specs/04 §1). create_checkout_link may expire an open Checkout Session when it
// re-issues a link (review H1), so the edge holds the API's restricted key (Checkout Sessions write) and nothing else:
// no webhook secrets. Mock and the dev PII key exist only with dev shortcuts (review M2). Live keys are refused.
import { piiRing } from "@maple/core";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as z from "zod/v4";

const Env = z.object({
  PAYMENTS_ADAPTER: z.enum(["mock", "stripe"]).default("mock"),
  STRIPE_RK_API: z.string().startsWith("rk_").optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().startsWith("pk_").optional(),
  MOCK_PAYMENTS_DIR: z.string().default(join(tmpdir(), "maple-mock-payments")),
  PII_KEY_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** The key PII_KEY_HEX replaced, only while stored details move to the new one (runbook leaked-key). */
  PII_KEY_PREVIOUS_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  WEB_PUBLIC_ORIGIN: z.url().default("http://localhost:3000"),
});

// Same public dev-only key as apps/api and apps/worker.
const DEV_PII_KEY_HEX = "6d61706c652d6465762d6f6e6c792d7069692d6b65792d6e6f742d7365637265";

export type McpPaymentsSettings =
  | { readonly provider: "mock"; readonly storeDir: string }
  | { readonly provider: "stripe"; readonly apiKey: string; readonly publishableKey: string };

export interface McpPaymentsEnv {
  readonly adapter: McpPaymentsSettings;
  readonly piiKey: Uint8Array;
  readonly webOrigin: string;
  readonly env: string;
}

export function loadPaymentsEnv(raw: Record<string, string | undefined>, mode: { readonly devShortcuts: boolean; readonly mapleEnv: string }): McpPaymentsEnv {
  const e = Env.parse(raw);
  if (!mode.devShortcuts && (e.PAYMENTS_ADAPTER === "mock" || !e.PII_KEY_HEX)) {
    throw new Error("Outside local development, set PAYMENTS_ADAPTER=stripe and PII_KEY_HEX");
  }
  // Checkout and return links are made from it; forgotten, customers would be sent to their own computer with the key to their order.
  if (!mode.devShortcuts && !e.WEB_PUBLIC_ORIGIN.startsWith("https://")) throw new Error("WEB_PUBLIC_ORIGIN must be https outside local development");
  // The key in this file is public: only a machine that says it is local or ci gets it, never one that forgot to say anything.
  if (!e.PII_KEY_HEX && raw["MAPLE_ENV"] !== "local" && raw["MAPLE_ENV"] !== "ci") throw new Error("Set PII_KEY_HEX, or MAPLE_ENV=local on your own machine");
  const base = { piiKey: piiRing(e.PII_KEY_HEX ?? DEV_PII_KEY_HEX, e.PII_KEY_PREVIOUS_HEX), webOrigin: e.WEB_PUBLIC_ORIGIN, env: mode.mapleEnv };
  if (e.PAYMENTS_ADAPTER === "mock") return { ...base, adapter: { provider: "mock", storeDir: e.MOCK_PAYMENTS_DIR } };
  if (!e.STRIPE_RK_API || !e.STRIPE_PUBLISHABLE_KEY) throw new Error("PAYMENTS_ADAPTER=stripe needs STRIPE_RK_API and STRIPE_PUBLISHABLE_KEY");
  return { ...base, adapter: { provider: "stripe", apiKey: e.STRIPE_RK_API, publishableKey: e.STRIPE_PUBLISHABLE_KEY } };
}
