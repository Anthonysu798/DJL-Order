// HTTP surface of the MCP edge (specs/06 §3): POST /mcp, OAuth discovery documents, health probes.
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { createMcpHandler, oauthMetadataResponse } from "@modelcontextprotocol/server";
import { Hono, type Context } from "hono";
import { timeout } from "hono/timeout";
import { SCOPES } from "@maple/auth";
import { callerFromAuthInfo, channelFromUserAgent, showsCards, type BearerCheck, type RequestMeta } from "../auth/index.ts";
import type { McpConfig } from "../config.ts";
import { createServer } from "../server.ts";
import type { McpServices } from "../services.ts";
import type { ToolDefinition } from "../tools/index.ts";
import { clientIp } from "./clientIp.ts";
import { mcpEndpoints, type McpEndpoint } from "./endpoints.ts";

export const MAX_BODY_BYTES = 64 * 1024;

// createMcpHonoApp's body parser stores the parsed JSON under "parsedBody"; the returned Hono app is untyped for it.
function parsedBody(c: Context): unknown {
  return (c.get as (key: string) => unknown)("parsedBody");
}

export interface AppDeps {
  readonly config: McpConfig;
  readonly bearer: (resource: URL) => BearerCheck;
  /** Origin of the customer website; ChatGPT ties widgets to it. */
  readonly webOrigin: string;
  readonly ready: () => Promise<boolean>;
  readonly services: McpServices;
  readonly tools?: readonly ToolDefinition[];
  /** Told about every answer but the health probes: its status and how long it took. For the console's list of running
   * processes (09 §11a); nothing about the caller goes in. */
  /** Told about an error outside the tools, whose caller gets only a 500. */
  readonly onError?: (error: unknown) => void;
  readonly onAnswer?: (status: number, ms: number) => void;
}

const metadataFor = (oauth: NonNullable<McpConfig["oauth"]>, resource: URL) => ({
  resourceServerUrl: resource,
  scopesSupported: [...SCOPES],
  oauthMetadata: {
    issuer: oauth.issuer,
    authorization_endpoint: oauth.authorizationEndpoint,
    token_endpoint: oauth.tokenEndpoint,
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
  },
});

const hostOf = (userAgent: string | null) => ({ channel: channelFromUserAgent(userAgent), showsCards: showsCards(userAgent) });

function mountEndpoint(app: Hono, deps: AppDeps, endpoint: McpEndpoint): void {
  const { config } = deps;
  const bearer = deps.bearer(endpoint.url);
  // Request facts reach the per-request server keyed by the Request object the handler is given (no headers to spoof).
  const metaOf = new WeakMap<Request, RequestMeta>();
  const handler = createMcpHandler(({ authInfo, requestInfo }) => {
    const request = (requestInfo && metaOf.get(requestInfo)) ?? { ...hostOf(requestInfo?.headers.get("user-agent") ?? null), ip: "unknown" };
    return createServer({
      version: config.version, caller: callerFromAuthInfo(authInfo), services: deps.services, tools: deps.tools,
      request, widgetDomain: endpoint.widgetDomain(request.channel),
    });
  });
  app.all(endpoint.url.pathname, timeout(10_000), async (c) => {
    const auth = await bearer(c.req.raw);
    if (auth instanceof Response) return auth;
    metaOf.set(c.req.raw, { ...hostOf(c.req.header("user-agent") ?? null), ip: clientIp(c, config.clientIpHeader) });
    return handler.fetch(c.req.raw, { ...(auth ? { authInfo: auth } : {}), parsedBody: parsedBody(c) });
  });
}

export function buildApp(deps: AppDeps): Hono {
  const { config } = deps;
  const endpoints = mcpEndpoints(config.publicUrl, deps.webOrigin);
  // Host/Origin validation (DNS rebinding) and a 64 KB JSON body cap, both from the SDK adapter.
  const app = createMcpHonoApp({ host: config.bindHost, allowedHosts: config.allowedHosts, maxRequestBodySize: MAX_BODY_BYTES });
  // Only what this server is and who signs people in for it. The sign-in service describes itself at its own address: a copy
  // here would name an issuer on another host, which clients must refuse (RFC 8414 §3.3).
  app.all("/.well-known/oauth-protected-resource/*", (c) => {
    for (const e of config.oauth ? [...endpoints].reverse() : []) {
      const found = config.oauth && oauthMetadataResponse(c.req.raw, metadataFor(config.oauth, e.url));
      if (found) return found;
    }
    return c.json({ error: "not_found" }, 404);
  });
  for (const e of endpoints) mountEndpoint(app, deps, e);
  // The health answers come before the Host check: the platform asks by private address, and they say nothing private.
  const outer = new Hono();
  outer.get("/healthz", (c) => c.json({ ok: true, version: config.version }));
  outer.get("/readyz", async (c) => ((await deps.ready()) ? c.json({ ok: true }) : c.json({ ok: false }, 503)));
  // Out here, so a request the Host check or the body limit refuses is counted as the answer it got (09 §11a).
  const { onAnswer } = deps;
  if (onAnswer) outer.use("*", async (c, next) => { const from = performance.now(); let status = 500; try { await next(); status = c.res.status; } finally { onAnswer(status, performance.now() - from); } });
  outer.route("/", app);
  outer.notFound((c) => c.json({ error: "not_found" }, 404));
  outer.onError((error, c) => { deps.onError?.(error); return c.json({ error: "internal_error" }, 500); });
  return outer;
}
