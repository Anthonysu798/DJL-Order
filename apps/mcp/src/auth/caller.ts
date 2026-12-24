// Who is calling, as far as the MCP edge knows. Turning a subject into a DJL Order user happens in core (resolveLinkedUser).
import type { AuthInfo } from "@modelcontextprotocol/server";
import { parseScopes, type Scope } from "@maple/auth";

export type Caller =
  | { readonly kind: "anonymous" }
  | { readonly kind: "linked"; readonly subject: string; readonly clientId: string; readonly scopes: readonly Scope[] };

export type AgentChannel = "CHATGPT" | "CLAUDE" | "OTHER_MCP";

/** Per-request facts the HTTP layer vouches for. `ip` feeds rate limits only and is never stored or logged. */
export interface RequestMeta {
  readonly channel: AgentChannel;
  readonly ip: string;
  /** The app draws our cards, so a person can tap a button on them. Claude in a terminal does not. */
  readonly showsCards: boolean;
}

export function callerFromAuthInfo(authInfo: AuthInfo | undefined): Caller {
  if (!authInfo) return { kind: "anonymous" };
  const subject = typeof authInfo.extra?.subject === "string" ? authInfo.extra.subject : "";
  if (subject === "") return { kind: "anonymous" };
  return { kind: "linked", subject, clientId: authInfo.clientId, scopes: parseScopes(authInfo.scopes.join(" ")) };
}

/**
 * Which host this is, for the per-host kill switch (06 §10) and order attribution. A hint from the User-Agent: a client
 * can only claim another host's switch, never escape every switch (OTHER_MCP has its own).
 */
export function channelFromUserAgent(userAgent: string | null): AgentChannel {
  if (userAgent && /openai|chatgpt/i.test(userAgent)) return "CHATGPT";
  if (userAgent && /claude|anthropic/i.test(userAgent)) return "CLAUDE";
  return "OTHER_MCP";
}

export const showsCards = (userAgent: string | null): boolean => channelFromUserAgent(userAgent) !== "OTHER_MCP" && !/claude-code/i.test(userAgent ?? "");
