// Environment for the MCP edge. Parsed once at start; anything missing or malformed stops the process (fail closed).
// Dev shortcuts (mock payments, public dev keys) exist only for MAPLE_ENV local/ci on a loopback bind (review M2).
import * as z from "zod/v4";
import type { SavedPayClients } from "./services.ts";

const DEV_DATABASE_URL = "postgres://maple:maple@localhost:54320/maple"; // docker compose; a superuser, so never outside a developer's machine

const SETTING = z.url().or(z.literal("")).optional(); // empty, as in .env.example, counts as not set

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  MCP_PUBLIC_URL: z.url().default("http://localhost:4100/mcp"),
  MCP_PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
  MCP_BIND_HOST: z.string().default("127.0.0.1"),
  /** Extra Host header names accepted (comma separated). The public URL's host is always accepted. */
  MCP_ALLOWED_HOSTS: z.string().default(""),
  /** Header our edge sets to the real client address (Fly: fly-client-ip; Cloudflare-only ingress: cf-connecting-ip).
   * Empty = socket address. Never X-Forwarded-For: proxies append to it, so its left-most entry is client-chosen. */
  MCP_CLIENT_IP_HEADER: z.enum(["", "fly-client-ip", "cf-connecting-ip"]).default(""),
  /** The sign-in service that connects accounts (06 §11): all four or none. None = guests only, outside local development. */
  OAUTH_ISSUER: SETTING, OAUTH_JWKS_URL: SETTING, OAUTH_AUTHORIZATION_ENDPOINT: SETTING, OAUTH_TOKEN_ENDPOINT: SETTING,
  DATABASE_URL: z.string().optional(),
  /** Same pepper as the API: guest cart tokens are HMAC'd with it (06 §4). */
  AUTH_PEPPER_HEX: z.string().regex(/^[0-9a-f]{64,}$/).optional(),
  /** Google Geocoding for search areas. Required outside local dev. */
  GOOGLE_MAPS_API_KEY: z.string().min(20).optional(),
  /** Where the api answers, e.g. https://api.example.ca: asked before a group order starts. Empty = no group orders from chats. */
  MAPLE_API_ORIGIN: z.url({ protocol: /^https?$/ }).or(z.literal("")).default(""),
  /** Client ids of the assistants that may pay with a saved card (06 §5.9b), comma separated. Empty = that assistant can't. */
  SAVED_PAY_CLAUDE_CLIENT_IDS: z.string().default(""),
  SAVED_PAY_CHATGPT_CLIENT_IDS: z.string().default(""),
  GIT_SHA: z.string().regex(/^[0-9a-f]{7,40}$/).default("0000000"),
});

// Public, dev-only value shared with apps/api/src/config.ts so local carts made on either edge verify on both.
const DEV_PEPPER_HEX = "6d61706c652d6465762d6f6e6c792d7065707065722d6e6f742d612d736563726574";
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

export interface OAuthSettings { readonly issuer: string; readonly jwksUrl: string; readonly authorizationEndpoint: string; readonly tokenEndpoint: string }

const LOCAL_OAUTH: OAuthSettings = {
  issuer: "http://localhost:4300", jwksUrl: "http://localhost:4300/.well-known/jwks.json",
  authorizationEndpoint: "http://localhost:4300/authorize", tokenEndpoint: "http://localhost:4300/oauth/token",
};

function oauthOf(e: z.output<typeof Env>, devShortcuts: boolean): OAuthSettings | null {
  const { OAUTH_ISSUER: issuer, OAUTH_JWKS_URL: jwksUrl, OAUTH_AUTHORIZATION_ENDPOINT: authorizationEndpoint, OAUTH_TOKEN_ENDPOINT: tokenEndpoint } = e;
  if (!issuer && !jwksUrl && !authorizationEndpoint && !tokenEndpoint) return devShortcuts ? LOCAL_OAUTH : null;
  if (!issuer || !jwksUrl || !authorizationEndpoint || !tokenEndpoint) throw new Error("Set all of OAUTH_ISSUER, OAUTH_JWKS_URL, OAUTH_AUTHORIZATION_ENDPOINT and OAUTH_TOKEN_ENDPOINT, or none");
  const all = { issuer, jwksUrl, authorizationEndpoint, tokenEndpoint };
  if (!devShortcuts && Object.values(all).some((u) => !u.startsWith("https://"))) throw new Error("OAUTH_* must be https outside local development");
  return all;
}

export interface McpConfig {
  readonly publicUrl: URL;
  readonly port: number;
  readonly bindHost: string;
  readonly allowedHosts: string[];
  readonly clientIpHeader: string | null;
  /** null: nobody can connect an account, and nothing points at a sign-in service. */
  readonly oauth: OAuthSettings | null;
  readonly databaseUrl: string;
  readonly authPepper: Uint8Array;
  readonly mapleEnv: "local" | "ci" | "staging" | "production";
  readonly devShortcuts: boolean;
  readonly version: string;
  readonly savedPayClients: SavedPayClients;
  readonly mapsApiKey: string | null;
  readonly apiOrigin: string | null;
}

export function loadConfig(env: Record<string, string | undefined>): McpConfig {
  const e = Env.parse(env);
  const publicUrl = new URL(e.MCP_PUBLIC_URL);
  if (publicUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(publicUrl.hostname)) {
    throw new Error("MCP_PUBLIC_URL must be https outside local development");
  }
  const mapleEnv = e.MAPLE_ENV ?? "production";
  const devShortcuts = (mapleEnv === "local" || mapleEnv === "ci") && e.NODE_ENV !== "production" && LOOPBACK.has(e.MCP_BIND_HOST);
  if (!devShortcuts && !e.DATABASE_URL) throw new Error("DATABASE_URL (an app_rw login) is required outside local development"); // RT-021
  if (!devShortcuts && !e.AUTH_PEPPER_HEX) throw new Error("AUTH_PEPPER_HEX is required outside local development");
  if (!devShortcuts && !e.GOOGLE_MAPS_API_KEY) throw new Error("GOOGLE_MAPS_API_KEY is required outside local development");
  const list = (value: string): string[] => value.split(",").map((v) => v.trim()).filter(Boolean);
  const extra = list(e.MCP_ALLOWED_HOSTS);
  const clients = { CLAUDE: new Set(list(e.SAVED_PAY_CLAUDE_CLIENT_IDS)), CHATGPT: new Set(list(e.SAVED_PAY_CHATGPT_CLIENT_IDS)) };
  return {
    publicUrl,
    port: e.MCP_PORT,
    bindHost: e.MCP_BIND_HOST,
    allowedHosts: [...new Set([publicUrl.hostname, ...extra])],
    clientIpHeader: e.MCP_CLIENT_IP_HEADER === "" ? null : e.MCP_CLIENT_IP_HEADER,
    oauth: oauthOf(e, devShortcuts),
    databaseUrl: e.DATABASE_URL ?? DEV_DATABASE_URL,
    authPepper: Buffer.from(e.AUTH_PEPPER_HEX ?? DEV_PEPPER_HEX, "hex"),
    mapleEnv, devShortcuts,
    savedPayClients: devShortcuts && clients.CLAUDE.size + clients.CHATGPT.size === 0 ? "ANY" : clients,
    version: e.GIT_SHA.slice(0, 7), mapsApiKey: e.GOOGLE_MAPS_API_KEY ?? null,
    apiOrigin: e.MAPLE_API_ORIGIN || (devShortcuts ? "http://127.0.0.1:4000" : null),
  };
}
