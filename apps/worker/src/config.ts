// Environment for the worker. Runs as app_system (separate credentials, never present in api/mcp).
import { credentialsRing } from "@maple/core";
import { z } from "zod";

const DEV_DATABASE_URL = "postgres://maple:maple@localhost:54320/maple"; // docker compose; a superuser, so never outside a developer's machine

const Env = z.object({
  WORKER_DATABASE_URL: z.string().startsWith("postgres").optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Google Geocoding: keeps store positions fresher than 30 days. Without it that job doesn't run. */
  GOOGLE_MAPS_API_KEY: z.string().min(20).optional(),
  /** Port of the health answer for the platform's checks. Unset: none (local development). */
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).optional(),
  WORKER_BIND_HOST: z.string().default("127.0.0.1"),
  GIT_SHA: z.string().regex(/^[0-9a-f]{7,40}$/).default("0000000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  /** Opens the courier and POS keys restaurants gave us (M11 §4.6): the same value as the api. Unset outside local dev:
   * those accounts can't be used. */
  CREDENTIALS_KEY_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  CREDENTIALS_KEY_PREVIOUS_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Claude API key for scheduled suggestions (09 §9): the same key as the api's assistant. Unset: nothing is asked
   * (local dev writes a stand-in that calls nobody). Deliberately not ANTHROPIC_API_KEY, as in the api. */
  OPS_ASSISTANT_API_KEY: z.string().min(20).optional(),
  /** Tokens a month the assistant may use, questions and suggestions together. At 80% every ADMIN is emailed once; at
   * 100% no new suggestion is asked for until the month ends. */
  OPS_ASSISTANT_MONTHLY_TOKENS: z.coerce.number().int().min(1000).max(10_000_000_000).default(10_000_000),
});

// Local development only: the api's public key (apps/api/src/config.ts), so both open the same rows.
const DEV_CREDENTIALS_KEY_HEX = "6d61706c652d6465762d6f6e6c792d63726564656e7469616c732d6b65792121";

export interface WorkerConfig {
  /** Anything but a machine that says it is local or ci: the database login is checked before any job runs. */
  readonly hosted: boolean;
  readonly databaseUrl: string;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly version: string;
  readonly health: { readonly port: number; readonly host: string } | null;
  readonly mapsApiKey: string | null;
  readonly credentialsKey: Uint8Array | null;
  readonly assistantApiKey: string | null;
  readonly assistantMonthlyTokens: number;
  /** Local or ci: the stand-in for the assistant may be used. */
  readonly localStandIns: boolean;
}

export function loadConfig(env: Record<string, string | undefined>): WorkerConfig {
  const e = Env.parse(env);
  // The key in this file is public: only a machine that says it is local or ci gets it, never one that forgot to say anything.
  const local = (e.MAPLE_ENV === "local" || e.MAPLE_ENV === "ci") && e.NODE_ENV !== "production";
  const hosted = !local; // like the key above: a machine that forgot to say what it is gets no shortcut
  if (hosted && !e.WORKER_DATABASE_URL) throw new Error("WORKER_DATABASE_URL (an app_system login) is required outside local development"); // RT-021
  const credentialsHex = e.CREDENTIALS_KEY_HEX ?? (local ? DEV_CREDENTIALS_KEY_HEX : null);
  return { credentialsKey: credentialsHex ? credentialsRing(credentialsHex, e.CREDENTIALS_KEY_PREVIOUS_HEX) : null, hosted, databaseUrl: e.WORKER_DATABASE_URL ?? DEV_DATABASE_URL, logLevel: e.LOG_LEVEL, version: e.GIT_SHA.slice(0, 7), mapsApiKey: e.GOOGLE_MAPS_API_KEY ?? null,
    health: e.WORKER_HEALTH_PORT ? { port: e.WORKER_HEALTH_PORT, host: e.WORKER_BIND_HOST } : null,
    assistantApiKey: e.OPS_ASSISTANT_API_KEY ?? null, assistantMonthlyTokens: e.OPS_ASSISTANT_MONTHLY_TOKENS, localStandIns: local };
}
