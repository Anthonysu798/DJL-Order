// Test-only helpers: an in-process app with a local JWKS, an MCP client wired to app.fetch, and a token signer.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { noAccounts, optionalBearer } from "../auth/index.ts";
import { loadConfig } from "../config.ts";
import { RateLimiter } from "../limits/index.ts";
import type { McpServices } from "../services.ts";
import type { ToolDefinition } from "../tools/index.ts";
import { buildApp } from "./app.ts";

export const MCP_URL = "http://localhost:4100/mcp";
export const CLAUDE_URL = "http://localhost:4100/claude/mcp";

/** Services for tests that never reach core: any use fails loudly. */
export function stubServices(): McpServices {
  const fail = (): never => {
    throw new Error("stub services: this test must not reach core");
  };
  const commerce = new Proxy({}, { get: fail }) as McpServices["commerce"];
  const search = new Proxy({}, { get: fail }) as McpServices["search"];
  return { commerce, search, resolveUser: async () => null, savedPayClients: "ANY", friendsCanJoin: async () => true, limiter: new RateLimiter(() => Date.now()), widgets: new Map() };
}

export interface HarnessOptions {
  readonly tools?: readonly ToolDefinition[];
  readonly ready?: boolean;
  readonly services?: McpServices;
  readonly userAgent?: string;
  readonly webOrigin?: string;
  readonly url?: string;
  /** null: a server without a sign-in service. */
  readonly oauth?: null;
}

export async function makeHarness(options: HarnessOptions = {}) {
  const config = { ...loadConfig({ MAPLE_ENV: "local" }), ...(options.oauth === null ? { oauth: null } : {}) };
  const issuer = "http://localhost:4300";
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "ES256" };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const bearer = (resource: URL) => (config.oauth ? optionalBearer(resource, { issuer, resource: resource.href, keys }) : noAccounts);
  const services = options.services ?? stubServices();
  const app = buildApp({ config, bearer, services, webOrigin: options.webOrigin ?? "http://localhost:3000", ready: async () => options.ready ?? true, ...(options.tools ? { tools: options.tools } : {}) });

  // Node's HTTP server always passes a Host header; a bare `new Request(url)` does not, so add it like a real client.
  const send = (request: Request): Promise<Response> => {
    if (request.headers.has("host")) return Promise.resolve(app.fetch(request));
    const headers = new Headers(request.headers);
    headers.set("host", new URL(request.url).host);
    return Promise.resolve(app.fetch(new Request(request, { headers })));
  };

  const sign = (claims: { scope?: string; aud?: string; sub?: string } = {}) =>
    new SignJWT({ scope: claims.scope ?? "orders:read", client_id: "test-client" })
      .setProtectedHeader({ alg: "ES256", kid: "test" })
      .setIssuer(issuer).setAudience(claims.aud ?? config.publicUrl.href).setSubject(claims.sub ?? "auth|alice")
      .setIssuedAt().setExpirationTime("10m").sign(privateKey);

  async function connect(mode: "legacy" | "auto", token?: string): Promise<Client> {
    const client = new Client({ name: "maple-test", version: "0.0.0" }, { versionNegotiation: { mode } });
    const transport = new StreamableHTTPClientTransport(new URL(options.url ?? MCP_URL), {
      fetch: (url, init) => {
        const headers = new Headers(init?.headers);
        if (token) headers.set("authorization", `Bearer ${token}`);
        if (options.userAgent) headers.set("user-agent", options.userAgent);
        return send(new Request(url, { ...init, headers }));
      },
    });
    await client.connect(transport);
    return client;
  }

  return { send, config, sign, connect };
}
