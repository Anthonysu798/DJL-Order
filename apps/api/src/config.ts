// Environment for the REST edge. Parsed once at start; anything missing or malformed stops the process (fail closed).
import { credentialsRing } from "@maple/core";
import { z } from "zod";
import { parseIpRanges, type IpRange } from "./ipRanges.ts";

const DEV_DATABASE_URL = "postgres://maple:maple@localhost:54320/maple"; // docker compose; a superuser, so never outside a developer's machine

const Env = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  API_BIND_HOST: z.string().default("127.0.0.1"),
  /** Browser origins allowed to call the API with credentials (comma separated). */
  WEB_ORIGINS: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().startsWith("postgres").optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  GIT_SHA: z.string().regex(/^[0-9a-f]{7,40}$/).default("0000000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Deployment tier. Unset means "local" unless NODE_ENV=production. Deployed staging must set "staging". */
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  /** ≥ 32 random bytes, hex. Keys session, OTP and destination HMACs (SEC-013). Required in production. */
  AUTH_PEPPER_HEX: z.string().regex(/^[0-9a-f]{64,}$/).optional(),
  /** Mailpit HTTP API for sign-in codes in local dev. */
  MAILPIT_URL: z.string().url().default("http://127.0.0.1:18025"),
  /** app_system credentials for the audited admin services (09). Unset: /v1/admin/* is not mounted at all, except with
   * dev shortcuts, where the local database login is used. */
  ADMIN_DATABASE_URL: z.string().startsWith("postgres").optional(),
  /** Web origin of the staff console, e.g. https://admin.example.ca (also listed in WEB_ORIGINS). Required with
   * ADMIN_DATABASE_URL outside local dev: admin writes from any other origin are answered 404. */
  ADMIN_ORIGIN: z.string().url().optional(),
  /** Addresses and CIDR blocks (IPv4, IPv6), comma separated, that may reach /v1/admin/*; anyone else gets 404 (09 §1).
   * Empty: no restriction. An entry that is neither stops the start. */
  ADMIN_IP_ALLOWLIST: z.string().max(4000).default(""),
  /** The one header our edge overwrites with the client address (audit log). Unset: the socket address. */
  TRUSTED_IP_HEADER: z.enum(["fly-client-ip", "cf-connecting-ip"]).optional(),
  /** Shared with the web server only: with it, the visitor address the web server passes on is believed. */
  EDGE_PROXY_SECRET: z.string().min(32).optional(),
  /** Google Geocoding (a server key restricted to that API). Required outside local dev: without it search finds nothing. */
  GOOGLE_MAPS_API_KEY: z.string().min(20).optional(),
  /** The public half of the worker's VAPID pair (07 §7). Unset: order updates on the phone are not offered. */
  /** Connecting ChatGPT and Claude (06 §11): both, or neither and nobody can connect. */
  WORKOS_API_KEY: z.string().min(10).or(z.literal("")).optional(),
  OAUTH_ISSUER: z.url({ protocol: /^https$/ }).or(z.literal("")).optional(),
  VAPID_PUBLIC_KEY: z.string().regex(/^B[A-Za-z0-9_-]{86}$/).optional(),
  /** DJL Order's own GST/HST number, printed on monthly statements (09 §7). Empty until DJL Order is registered. */
  MAPLE_GST_HST_NUMBER: z.string().regex(/^(\d{9}RT\d{4})?$/, "MAPLE_GST_HST_NUMBER looks like 123456789RT0001").default(""),
  /** 32 random bytes, hex: seals the courier and POS keys restaurants give us (M11 §4.6). Unset outside local dev: nothing
   * can be connected. Same value for the api and the worker; the previous key only while it is being changed. */
  CREDENTIALS_KEY_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Claude API key for the console's assistant (09 §9a), its own key and workspace. Unset: the assistant says it is not
   * connected (local dev answers with a stand-in). Deliberately not ANTHROPIC_API_KEY: a key in a developer's shell must
   * not make the local console send anything. */
  OPS_ASSISTANT_API_KEY: z.string().min(20).optional(),
  /** Tokens a month the assistant may use, questions and scheduled suggestions together (09 §9). The same value as the
   * worker's: the worker raises the 80% alert and stops asking at 100%; here it only sizes the bar on /admin/assistant. */
  OPS_ASSISTANT_MONTHLY_TOKENS: z.coerce.number().int().min(1000).max(10_000_000_000).default(10_000_000),
  CREDENTIALS_KEY_PREVIOUS_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

// Local development only: a fixed, public pepper so sessions survive restarts. Refused in production.
const DEV_PEPPER_HEX = "6d61706c652d6465762d6f6e6c792d7065707065722d6e6f742d612d736563726574";
const DEV_CREDENTIALS_KEY_HEX = "6d61706c652d6465762d6f6e6c792d63726564656e7469616c732d6b65792121";

export interface ApiConfig {
  readonly port: number;
  readonly bindHost: string;
  readonly webOrigins: readonly string[];
  readonly databaseUrl: string;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly version: string;
  readonly production: boolean;
  readonly authPepper: Uint8Array;
  readonly mailpitUrl: string;
  readonly mapleEnv: "local" | "ci" | "staging" | "production";
  /**
   * Test-only shortcuts (mock payments, the test-card endpoint, public dev keys). Only for MAPLE_ENV local/ci *and* a
   * loopback bind, so a deployed server that forgets MAPLE_ENV still fails closed (security review M2).
   */
  readonly devShortcuts: boolean;
  readonly adminDatabaseUrl: string | null;
  readonly adminOrigin: string | null;
  /** Empty: every address may reach the staff API. */
  readonly adminIpAllowlist: readonly IpRange[];
  readonly trustedIpHeader: string | null;
  readonly edgeProxySecret: string | null;
  readonly gstHstNumber: string;
  readonly mapsApiKey: string | null;
  readonly assistantApiKey: string | null;
  readonly assistantMonthlyTokens: number;
  readonly pushPublicKey: string | null;
  /** WorkOS, for connecting assistants (06 §11). null: not offered. */
  readonly accountLink: { readonly apiKey: string; readonly issuer: string } | null;
  /** null: no courier or POS account can be connected. */
  readonly credentialsKey: Uint8Array | null;
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

function accountLinkOf(apiKey: string | undefined, issuer: string | undefined): ApiConfig["accountLink"] {
  if (!apiKey && !issuer) return null;
  if (!apiKey || !issuer) throw new Error("Set both WORKOS_API_KEY and OAUTH_ISSUER, or neither");
  return { apiKey, issuer };
}

export function loadConfig(env: Record<string, string | undefined>): ApiConfig {
  const e = Env.parse(env);
  const webOrigins = e.WEB_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
  for (const origin of webOrigins) {
    const u = new URL(origin);
    if (e.NODE_ENV === "production" && u.protocol !== "https:") throw new Error("WEB_ORIGINS must be https in production");
  }
  const mapleEnv = e.MAPLE_ENV ?? "production";
  const devShortcuts = (mapleEnv === "local" || mapleEnv === "ci") && e.NODE_ENV !== "production" && LOOPBACK.has(e.API_BIND_HOST);
  const databaseUrl = e.DATABASE_URL ?? DEV_DATABASE_URL;
  if (!devShortcuts && !e.AUTH_PEPPER_HEX) throw new Error("AUTH_PEPPER_HEX is required outside local development");
  if (!devShortcuts && !e.GOOGLE_MAPS_API_KEY) throw new Error("GOOGLE_MAPS_API_KEY is required outside local development");
  // Without it no limit per visitor works, and address lookups cost money (security review 2026-12-22).
  if (!devShortcuts && !e.TRUSTED_IP_HEADER) throw new Error("TRUSTED_IP_HEADER is required outside local development");
  // Calls through the website all come from its server: without the secret, its visitors would share one limit.
  if (!devShortcuts && !e.EDGE_PROXY_SECRET) throw new Error("EDGE_PROXY_SECRET is required outside local development");
  if (e.ADMIN_ORIGIN && !webOrigins.includes(e.ADMIN_ORIGIN)) throw new Error("ADMIN_ORIGIN must be one of WEB_ORIGINS");
  if (!devShortcuts && !e.DATABASE_URL) throw new Error("DATABASE_URL (an app_rw login) is required outside local development"); // RT-021
  if (e.ADMIN_DATABASE_URL && !e.ADMIN_ORIGIN && !devShortcuts) throw new Error("ADMIN_ORIGIN is required with ADMIN_DATABASE_URL");
  // Public, so only for a machine that says it is local or ci, never one that forgot to say anything.
  const credentialsHex = e.CREDENTIALS_KEY_HEX ?? (devShortcuts && e.MAPLE_ENV ? DEV_CREDENTIALS_KEY_HEX : null);
  return {
    credentialsKey: credentialsHex ? credentialsRing(credentialsHex, e.CREDENTIALS_KEY_PREVIOUS_HEX) : null,
    authPepper: Buffer.from(e.AUTH_PEPPER_HEX ?? DEV_PEPPER_HEX, "hex"), mailpitUrl: e.MAILPIT_URL,
    port: e.API_PORT, bindHost: e.API_BIND_HOST, webOrigins, databaseUrl,
    logLevel: e.LOG_LEVEL, version: e.GIT_SHA.slice(0, 7), production: e.NODE_ENV === "production", mapleEnv, devShortcuts,
    adminDatabaseUrl: e.ADMIN_DATABASE_URL ?? (devShortcuts ? databaseUrl : null), adminOrigin: e.ADMIN_ORIGIN ?? null, adminIpAllowlist: parseIpRanges(e.ADMIN_IP_ALLOWLIST),
    trustedIpHeader: e.TRUSTED_IP_HEADER ?? null, edgeProxySecret: e.EDGE_PROXY_SECRET ?? null, gstHstNumber: e.MAPLE_GST_HST_NUMBER, mapsApiKey: e.GOOGLE_MAPS_API_KEY ?? null, assistantApiKey: e.OPS_ASSISTANT_API_KEY ?? null, pushPublicKey: e.VAPID_PUBLIC_KEY ?? null,
    accountLink: accountLinkOf(e.WORKOS_API_KEY, e.OAUTH_ISSUER),
    assistantMonthlyTokens: e.OPS_ASSISTANT_MONTHLY_TOKENS,
  };
}
