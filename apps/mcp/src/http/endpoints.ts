// One server, one URL per host (06 §12). Widgets carry `_meta.ui.domain`, and the hosts want different values for it:
//  ChatGPT: our own app origin (developers.openai.com/plugins/build/chatgpt-ui.md, required to submit a plugin with UI);
//  Claude:  the first 32 hex characters of SHA-256 over the exact connector URL, then .claudemcpcontent.com; a wrong
//           value shows an error instead of the widget (claude.com/docs/connectors/building/mcp-apps/getting-started.md).
import { createHash } from "node:crypto";
import type { AgentChannel } from "../auth/index.ts";

export interface McpEndpoint {
  /** The exact URL people configure. Also the OAuth resource: a token for one URL is refused at the other. */
  readonly url: URL;
  readonly widgetDomain: (channel: AgentChannel) => string | undefined;
}

export function claudeWidgetDomain(connectorUrl: string): string {
  return `${createHash("sha256").update(connectorUrl).digest("hex").slice(0, 32)}.claudemcpcontent.com`;
}

export function mcpEndpoints(publicUrl: URL, webOrigin: string): readonly McpEndpoint[] {
  const claude = new URL(`/claude${publicUrl.pathname}`, publicUrl);
  const ours = webOrigin.startsWith("https://") ? new URL(webOrigin).origin : undefined; // local http: hosts use a default
  return [
    // Someone may still add the general URL to Claude: no domain is fine there, a foreign one is an error.
    { url: publicUrl, widgetDomain: (channel) => (channel === "CLAUDE" ? undefined : ours) },
    { url: claude, widgetDomain: () => claudeWidgetDomain(claude.href) },
  ];
}
