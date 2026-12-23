// Environment for the worker. Runs as app_system (separate credentials, never present in api/mcp).
import { z } from "zod";

const Env = z.object({
  WORKER_DATABASE_URL: z.string().startsWith("postgres").default("postgres://maple:maple@localhost:54320/maple"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Google Geocoding: keeps store positions fresher than 30 days. Without it that job doesn't run. */
  GOOGLE_MAPS_API_KEY: z.string().min(20).optional(),
  /** Port of the health answer for the platform's checks. Unset: none (local development). */
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).optional(),
  WORKER_BIND_HOST: z.string().default("127.0.0.1"),
  GIT_SHA: z.string().regex(/^[0-9a-f]{7,40}$/).default("0000000"),
});

export interface WorkerConfig {
  readonly databaseUrl: string;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly version: string;
  readonly health: { readonly port: number; readonly host: string } | null;
  readonly mapsApiKey: string | null;
}

export function loadConfig(env: Record<string, string | undefined>): WorkerConfig {
  const e = Env.parse(env);
  return { databaseUrl: e.WORKER_DATABASE_URL, logLevel: e.LOG_LEVEL, version: e.GIT_SHA.slice(0, 7), mapsApiKey: e.GOOGLE_MAPS_API_KEY ?? null,
    health: e.WORKER_HEALTH_PORT ? { port: e.WORKER_HEALTH_PORT, host: e.WORKER_BIND_HOST } : null };
}
